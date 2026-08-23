/**
 * Reading streak — a simple, local-only "did you read today" counter.
 *
 * Deliberately dumb on purpose: a streak lives entirely in localStorage,
 * counts consecutive CALENDAR DAYS (not 24-hour windows) with at least
 * one logged reading session, and resets if a day is skipped. No server
 * round-trip, no timezone server logic to get subtly wrong.
 */

const STREAK_KEY = "tsundoku:streak:v1";

function todayStr() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function daysBetween(a, b) {
  const [ay, am, ad] = a.split("-").map(Number);
  const [by, bm, bd] = b.split("-").map(Number);
  // Local midnights, not UTC — avoids an off-by-one near midnight in
  // timezones behind/ahead of UTC.
  const da = new Date(ay, am - 1, ad);
  const db = new Date(by, bm - 1, bd);
  return Math.round((db - da) / 86400000);
}

export function getStreak() {
  try {
    const raw = localStorage.getItem(STREAK_KEY);
    return raw ? JSON.parse(raw) : { current: 0, longest: 0, lastDate: null };
  } catch {
    return { current: 0, longest: 0, lastDate: null };
  }
}

/** Call once per completed reading session (not per minute). Returns the updated streak. */
export function recordSession() {
  const streak = getStreak();
  const today = todayStr();

  if (streak.lastDate === today) {
    return streak; // already logged today — streak doesn't change twice in one day
  }

  const gap = streak.lastDate ? daysBetween(streak.lastDate, today) : null;
  streak.current = gap === 1 ? streak.current + 1 : 1; // yesterday -> extend; anything else -> restart
  streak.longest = Math.max(streak.longest || 0, streak.current);
  streak.lastDate = today;

  try { localStorage.setItem(STREAK_KEY, JSON.stringify(streak)); } catch { /* non-fatal */ }
  window.dispatchEvent(new CustomEvent("tsundoku:streak-changed", { detail: streak }));
  return streak;
}
