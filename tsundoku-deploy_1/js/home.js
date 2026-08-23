import { CATALOG, ALL_MOODS, bookById } from "./catalog.js";
import { renderHeader, renderFooter, renderRail, createBookCard, escapeHtml } from "./ui.js";
import { getShelf } from "./shelf.js";
import { resolveCover, placeholderGradient } from "./openlibrary.js";
import { hasTasteProfile, recordSwipe, personalizedRail, buildSwipeDeck } from "./vibe.js";
import { getStreak } from "./streak.js";
import { renderBlindDate } from "./blind-date.js";

renderHeader("home");
renderFooter();

const vibeScreen = document.getElementById("vibe-match-screen");
const mainContent = document.getElementById("main-content");

/* ---------------- Vibe Match swipe deck ---------------- */

function initVibeMatch() {
  const deck = buildSwipeDeck(CATALOG, 12);
  let index = 0;
  const stackEl = document.getElementById("deck-stack");
  const progressEl = document.getElementById("vibe-progress");

  function renderStack() {
    stackEl.innerHTML = "";
    progressEl.textContent = `${Math.min(index, deck.length)} of ${deck.length}`;
    if (index >= deck.length) {
      finishVibeMatch();
      return;
    }
    // Render current + next card (next slightly behind, for depth)
    [1, 0].forEach(offset => {
      const book = deck[index + offset];
      if (!book) return;
      const card = buildSwipeCard(book, offset === 0);
      card.style.zIndex = offset === 0 ? "2" : "1";
      card.style.transform = offset === 0 ? "translateY(0) scale(1)" : "translateY(10px) scale(0.96)";
      stackEl.appendChild(card);
    });
  }

  function buildSwipeCard(book, interactive) {
    const card = document.createElement("div");
    card.className = "swipe-card";
    card.innerHTML = `
      <div class="cover-area placeholder-bg" style="background:${placeholderGradient(book.id)}">
        <div class="stamp like" data-stamp="like">Into it</div>
        <div class="stamp skip" data-stamp="skip">Skip</div>
      </div>
      <div class="info">
        <h3 class="serif">${escapeHtml(book.title)}</h3>
        <div class="author">${escapeHtml(book.author)}</div>
        <div class="blurb">${escapeHtml(book.blurb)}</div>
      </div>`;

    resolveCover(book.title, book.author).then(({ cover }) => {
      if (!cover) return;
      const coverArea = card.querySelector(".cover-area");
      const img = new Image();
      img.onload = () => {
        coverArea.style.backgroundImage = `url("${cover}")`;
        coverArea.style.backgroundSize = "cover";
        coverArea.style.backgroundPosition = "center";
      };
      img.src = cover;
    });

    if (interactive) wireDrag(card, book);
    return card;
  }

  function wireDrag(card, book) {
    let startX = 0, currentX = 0, dragging = false;

    const onDown = (e) => {
      dragging = true;
      startX = (e.touches ? e.touches[0].clientX : e.clientX);
      card.style.transition = "none";
    };
    const onMove = (e) => {
      if (!dragging) return;
      currentX = (e.touches ? e.touches[0].clientX : e.clientX) - startX;
      const rotate = currentX / 14;
      card.style.transform = `translateX(${currentX}px) rotate(${rotate}deg)`;
      const likeStamp = card.querySelector('[data-stamp="like"]');
      const skipStamp = card.querySelector('[data-stamp="skip"]');
      const strength = Math.min(Math.abs(currentX) / 100, 1);
      if (currentX > 0) { likeStamp.style.opacity = strength; skipStamp.style.opacity = 0; }
      else { skipStamp.style.opacity = strength; likeStamp.style.opacity = 0; }
    };
    const onUp = () => {
      if (!dragging) return;
      dragging = false;
      card.style.transition = "transform 0.35s ease";
      if (currentX > 100) resolveSwipe(true, card, book);
      else if (currentX < -100) resolveSwipe(false, card, book);
      else { card.style.transform = "translateY(0) scale(1)"; }
      currentX = 0;
    };

    card.addEventListener("pointerdown", onDown);
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    card.addEventListener("touchstart", onDown, { passive: true });
    card.addEventListener("touchmove", onMove, { passive: true });
    card.addEventListener("touchend", onUp);

    card._cleanup = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
  }

  function resolveSwipe(liked, card, book) {
    card.style.transform = `translateX(${liked ? 600 : -600}px) rotate(${liked ? 30 : -30}deg)`;
    card.style.opacity = "0";
    card._cleanup?.();
    recordSwipe(book, liked);
    index++;
    setTimeout(renderStack, 220);
  }

  document.getElementById("swipe-right-btn").addEventListener("click", () => {
    const book = deck[index];
    const card = stackEl.querySelector(".swipe-card:last-child");
    if (book && card) resolveSwipe(true, card, book);
  });
  document.getElementById("swipe-left-btn").addEventListener("click", () => {
    const book = deck[index];
    const card = stackEl.querySelector(".swipe-card:last-child");
    if (book && card) resolveSwipe(false, card, book);
  });
  document.getElementById("skip-vibe-match").addEventListener("click", () => {
    try { sessionStorage.setItem("tsundoku:vibe-skipped", "1"); } catch { /* non-fatal */ }
    finishVibeMatch();
  });

  renderStack();
}

