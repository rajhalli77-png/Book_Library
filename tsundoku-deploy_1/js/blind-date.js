/**
 * "Blind Date with a Book" — a mystery-pick discovery mode, styled on the
 * real staple indie-bookstore promotion of the same name: pick a vibe,
 * get handed a wrapped book with only a description to go on, and decide
 * whether to commit before you ever see the cover or the title. Discovery
 * that's playful rather than purely algorithmic, and a nice complement to
 * the "picked for your vibe" rail's more literal personalization.
 */
import { CATALOG, ALL_MOODS, bookById } from "./catalog.js";
import { escapeHtml, showToast } from "./ui.js";
import { isOnShelf, saveToShelf } from "./shelf.js";
import { resolveCover } from "./openlibrary.js";

const MYSTERY_ICON = `<svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M9.5 9a2.5 2.5 0 0 1 5 0c0 1.7-2.5 2-2.5 4"/><circle cx="12" cy="16.5" r="0.6" fill="currentColor" stroke="none"/></svg>`;

export function renderBlindDate(container) {
  if (!container) return;

  let selectedMoods = new Set();
  let currentPick = null;
  let revealed = false;

  container.innerHTML = `
    <div class="blind-date-card">
      <div class="blind-date-intro">
        <h2 class="section-title">Blind date with a book</h2>
        <p class="section-reason">Pick a mood (optional), then get a mystery book — just tags and a description, no title or cover — and decide whether to commit before the big reveal.</p>
        <div class="chip-row" id="blind-date-moods"></div>
      </div>
      <div class="blind-date-result" id="blind-date-result"></div>
    </div>`;

  const moodRow = container.querySelector("#blind-date-moods");
  ALL_MOODS.forEach(mood => {
    const chip = document.createElement("button");
    chip.type = "button";
    chip.className = "chip";
    chip.textContent = mood;
    chip.addEventListener("click", () => {
      if (selectedMoods.has(mood)) selectedMoods.delete(mood);
      else selectedMoods.add(mood);
      chip.classList.toggle("active", selectedMoods.has(mood));
    });
    moodRow.appendChild(chip);
  });

  renderResult();

  function pickCandidate() {
    const pool = selectedMoods.size
      ? CATALOG.filter(b => b.moods.some(m => selectedMoods.has(m)))
      : CATALOG;
    const usable = pool.length ? pool : CATALOG;
    const choices = usable.filter(b => b.id !== currentPick?.id);
    const list = choices.length ? choices : usable;
    return list[Math.floor(Math.random() * list.length)];
  }

  function renderResult() {
    const resultEl = container.querySelector("#blind-date-result");

    if (!currentPick) {
      resultEl.innerHTML = `
        <button type="button" class="btn btn-primary" id="blind-date-start">Surprise me</button>`;
      resultEl.querySelector("#blind-date-start").addEventListener("click", () => {
        currentPick = pickCandidate();
        revealed = false;
        renderResult();
      });
      return;
    }

    if (!revealed) {
      resultEl.innerHTML = `
        <div class="mystery-card">
          <div class="mystery-cover">${MYSTERY_ICON}</div>
          <div class="mystery-body">
            <div class="detail-tags">
              ${currentPick.genres.map(g => `<span class="tag-pill">${escapeHtml(g)}</span>`).join("")}
              ${currentPick.moods.map(m => `<span class="tag-pill">${escapeHtml(m)}</span>`).join("")}
            </div>
            <p class="mystery-description">${escapeHtml(currentPick.description || currentPick.blurb)}</p>
            <p class="mystery-meta">${currentPick.pages ? `${currentPick.pages} pages` : "Length unknown"} · title hidden until you decide</p>
            <div class="mystery-actions">
              <button type="button" class="btn btn-primary" id="mystery-reveal">Reveal &amp; add to shelf</button>
              <button type="button" class="btn btn-secondary" id="mystery-again">Try another</button>
            </div>
          </div>
        </div>`;
      resultEl.querySelector("#mystery-reveal").addEventListener("click", () => {
        if (!isOnShelf(currentPick.id)) saveToShelf(currentPick.id, "want");
        showToast("Added to your Tsundoku pile");
        revealed = true;
        renderResult();
      });
      resultEl.querySelector("#mystery-again").addEventListener("click", () => {
        currentPick = pickCandidate();
        renderResult();
      });
      return;
    }

    // Revealed state
    resultEl.innerHTML = `
      <div class="mystery-card revealed">
        <div class="mystery-cover placeholder" id="mystery-cover-reveal">${escapeHtml(currentPick.title)}</div>
        <div class="mystery-body">
          <div class="card-title" style="font-size:17px;">${escapeHtml(currentPick.title)}</div>
          <div class="book-meta-author" style="margin-bottom:10px;">${escapeHtml(currentPick.author)}</div>
          <div class="mystery-actions">
            <a class="btn btn-secondary" href="book.html?id=${encodeURIComponent(currentPick.id)}">View book</a>
            <button type="button" class="btn btn-secondary" id="mystery-again-2">Another blind date</button>
          </div>
        </div>
      </div>`;
    const coverEl = resultEl.querySelector("#mystery-cover-reveal");
    coverEl.style.background = placeholderBg(currentPick.id);
    resolveCover(currentPick.title, currentPick.author).then(({ cover }) => {
      if (!cover) return;
      const img = new Image();
      img.onload = () => {
        coverEl.style.background = `url("${cover}") center/cover`;
        coverEl.textContent = "";
      };
      img.src = cover;
    });
    resultEl.querySelector("#mystery-again-2").addEventListener("click", () => {
      currentPick = pickCandidate();
      revealed = false;
      renderResult();
    });
  }
}

// Small local hash-to-gradient helper so this module doesn't need to
// import openlibrary's placeholderGradient just for one call site.
function placeholderBg(id) {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  const hue = h % 360;
  return `linear-gradient(135deg, hsl(${hue} 45% 40%), hsl(${(hue + 40) % 360} 45% 28%))`;
}
