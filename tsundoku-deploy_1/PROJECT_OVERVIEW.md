# Tsundoku — Project Overview

**積ん読 (tsundoku)**, noun: the pile of books you buy or save with every intention of reading, that keeps quietly growing. That word is the whole premise of this app — help people build a reading pile they'll actually get back to, instead of letting the *idea* of reading more books stay a New Year's resolution.

This document explains what was built, why it was built that way, and what's happening behind the scenes — written so it's useful whether you're evaluating the idea, the design, or the code.

---

## 1. The problem and the pitch

The brief was simple: *an app where users can browse book recommendations and save books to a personal reading list.* Taken literally, that's a CRUD app — a list, some rows, a save button. The interesting part isn't the brief, it's the gap between "technically satisfies the requirement" and "something people would actually open a second time."

Two beliefs shaped every decision here:

- **Books are a visual, browsing-driven medium.** Nobody discovers a book they love by scanning a table of titles — they scan covers, the way you'd browse a shelf. So the whole app is built cover-forward: swipeable decks, horizontal rails, grid layouts — never a plain list.
- **A recommendation without a reason is just a sorted list.** Every suggestion in the app says *why* — "because you liked X," "hand-picked by staff, not algorithmic," "under 220 pages." That one habit is the difference between a feature that feels smart and one that feels like a shuffle button.

## 2. What it actually does

**Vibe Match onboarding.** Instead of a signup form, first-time visitors swipe through a deck of real book covers — right if it appeals, left if it doesn't. About 15 seconds, no account required. That handful of swipes silently builds a taste profile (which genres and moods scored well) that immediately reshapes the homepage around it.

**Discovery rails.** Four kinds of recommendation sit side by side on the homepage, deliberately not conflated: an algorithmic "picked for your vibe" rail built from the swipe data, a hand-curated "staff picks" rail that's explicitly *not* algorithmic, a "philosophy & reflection" rail of classical wisdom and devotional writing across traditions (Stoic, Buddhist, Hindu, Christian, Taoist, Confucian) chosen specifically to be contemplative rather than argumentative, and a situational "quick reads under 220 pages" rail. Readers can also browse by mood tag (cozy, dark, slow-burn, spicy, etc.) or search by title/author.

**Book detail pages.** Tags, an accessible star-rating control, a full paragraph description (not just a one-line blurb), a "you might also like" rail scored on shared genre/mood overlap, and a "where to find it" section with pre-built search links to buy (Bookshop.org, Amazon, Barnes & Noble) or borrow for free (WorldCat, Libby/OverDrive, Google Books) — all real, well-known platforms, opened in a new tab rather than embedded or scraped.

**My Shelf.** One tap saves a book — no account, no confirmation dialog, nothing standing between "I want this" and it being saved. That's deliberate: friction is the single biggest killer of a "save for later" feature. An *optional* free account lets the same shelf follow you across devices, but nothing about using the app requires it.

**Reading Concierge.** A chat feature for talking through what you're in the mood for. It's "bring your own key" — you paste in your own Anthropic, OpenAI, or Gemini API key (or any OpenAI-compatible endpoint), it's stored only in your own browser, and every call is billed to *your* key, never to whoever hosts the site. The server-side system prompt hard-scopes every conversation to books and reading — off-topic requests are declined and redirected rather than answered, and the scope instruction is designed to resist being overridden by a visitor's own messages. More on why this matters in the security section below.

**Blind date with a book.** A playful mystery-pick mode modeled on the real indie-bookstore promotion of the same name: pick a mood (optional), get handed a "wrapped" book — tags, page count, and a full description, but no title, author, or cover — and decide whether to commit before the reveal. A deliberately non-algorithmic complement to the "picked for your vibe" rail.

**Reading streak & timer.** A small Pomodoro-style timer appears on a book's detail page whenever it's marked "Currently reading." Ending a session logs minutes against that book and extends a visible daily streak (shown as a badge on the homepage) — this is the app's actual habit-building mechanic, not just a discovery feature; the mission was getting people back into the *habit* of reading, not only helping them find a book.

**Reading Wrapped.** A Spotify-Wrapped-style shareable recap, reachable from My Shelf, built entirely from a visitor's own local shelf data: books finished, total pages, minutes logged, current streak, longest read, and a generated "reading personality" (e.g. "The Fantasy Comfort Reader") from their most common genre/mood. A "Copy to share" button copies a text summary to the clipboard — no image-generation dependency, no backend.