function finishVibeMatch() {
  vibeScreen.hidden = true;
  mainContent.hidden = false;
  renderHome();
}

function vibeMatchSkipped() {
  try { return sessionStorage.getItem("tsundoku:vibe-skipped") === "1"; } catch { return false; }
}

/* ---------------- Homepage (post-onboarding) ---------------- */

function renderStreakBadge() {
  const el = document.getElementById("streak-badge");
  if (!el) return;
  const streak = getStreak();
  if (!streak.current) {
    el.innerHTML = "";
    return;
  }
  el.innerHTML = `<div class="streak-pill">🔥 ${streak.current}-day reading streak${streak.longest > streak.current ? ` <span class="streak-best">· best ${streak.longest}</span>` : ""}</div>`;
}

// Caps keep the homepage strip from turning into the whole shelf — anyone
// past these counts can see everything on the Shelf page via the "+N more"
// card. Sorted most-recently-updated/added first so the freshest activity
// surfaces first.
const READING_DISPLAY_CAP = 4;
const WANT_DISPLAY_CAP = 3;

function renderPersonalStrip() {
  const strip = document.getElementById("personal-strip");
  const shelf = getShelf();
  const readingEntries = Object.entries(shelf)
    .filter(([, e]) => e.status === "reading")
    .sort((a, b) => (b[1].updatedAt || 0) - (a[1].updatedAt || 0));
  const wantEntries = Object.entries(shelf)
    .filter(([, e]) => e.status === "want")
    .sort((a, b) => (b[1].addedAt || 0) - (a[1].addedAt || 0));

  if (!readingEntries.length && !wantEntries.length) {
    strip.innerHTML = "";
    return;
  }

  let html = "";

  readingEntries.slice(0, READING_DISPLAY_CAP).forEach(([bookId, entry]) => {
    const book = bookById(bookId);
    if (!book) return;
    const pct = book.pages ? Math.min(100, Math.round(((entry.progressPage || 0) / book.pages) * 100)) : 0;
    html += `
      <div class="strip-card">
        <div class="strip-cover" style="background:${placeholderGradient(book.id)}"></div>
        <div class="strip-body">
          <div class="strip-label">Currently reading</div>
          <div class="strip-title">${escapeHtml(book.title)}</div>
          <div class="strip-author">${escapeHtml(book.author)}</div>
          <div class="progress-track" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100" aria-label="${pct} percent read"><div class="progress-fill" style="width:${pct}%"></div></div>
          <div class="progress-caption">${pct}% read</div>
        </div>
      </div>`;
  });
  if (readingEntries.length > READING_DISPLAY_CAP) {
    html += moreStripCard(readingEntries.length - READING_DISPLAY_CAP, "more you're reading");
  }

  wantEntries.slice(0, WANT_DISPLAY_CAP).forEach(([bookId]) => {
    const book = bookById(bookId);
    if (!book) return;
    html += `
      <div class="strip-card">
        <div class="strip-cover" style="background:${placeholderGradient(book.id)}"></div>
        <div class="strip-body">
          <div class="strip-label">Up next in your pile</div>
          <div class="strip-title">${escapeHtml(book.title)}</div>
          <div class="strip-author">${escapeHtml(book.author)}</div>
          <a class="btn-quiet" href="book.html?id=${encodeURIComponent(book.id)}">View book</a>
        </div>
      </div>`;
  });
  if (wantEntries.length > WANT_DISPLAY_CAP) {
    html += moreStripCard(wantEntries.length - WANT_DISPLAY_CAP, "more in your pile");
  }

  strip.innerHTML = html;
}

