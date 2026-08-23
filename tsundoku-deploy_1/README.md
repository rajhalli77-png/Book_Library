# Tsundoku

**積ん読** — the pile of books you keep meaning to read. That's the whole app: browse real book recommendations, swipe to find your vibe, and stack up a reading pile you'll actually get back to — physical or electronic.

Built with the `book-library-web-expert` skill's playbook: cover-forward discovery, explained recommendations (never a bare star average), zero-friction saving, and a "hooked" mechanic built from *your own visible progress* rather than a gimmick.

## About this build

Built in about 10 days as part of an AI accelerator program, working conversationally with Claude (Anthropic) for the design decisions, the code, live provisioning of the Supabase and Netlify infrastructure, and automated Playwright testing that caught real bugs before they shipped. `PROJECT_OVERVIEW.md` has the fuller story of how that process actually worked, including the specific bugs it caught and a genuinely multi-stage production debugging saga around getting real book cover images to load reliably.

## What's in here

- **Vibe Match onboarding** — a swipeable cover deck instead of a signup form. ~12 swipes builds a taste profile client-side (genre/mood tag overlap, no account, no ML pipeline pretending to exist without real data) and the homepage personalizes around it instantly.
- **Discovery rails** — a personalized "picked for your vibe" rail, a hand-curated staff-picks rail, a philosophy & reflection rail (quiet, devotional classics — no controversy by design), and a quick-reads rail, each explained, not just ranked. Readers can also browse by mood tag or search by title/author.
- **Blind date with a book** — a mystery-pick mode: choose a mood (optional), get handed an unmarked book — tags and a full description, no title/author/cover — and decide whether to commit before the reveal.
- **Reading streak & timer** — a Pomodoro-style session timer on any book marked "Currently reading." Ending a session logs minutes and extends a visible daily streak — the app's actual habit-building mechanic, not just a discovery feature.
- **Reading Wrapped** — a Spotify-Wrapped-style shareable recap built entirely from your local shelf data (books finished, pages, minutes read, streak, a generated "reading personality") with a one-tap "copy to share" — no backend, no image-generation dependency.
- **Real cover art** — resolved live, called directly from each visitor's own browser to the [Google Books API](https://developers.google.com/books) (see "Cover art setup" below for why it's client-side and how the key is kept safe), with a server-side fallback and a graceful gradient placeholder if every lookup misses.
- **My Shelf** — local-first: saving works instantly with zero account, backed by `localStorage`. An *optional* free account (via Supabase, see below) syncs the same shelf across devices — never required to use the app.
- **Reading Concierge chat** — bring your own API key (Anthropic, OpenAI, Gemini, or any OpenAI-compatible endpoint). The key lives only in your browser's local storage and is relayed through one stateless Netlify Function straight to the provider you chose — nothing is ever billed to whoever hosts this site. The server-side system prompt hard-scopes every conversation to books and reading, and is written to resist being overridden by a visitor's own messages.
- **Book detail pages** — tags, an accessible star-rating input, a full paragraph description (not just a one-line blurb), a "you might also like" rail scored off shared genre/mood tags, and a "where to find it" section with pre-built search links to buy (Bookshop.org, Amazon, Barnes & Noble) or borrow for free (WorldCat, Libby/OverDrive, Google Books).
- **Design** — the "Sunset Lounge" visual theme. Book cover art is deliberately square-cornered, no rounding at all, while cards and panels (the shelf strip, chat setup, timer, Blind Date) keep soft, plain rounded corners.

## Why no build step

There's no React/Vite/npm toolchain here on purpose — the whole site is dependency-free static HTML/CSS/JS using native ES modules, which means:
- deploying is dragging this folder into Netlify (or one CLI command), no build to break;
- nothing ever goes out of date because a dependency did;
- the one dynamic bit that genuinely needs a backend — the chat proxy — is a single small Netlify Function.

## Run it locally

Any static file server works, since this is plain HTML/CSS/JS:

```bash
npx serve .
# or: python3 -m http.server 8888
```

The Reading Concierge chat needs the Netlify Function running too — use the Netlify CLI for a full local preview:

```bash
npm install -g netlify-cli   # one-time
netlify dev
```

## Deploy to Netlify (free tier)

**Option A — drag and drop:** zip this folder (or connect the git repo) and drop it in the Netlify dashboard under "Deploys." Functions in `netlify/functions/` are picked up automatically.

**Option B — CLI:**
```bash
netlify deploy --prod
```

Netlify's free plan covers static hosting, HTTPS, a custom domain, and function invocations within its monthly credit allowance — more than enough for a personal project like this. No credit card required to start.

## Optional: cloud sync across devices

By default there's no backend at all — the shelf lives in the browser. If you want a saved pile to follow you across devices:

1. Create a free [Supabase](https://supabase.com) project (no credit card required).
2. In the SQL Editor, run `supabase/schema.sql` — it creates the `shelf_items` table with Row Level Security locked to `auth.uid()`, so the public anon key can never read or write another user's data.
3. Put your project's URL and anon key into `js/config.js`.
4. Redeploy. A "Sync this pile across devices" card will appear on the Shelf page automatically (it stays hidden entirely if `config.js` is left blank).

**Two things worth knowing:**
- Supabase's free tier pauses a project after a week with no activity. That's exactly why sync is optional here rather than required — the app never depends on the backend being awake. Loading any page (no sign-in needed) wakes a paused project and resets the 7-day clock.
- Supabase's free built-in email service caps sign-in emails at **2 per hour, shared across every visitor to the whole project** (not per person) — confirmed against Supabase's own docs. If more than two people try "Email me a sign-in link" within the same hour, the rest get a clear "temporarily limited" message rather than a silent failure. The only way to lift this is a custom SMTP provider (e.g. a free Resend account) wired into Supabase's Auth settings; left as-is here since this is an optional feature the app never depends on.

## Cover art setup

Book covers are fetched from the Google Books API directly from the browser (`js/openlibrary.js`) — not through a backend — which needs a free Google API key:

1. In [Google Cloud Console](https://console.cloud.google.com), create or pick a project, then enable the **Books API** under APIs & Services.
2. Under Credentials, create an API key.
3. **Restrict it before shipping it anywhere:** under "Application restrictions," choose "Websites" (labelled "HTTP referrers" in some docs) and add your deployed domain, e.g. `https://your-site.netlify.app/*`. Under "API restrictions," limit it to just the Books API.
4. Put that key in `js/openlibrary.js` (the `GOOGLE_BOOKS_API_KEY` constant near the top). It's meant to be public in that file — the referrer restriction from step 3 is what actually protects it, the standard pattern for a client-side Google API key.
5. Optional but recommended: also add the same key as a `GOOGLE_BOOKS_API_KEY` environment variable on your Netlify site (Site configuration → Environment variables). It powers a second, server-side attempt in `netlify/functions/cover-lookup.mts` that only runs if the direct browser call fails outright — a fallback, not the primary path.

Skip all of this and covers just fall back to generated placeholder gradients — the app works fine either way, real photos are a nice-to-have layered on top.

## Security notes

- **BYOK keys never touch a database, a file, or a log line.** The `llm-chat` function forwards the request and discards everything; only the provider name and HTTP status are logged, never the key or the message content.
- **Row Level Security is mandatory, not optional**, on every Supabase table — the anon key is meant to be public, RLS is what actually protects user data.
- **All user-influenced text is escaped before it's ever inserted into the page** (chat messages, in particular) — see `escapeHtml` in `js/ui.js`, used everywhere text reaches `innerHTML`.
- **A Content-Security-Policy is set in `netlify.toml`**, scoped to exactly the hosts this app actually calls (`www.googleapis.com` for the direct-from-browser cover lookup, `esm.sh` for the optional Supabase client, `*.supabase.co` for optional sync) — LLM provider hosts are deliberately *not* in the browser's CSP because those calls happen server-side, inside the Function, not from the browser.
- **The Google Books API key shipped in `js/openlibrary.js` is intentionally public**, protected by an HTTP-referrer restriction set in Google Cloud Console rather than by secrecy — see "Cover art setup" above.

## Project structure

```
index.html          Homepage: Vibe Match onboarding + discovery rails + blind date
book.html            Book detail page (description, timer, buy/borrow links)
shelf.html           Personal shelf / reading list (+ link to Reading Wrapped)
wrapped.html          Reading Wrapped shareable recap
chat.html             Reading Concierge (BYOK chat)
css/style.css         Shared design system ("Sunset Lounge" theme)
js/catalog.js         Hand-curated seed catalog (genres, mood tags, descriptions)
js/openlibrary.js     Live cover-art resolution (direct-from-browser Google Books call) + caching
js/vibe.js            Vibe Match swipe scoring
js/blind-date.js      "Blind date with a book" mystery-pick mode
js/streak.js          Daily reading-streak tracking (local-only)
js/reading-timer.js   Pomodoro-style reading-session timer
js/wrapped.js         Reading Wrapped stats + share-text builder
js/shelf.js           Local-first shelf (+ optional cloud sync hook)
js/auth.js            Optional Supabase auth/sync (only active if configured)
js/config.js          Supabase URL/key — blank by default
js/ui.js              Shared render helpers (book cards, rails, toasts, escaping)
netlify/functions/llm-chat.mts  Stateless BYOK proxy, hard-scoped to books-only
netlify/functions/cover-lookup.mts  Server-side fallback cover lookup (Google Books, then Open Library)
supabase/schema.sql   Optional cloud-sync schema + RLS policies
netlify.toml          Headers/CSP + function config
```
