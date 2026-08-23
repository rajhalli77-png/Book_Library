import type { Config } from "@netlify/functions";

/**
 * Server-side cover-art lookup, with a real story behind why it's built
 * this way — worth reading if you're touching this file.
 *
 * Attempt 1 (browser calling Open Library's search.json directly) failed
 * in production: Open Library doesn't reliably send the CORS header a
 * browser needs to accept a cross-origin fetch() response.
 *
 * Attempt 2 (this function calling Open Library server-to-server, to
 * sidestep CORS entirely) ALSO failed in production — but for a different,
 * confirmed reason: Open Library's search.json returned a fast, consistent
 * HTTP 403 to every request from Netlify's servers specifically (verified
 * via this function's own debug mode: two attempts, both status=403 in
 * ~250ms — a deliberate block, not a timeout or transient overload). Cloud/
 * datacenter IP ranges (which is what a Netlify Function calls from) are a
 * common target for that kind of blocking even when real end-user browsers
 * are allowed through, or blocked by CORS in a way this function can't see.
 *
 * Attempt 3 (this one): Google Books' public search API instead, as the
 * primary source, still called from this same server-side function. It's
 * keyless for basic search, has historically been reliable for server-side
 * callers, and gives back a usable cover thumbnail. Open Library is kept as
 * a second-choice fallback (its cover *images* were never the problem,
 * only its search endpoint) in case a specific title/author pair has better
 * luck there than on Google Books.
 *
 * GET /.netlify/functions/cover-lookup?title=...&author=...
 * -> { cover: string|null, coverLarge: string|null, olKey: string|null }
 *
 * GET .../cover-lookup?title=...&author=...&debug=1
 * -> same, plus `_debug.attempts`, one entry per provider actually tried,
 * so a real failure can be diagnosed by visiting a URL in a browser rather
 * than digging through the Netlify dashboard's function-log UI.
 *
 * Always returns 200 with a (possibly all-null) result rather than an
 * error status, so the client's existing graceful-placeholder fallback
 * keeps working unchanged regardless of why a lookup came up empty.
 */

// Netlify Functions v2 inject a global `Netlify` object at runtime (see
// Netlify.env.get() usage below) — this is a type-only declaration so a
// local typecheck (with no @netlify/functions package installed) knows
// the shape. It produces no JS output and has zero effect on the real
// runtime object Netlify's platform provides.
declare const Netlify: { env: { get(key: string): string | undefined } };

const TIMEOUT_MS = 5000;
const EMPTY = { cover: null, coverLarge: null, olKey: null };

function json(data: unknown, { noCache = false }: { noCache?: boolean } = {}) {
  return new Response(JSON.stringify(data), {
    status: 200,
    headers: {
      "content-type": "application/json",
      // Cover lookups are keyed only by title+author and never change per
      // visitor, so a short shared cache trims repeat calls across visits —
      // EXCEPT for ?debug=1 requests, which must always run for real or
      // debugging becomes impossible to trust (a cached response looks
      // identical to a fresh one, down to the timing, which is exactly
      // what happened testing this function the first time).
      "cache-control": noCache ? "no-store" : "public, max-age=86400",
    },
  });
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return Promise.race([
    promise,
    new Promise<T>((_, reject) => setTimeout(() => reject(new Error(`timeout after ${ms}ms`)), ms)),
  ]);
}

type Attempt = { provider: string; ok: boolean; status: number | null; elapsedMs: number; error: string | null; keyPresent?: boolean; keyLength?: number };

/**
 * Google Books: works keyless, but a keyless request shares one anonymous
 * quota bucket with every other uncredentialed caller worldwide, which is
 * why this hit a 429 in production even on the very first live attempt.
 * GOOGLE_BOOKS_API_KEY (optional, set via Netlify env vars) moves a request
 * onto its own dedicated per-key quota instead — set it and this stops
 * competing with the entire internet for the same free allowance.
 */
