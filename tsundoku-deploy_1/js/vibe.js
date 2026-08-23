/**
 * Vibe Match: the swipe-based onboarding that replaces a signup form.
 *
 * There's no real usage data for a new visitor, so this deliberately does
 * NOT pretend to run collaborative filtering — it's honest content-based
 * scoring off genre/mood tag overlap with whatever the visitor swiped
 * right on. Simple, explainable, and it works cold (see references/patterns.md
 * in the book-library-web-expert skill for why that matters).
 *
 * The taste profile lives only in memory + sessionStorage — no account
 * needed to get personalized rails.
 */

const PROFILE_KEY = "tsundoku:taste-profile:v1";

export function getTasteProfile() {
  try {
    const raw = sessionStorage.getItem(PROFILE_KEY);
    return raw ? JSON.parse(raw) : { genres: {}, moods: {}, likedIds: [], dislikedIds: [] };
  } catch {
    return { genres: {}, moods: {}, likedIds: [], dislikedIds: [] };
  }
}

function saveTasteProfile(profile) {
  try {
    sessionStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
  } catch {
    /* non-fatal */
  }
}

export function hasTasteProfile() {
  const p = getTasteProfile();
  return p.likedIds.length > 0;
}

/**
 * Record a swipe. Liking a book upweights its genres/moods; disliking
 * downweights them slightly (kept gentle — one dislike shouldn't erase a
 * whole genre the person otherwise loves).
 */
export function recordSwipe(book, liked) {
  const profile = getTasteProfile();
  const weight = liked ? 1 : -0.4;

  for (const g of book.genres) profile.genres[g] = (profile.genres[g] || 0) + weight;
  for (const m of book.moods) profile.moods[m] = (profile.moods[m] || 0) + weight;

  if (liked) profile.likedIds.push(book.id);
  else profile.dislikedIds.push(book.id);

  saveTasteProfile(profile);
  return profile;
}

/**
 * Score a candidate book against the current taste profile. Returns both
 * a numeric score (for ranking) and a short, human-readable reason for
 * the top contributing tag — an unexplained score is just a sort order,
 * the reason is what makes it feel like a recommendation.
 */
export function scoreBook(book, profile) {
  let score = 0;
  let topTag = null;
  let topTagScore = 0;

  for (const g of book.genres) {
    const w = profile.genres[g] || 0;
    score += w;
    if (w > topTagScore) { topTagScore = w; topTag = g; }
  }
  for (const m of book.moods) {
    const w = profile.moods[m] || 0;
    score += w;
    if (w > topTagScore) { topTagScore = w; topTag = m; }
  }

  return { score, reason: topTag };
}

/**
 * Returns the catalog re-ranked for this taste profile, excluding books
 * already swiped on, each annotated with a `reason` string ready to show
 * next to the cover.
 */
export function personalizedRail(catalog, count = 10) {
  const profile = getTasteProfile();
  const swiped = new Set([...profile.likedIds, ...profile.dislikedIds]);

  const scored = catalog
    .filter(b => !swiped.has(b.id))
    .map(b => ({ book: b, ...scoreBook(b, profile) }))
    .filter(s => s.score > 0)
    .sort((a, b) => b.score - a.score);

  return scored.slice(0, count).map(s => ({
    ...s.book,
    reasonLabel: s.reason ? `Because you like ${s.reason}` : "Picked for you",
  }));
}

/** A fixed, hand-ordered set of ~14 books spanning very different genres/moods, used for the swipe deck itself so the first impression is maximally diverse. */
export function buildSwipeDeck(catalog, count = 14) {
  const buckets = {};
  for (const book of catalog) {
    const key = book.genres[0];
    (buckets[key] ||= []).push(book);
  }
  const genreKeys = Object.keys(buckets);
  const deck = [];
  let i = 0;
  while (deck.length < count && deck.length < catalog.length) {
    const key = genreKeys[i % genreKeys.length];
    const pool = buckets[key];
    if (pool && pool.length) deck.push(pool.shift());
    i++;
    if (genreKeys.every(k => !buckets[k].length)) break;
  }
  return deck;
}
