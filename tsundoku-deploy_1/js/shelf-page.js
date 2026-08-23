import { bookById } from "./catalog.js";
import { renderHeader, renderFooter, createBookCard, escapeHtml, showToast } from "./ui.js";
import { getShelf } from "./shelf.js";
import { signInWithEmail, signOut, cloudSyncAvailable, getCurrentUser } from "./auth.js";

renderHeader("shelf"); // also establishes/detects the auth session — see js/ui.js
renderFooter();
renderSyncCard();
window.addEventListener("tsundoku:auth-changed", renderSyncCard);

function renderSyncCard() {
  const el = document.getElementById("sync-card");
  if (!cloudSyncAvailable()) return; // no config = no dead UI
  const user = getCurrentUser();

  if (user) {
    // Signed in — this is the state that was previously invisible: before
    // this, a successful sign-in only showed a toast for ~2 seconds and
    // then left the sign-in form sitting there as if nothing had happened.
    el.innerHTML = `
      <div class="strip-card" style="margin-bottom:24px;">
        <div class="strip-body">
          <div class="strip-label">Synced</div>
          <div class="strip-title" style="margin-bottom:6px;">Signed in as ${escapeHtml(user.email)}</div>
          <p class="section-reason" style="margin:0 0 10px;">This pile is syncing across your devices.</p>
          <button class="btn btn-secondary" type="button" id="sync-signout" style="padding:9px 14px;">Sign out</button>
        </div>
      </div>`;
    document.getElementById("sync-signout").addEventListener("click", async () => {
      await signOut();
      showToast("Signed out");
    });
    return;
  }

  el.innerHTML = `
    <div class="strip-card" style="margin-bottom:24px;">
      <div class="strip-body">
        <div class="strip-label">Optional</div>
        <div class="strip-title" style="margin-bottom:6px;">Sync this pile across devices</div>
        <form id="sync-form" style="display:flex;gap:8px;flex-wrap:wrap;">
          <input type="email" id="sync-email" placeholder="you@email.com" required style="padding:9px 12px;border-radius:8px;border:1px solid var(--line);flex:1;min-width:180px;">
          <button class="btn btn-secondary" type="submit" style="padding:9px 14px;">Email me a sign-in link</button>
        </form>
      </div>
    </div>`;
  document.getElementById("sync-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const email = document.getElementById("sync-email").value.trim();
    const { error } = await signInWithEmail(email);
    if (!error) {
      showToast("Check your inbox for a sign-in link");
    } else if (/rate limit/i.test(error)) {
      // Supabase's free built-in email service caps at 2 emails/hour,
      // shared across every visitor to this whole project — not
      // per-person. Worth saying plainly rather than a generic "try
      // again" that reads like the visitor did something wrong.
      showToast("Sign-in emails are temporarily limited — try again in a bit, or ask whoever's demoing this to try later.");
    } else {
      // Surface the real reason rather than a generic message that
      // hides what actually went wrong.
      showToast(`Couldn't send the link: ${error}`);
    }
  });
}

const STATUS_LABELS = {
  all: "All",
  want: "Want to read",
  reading: "Currently reading",
  read: "Read",
  dnf: "Did not finish",
};

let activeFilter = "all";

function renderFilters() {
  const row = document.getElementById("status-filter");
  row.innerHTML = "";
  Object.entries(STATUS_LABELS).forEach(([key, label]) => {
    const chip = document.createElement("button");
    chip.type = "button";
    chip.className = `chip ${activeFilter === key ? "active" : ""}`;
    chip.textContent = label;
    chip.addEventListener("click", () => { activeFilter = key; renderFilters(); renderShelf(); });
    row.appendChild(chip);
  });
}

function renderShelf() {
  const shelf = getShelf();
  const entries = Object.entries(shelf)
    .map(([id, entry]) => ({ book: bookById(id), entry }))
    .filter(x => x.book)
    .filter(x => activeFilter === "all" || x.entry.status === activeFilter)
    .sort((a, b) => (b.entry.updatedAt || 0) - (a.entry.updatedAt || 0));

  const content = document.getElementById("shelf-content");

  if (!Object.keys(shelf).length) {
    content.innerHTML = `
      <div class="empty-state">
        <h3>Your pile is empty — for now</h3>
        <p>Go find something worth stacking up. <a href="index.html">Back to Discover</a></p>
      </div>`;
    return;
  }

  if (!entries.length) {
    content.innerHTML = `<p class="section-reason">Nothing in this category yet.</p>`;
    return;
  }

  const grid = document.createElement("div");
  grid.className = "book-grid";
  entries.forEach(({ book }) => grid.appendChild(createBookCard(book)));

  content.innerHTML = "";
  content.appendChild(grid);
}

window.addEventListener("tsundoku:shelf-changed", renderShelf);

renderFilters();
renderShelf();