async function tryGoogleBooks(title: string, author: string): Promise<{ attempt: Attempt; cover: string | null; coverLarge: string | null; olKey: string | null }> {
  const startedAt = Date.now();
  const apiKey = Netlify.env.get("GOOGLE_BOOKS_API_KEY");
  // Diagnostic only — never expose the key itself, just whether the function
  // can see it at all and roughly how long it is (a real key is ~39 chars;
  // 0 or an unexpected length points at an env-var wiring problem, not a
  // Google-side rejection).
  const keyPresent = Boolean(apiKey);
  const keyLength = apiKey ? apiKey.length : 0;
  const keyParam = apiKey ? `&key=${encodeURIComponent(apiKey)}` : "";
  const url = `https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(`intitle:${title} inauthor:${author}`)}&maxResults=1${keyParam}`;
  try {
    const res = await withTimeout(fetch(url), TIMEOUT_MS);
    const elapsedMs = Date.now() - startedAt;
    if (!res.ok) {
      return { attempt: { provider: "google-books", ok: false, status: res.status, elapsedMs, error: null, keyPresent, keyLength }, cover: null, coverLarge: null, olKey: null };
    }
    const data = await res.json();
    const links = data?.items?.[0]?.volumeInfo?.imageLinks;
    const olKey = data?.items?.[0]?.id ? `google:${data.items[0].id}` : null;
    if (!links?.thumbnail) {
      return { attempt: { provider: "google-books", ok: true, status: res.status, elapsedMs, error: null, keyPresent, keyLength }, cover: null, coverLarge: null, olKey: null };
    }
    // Google returns http:// by default; force https to avoid mixed-content issues.
    const toHttps = (u: string) => u.replace(/^http:\/\//, "https://");
    return {
      attempt: { provider: "google-books", ok: true, status: res.status, elapsedMs, error: null, keyPresent, keyLength },
      cover: toHttps(links.thumbnail),
      coverLarge: toHttps(links.large || links.medium || links.small || links.thumbnail),
      olKey,
    };
  } catch (err) {
    return {
      attempt: { provider: "google-books", ok: false, status: null, elapsedMs: Date.now() - startedAt, error: err instanceof Error ? err.message : "unknown error", keyPresent, keyLength },
      cover: null,
      coverLarge: null,
      olKey: null,
    };
  }
}

/** Open Library fallback — kept in case a given title does better here than on Google Books. */
async function tryOpenLibrary(title: string, author: string): Promise<{ attempt: Attempt; cover: string | null; coverLarge: string | null; olKey: string | null }> {
  const startedAt = Date.now();
  const url = `https://openlibrary.org/search.json?title=${encodeURIComponent(title)}&author=${encodeURIComponent(author)}&limit=1&fields=key,cover_i`;
  try {
    const res = await withTimeout(
      fetch(url, { headers: { "user-agent": "tsundoku-reads (hackathon project; contact via GitHub)" } }),
      TIMEOUT_MS,
    );
    const elapsedMs = Date.now() - startedAt;
    if (!res.ok) {
      return { attempt: { provider: "open-library", ok: false, status: res.status, elapsedMs, error: null }, cover: null, coverLarge: null, olKey: null };
    }
    const data = await res.json();
    const doc = data?.docs?.[0];
    if (!doc?.cover_i) {
      return { attempt: { provider: "open-library", ok: true, status: res.status, elapsedMs, error: null }, cover: null, coverLarge: null, olKey: null };
    }
    return {
      attempt: { provider: "open-library", ok: true, status: res.status, elapsedMs, error: null },
      cover: `https://covers.openlibrary.org/b/id/${doc.cover_i}-M.jpg`,
      coverLarge: `https://covers.openlibrary.org/b/id/${doc.cover_i}-L.jpg`,
      olKey: doc.key || null,
    };
  } catch (err) {
    return {
      attempt: { provider: "open-library", ok: false, status: null, elapsedMs: Date.now() - startedAt, error: err instanceof Error ? err.message : "unknown error" },
      cover: null,
      coverLarge: null,
      olKey: null,
    };
  }
}

export default async (req: Request) => {
  const { searchParams } = new URL(req.url);
  const title = searchParams.get("title");
  const author = searchParams.get("author");
  const debug = searchParams.get("debug") === "1";

  if (!title || !author) {
    return json(debug ? { ...EMPTY, _debug: { reason: "missing title or author query param" } } : EMPTY, { noCache: debug });
  }

  const attempts: Attempt[] = [];

  const google = await tryGoogleBooks(title, author);
  attempts.push(google.attempt);

  let winner = google;
  if (!google.cover) {
    const openLibrary = await tryOpenLibrary(title, author);
    attempts.push(openLibrary.attempt);
    if (openLibrary.cover) winner = openLibrary;
  }

  console.log(
    `[cover-lookup] title="${title}" ` + attempts.map((a) => `${a.provider}:${a.ok ? "ok" : "fail"}(status=${a.status ?? "n/a"},${a.elapsedMs}ms${a.error ? `,error=${a.error}` : ""})`).join(" "),
  );

  const debugInfo = debug ? { _debug: { attempts } } : {};

  if (!winner.cover) {
    return json({ ...EMPTY, ...debugInfo }, { noCache: debug });
  }

  return json({ cover: winner.cover, coverLarge: winner.coverLarge, olKey: winner.olKey, ...debugInfo }, { noCache: debug });
};

export const config: Config = {
  path: "/.netlify/functions/cover-lookup",
};
