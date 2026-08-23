import { CATALOG } from "./catalog.js";
import { renderHeader, renderFooter, escapeHtml } from "./ui.js";

renderHeader("chat");
renderFooter();

const KEY_STORAGE = "tsundoku:llm-config:v1";

const keySetup = document.getElementById("key-setup");
const chatInterface = document.getElementById("chat-interface");
const chatLog = document.getElementById("chat-log");
const providerSelect = document.getElementById("provider-select");
const baseUrlInput = document.getElementById("base-url-input");

let history = []; // {role, content} — kept client-side only, never persisted

providerSelect.addEventListener("change", () => {
  baseUrlInput.hidden = providerSelect.value !== "openai_compatible";
});

function loadConfig() {
  try {
    const raw = localStorage.getItem(KEY_STORAGE);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function saveConfig(cfg) {
  try {
    localStorage.setItem(KEY_STORAGE, JSON.stringify(cfg));
  } catch {
    // If storage is unavailable, fall back to in-memory only — chat
    // still works for this page load, it just won't be remembered.
  }
}

function clearConfig() {
  try { localStorage.removeItem(KEY_STORAGE); } catch { /* ignore */ }
}

function showChatInterface() {
  keySetup.hidden = true;
  chatInterface.hidden = false;
  if (!history.length) {
    addMessage("assistant", "Hey — I'm your reading concierge. Tell me a mood, a genre you're craving, or a book you loved recently and I'll go from there.");
  }
}

function showKeySetup() {
  keySetup.hidden = false;
  chatInterface.hidden = true;
}

/* ---------------- Boot ---------------- */

const existing = loadConfig();
if (existing) {
  providerSelect.value = existing.provider;
  baseUrlInput.hidden = existing.provider !== "openai_compatible";
  baseUrlInput.value = existing.baseUrl || "";
  document.getElementById("model-input").value = existing.model || "";
  showChatInterface();
}

document.getElementById("key-form").addEventListener("submit", (e) => {
  e.preventDefault();
  const provider = providerSelect.value;
  const apiKey = document.getElementById("key-input").value.trim();
  const model = document.getElementById("model-input").value.trim();
  const baseUrl = baseUrlInput.value.trim();

  if (!apiKey) return;
  if (provider === "openai_compatible" && !baseUrl) {
    baseUrlInput.setCustomValidity("A base URL is required for a custom provider.");
    baseUrlInput.reportValidity();
    return;
  }

  saveConfig({ provider, apiKey, model, baseUrl });
  document.getElementById("key-input").value = "";
  showChatInterface();
});

document.getElementById("clear-key-btn").addEventListener("click", () => {
  clearConfig();
  history = [];
  chatLog.innerHTML = "";
  showKeySetup();
});

document.getElementById("switch-key-btn").addEventListener("click", showKeySetup);

/* ---------------- Chat ---------------- */

function addMessage(role, text, { pending = false } = {}) {
  const div = document.createElement("div");
  div.className = `chat-msg ${role}`;
  if (pending) div.dataset.pending = "1";
  div.innerHTML = role === "assistant" ? linkifyBooks(escapeHtml(text)) : escapeHtml(text);
  chatLog.appendChild(div);
  chatLog.scrollTop = chatLog.scrollHeight;
  return div;
}

function addSystemNote(text) {
  const div = document.createElement("div");
  div.className = "chat-msg system-note";
  div.textContent = text;
  chatLog.appendChild(div);
  chatLog.scrollTop = chatLog.scrollHeight;
}

/** If the assistant mentions a title from our catalog, link it back to the book page — a small but genuinely useful touch tying chat back into the site. */
function linkifyBooks(escapedText) {
  let result = escapedText;
  for (const book of CATALOG) {
    const escapedTitle = escapeHtml(book.title);
    if (escapedTitle.length < 4) continue; // skip too-short titles to avoid false positives
    const idx = result.indexOf(escapedTitle);
    if (idx !== -1) {
      const link = `<a href="book.html?id=${encodeURIComponent(book.id)}" style="color:var(--green-deep);font-weight:700;">${escapedTitle}</a>`;
      result = result.slice(0, idx) + link + result.slice(idx + escapedTitle.length);
    }
  }
  return result.replace(/\n/g, "<br>");
}

document.getElementById("chat-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const textarea = document.getElementById("chat-textarea");
  const text = textarea.value.trim();
  if (!text) return;

  const cfg = loadConfig();
  if (!cfg) { showKeySetup(); return; }

  addMessage("user", text);
  history.push({ role: "user", content: text });
  textarea.value = "";

  const pendingEl = addMessage("assistant", "…thinking", { pending: true });

  const submitBtn = e.target.querySelector("button[type=submit]");
  submitBtn.disabled = true;

  try {
    const res = await fetch("/.netlify/functions/llm-chat", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        provider: cfg.provider,
        apiKey: cfg.apiKey,
        model: cfg.model || undefined,
        baseUrl: cfg.baseUrl || undefined,
        messages: history.slice(-12), // bounded context window
      }),
    });
    const data = await res.json().catch(() => ({}));

    pendingEl.remove();

    if (!res.ok) {
      addSystemNote(data.error || "Something went wrong reaching the provider.");
      history.pop(); // don't keep a turn that never got a real reply
      return;
    }

    addMessage("assistant", data.text);
    history.push({ role: "assistant", content: data.text });
  } catch (err) {
    pendingEl.remove();
    addSystemNote("Network error — the proxy function may not be reachable in this environment yet. If you're previewing locally without `netlify dev`, this call needs the deployed site.");
    history.pop();
  } finally {
    submitBtn.disabled = false;
  }
});
