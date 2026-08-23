/**
 * Reading Wrapped — a shareable, Spotify-Wrapped-style recap built
 * entirely from the visitor's own local shelf data. No server, no
 * account required (it works the moment someone has marked a few books
 * "read" or logged a reading-timer session) — it's meant to be the
 * payoff screen that makes visible progress feel worth showing off.
 */
import { CATALOG, bookById } from "./catalog.js";
import { renderHeader, renderFooter, escapeHtml, showToast } from "./ui.js";
import { getShelf } from "./shelf.js";
import { getStreak } from "./streak.js";

renderHeader("shelf");
renderFooter();

const root = document.getElementById("wrapped-root");

function tally(entries, field) {
  const counts = {};
  entries.forEach(book => {
    (book[field] || []).forEach(v => { counts[v] = (counts[v] || 0) + 1; });
  });
  const sorted = Object.entries(counts).sort((a, b) => b[1] - a[1]);
  return sorted[0]?.[0] || null;
}

const PERSONALITY_TEMPLATES = {
  cozy: "Comfort Reader",
  dark: "Shadow Seeker",
  hopeful: "Hopeful Wanderer",
  heartbreaking: "Feels Chaser",
  funny: "Joy Reader",
  "thought-provoking": "Deep Thinker",
  twisty: "Plot Detective",
  epic: "Epic Explorer",
  quiet: "Quiet Contemplator",
  "fast-paced": "Speed Reader",
  "slow-burn": "Patient Wanderer",
  spicy: "Bold Romantic",
};

function render() {
  const shelf = getShelf();
  const entries = Object.entries(shelf);
  const readBooks = entries.filter(([, e]) => e.status === "read").map(([id]) => bookById(id)).filter(Boolean);
  const totalMinutes = entries.reduce((sum, [, e]) => sum + (e.minutesRead || 0), 0);
  const streak = getStreak();

  if (!readBooks.length && !totalMinutes) {
    root.innerHTML = `
      <div class="empty-state">
        <h3>Nothing to wrap up yet</h3>
        <p>Mark a few books "Read" on your shelf, or log a reading session, and this page turns into your own recap.</p>
        <p style="margin-top:14px;"><a class="btn btn-primary" href="index.html">Find something to read</a></p>
      </div>`;
    return;
  }

  const totalPages = readBooks.reduce((sum, b) => sum + (b.pages || 0), 0);
  const topGenre = tally(readBooks, "genres");
  const topMood = tally(readBooks, "moods");
  const longest = readBooks.reduce((max, b) => (!max || (b.pages || 0) > (max.pages || 0) ? b : max), null);
  const personality = topMood && PERSONALITY_TEMPLATES[topMood]
    ? `The ${topGenre ? capitalize(topGenre) + " " : ""}${PERSONALITY_TEMPLATES[topMood]}`
    : "The Curious Reader";

  const stats = [
    { label: "Books finished", value: readBooks.length },
    { label: "Pages read", value: totalPages.toLocaleString() },
    { label: "Minutes logged", value: totalMinutes.toLocaleString() },
    { label: "Reading streak", value: streak.current ? `${streak.current} days` : "—" },
  ];

  root.innerHTML = `
    <div class="wrapped-poster">
      <div class="wrapped-kicker">Your Tsundoku Wrapped</div>
      <h1 class="wrapped-personality serif">${escapeHtml(personality)}</h1>
      ${topGenre || topMood ? `<p class="wrapped-sub">Mostly ${topGenre ? escapeHtml(topGenre) : "everything"}${topMood ? `, leaning ${escapeHtml(topMood)}` : ""}</p>` : ""}

      <div class="wrapped-stats">
        ${stats.map(s => `
          <div class="wrapped-stat">
            <div class="wrapped-stat-value">${s.value}</div>
            <div class="wrapped-stat-label">${escapeHtml(s.label)}</div>
          </div>`).join("")}
      </div>

      ${longest ? `
        <div class="wrapped-longest">
          <div class="wrapped-longest-label">Longest read</div>
          <div class="wrapped-longest-title">${escapeHtml(longest.title)} <span class="wrapped-longest-pages">— ${longest.pages} pages</span></div>
        </div>` : ""}
    </div>

    <div class="wrapped-actions">
      <button type="button" class="btn btn-primary" id="copy-wrapped">Copy to share</button>
      <a class="btn btn-secondary" href="shelf.html">Back to My Shelf</a>
    </div>`;

  document.getElementById("copy-wrapped").addEventListener("click", async () => {
    const text = buildShareText({ personality, stats, longest });
    try {
      await navigator.clipboard.writeText(text);
      showToast("Copied — paste it anywhere");
    } catch {
      showToast("Couldn't copy automatically — select the text manually");
    }
  });
}

function buildShareText({ personality, stats, longest }) {
  const lines = [
    `My Tsundoku Wrapped 📚`,
    personality,
    "",
    ...stats.map(s => `${s.label}: ${s.value}`),
  ];
  if (longest) lines.push(`Longest read: ${longest.title} (${longest.pages} pages)`);
  return lines.join("\n");
}

function capitalize(str) {
  return str.charAt(0).toUpperCase() + str.slice(1);
}

// Called last, after every helper/const above it is defined — `render()`
// uses PERSONALITY_TEMPLATES, a const, and const bindings (unlike function
// declarations) aren't usable until their own line has actually run.
render();