## 3. Design philosophy — the "why" behind the UI

This build leaned on a custom-written specialist skill (a "book-library website expert" persona) rather than generic web-app defaults, which is why certain patterns recur deliberately across every page:

- **Cover-forward, never text-first** — covers are treated as the product photography of this domain.
- **Explain every recommendation** — a bare star average or an unexplained "recommended for you" is close to worthless; a one-line reason next to it is what makes someone trust it.
- **Retention through visible progress, not gimmicks** — the "currently reading" progress bar and "up next" queue exist because *seeing your own pile grow* is what brings people back, not streak-shaming or push notifications.
- **Zero-friction saving over feature richness** — a beautifully designed save flow nobody uses is worth less than a plain button that works instantly.
- **Accessibility as part of the design, not a pass at the end** — real alt text ("*Piranesi* by Susanna Clarke," never "book cover"), non-color-only star ratings with proper ARIA labels, and every horizontally-scrolling row is fully keyboard-navigable.
- **Book covers are square on purpose, everything else is softly rounded.** An earlier pass tried Apple-style "squircle" continuous corners (a superellipse curve via an SVG `clipPath`) everywhere, but that technique scales unevenly to fit whatever box it's applied to — on a few wide, short cards it stretched the curve enough to cut into real text near the edges. That was pulled after catching it in testing. Book cover art now uses sharp square corners as a deliberate, simpler design choice, while cards and panels keep a normal, predictable `border-radius`.

## 4. Technical architecture

### No build step, on purpose

There's no React/Vite/webpack toolchain here — the entire frontend is dependency-free HTML, CSS, and native JavaScript ES modules. That's a deliberate trade-off: deploying is copying files, there's no dependency tree to go stale or break, and the one place that genuinely needs a backend — the chat proxy — is a single, small serverless function rather than a whole application server.

```
Browser (static HTML/CSS/JS, no framework)
   │
   ├── Google Books API   ── live cover art lookup, called directly from the browser
   │                           (public API key, restricted by HTTP referrer to this
   │                           domain — see section 6.6 for why it's client-side at all)
   │
   ├── localStorage       ── the reading shelf, taste profile, and personal ratings (works with zero account)
   │
   ├── Netlify Function   ── stateless proxy: forwards your own LLM API key straight to
   │   (llm-chat.mts)         Anthropic / OpenAI / Gemini / custom — never stores or logs it
   │
   ├── Netlify Function   ── fallback cover lookup (Google Books, then Open Library,
   │   (cover-lookup.mts)     both server-side) — only used if the direct browser call
   │                           above fails outright; not the primary path
   │
   └── Supabase (optional) ── only reached if you create an account to sync your shelf;
        (Postgres + Auth)     every table is locked down with Row Level Security
```

### The data layer

80 real, well-known books spanning literary fiction, fantasy, sci-fi, romance, mystery, nonfiction, YA, horror, classics, and a dedicated philosophy & devotional shelf were hand-curated with genre and mood tags — mood/pace is a curatorial judgment no book API provides, so it had to be authored rather than fetched. Every book also carries a hand-written paragraph description (shown on its detail page) in addition to the one-line blurb used on the Vibe Match swipe deck. Cover art, on the other hand, is resolved live at render time — called directly from each visitor's browser to the Google Books API, with a server-side fallback — so covers stay accurate without hosting a single image file. See section 6.6 for why that call happens client-side rather than through a backend, which turned out not to be the obvious choice it looks like.

### Local-first, cloud-optional

Every save writes to the browser's `localStorage` synchronously — there's no spinner, because there's no network round-trip in the critical path. If cloud sync is configured (a free Supabase project) and the visitor signs in, writes are additionally mirrored to the cloud in the background, and on sign-in the two shelves are merged (most-recently-updated entry wins). Critically, the reverse was never built: the app never *requires* the network to function.

### The BYOK chat proxy, and why it's a proxy at all

