import { CATALOG, bookById } from "./catalog.js";
import { renderHeader, renderFooter, renderRail, escapeHtml, showToast, starsMarkup } from "./ui.js";
import { isOnShelf, shelfEntry, saveToShelf, updateStatus, updateProgress, removeFromShelf } from "./shelf.js";
import { resolveCover, placeholderGradient } from "./openlibrary.js";
import { renderReadingTimer } from "./reading-timer.js";

renderHeader("home");
renderFooter();

/**
 * "Where to find it" — pre-built search links to well-known, legitimate
 * retailers and library-lending platforms, built entirely client-side
 * from the book's own title/author. Deliberately NOT a live search: this
 * is a static site with no backend to scrape or call a paid retail API
 * from, and every one of these is a real company's own official search
 * page over HTTPS — nothing is embedded, scraped, or proxied through us.
 * `kind` just groups them under a "Buy" or "Borrow for free" heading.
 * Declared up here, before first use below, since `const` bindings
 * (unlike function declarations) aren't usable until their own line runs.
 */
const EXTERNAL_ICON = `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" aria-hidden="true"><path d="M7 17 17 7M9 7h8v8"/></svg>`;

const RETAILERS = [
  { name: "Bookshop.org", kind: "buy", note: "supports local indie bookstores", url: q => `https://bookshop.org/search?keywords=${q}` },
  { name: "Amazon", kind: "buy", url: q => `https://www.amazon.com/s?k=${q}&i=stripbooks` },
  { name: "Barnes & Noble", kind: "buy", url: q => `https://www.barnesandnoble.com/s/${q}` },
  { name: "WorldCat", kind: "borrow", note: "find it at a library near you", url: q => `https://search.worldcat.org/search?q=${q}` },
  { name: "Libby / OverDrive", kind: "borrow", note: "borrow the ebook or audiobook with a library card", url: q => `https://www.overdrive.com/search?q=${q}` },
  { name: "Google Books", kind: "borrow", note: "preview, buy, or find a library copy", url: q => `https://books.google.com/books?q=${q}` },
];

function retailerLinksMarkup(book) {
  const query = encodeURIComponent(`${book.title} ${book.author}`);
  const groups = [
    { label: "Buy", items: RETAILERS.filter(r => r.kind === "buy") },
    { label: "Borrow for free", items: RETAILERS.filter(r => r.kind === "borrow") },
  ];
  return groups.map(group => `
    <div class="find-it-group">
      <div class="find-it-group-label">${escapeHtml(group.label)}</div>
      <div class="find-it-row">
        ${group.items.map(r => `
          <a class="find-it-link" href="${r.url(query)}" target="_blank" rel="noopener noreferrer" title="${escapeHtml(r.note || r.name)}">
            ${escapeHtml(r.name)} ${EXTERNAL_ICON}
          </a>`).join("")}
      </div>
    </div>`).join("");
}

const params = new URLSearchParams(window.location.search);
const bookId = params.get("id");
const book = bookId ? bookById(bookId) : null;
const root = document.getElementById("book-root");

if (!book) {
  root.innerHTML = `
    <div class="empty-state">
      <h3>We couldn't find that book</h3>
      <p>It might have been a bad link. <a href="index.html">Head back to Discover</a>.</p>
    </div>`;
} else {
  document.title = `${book.title} — Tsundoku`;
  renderBook();
  renderSimilar();
}

/* Deterministic demo rating so the same book always shows the same
   number across a session — a real deployment would replace this with
   an actual aggregate from stored ratings. */
function demoRating(id) {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return { rating: 3.6 + (h % 14) / 10, count: 200 + (h % 9800) };
}