function moreStripCard(count, label) {
  return `
    <a class="strip-card strip-more" href="shelf.html">
      <div class="strip-body strip-more-body">
        <div class="strip-title">+${count} ${escapeHtml(label)}</div>
        <div class="strip-author">See your full shelf →</div>
      </div>
    </a>`;
}

function renderPersonalizedRail() {
  const container = document.getElementById("rail-because");
  if (!hasTasteProfile()) {
    container.innerHTML = "";
    return;
  }
  const picks = personalizedRail(CATALOG, 10);
  renderRail(container, picks, {
    title: "Picked for your vibe",
    reason: "Based on what you swiped right on",
    emptyText: "Swipe on a few more covers to unlock this.",
  });
}

function renderStaffPicks() {
  const container = document.getElementById("rail-staff");
  // "Staff picks" = a fixed, hand-ordered curated slice — human-curated,
  // not algorithmic, on purpose (see book-library-web-expert skill).
  const picks = ["tomorrow-and-tomorrow", "the-song-of-achilles", "klara-and-the-sun", "cerulean-sea", "legends-and-lattes", "project-hail-mary", "the-thursday-murder-club", "atomic-habits"]
    .map(bookById).filter(Boolean);
  renderRail(container, picks, { title: "Staff picks this week", reason: "Hand-picked, not algorithmic" });
}

function renderPhilosophyRail() {
  const container = document.getElementById("rail-philosophy");
  // A calm, cross-tradition shelf of classical wisdom and devotional
  // writing — curated in a fixed order rather than filtered/sorted, so
  // it always opens with the most approachable entries.
  const picks = ["meditations", "man-search-for-meaning", "tao-te-ching", "siddhartha", "the-prophet", "dhammapada", "bhagavad-gita", "enchiridion", "imitation-of-christ", "confessions-augustine", "the-analects"]
    .map(bookById).filter(Boolean);
  renderRail(container, picks, { title: "Philosophy & reflection", reason: "Quiet, contemplative reads — no controversy, just wisdom" });
}

function renderQuickReads() {
  const container = document.getElementById("rail-quick");
  const picks = CATALOG.filter(b => b.pages && b.pages < 220).slice(0, 10);
  renderRail(container, picks, { title: "Quick reads, under 220 pages", reason: "For when you want to finish something this weekend" });
}

function renderMoodChips() {
  const row = document.getElementById("mood-chips");
  row.innerHTML = "";
  ALL_MOODS.forEach(mood => {
    const chip = document.createElement("button");
    chip.type = "button";
    chip.className = "chip";
    chip.textContent = mood;
    chip.addEventListener("click", () => showResults(CATALOG.filter(b => b.moods.includes(mood)), `Mood: ${mood}`));
    row.appendChild(chip);
  });
}

function showResults(books, label) {
  const section = document.getElementById("results-section");
  const grid = document.getElementById("results-grid");
  document.getElementById("results-title").textContent = label;
  grid.innerHTML = "";
  if (!books.length) {
    grid.innerHTML = `<p class="section-reason">No books matched — try a different mood or search term.</p>`;
  } else {
    books.forEach(b => grid.appendChild(createBookCard(b)));
  }
  section.hidden = false;
  section.scrollIntoView({ behavior: "smooth", block: "start" });
}

document.getElementById("clear-results")?.addEventListener("click", () => {
  document.getElementById("results-section").hidden = true;
});

function handleQueryParam() {
  const params = new URLSearchParams(window.location.search);
  const q = params.get("q");
  if (!q) return;
  const needle = q.toLowerCase();
  const matches = CATALOG.filter(b => b.title.toLowerCase().includes(needle) || b.author.toLowerCase().includes(needle));
  showResults(matches, `Search: "${q}"`);
}

function renderHome() {
  renderStreakBadge();
  renderPersonalStrip();
  renderPersonalizedRail();
  renderStaffPicks();
  renderPhilosophyRail();
  renderBlindDate(document.getElementById("blind-date-section"));
  renderQuickReads();
  renderMoodChips();
  handleQueryParam();
}

window.addEventListener("tsundoku:shelf-changed", renderPersonalStrip);
window.addEventListener("tsundoku:streak-changed", renderStreakBadge);

/* ---------------- Boot ---------------- */

if (hasTasteProfile() || vibeMatchSkipped()) {
  vibeScreen.hidden = true;
  mainContent.hidden = false;
  renderHome();
} else {
  vibeScreen.hidden = false;
  initVibeMatch();
}
