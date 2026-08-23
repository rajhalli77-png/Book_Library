import { isOnShelf, saveToShelf, removeFromShelf } from "./shelf.js";
import { resolveCover, placeholderGradient } from "./openlibrary.js";
import { initAuth, getCurrentUser, signOut, cloudSyncAvailable } from "./auth.js";

/**
 * Escapes text before it's ever concatenated into innerHTML. Anything
 * that ultimately came from a user (chat messages, a future review
 * field) MUST go through this — the one security rule that matters most
 * on a mostly-static site like this, since there's no server to sanitize
 * on the way in.
 */
export function escapeHtml(str) {
  const div = document.createElement("div");
  div.textContent = String(str ?? "");
  return div.innerHTML;
}

export function initials(title) {
  return title.split(" ").slice(0, 3).join(" ");
}

/* ---------- Shared header / footer ---------- */

export function renderHeader(activePage = "") {
  const el = document.getElementById("site-header");
  if (!el) return;
  el.innerHTML = `
    <div class="header-inner">
      <a class="logo" href="index.html">Tsundoku<span class="mark">.</span></a>
      <nav class="main-nav" aria-label="Primary">
        <a href="index.html" class="${activePage === "home" ? "active" : ""}">Discover</a>
        <a href="shelf.html" class="${activePage === "shelf" ? "active" : ""}">My Shelf</a>
        <a href="chat.html" class="${activePage === "chat" ? "active" : ""}">Reading Concierge</a>
      </nav>
      <span id="auth-status"></span>
      <div class="search-wrap">
        <svg class="search-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
        <input id="global-search" type="text" placeholder="Search title or author" aria-label="Search books">
      </div>
    </div>`;

  const searchInput = document.getElementById("global-search");
  searchInput?.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && searchInput.value.trim()) {
      window.location.href = `index.html?q=${encodeURIComponent(searchInput.value.trim())}#browse`;
    }
  });

  // Auth status, shown on EVERY page, not just Shelf — this used to only
  // exist there, which meant a visitor who signed in and landed anywhere
  // else (which is exactly what a magic-link redirect to the homepage
  // does) had no way to tell they were signed in, and — more seriously —
  // the Supabase client that actually reads the sign-in link's token was
  // never even created on those pages, so the session was never
  // established at all outside of Shelf. Calling initAuth() here, from
  // the header every page renders, fixes both problems at once.
  if (cloudSyncAvailable()) {
    initAuth();
    renderAuthChip();
    window.addEventListener("tsundoku:auth-changed", renderAuthChip);
  }
}

function renderAuthChip() {
  const el = document.getElementById("auth-status");
  if (!el) return;
  const user = getCurrentUser();
  if (!user) {
    el.innerHTML = "";
    return;
  }
  el.innerHTML = `<span class="auth-chip">Signed in as ${escapeHtml(user.email)} <button type="button" class="auth-signout" id="header-signout">Sign out</button></span>`;
  document.getElementById("header-signout")?.addEventListener("click", async () => {
    await signOut();
    showToast("Signed out");
  });
}

export function renderFooter() {
  const el = document.getElementById("site-footer");
  if (!el) return;
  el.innerHTML = `
    Tsundoku — built to get you back into books, physical or electronic. ·
    <a href="chat.html">Reading Concierge uses your own API key</a>, never ours.`;
}

/* ---------- Toast ---------- */

let toastTimer = null;
export function showToast(message) {
  let el = document.getElementById("toast");
  if (!el) {
    el = document.createElement("div");
    el.id = "toast";
    el.className = "toast";
    el.setAttribute("role", "status");
    el.setAttribute("aria-live", "polite");
    document.body.appendChild(el);
  }
  el.textContent = message;
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), 2200);
}

/* ---------- Star rating (accessible) ---------- */

export function starsMarkup(rating, count) {
  const full = Math.round(rating);
  const stars = "★★★★★☆☆☆☆☆".slice(5 - full, 10 - full);
  const label = count ? `${rating.toFixed(1)} out of 5, ${count.toLocaleString()} ratings` : `${rating.toFixed(1)} out of 5`;
  return `<span class="book-rating"><span class="stars" aria-hidden="true">${stars}</span><span aria-label="${escapeHtml(label)}">${rating.toFixed(1)}</span></span>`;
}

/* ---------- Book card (rail + grid) ---------- */

/**
 * @param {object} book - catalog entry, optionally with `reasonLabel` and/or a demo `rating`/`ratingCount`.
 * @param {{showSave?: boolean}} opts
 */
