/**
 * The Tsundoku shelf: local-first by design.
 *
 * Every write goes to localStorage immediately, synchronously, with no
 * account required — saving a book should never have a spinner. If the
 * visitor has signed in (via Supabase, wired up separately in auth.js)
 * AND a Supabase project has actually been configured for this
 * deployment, writes are mirrored to the cloud in the background so the
 * same shelf shows up on another device. Neither the UI nor the core
 * save/status/remove functions ever await the network — cloud sync is
 * strictly additive, never a dependency for the feature to work.
 */

const STORAGE_KEY = "tsundoku:shelf:v1";

/** @typedef {"want" | "reading" | "read" | "dnf"} ShelfStatus */

function readAll() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function writeAll(shelf) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(shelf));
  } catch {
    // localStorage can be full or disabled (private browsing in some
    // browsers) — the app should keep working for the current session
    // even if persistence silently fails.
    console.warn("Tsundoku: could not persist shelf to localStorage.");
  }
  window.dispatchEvent(new CustomEvent("tsundoku:shelf-changed", { detail: shelf }));
}

/** Optional cloud sync hook — set by auth.js only when Supabase is configured and the user is signed in. */
let cloudSync = null;
export function setCloudSyncHandler(fn) {
  cloudSync = fn;
}

export function getShelf() {
  return readAll();
}

export function shelfEntry(bookId) {
  return readAll()[bookId] || null;
}

export function isOnShelf(bookId) {
  return !!readAll()[bookId];
}

/**
 * One tap, no confirmation, no modal — friction here is the difference
 * between a feature people use and one they don't.
 * @param {string} bookId
 * @param {ShelfStatus} status
 */
export function saveToShelf(bookId, status = "want") {
  const shelf = readAll();
  shelf[bookId] = {
    status,
    addedAt: shelf[bookId]?.addedAt || Date.now(),
    updatedAt: Date.now(),
    progressPage: shelf[bookId]?.progressPage || 0,
  };
  writeAll(shelf);
  cloudSync?.("upsert", bookId, shelf[bookId]);
}

export function updateStatus(bookId, status) {
  const shelf = readAll();
  if (!shelf[bookId]) return saveToShelf(bookId, status);
  shelf[bookId].status = status;
  shelf[bookId].updatedAt = Date.now();
  writeAll(shelf);
  cloudSync?.("upsert", bookId, shelf[bookId]);
}

export function updateProgress(bookId, progressPage) {
  const shelf = readAll();
  if (!shelf[bookId]) return;
  shelf[bookId].progressPage = progressPage;
  shelf[bookId].updatedAt = Date.now();
  writeAll(shelf);
  cloudSync?.("upsert", bookId, shelf[bookId]);
}

/** Adds minutes logged from a reading-timer session to a book already on the shelf. */
export function addReadingMinutes(bookId, minutes) {
  const shelf = readAll();
  if (!shelf[bookId] || !minutes) return;
  shelf[bookId].minutesRead = (shelf[bookId].minutesRead || 0) + minutes;
  shelf[bookId].updatedAt = Date.now();
  writeAll(shelf);
  cloudSync?.("upsert", bookId, shelf[bookId]);
}

export function removeFromShelf(bookId) {
  const shelf = readAll();
  delete shelf[bookId];
  writeAll(shelf);
  cloudSync?.("delete", bookId, null);
}

/** Used once, after a successful sign-in, to reconcile local + cloud shelves (union, most-recent-wins per book). */
export function mergeFromCloud(cloudEntries) {
  const shelf = readAll();
  for (const [bookId, entry] of Object.entries(cloudEntries || {})) {
    const local = shelf[bookId];
    if (!local || (entry.updatedAt || 0) > (local.updatedAt || 0)) {
      shelf[bookId] = entry;
    }
  }
  writeAll(shelf);
}
