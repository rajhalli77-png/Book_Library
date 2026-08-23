/**
 * A small Pomodoro-style reading timer, shown on a book's detail page
 * only while that book's shelf status is "reading". This is the app's
 * habit-building mechanic: closing a session logs minutes against the
 * book and extends the visible daily streak (see streak.js) — the goal
 * isn't just recommending books, it's getting people to actually open
 * one today.
 */
import { addReadingMinutes } from "./shelf.js";
import { recordSession } from "./streak.js";
import { showToast } from "./ui.js";

const PRESETS_MIN = [10, 25, 45];
const MIN_LOGGABLE_SECONDS = 30; // ending almost immediately shouldn't count as a session

export function renderReadingTimer(container, bookId) {
  let totalSeconds = PRESETS_MIN[1] * 60; // default 25 min
  let secondsLeft = totalSeconds;
  let intervalId = null;
  let running = false;

  container.innerHTML = `
    <div class="timer-widget">
      <div class="timer-head">
        <h2 class="timer-title">Start a reading session</h2>
        <div class="timer-presets">
          ${PRESETS_MIN.map(m => `<button type="button" class="timer-preset${m === 25 ? " active" : ""}" data-min="${m}">${m} min</button>`).join("")}
        </div>
      </div>
      <div class="timer-display" id="timer-display" aria-live="polite">25:00</div>
      <div class="timer-controls">
        <button type="button" class="btn btn-primary" id="timer-start">Start</button>
        <button type="button" class="btn btn-secondary" id="timer-stop" hidden>End session</button>
      </div>
    </div>`;

  const display = container.querySelector("#timer-display");
  const startBtn = container.querySelector("#timer-start");
  const stopBtn = container.querySelector("#timer-stop");
  const presetBtns = [...container.querySelectorAll(".timer-preset")];

  function updateDisplay() {
    const m = Math.floor(Math.max(0, secondsLeft) / 60);
    const s = Math.max(0, secondsLeft) % 60;
    display.textContent = `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  }

  presetBtns.forEach(btn => btn.addEventListener("click", () => {
    if (running) return;
    const minutes = Number(btn.dataset.min);
    totalSeconds = minutes * 60;
    secondsLeft = totalSeconds;
    presetBtns.forEach(b => b.classList.toggle("active", b === btn));
    updateDisplay();
  }));

  function finishSession(completedSeconds) {
    clearInterval(intervalId);
    intervalId = null;
    running = false;
    startBtn.hidden = false;
    stopBtn.hidden = true;

    const minutes = Math.max(1, Math.round(completedSeconds / 60));
    addReadingMinutes(bookId, minutes);
    const streak = recordSession();
    showToast(`Logged ${minutes} min — ${streak.current}-day streak 🔥`);

    secondsLeft = totalSeconds;
    updateDisplay();
    container.dispatchEvent(new CustomEvent("tsundoku:session-logged", { bubbles: true }));
  }

  startBtn.addEventListener("click", () => {
    if (running) return;
    running = true;
    startBtn.hidden = true;
    stopBtn.hidden = false;
    const sessionStart = secondsLeft;
    intervalId = setInterval(() => {
      secondsLeft -= 1;
      updateDisplay();
      if (secondsLeft <= 0) finishSession(sessionStart);
    }, 1000);
  });

  stopBtn.addEventListener("click", () => {
    const elapsed = totalSeconds - secondsLeft;
    if (elapsed < MIN_LOGGABLE_SECONDS) {
      clearInterval(intervalId);
      intervalId = null;
      running = false;
      startBtn.hidden = false;
      stopBtn.hidden = true;
      secondsLeft = totalSeconds;
      updateDisplay();
      return;
    }
    finishSession(elapsed);
  });

  updateDisplay();
}
