// Shared by the side panel, the settings page and the test set page.

const BL_MODELS = [
  { id: "claude-sonnet-5-5", label: "Sonnet 5.5 (recommended)", short: "Sonnet 5.5", price: [2, 10] },
  { id: "claude-opus-5-5", label: "Opus 5.5 (more thorough, about 2x the cost)", short: "Opus 5.5", price: [4, 20] },
  { id: "claude-fable-5-2", label: "Fable 5.2 (deepest, slowest, about 4x the cost)", short: "Fable 5.2", price: [8, 40] },
  { id: "claude-haiku-5-5", label: "Haiku 5.5 (fastest, cheapest)", short: "Haiku 5.5", price: [0.1, 0.5] },
];

const BL_DEFAULTS = {
  model: "claude-sonnet-5-5",
  autoHighlight: true,
  blindMode: true,
  doubleCheck: false,
  factCheckKey: "",
};

async function blGetSettings() {
  const s = await chrome.storage.local.get(["apiKey", ...Object.keys(BL_DEFAULTS)]);
  const out = { apiKey: (s.apiKey || "").trim() };
  for (const [k, v] of Object.entries(BL_DEFAULTS)) out[k] = s[k] ?? v;
  out.factCheckKey = (out.factCheckKey || "").trim();
  return out;
}

function blModelShort(id) {
  return BL_MODELS.find((m) => m.id === id)?.short || id;
}

// Rough cost in dollars for one check: about 4 characters per token, plus the instructions
// and the report itself.
function blEstimateCost(modelId, chars, runs = 1) {
  const m = BL_MODELS.find((x) => x.id === modelId) || BL_MODELS[0];
  const inTok = chars / 4 + 4500;
  const outTok = 3500;
  return runs * ((inTok * m.price[0] + outTok * m.price[1]) / 1e6);
}

async function blCallClaude({ apiKey, model, body }) {
  let res;
  try {
    res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
        "anthropic-dangerous-direct-browser-access": "true",
      },
      body: JSON.stringify({ model, ...body }),
    });
  } catch {
    throw new Error("Couldn't reach the API. Check your internet connection and try again.");
  }

  if (!res.ok) {
    let detail = "";
    try {
      const j = await res.json();
      detail = j?.error?.message || "";
    } catch {}
    throw new Error(blFriendlyError(res.status, detail, model));
  }
  return res.json();
}

function blFriendlyError(status, detail, model) {
  const d = (detail || "").toLowerCase();
  if (status === 401) return "Your API key was rejected. Open Settings and paste it again.";
  if (status === 403) return "This API key isn't allowed to use the API. Check it in the Anthropic Console.";
  if (d.includes("credit balance")) {
    return "Your Anthropic account is out of credits. Add a few dollars under Billing in the Anthropic Console, then try again.";
  }
  if (status === 404 || (status === 400 && d.includes("model") && /not found|invalid|does not exist/.test(d))) {
    return `The model "${model}" isn't available to your key. Pick another model in Settings.`;
  }
  if (status === 413) return "This page is too long to send. Select a section of the article and check that instead.";
  if (status === 429) return "You've hit the rate limit. Wait a minute and try again.";
  if (status === 529 || status >= 500) return "The API is busy right now. Try again in a moment.";
  return `The API returned an error (${status})${detail ? ": " + detail : "."}`;
}