Several LLM providers' APIs don't reliably support being called directly from a browser (missing or inconsistent CORS support), so rather than gamble on that per provider, one small stateless Netlify Function relays the request. It is intentionally minimal: it accepts `{ provider, apiKey, messages }`, forwards to the right provider, and returns the text — nothing is written to a database, a file, or a log line beyond the provider name and HTTP status. The visitor's key rides in the request and is discarded the moment the response is sent. This is *not* a way to give visitors free AI access on the site owner's dime — it only ever uses a key the visitor supplied themselves, so any usage cost belongs entirely to them.

### Security measures actually in place

- **Content-Security-Policy** scoped to exactly the hosts the app calls (`www.googleapis.com` for the direct-from-browser cover lookup, the optional Supabase client CDN, `*.supabase.co`) — set as a real HTTP header in `netlify.toml`, not just a meta tag.
- **Row Level Security is mandatory**, not optional, on every Supabase table — verified with Supabase's own security advisor after provisioning (zero findings).
- **Every piece of user-influenced text is HTML-escaped before it touches the DOM** (chat messages in particular), closing off the obvious injection vector on a site with no server-side sanitization layer.
- **No secrets in the codebase, in the strict sense.** The Supabase key that ships in the browser is the public-by-design anon key (RLS is what actually protects data, not hiding that key). The LLM API key is BYOK and never persisted server-side at all. The Google Books API key *is* checked into the codebase and visible client-side — that's a deliberate exception, not an oversight: it's meaningless without also controlling this site's own domain, because Google Cloud Console is configured to reject any request claiming a different HTTP referrer. See section 6.6 for the debugging trail that led here.

## 5. What this cost to build and run

**$0/month**, confirmed live against the actual Supabase account before provisioning (not just read off a pricing page) — no credit card on file for either Netlify or Supabase. The only cost that exists at all is optional and entirely the visitor's own choice: if and when someone uses the Reading Concierge chat with their own API key, that usage is billed to *their* provider account, never to the site.

## 6. How it actually got built and deployed

This whole project was built in about 10 days as part of an AI accelerator program, working conversationally with Claude (Anthropic) end to end — not as an autocomplete tool bolted onto manual work, but as the primary way the app got designed, built, tested, and shipped. A few concrete examples of what that actually looked like, since "AI-assisted" can mean very different things:

- **Live infrastructure, not hand-typed dashboards.** The Supabase project, database schema, and Row Level Security policies were provisioned directly through Claude's Supabase integration. The Netlify site was created the same way — including catching and disabling a default "require team login to view" setting that would have made the site invisible to the public if it had shipped unnoticed.
- **A specialist skill, not generic defaults.** The UX and product decisions throughout (cover-forward design, explaining every recommendation, zero-friction saving) were guided by a custom-authored "book-library website expert" skill, rather than whatever a general-purpose prompt would default to.
- **Real bugs, actually caught before shipping.** Every feature batch was checked with automated Playwright tests plus visual screenshot review, not just "looks right in the chat." That process caught genuine bugs — two separate JavaScript temporal-dead-zone errors (a function referencing a `const` before it was initialized, which only shows up at runtime, not by reading the code) and a CSS cascade bug where a `.btn` style was silently un-hiding a `hidden` button because author styles beat user-agent styles regardless of specificity. All three were found and fixed before the code ever reached a browser outside testing.
- **A plan that adapted mid-build.** The final code upload went through Netlify's drag-and-drop deploy flow rather than the CLI, after the build environment's sandboxed network turned out not to reach the npm registry the CLI needed — a small example of the process course-correcting instead of quietly failing.
- **A real bug, caught by actually using the live site, not just a missing indicator.** Signing in gave no lasting confirmation — a toast that faded after two seconds, then the sign-in form just sat there as if nothing had happened. Digging into *why* revealed something more serious than a missing UI element: the code that actually processes a magic-link sign-in (creating the Supabase client and reading the session token out of the redirect URL) only ran on the Shelf page, but the sign-in email redirects to the homepage. A normal click from that email landed a visitor on a page that never even looked at the token in the URL — the session was silently never established at all, unless someone happened to navigate to Shelf with that exact URL fragment still intact, which an ordinary link click doesn't preserve. Fixed by moving auth initialization into the shared header component every page renders, so the session gets recognized wherever the redirect actually lands, with a persistent "Signed in as your@email" chip and a working sign-out button now visible site-wide, not just on one page. Verified with Playwright across the homepage, a book page, and the Shelf page, for both the signed-in and signed-out states, so a false "signed in" never shows to someone who never signed in.

