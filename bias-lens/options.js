const $ = (id) => document.getElementById(id);
const keyInput = $("api-key");
const modelSelect = $("model");
const statusEl = $("status");

function setStatus(msg, kind = "") {
  statusEl.textContent = msg;
  statusEl.className = `status ${kind}`;
}

for (const m of BL_MODELS) modelSelect.append(new Option(m.label, m.id));

function updateCost() {
  const one = blEstimateCost(modelSelect.value, 9000, $("double-check").checked ? 2 : 1);
  const cents = one * 100;
  $("cost-hint").textContent = `About ${cents < 1 ? "less than 1 cent" : `${cents.toFixed(cents < 10 ? 1 : 0)} cents`} for a typical article with these settings. Long articles cost more.`;
}

blGetSettings().then((s) => {
  keyInput.value = s.apiKey;
  modelSelect.value = s.model;
  $("auto-highlight").checked = s.autoHighlight;
  $("blind-mode").checked = s.blindMode;
  $("double-check").checked = s.doubleCheck;
  $("fc-key").value = s.factCheckKey;
  updateCost();
});
modelSelect.addEventListener("change", updateCost);
$("double-check").addEventListener("change", updateCost);

$("toggle-key").addEventListener("click", (e) => {
  const show = keyInput.type === "password";
  keyInput.type = show ? "text" : "password";
  e.target.textContent = show ? "Hide" : "Show";
});

$("save-btn").addEventListener("click", async () => {
  await chrome.storage.local.set({
    apiKey: keyInput.value.trim(),
    model: modelSelect.value,
    autoHighlight: $("auto-highlight").checked,
    blindMode: $("blind-mode").checked,
    doubleCheck: $("double-check").checked,
    factCheckKey: $("fc-key").value.trim(),
  });
  setStatus("Saved.", "ok");
});

$("test-btn").addEventListener("click", async () => {
  const apiKey = keyInput.value.trim();
  if (!apiKey) return setStatus("Paste a key first.", "bad");
  setStatus("Testing…");
  try {
    await blCallClaude({ apiKey, model: modelSelect.value, body: { max_tokens: 5, messages: [{ role: "user", content: "Reply with OK." }] } });
    setStatus("Your key works with this model. Click Save if you haven't yet.", "ok");
  } catch (err) {
    setStatus(err.message, "bad");
  }
});

$("clear-btn").addEventListener("click", async () => {
  await chrome.storage.local.remove("analysisCache");
  setStatus("Saved checks cleared.", "ok");
});
