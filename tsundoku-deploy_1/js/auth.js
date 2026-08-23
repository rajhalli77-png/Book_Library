/**
 * Optional cloud sync — only activates when js/config.js has real
 * Supabase credentials. Everything here is additive: if this module
 * never initializes, the shelf still works entirely from localStorage.
 *
 * The Supabase client is loaded from a CDN (esm.sh) rather than bundled,
 * since this project intentionally has no build step. It's only fetched
 * when cloud sync is actually configured, so sites that stay local-only
 * never pay for it.
 */
import { SUPABASE_URL, SUPABASE_ANON_KEY, CLOUD_SYNC_ENABLED } from "./config.js";
import { getShelf, mergeFromCloud, setCloudSyncHandler } from "./shelf.js";
import { showToast } from "./ui.js";

let supabase = null;

// Tracks whether a visitor is actually signed in right now, so the UI can
// show something more permanent than a toast that fades after 2 seconds.
// Nothing read this before — the app synced silently in the background
// with no visible confirmation that it had happened, which is a real gap:
// there was no way to tell you were signed in short of watching the
// toast appear once.
let currentUser = null;

/** @returns {{email: string} | null} the signed-in user, or null if signed out / sync not configured. */
export function getCurrentUser() {
  return currentUser;
}

function setCurrentUser(user) {
  currentUser = user;
  window.dispatchEvent(new CustomEvent("tsundoku:auth-changed", { detail: currentUser }));
}

export async function initAuth() {
  if (!CLOUD_SYNC_ENABLED) return null;

  try {
    const { createClient } = await import("https://esm.sh/@supabase/supabase-js@2");
    supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
  } catch (err) {
    console.warn("Tsundoku: cloud sync unavailable (could not load Supabase client).", err);
    return null;
  }

  const { data: { session } } = await supabase.auth.getSession();
  if (session) await onSignedIn(session);

  supabase.auth.onAuthStateChange((event, session) => {
    if (event === "SIGNED_IN" && session) onSignedIn(session);
    if (event === "SIGNED_OUT") {
      setCloudSyncHandler(null);
      setCurrentUser(null);
    }
  });

  return supabase;
}

async function onSignedIn(session) {
  const userId = session.user.id;
  setCurrentUser({ email: session.user.email });

  // Pull the cloud shelf and merge (most-recent-wins) into localStorage.
  const { data, error } = await supabase.from("shelf_items").select("*").eq("user_id", userId);
  if (!error && data) {
    const cloudEntries = {};
    for (const row of data) {
      cloudEntries[row.book_id] = {
        status: row.status,
        progressPage: row.progress_page,
        addedAt: row.added_at,
        updatedAt: row.updated_at,
      };
    }
    mergeFromCloud(cloudEntries);
  }

  // Push any local-only entries up, then wire future writes to sync live.
  const local = getShelf();
  for (const [bookId, entry] of Object.entries(local)) {
    await upsertRemote(userId, bookId, entry);
  }

  setCloudSyncHandler((action, bookId, entry) => {
    if (action === "delete") {
      supabase.from("shelf_items").delete().eq("user_id", userId).eq("book_id", bookId).then(() => {});
    } else {
      upsertRemote(userId, bookId, entry);
    }
  });

  showToast("Synced with your account");
}

async function upsertRemote(userId, bookId, entry) {
  await supabase.from("shelf_items").upsert({
    user_id: userId,
    book_id: bookId,
    status: entry.status,
    progress_page: entry.progressPage || 0,
    added_at: entry.addedAt,
    updated_at: entry.updatedAt,
  });
}

export async function signInWithEmail(email) {
  if (!supabase) return { error: "Cloud sync isn't configured on this deployment." };
  const { error } = await supabase.auth.signInWithOtp({ email });
  return { error: error?.message || null };
}

export async function signOut() {
  if (!supabase) return;
  await supabase.auth.signOut();
}

export function cloudSyncAvailable() {
  return CLOUD_SYNC_ENABLED;
}