## 6.5 A note on "ProMotion" scrolling

One request during the build was to make scrolling feel like Apple's ProMotion (the adaptive up-to-120Hz refresh rate on newer iPhones/iPads/MacBooks). Worth being straight about what that actually is: it's a hardware and OS-level display feature — Safari already drives any web page at the display's native refresh rate on a ProMotion device automatically, and no amount of website code can turn a 120Hz panel on or off. What a website *can* do is remove the usual causes of scroll jank so that whatever refresh rate the device offers actually feels smooth: momentum scrolling on touch devices, horizontal book rails that don't fight the page's vertical scroll, and hover/motion effects that only ever animate `transform`/`opacity` (GPU-composited, doesn't force the browser to recalculate layout on every frame) rather than properties like `width` or `top`. All of that is in place now — it's the honest ceiling of what's controllable from here.

## 6.6 The book-cover debugging saga

A single feature — showing a real cover photo next to each book instead of a colored placeholder — turned into the longest debugging thread of this whole build. It's worth documenting in full, because every dead end below was a real, confirmed cause, verified with live evidence from the actual production site, not a guess that got waved away.

**Attempt 1 — call Open Library directly from the browser.** Failed in production: Open Library's `search.json` endpoint doesn't reliably send the CORS header a browser needs to accept a cross-origin `fetch()` response, even though the identical request worked fine from a server or a plain URL-bar visit.

**Attempt 2 — route that same Open Library call through a same-origin Netlify Function**, specifically to sidestep CORS. Also failed, but for a completely different, confirmed reason: a debug mode built directly into the function (the only practical option, since there's no tool available here to read Netlify's function invocation logs) showed Open Library returning a fast, consistent HTTP 403 — around 250ms, every time — specifically to requests from Netlify's server IP range. That's a deliberate anti-bot block on cloud/datacenter IPs, not a transient error, so no amount of retrying was ever going to fix it.

**Attempt 3 — switch that same server-side function to Google Books instead**, keeping Open Library only as a fallback. A keyless Google Books call hit an immediate 429, traced to Google's anonymous search quota being shared by every uncredentialed caller on the internet, not anything specific to this app. Getting a free, dedicated Google Cloud API key looked like the obvious fix.

**It wasn't quite that simple.** The 429 turned into a 503 once the key was wired in, and it stayed a 503 across several redeploys and cache-busted retests. Untangling that took a few more real wrong turns, each ruled out with actual evidence rather than assumption:

- The tool used to set the environment variable on Netlify reported success every single time it was called — but reading it back immediately after came back empty, twice in a row. The write was silently not persisting; setting the same variable by hand in Netlify's dashboard was what actually worked.
- Even after that, the function kept reporting the key as missing. A `keyPresent` diagnostic field was added specifically to stop guessing about this, and it revealed the real cause: the variable had been created *after* the currently-live deploy, and Netlify binds a function's environment at deploy time rather than dynamically per invocation. A fresh redeploy, timed to happen after the variable existed, finally got the key into the running function.
- With the key finally confirmed present (`keyLength: 39`, matching a real key), Google *still* returned a 503 specifically to Netlify's servers — while the identical request, tested directly from an ordinary browser, succeeded cleanly every time with a real cover URL. Same pattern as Open Library's block, just a different status code: Google appears to treat Netlify's shared server IP range with the same suspicion, regardless of whether a valid, correctly-scoped key is attached.

**The actual fix:** stop routing cover lookups through a server IP that two independent providers both treated with suspicion, and call Google Books directly from each visitor's own browser instead — the one request shape that had worked reliably in every manual test throughout the entire process. The API key is deliberately public in `js/openlibrary.js`, visible to anyone who opens developer tools — that's safe specifically because it's restricted in Google Cloud Console to only accept requests whose HTTP referrer is this site's own domain, the standard, accepted pattern for a client-side Google API key. The old server-side function is kept as a fallback for the rare case a visitor's direct browser call fails outright, not as the primary path anymore.

**Why this is worth including at all:** every "it should just work" assumption along the way — that CORS behaves consistently, that retrying beats a deliberate block, that an environment variable takes effect immediately, that a keyed request is treated the same regardless of caller IP — turned out to be false in a way only live testing against the real, deployed endpoints could reveal. Each wrong turn was tested, confirmed with status codes and timings pulled from production, and ruled out on evidence before moving to the next theory.

