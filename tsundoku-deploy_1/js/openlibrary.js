/**
 * Resolves real cover art for a book by title + author.
 *
 * THE SHORT VERSION: this calls Google Books directly from the browser now,
 * not through our own Netlify Function. That's a deliberate architecture
 * change after a lot of production debugging — worth reading if you're
 * touching this file.
 *
 * Earlier attempts, in order:
 *  1. Browser calling Open Library's search.json directly — failed, Open
 *     Library doesn't reliably send the CORS header a browser needs.
 *  2. A Netlify Function calling Open Library server-to-server — also
 *     failed, but for a different reason: Open Library sends a fast,
 *     deliberate 403 specifically to Netlify's server IP range.
 *  3. That same function calling Google Books server-to-server instead
 *     (keyless, then with an API key once the keyless quota turned out to
 *     be shared globally and hit a 429) — STILL failed. With a verified,
 *     working key attached, Netlify's servers got a 503 from Google every
 *     time, while the exact same request from an ordinary browser (or even
 *     a plain curl from a residential/office connection) succeeded cleanly.
 *     That's a strong signal Google is specifically deprioritizing/blocking
 *     Netlify's shared server IP range, the same pattern as Open Library,
 *     just a different status code.
 *
 * The fix: stop routing through a server IP that both providers seem to
 * treat with suspicion, and call Google Books straight from each visitor's
 * own browser instead — exactly the request shape that has worked reliably
 * in every single manual test throughout this whole debugging process. The
 * API key below is intentionally public (it's shipped in this file, visible
 * to anyone who opens dev tools) — that's safe *because* it's restricted in
 * Google Cloud Console to only accept requests whose HTTP referrer is this
 * site's own domain, the standard pattern for a client-side Google API key.
 *
 * The old server-side proxy (netlify/functions/cover-lookup.mts) is kept as
 * a fallback for the rare case the direct browser call fails outright (e.g.
 * a network hiccup) — it's no longer expected to be the thing that makes
 * covers work, just a second chance rather than an immediate placeholder.
 *
 * Results are cached in sessionStorage so we don't re-hit the network every
 * time a rail re-renders, and every call is wrapped so a slow or failed
 * lookup never breaks the page — the caller always gets back an object,
 * just possibly with cover: null, and the UI falls back to a generated
 * placeholder cover in that case.
 */

// Public by design — restricted via HTTP referrer in Google Cloud Console to
// only work from this site's own domain. See the comment above.
const GOOGLE_BOOKS_API_KEY = "AIzaSyCvTVOK1DjeHV7UPQeK6wqYdU2_kyp_a7o";

const CACHE_PREFIX = "tsundoku:ol:";
const TIMEOUT_MS = 4000;

function cacheGet(key) {
  try {
    const raw = sessionStorage.getItem(CACHE_PREFIX + key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null; // sessionStorage can throw in some contexts (private mode, etc.)
  }
}

function cacheSet(key, value) {
  try {
    sessionStorage.setItem(CACHE_PREFIX + key, JSON.stringify(value));
  } catch {
    /* ignore — caching is an optimization, not a requirement */
  }
}

function withTimeout(promise, ms) {
  return Promise.race([
    promise,
    new Promise((_, reject) => setTimeout(() => reject(new Error("timeout")), ms)),
  ]);
}

const FALLBACK = { cover: null, olKey: null, coverLarge: null };

// Google returns http:// image URLs by default; force https to avoid
// mixed-content issues on our https page.
const toHttps = (u) => u.replace(/^http:\/\//, "https://");

/** Calls Google Books directly from the browser — see file header for why. */
async function fetchFromGoogleBooksDirect(title, author) {
  const q = encodeURIComponent(`intitle:${title} inauthor:${author}`);
  const url = `https://www.googleapis.com/books/v1/volumes?q=${q}&maxResults=1&key=${encodeURIComponent(GOOGLE_BOOKS_API_KEY)}`;
  const res = await withTimeout(fetch(url), TIMEOUT_MS);
  if (!res.ok) return FALLBACK;
  const data = await res.json();
  const links = data?.items?.[0]?.volumeInfo?.imageLinks;
  const olKey = data?.items?.[0]?.id ? `google:${data.items[0].id}` : null;
  if (!links?.thumbnail) return FALLBACK;
  return {
    cover: toHttps(links.thumbnail),
    coverLarge: toHttps(links.large || links.medium || links.small || links.thumbnail),
    olKey,
  };
}

/** Same-origin server proxy — kept as a fallback, see file header. */
async function fetchFromServerProxy(title, author) {
  const url = `/.netlify/functions/cover-lookup?title=${encodeURIComponent(title)}&author=${encodeURIComponent(author)}`;
  const res = await withTimeout(fetch(url), TIMEOUT_MS);
  if (!res.ok) return FALLBACK;
  return res.json();
}

/**
 * @param {string} title
 * @param {string} author
 * @returns {Promise<{cover: string|null, olKey: string|null, coverLarge: string|null}>}
 */
export async function resolveCover(title, author) {
  const cacheKey = `${title}::${author}`.toLowerCase();
  const cached = cacheGet(cacheKey);
  if (cached) return cached;

  let result = FALLBACK;
  try {
    result = await fetchFromGoogleBooksDirect(title, author);
  } catch {
    // Network hiccup or timeout — fall through to the server-side fallback below.
  }

  if (!result.cover) {
    try {
      result = await fetchFromServerProxy(title, author);
    } catch {
      result = FALLBACK;
    }
  }

  cacheSet(cacheKey, result);
  return result;
}

/** A small palette so generated placeholder covers rotate rather than repeat. */
const PLACEHOLDER_PALETTES = [
  ["#3f5e4a", "#2b4335"],
  ["#c8842f", "#9c5f1c"],
  ["#5b4b8a", "#3a2e63"],
  ["#8a5a3b", "#5c3a24"],
  ["#3f7e8a", "#265763"],
  ["#a3455c", "#722c3b"],
];

export function placeholderGradient(seedString) {
  let hash = 0;
  for (let i = 0; i < seedString.length; i++) hash = (hash * 31 + seedString.charCodeAt(i)) >>> 0;
  const [c1, c2] = PLACEHOLDER_PALETTES[hash % PLACEHOLDER_PALETTES.length];
  return `linear-gradient(135deg, ${c1}, ${c2})`;
}