function renderBook() {
  const { rating, count } = demoRating(book.id);
  const entry = shelfEntry(book.id);
  const saved = !!entry;

  root.innerHTML = `
    <div class="detail-hero">
      <div class="detail-cover placeholder" id="detail-cover" style="background:${placeholderGradient(book.id)};display:flex;align-items:center;justify-content:center;color:#fff;font-family:Georgia,serif;font-weight:700;text-align:center;padding:18px;">${escapeHtml(book.title)}</div>
      <div class="detail-info">
        <h1 class="serif">${escapeHtml(book.title)}</h1>
        <div class="author">by ${escapeHtml(book.author)}</div>
        <div class="detail-tags">
          ${book.genres.map(g => `<span class="tag-pill">${escapeHtml(g)}</span>`).join("")}
          ${book.moods.map(m => `<span class="tag-pill">${escapeHtml(m)}</span>`).join("")}
        </div>
        ${starsMarkup(rating, count)}
        <p class="detail-blurb">${escapeHtml(book.description || book.blurb)} ${book.pages ? `— ${book.pages} pages.` : ""}</p>
        <div class="detail-actions">
          <select id="status-select" class="btn btn-secondary" style="padding:10px 14px;">
            <option value="" ${!saved ? "selected" : ""} disabled>Save to shelf…</option>
            <option value="want" ${entry?.status === "want" ? "selected" : ""}>Want to read</option>
            <option value="reading" ${entry?.status === "reading" ? "selected" : ""}>Currently reading</option>
            <option value="read" ${entry?.status === "read" ? "selected" : ""}>Read</option>
            <option value="dnf" ${entry?.status === "dnf" ? "selected" : ""}>Did not finish</option>
          </select>
          ${saved ? `<button class="btn btn-danger-quiet" id="remove-btn" type="button">Remove from shelf</button>` : ""}
        </div>

        ${entry?.status === "reading" ? `<div id="reading-timer-slot"></div>` : ""}

        <div class="rating-block">
          <span style="font-size:13px;color:var(--ink-soft);font-weight:600;">Rate it:</span>
          <div class="rating-input" id="rating-input" role="radiogroup" aria-label="Your rating">
            ${[1,2,3,4,5].map(n => `<button type="button" data-value="${n}" role="radio" aria-checked="false" aria-label="${n} star${n>1?"s":""}">★</button>`).join("")}
          </div>
        </div>

        <p class="social-proof-line" id="social-proof-line" hidden></p>

        <div class="find-it">
          <h2 class="find-it-title">Where to find it</h2>
          <p class="find-it-note">Buy it, or borrow it for free through your library — these open a search for "${escapeHtml(book.title)}" on each site, in a new tab.</p>
          <div class="find-it-links">${retailerLinksMarkup(book)}</div>
        </div>
      </div>
    </div>`;

  document.getElementById("status-select").addEventListener("change", (e) => {
    const status = e.target.value;
    if (!status) return;
    if (isOnShelf(book.id)) updateStatus(book.id, status);
    else saveToShelf(book.id, status);
    showToast("Shelf updated");
    renderBook(); // re-render to show the remove button / correct state
  });

  document.getElementById("remove-btn")?.addEventListener("click", () => {
    removeFromShelf(book.id);
    showToast("Removed from your shelf");
    renderBook();
  });

  const timerSlot = document.getElementById("reading-timer-slot");
  if (timerSlot) renderReadingTimer(timerSlot, book.id);

  wireRatingInput();
  maybeShowSocialProof(rating);
  loadRealCover();
}

function wireRatingInput() {
  const group = document.getElementById("rating-input");
  const buttons = [...group.querySelectorAll("button")];
  const key = `tsundoku:rating:${book.id}`;
  let stored = 0;
  try { stored = Number(localStorage.getItem(key)) || 0; } catch { /* ignore */ }
  paint(stored);

  function paint(val) {
    buttons.forEach(b => {
      const v = Number(b.dataset.value);
      b.classList.toggle("filled", v <= val);
      b.setAttribute("aria-checked", String(v === val));
    });
  }

  buttons.forEach(b => {
    b.addEventListener("mouseenter", () => paint(Number(b.dataset.value)));
    b.addEventListener("mouseleave", () => paint(stored));
    b.addEventListener("click", () => {
      stored = Number(b.dataset.value);
      paint(stored);
      try { localStorage.setItem(key, String(stored)); } catch { /* ignore */ }
      showToast(`Rated ${stored} star${stored > 1 ? "s" : ""}`);
    });
  });
}

function maybeShowSocialProof(rating) {
  if (rating < 4.3) return;
  const line = document.getElementById("social-proof-line");
  const relatedGenre = book.genres[0];
  const peers = CATALOG.filter(b => b.id !== book.id && b.genres.includes(relatedGenre)).length;
  line.hidden = false;
  line.textContent = `Readers who loved ${book.title} tend to love other ${relatedGenre} picks like the ones below.`;
}

function loadRealCover() {
  resolveCover(book.title, book.author).then(({ coverLarge, cover }) => {
    const src = coverLarge || cover;
    if (!src) return;
    const target = document.getElementById("detail-cover");
    const img = new Image();
    img.onload = () => {
      target.style.background = `url("${src}") center/cover`;
      target.textContent = "";
    };
    img.src = src;
  });
}

function renderSimilar() {
  const container = document.getElementById("rail-similar");
  const similar = CATALOG
    .filter(b => b.id !== book.id)
    .map(b => ({ b, overlap: b.genres.filter(g => book.genres.includes(g)).length + b.moods.filter(m => book.moods.includes(m)).length }))
    .filter(x => x.overlap > 0)
    .sort((a, b2) => b2.overlap - a.overlap)
    .slice(0, 10)
    .map(x => ({ ...x.b, reasonLabel: `Similar to ${book.title}` }));

  renderRail(container, similar, { title: "You might also like", reason: `Similar genre & mood to ${book.title}` });
}