## 7. Known limitations, honestly stated

- The seed catalog (80 books) is illustrative, not exhaustive — a production version would want either a much larger curated set or a hybrid with a live search API for the long tail.
- Supabase's free tier pauses a project after a week of total inactivity — which is exactly why cloud sync was built as optional rather than required; the app never depends on the backend being awake.
- Ratings and reviews are currently local to each browser (not aggregated across real users) — the data model (in `supabase/schema.sql`) already anticipates a real shared ratings table if that's a future direction.
- The Reading Concierge is BYOK-only by design — there's no house-provided AI chat, which is a deliberate cost/scope decision, not an oversight.
- Reading streaks and logged minutes are local to each browser, same as ratings — they aren't part of the optional cloud sync schema yet, so they won't follow a signed-in visitor across devices today.
- **Sign-in emails are capped at 2 per hour, shared across every visitor to this project.** That's not a bug — it's a hard limit on Supabase's free built-in email service (confirmed against Supabase's own docs), and it applies project-wide rather than per person: if two or three people try the "email me a sign-in link" flow within the same hour, whoever isn't in the first couple of requests gets a clear "temporarily limited" message rather than an email. The only way to lift it is configuring a custom SMTP provider (e.g. a free Resend account), which was a deliberate scope call given this is an optional feature the app never depends on — every core feature (browsing, Vibe Match, saving to a shelf, Blind Date, the streak timer, Reading Wrapped, the Concierge chat) works fully with zero sign-in, zero accounts, and zero exposure to this limit.

## 7.5 Demo day checklist

Small things worth doing right before presenting this, none of which need a code change:

- **Wake the Supabase project without spending an email.** The free-tier database goes to sleep after about a week of no activity (see the limitations above). Simply loading any page is enough to wake it and reset the clock — the app checks for a session on every page load — so there's no need to actually go through the sign-in flow just to wake things up, which would also eat into the shared 2-emails-per-hour limit below for no reason.
- **Only demo the sign-in flow once, and say why if more than one person wants to try it.** Given the shared 2-per-hour cap above, plan on one person requesting the sign-in link during a live demo, not letting multiple invigilators each try it back-to-back. If someone else does want to see it work, it's honestly more convincing to just explain the limitation and point at the code and docs than to have a second person's request visibly fail.
- **Don't search for an obscure title live.** The catalog is 80 hand-curated books, not a full library index — great for demoing discovery, mood browsing, and Blind Date, but a search for something outside that list will come up empty. Stick to titles you know are in `js/catalog.js`, or lean on Browse by mood instead of open-ended search.
- **Pre-seed a shelf before demoing Reading Wrapped or the streak badge.** Both are built from local browser data, so a completely fresh visitor sees a zero-state — mark a couple of books "reading" or "read" and log a session or two beforehand so those features show something real instead of a wall of zeros.

## 8. Where to look in the code

| Area | File |
|---|---|
| Vibe Match scoring logic | `js/vibe.js` |
| Book catalog + tags + paragraph descriptions | `js/catalog.js` |
| Local-first shelf + optional sync hook | `js/shelf.js`, `js/auth.js` |
| Blind date with a book | `js/blind-date.js` |
| Reading streak + reading-session timer | `js/streak.js`, `js/reading-timer.js` |
| Reading Wrapped recap page | `wrapped.html`, `js/wrapped.js` |
| "Where to find it" buy/borrow links | `js/book.js` (`retailerLinksMarkup`) |
| BYOK chat proxy + topic-scope system prompt | `netlify/functions/llm-chat.mts` |
| Cover art: direct-from-browser lookup + caching | `js/openlibrary.js` |
| Cover art: server-side fallback (see section 6.6) | `netlify/functions/cover-lookup.mts` |
| Site-wide auth session + "Signed in as..." chip | `js/ui.js` (`renderHeader`), `js/auth.js` |
| Security headers / CSP | `netlify.toml` |
| Database schema + RLS policies | `supabase/schema.sql` |
| Full setup/deploy instructions | `README.md` |

---

*Built collaboratively with Claude (Anthropic) over roughly 10 days as part of an AI accelerator program, using a custom-authored "book-library website expert" skill to guide the UX and product decisions throughout — the reasoning behind that skill is what drives most of the "why" in section 3 above.*