export function createBookCard(book, opts = {}) {
  const { showSave = true } = opts;
  const a = document.createElement("a");
  a.className = "book-card";
  a.href = `book.html?id=${encodeURIComponent(book.id)}`;

  const saved = isOnShelf(book.id);
  const rating = book.rating ?? (3.6 + (hashCode(book.id) % 14) / 10);
  const ratingCount = book.ratingCount ?? (200 + (hashCode(book.id) % 9800));

  a.innerHTML = `
    <div class="book-cover placeholder" style="background:${placeholderGradient(book.id)}" data-cover-target>
      ${escapeHtml(book.title)}
      ${showSave ? `<button class="save-btn ${saved ? "saved" : ""}" type="button" aria-pressed="${saved}" aria-label="${saved ? "Remove from shelf" : "Save to shelf"}" data-save-btn>${saved ? "✓" : "+"}</button>` : ""}
    </div>
    <div class="book-meta-title">${escapeHtml(book.title)}</div>
    <div class="book-meta-author">${escapeHtml(book.author)}</div>
    ${starsMarkup(rating, ratingCount)}
    ${book.reasonLabel ? `<span class="reason-badge">${escapeHtml(book.reasonLabel)}</span>` : ""}
  `;

  // Resolve the real cover asynchronously; the placeholder stays until/unless it loads.
  resolveCover(book.title, book.author).then(({ cover }) => {
    if (!cover) return;
    const target = a.querySelector("[data-cover-target]");
    if (!target) return;
    const img = new Image();
    img.onload = () => {
      target.style.background = "none";
      target.classList.remove("placeholder");
      target.textContent = "";
      target.style.backgroundImage = `url("${cover}")`;
      target.style.backgroundSize = "cover";
      target.style.backgroundPosition = "center";
      const btn = target.querySelector("[data-save-btn]");
      if (btn) target.appendChild(btn); // keep the save button after clearing textContent
      img.remove();
    };
    img.src = cover;
    target.setAttribute("role", "img");
    target.setAttribute("aria-label", `${book.title} by ${book.author}`);
  });

  const saveBtn = a.querySelector("[data-save-btn]");
  saveBtn?.addEventListener("click", (e) => {
    e.preventDefault();
    e.stopPropagation();
    toggleSave(book.id, saveBtn);
  });

  return a;
}

function toggleSave(bookId, btn) {
  if (isOnShelf(bookId)) {
    removeFromShelf(bookId);
    btn.classList.remove("saved");
    btn.textContent = "+";
    btn.setAttribute("aria-pressed", "false");
    btn.setAttribute("aria-label", "Save to shelf");
    showToast("Removed from your shelf");
  } else {
    saveToShelf(bookId, "want");
    btn.classList.add("saved");
    btn.textContent = "✓";
    btn.setAttribute("aria-pressed", "true");
    btn.setAttribute("aria-label", "Remove from shelf");
    showToast("Saved to your Tsundoku pile");
  }
}

function hashCode(str) {
  let h = 0;
  for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) >>> 0;
  return h;
}

/* ---------- Rail renderer ---------- */

export function renderRail(container, books, { title, reason, emptyText } = {}) {
  container.innerHTML = "";
  if (title) {
    const head = document.createElement("div");
    head.className = "section-head";
    head.innerHTML = `<div><h2 class="section-title">${escapeHtml(title)}</h2>${reason ? `<p class="section-reason">${escapeHtml(reason)}</p>` : ""}</div>`;
    container.appendChild(head);
  }
  if (!books.length) {
    const empty = document.createElement("p");
    empty.className = "section-reason";
    empty.textContent = emptyText || "Nothing here yet.";
    container.appendChild(empty);
    return;
  }
  const viewport = document.createElement("div");
  viewport.className = "rail-viewport";

  const rail = document.createElement("div");
  rail.className = "rail";
  rail.tabIndex = 0;
  rail.setAttribute("aria-label", title ? `${title}, scrollable` : "Books, scrollable");
  books.forEach(b => rail.appendChild(createBookCard(b)));

  const fade = document.createElement("div");
  fade.className = "rail-fade";
  fade.setAttribute("aria-hidden", "true");

  viewport.appendChild(rail);
  viewport.appendChild(fade);
  container.appendChild(viewport);

  // The fade is the "there's more — scroll right" cue. Only show it when
  // there's actually unscrolled content past the edge, and hide it once
  // the rail is scrolled to (or near) its end, so it never implies more
  // exists when it doesn't.
  function updateFade() {
    const hasOverflow = rail.scrollWidth > rail.clientWidth + 4;
    const atEnd = rail.scrollLeft + rail.clientWidth >= rail.scrollWidth - 4;
    fade.classList.toggle("visible", hasOverflow && !atEnd);
  }
  rail.addEventListener("scroll", updateFade, { passive: true });
  window.addEventListener("resize", updateFade);
  // Cover images resolve async and can change scrollWidth after first paint.
  requestAnimationFrame(updateFade);
  setTimeout(updateFade, 400);
}
