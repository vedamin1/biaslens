// Bias Lens side panel

const CACHE_MAX = 40;

const state = {
  windowId: null,
  tab: null,
  seq: 0,
  inFlight: null, // { key, tabId }
  lastRequest: { mode: "page", selectionText: "" },
  entry: null, // { result, second, wordcheck, blind, extract, mode, model, at, factchecks }
  highlightsOn: false,
  foundIds: new Set(),
  timer: null,
  view: "why",
  feedbackOpen: false,
};

const $ = (id) => document.getElementById(id);

function h(tag, props, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === "class") el.className = v;
    else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k === "dataset") Object.assign(el.dataset, v);
    else el.setAttribute(k, v === true ? "" : v);
  }
  for (const c of children.flat()) {
    if (c == null || c === false) continue;
    el.append(c instanceof Node ? c : String(c));
  }
  return el;
}

const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);
const plural = (n, word, many = word + "s") => `${n} ${n === 1 ? word : many}`;

/* ---------------- views ---------------- */

function showView(name) {
  for (const v of ["idle", "loading", "unreadable", "error", "result"]) {
    $(`view-${v}`).classList.toggle("hidden", v !== name);
  }
  $("actionbar").classList.toggle("hidden", name !== "result");
}

function showError(msg) {
  $("error-msg").textContent = msg;
  showView("error");
}

function showUnreadable(msg) {
  $("unreadable-msg").textContent = msg;
  showView("unreadable");
}

function toast(msg) {
  const t = $("toast");
  t.textContent = msg;
  t.classList.remove("hidden");
  clearTimeout(toast._t);
  toast._t = setTimeout(() => t.classList.add("hidden"), 2400);
}

async function refreshIdle() {
  const s = await blGetSettings();
  $("no-key").classList.toggle("hidden", !!s.apiKey);
  $("blind-note").textContent = s.blindMode
    ? "Blind mode is on: the outlet's name is hidden during the check, so the article is judged on its own. Outlet ratings are shown afterward for comparison."
    : "Blind mode is off: the outlet's AllSides rating is shared as background during the check.";
}

/* ---------------- loading steps ---------------- */

function setStep(name, { second = false } = {}) {
  const order = ["read", "look", "weigh", "second"];
  $("steps").querySelector('[data-step="second"]').classList.toggle("hidden", !second);
  const at = order.indexOf(name);
  $("steps").querySelectorAll("li").forEach((li) => {
    const i = order.indexOf(li.dataset.step);
    li.classList.toggle("done", i < at);
    li.classList.toggle("on", i === at);
  });
}

function startTimer(second) {
  const t0 = Date.now();
  $("loading-time").textContent = "";
  clearInterval(state.timer);
  state.timer = setInterval(() => {
    const s = Math.round((Date.now() - t0) / 1000);
    if (s === 9) setStep("weigh", { second });
    if (second && s === 22) setStep("second", { second });
    $("loading-time").textContent = s >= 4 ? `${s} seconds. Long articles take 15 to 30 seconds.` : "";
  }, 1000);
}

function stopTimer() {
  clearInterval(state.timer);
}

/* ---------------- page card ---------------- */

function hostOf(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

function urlKey(url) {
  try {
    const u = new URL(url);
    if (!/^https?:$/.test(u.protocol)) return null;
    u.hash = "";
    return u.toString();
  } catch {
    return null;
  }
}

function formatDate(s) {
  if (!s) return "";
  const d = new Date(s);
  if (isNaN(d)) return "";
  return d.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
}

function renderPageCard(meta) {
  $("page-site").textContent = meta?.site || "";
  $("page-title").textContent = meta?.title || "";
  const bits = [];
  if (meta?.author) bits.push(`By ${meta.author}`);
  const date = formatDate(meta?.published);
  if (date) bits.push(date);
  $("page-meta").textContent = bits.join(", ");
  $("page-card").classList.toggle("hidden", !meta?.title && !meta?.site);
}

/* ---------------- tab tracking ---------------- */

async function loadTab() {
  const seq = ++state.seq;
  const [tab] = await chrome.tabs.query({ active: true, windowId: state.windowId });
  if (seq !== state.seq) return;

  state.tab = tab || null;
  state.entry = null;
  state.highlightsOn = false;
  state.foundIds = new Set();
  state.feedbackOpen = false;
  renderPageCard({ site: hostOf(tab?.url), title: tab?.title });

  const key = urlKey(tab?.url);
  if (state.inFlight && state.inFlight.key === key && state.inFlight.tabId === tab?.id) {
    showView("loading");
    return;
  }

  const cached = key ? await getCached(key) : null;
  if (seq !== state.seq) return;

  if (cached) {
    state.entry = cached;
    renderPageCard(cached.extract.meta);
    renderResult();
    const { autoHighlight } = await blGetSettings();
    if (autoHighlight) applyHighlights();
  } else {
    showView("idle");
    refreshIdle();
  }
}

/* ---------------- cache ---------------- */

async function getCached(key) {
  const { analysisCache = {} } = await chrome.storage.local.get("analysisCache");
  const entry = analysisCache[key];
  // Ignore results saved by older versions.
  return entry && entry.result && entry.result.v === BL_VERSION ? entry : null;
}

async function putCached(key, entry) {
  const { analysisCache = {} } = await chrome.storage.local.get("analysisCache");
  analysisCache[key] = entry;
  const keys = Object.keys(analysisCache).sort((a, b) => analysisCache[b].at - analysisCache[a].at);
  for (const k of keys.slice(CACHE_MAX)) delete analysisCache[k];
  await chrome.storage.local.set({ analysisCache });
}

/* ---------------- reading the page ---------------- */

async function runInTab(tabId, func, args = []) {
  const [res] = await chrome.scripting.executeScript({ target: { tabId }, func, args });
  return res?.result;
}

async function readPage(tabId) {
  await chrome.scripting.executeScript({ target: { tabId }, files: ["lib/Readability.js", "lib/Readability-readerable.js"] });
  return runInTab(tabId, extractArticle, [BL_TEXT_BUDGET]);
}

function countWords(s) {
  return (s.match(/\S+/g) || []).length;
}

/* ---------------- main flow ---------------- */

async function analyze(mode = "page", selectionFallback = "") {
  state.lastRequest = { mode, selectionText: selectionFallback };
  const settings = await blGetSettings();
  if (!settings.apiKey) {
    showView("idle");
    refreshIdle();
    $("no-key").classList.remove("hidden");
    return;
  }

  const tab = state.tab;
  const key = urlKey(tab?.url);
  if (!tab?.id || !key) {
    showError("Bias Lens can't read this kind of page. Open a regular web article and try again.");
    return;
  }

  state.inFlight = { key, tabId: tab.id };
  state.feedbackOpen = false;
  showView("loading");
  setStep("read", { second: settings.doubleCheck });
  startTimer(settings.doubleCheck);

  const stillHere = () => state.tab?.id === tab.id && urlKey(state.tab?.url) === key;

  try {
    let extract;
    try {
      extract = await readPage(tab.id);
    } catch {
      throw new Error("Chrome doesn't let extensions read this page. That happens on the Chrome Web Store, chrome:// pages, and some PDFs.");
    }
    if (!extract) throw new Error("Couldn't read this page. Reload it and try again.");

    let text = extract.text;
    if (mode === "selection") {
      const sel = (extract.selection || selectionFallback || "").trim();
      if (countWords(sel) < 25) throw new Error("Highlight at least a few sentences on the page first, then try again.");
      text = sel.slice(0, BL_TEXT_BUDGET);
      state.lastSelectionText = text;
      extract = { ...extract, wordCount: countWords(sel), sampled: false, coverage: 1, problem: "none" };
    } else if (extract.problem !== "none") {
      if (stillHere()) {
        renderPageCard(extract.meta);
        showUnreadable(TEXT_PROBLEMS[extract.problem] || TEXT_PROBLEMS.other);
      }
      return;
    }

    if (stillHere()) {
      renderPageCard(extract.meta);
      setStep("look", { second: settings.doubleCheck });
    }

    const out = await blCheckText({
      settings,
      meta: extract.meta,
      text,
      mode,
      sampled: extract.sampled,
      coverage: extract.coverage,
      wordCount: extract.wordCount,
    });

    if (!out.result.readable) {
      if (stillHere()) showUnreadable(out.result.problem_note || TEXT_PROBLEMS[out.result.problem] || TEXT_PROBLEMS.other);
      return;
    }

    const { text: _t, selection: _s, ...slim } = extract;
    const entry = { ...out, extract: slim, mode, model: settings.model, at: Date.now(), factchecks: {} };
    if (mode === "page") await putCached(key, entry);

    if (stillHere()) {
      state.entry = entry;
      state.view = "why";
      renderResult();
      if (settings.autoHighlight) await applyHighlights();
      runFactChecks(settings, key);
    }
  } catch (err) {
    if (stillHere()) showError(err.message || "Something went wrong.");
  } finally {
    state.inFlight = null;
    stopTimer();
  }
}

async function runFactChecks(settings, key) {
  const entry = state.entry;
  if (!settings.factCheckKey || !entry) return;
  const claims = entry.result.unsupported_claims;
  if (!claims.length) return;
  let changed = false;
  for (let i = 0; i < claims.length; i++) {
    const q = claims[i].check_query || claims[i].quote.split(/\s+/).slice(0, 8).join(" ");
    try {
      const hits = await blFactCheck(settings.factCheckKey, q);
      entry.factchecks[i] = hits;
      changed = true;
    } catch (err) {
      entry.factchecks.error = err.message;
      changed = true;
      break;
    }
  }
  if (!changed) return;
  if (entry.mode === "page") await putCached(key, entry);
  if (state.entry === entry) renderResult({ keepScroll: true });
}

/* ---------------- rendering helpers ---------------- */

function scoreWord(score) {
  if (score < 20) return "Minimal slant";
  if (score < 40) return "Mild slant";
  if (score < 60) return "Noticeable slant";
  if (score < 80) return "Strong slant";
  return "Heavy slant";
}

function timeAgo(ts) {
  const s = Math.round((Date.now() - ts) / 1000);
  if (s < 60) return "just now";
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const hr = Math.round(m / 60);
  if (hr < 24) return `${hr} hr ago`;
  return new Date(ts).toLocaleDateString();
}

function section(title, ...children) {
  return h("section", { class: "block" }, h("h2", null, title), ...children);
}

function sidePill(side, text) {
  const label = text || (side === "left" ? "Left" : side === "right" ? "Right" : "Neutral");
  return h("span", { class: `pill side-${side}` }, label);
}

function locateButton(id, quoteText, dotClass, quoteClass = "") {
  return h(
    "button",
    { class: "item-head", dataset: { locate: id }, onclick: () => locate(id), title: "Show on page" },
    h("span", { class: `sev ${dotClass}` }),
    h("span", { class: `item-quote ${quoteClass}` }, `“${quoteText}”`),
    h("span", { class: "locate" }, "Show")
  );
}

const BASIS_LABELS = {
  headline: "Headline",
  reporter_wording: "Reporter's wording",
  source_choice: "Choice of sources",
  story_structure: "How the story is built",
  quoted_speaker: "A quote (counts less)",
};

/* ---------------- verdict ---------------- */

function ratingSentence(name, rating, lean, kind) {
  if (kind === "allsides") {
    return `AllSides rates ${name}${rating.section === "opinion" ? "'s opinion section" : ""} ${rating.bias}.`;
  }
  return `Media Bias/Fact Check rates it ${rating.bias}, with ${rating.factual} factual reporting.`;
}

function compareNote(lean, allsides, mbfc) {
  const ref = allsides || mbfc;
  if (!ref) return "Neither rating list has this site, so the article stands on its own.";
  const who = allsides ? "AllSides" : "Media Bias/Fact Check";
  const steps = LEAN_LABELS.indexOf(lean) - LEAN_LABELS.indexOf(ref.bias);
  if (steps === 0) return `The article matches the outlet's ${who} rating.`;
  const n = Math.abs(steps);
  if (leanBucket(lean) === "center") {
    return `This article reads more balanced than the outlet's overall ${who} rating. That's common for straight news, since outlet ratings also reflect which stories an outlet picks over time.`;
  }
  if (leanBucket(lean) === leanBucket(ref.bias)) {
    return `Same direction as the outlet's ${who} rating, ${Math.abs(LEAN_POS[lean]) > Math.abs(LEAN_POS[ref.bias]) ? "but stronger" : "but milder"}.`;
  }
  if (leanBucket(ref.bias) === "center") return `This article leans further than the outlet's Center rating.`;
  return `This article leans the opposite way from the outlet's ${who} rating (${n} steps apart). Look at the evidence before trusting either one.`;
}

function renderVerdict(e, conf, ratings) {
  const r = e.result;
  const side = leanBucket(r.lean);
  const meta = e.extract.meta || {};
  const allsides = ratings.allsides;
  const mbfc = ratings.mbfc;
  const name = allsides?.name || meta.site || hostOf(meta.url);
  const levels = { low: 1, medium: 2, high: 3 };

  const ticks = [];
  if (allsides) ticks.push(h("span", { class: "spec-tick", style: `left:${(LEAN_POS[allsides.bias] + 100) / 2}%`, title: `AllSides: ${allsides.bias}` }, "A"));
  if (mbfc) ticks.push(h("span", { class: "spec-tick", style: `left:${(LEAN_POS[mbfc.bias] + 100) / 2 + (allsides && allsides.bias === mbfc.bias ? 4 : 0)}%`, title: `Media Bias/Fact Check: ${mbfc.bias}` }, "M"));

  return h(
    "div",
    { class: `verdict side-${side}` },
    h("p", { class: "verdict-kicker" }, e.mode === "selection" ? "The passage you selected reads" : "This article reads"),
    h("p", { class: "verdict-lean" }, r.lean),
    h(
      "div",
      { class: "conf", title: conf.reasons.join(" ") },
      h("span", { class: "pips", "aria-hidden": "true" }, [1, 2, 3].map((n) => h("i", { class: n <= levels[conf.level] ? "on" : "" }))),
      h("span", null, `${cap(conf.level)} confidence`),
      r.us_politics === "none" ? h("span", { class: "conf-tag" }, "Not a political story") : null,
      r.article_type === "opinion" || r.article_type === "editorial" ? h("span", { class: "conf-tag" }, TYPE_LABELS[r.article_type]) : null
    ),
    r.lean_evidence ? h("p", { class: "verdict-why" }, r.lean_evidence) : null,
    h(
      "div",
      { class: "spectrum", role: "img", "aria-label": `Spectrum from Left to Right. This article: ${r.lean}.` },
      h("div", { class: "spec-track" }, h("span", { class: "spec-lens", style: `left:${(r.lean_position + 100) / 2}%`, title: "This article" })),
      h("div", { class: "spec-ticks" }, ticks),
      h("div", { class: "spec-labels" }, LEAN_LABELS.map((l) => h("span", { class: l === r.lean ? "on" : "" }, l)))
    ),
    h(
      "ul",
      { class: "ratings" },
      allsides
        ? h("li", null, h("span", { class: "tick-key" }, "A"), h("span", { class: "r-body" }, ratingSentence(name, allsides, r.lean, "allsides")))
        : h("li", null, h("span", { class: "tick-key" }, "A"), h("span", { class: "r-body muted" }, "AllSides: this site isn't in your ratings list.")),
      mbfc
        ? h("li", null, h("span", { class: "tick-key" }, "M"), h("span", { class: "r-body" }, ratingSentence(name, mbfc, r.lean, "mbfc")))
        : null,
      h("li", null, h("span", { class: "tick-key" }, "="), h("span", { class: "r-body" }, compareNote(r.lean, allsides, mbfc), e.blind ? h("span", { class: "r-note" }, "The outlet's name was hidden during the check, so these ratings didn't affect the result.") : null))
    )
  );
}

/* ---------------- tabs ---------------- */

function renderWhy(e, conf) {
  const r = e.result;
  const wrap = h("div", { class: "tab-panel" });

  if (r.summary) wrap.append(section("In short", h("p", null, r.summary)));

  if (r.lean_signals.length) {
    wrap.append(
      section(
        "What points which way",
        h(
          "ul",
          { class: "signals" },
          r.lean_signals.map((s) =>
            h(
              "li",
              { class: `signal dir-${s.direction}` },
              h("span", { class: "signal-bar" }),
              h(
                "div",
                null,
                h("p", null, s.signal),
                h(
                  "div",
                  { class: "signal-meta" },
                  sidePill(s.direction, s.direction === "left" ? "Points left" : s.direction === "right" ? "Points right" : "Neutral"),
                  h("span", null, `${cap(s.strength)} strength`),
                  h("span", null, BASIS_LABELS[s.basis])
                )
              )
            )
          )
        ),
        r.lean_counter ? h("div", { class: "callout" }, h("strong", null, "Pointing the other way"), r.lean_counter) : null
      )
    );
  }

  wrap.append(
    section(
      "Why this confidence",
      h("ul", { class: "bullets" }, conf.reasons.map((x) => h("li", null, x)))
    )
  );

  const wc = e.wordcheck;
  if (wc) {
    const verdict =
      wc.lean === "none"
        ? "None of the tracked partisan phrases show up in the reporter's own words."
        : wc.lean === "mixed"
        ? "The reporter uses phrases from both sides."
        : `The reporter's own words lean ${wc.lean} on this list. ${leanBucket(r.lean) === wc.lean ? "That agrees with the lean above." : leanBucket(r.lean) === "center" ? "The full check still found the article balanced overall." : "That differs from the lean above, so look closely."}`;
    const termList = (arr) => (arr.length ? arr.map((t) => (t.count > 1 ? `${t.term} (${t.count})` : t.term)).join(", ") : "none");
    wrap.append(
      section(
        "Word check",
        h("p", { class: "sub" }, "A simple count of phrases one party uses far more than the other. It runs on its own, without AI, and skips anything in quotation marks."),
        h(
          "div",
          { class: "wc-row" },
          h("div", { class: "wc-side left" }, h("strong", null, String(wc.leftCount)), "left-coded", h("div", { class: "wc-terms" }, termList(wc.left))),
          h("div", { class: "wc-side right" }, h("strong", null, String(wc.rightCount)), "right-coded", h("div", { class: "wc-terms" }, termList(wc.right)))
        ),
        h("p", null, verdict)
      )
    );
  }

  if (r.main_frame && r.main_frame !== "other") {
    wrap.append(section("How the story is framed", h("p", null, h("strong", null, FRAMES[r.main_frame]), r.frame_note ? `. ${r.frame_note}` : "")));
  }

  return wrap;
}

function renderWording(e) {
  const r = e.result;
  const wrap = h("div", { class: "tab-panel" });

  wrap.append(
    section(
      `Flagged wording (${r.flags.length})`,
      r.flags.length
        ? h(
            "ul",
            { class: "items" },
            r.flags.map((p, i) =>
              h(
                "li",
                { class: "item" },
                locateButton(`p${i}`, p.phrase, p.severity),
                h("div", { class: "item-tags" }, h("span", { class: "pill", title: BIAS_TYPES[p.bias_type].help }, BIAS_TYPES[p.bias_type].label), h("span", { class: "pill" }, `${cap(p.severity)} concern`)),
                p.why ? h("p", null, p.why) : null,
                p.neutral_alternative ? h("p", { class: "alt" }, h("b", null, "More neutral: "), p.neutral_alternative) : null
              )
            )
          )
        : h("p", { class: "muted" }, "Nothing flagged. The wording reads as neutral for this type of article.")
    )
  );

  wrap.append(
    section(
      `Partisan terms (${r.partisan_terms.length})`,
      r.partisan_terms.length
        ? h(
            "ul",
            { class: "items" },
            r.partisan_terms.map((t, i) =>
              h(
                "li",
                { class: "item" },
                locateButton(`t${i}`, t.term, `term-${t.side}`),
                h("div", { class: "item-tags" }, sidePill(t.side, t.side === "left" ? "Left-coded" : "Right-coded")),
                t.neutral_alternative ? h("p", { class: "alt" }, h("b", null, "Neutral term: "), t.neutral_alternative) : null
              )
            )
          )
        : h("p", { class: "muted" }, "No partisan-coded terms in the reporter's own wording.")
    )
  );

  const used = [...new Set(r.flags.map((f) => f.bias_type))];
  if (used.length) {
    wrap.append(
      h(
        "details",
        { class: "more" },
        h("summary", null, "What these labels mean"),
        h("dl", { class: "glossary" }, used.map((k) => [h("dt", null, BIAS_TYPES[k].label), h("dd", null, BIAS_TYPES[k].help)])),
        h("p", { class: "hint" }, "Labels are based on AllSides' guide to 16 types of media bias.")
      )
    );
  }
  return wrap;
}

function renderSources(e) {
  const r = e.result;
  const wrap = h("div", { class: "tab-panel" });
  const counts = { left: 0, neutral: 0, right: 0 };
  r.voices.forEach((v) => counts[v.side]++);
  const total = r.voices.length;

  wrap.append(
    section(
      "Who gets a voice",
      h("p", { class: "sub" }, "Sorted by each speaker's political home, not by what they said here."),
      total
        ? h(
            "div",
            null,
            h(
              "div",
              { class: "voice-bar", role: "img", "aria-label": `${counts.left} left-leaning, ${counts.neutral} neutral, ${counts.right} right-leaning voices` },
              ["left", "neutral", "right"].map((k) => (counts[k] ? h("span", { class: `vb-${k}`, style: `flex:${counts[k]}` }, String(counts[k])) : null))
            ),
            h("div", { class: "voice-legend" }, h("span", null, `${counts.left} left-leaning`), h("span", null, `${counts.neutral} neutral`), h("span", null, `${counts.right} right-leaning`)),
            h(
              "ul",
              { class: "voices" },
              r.voices.map((v) => h("li", null, h("span", null, sidePill(v.side, v.side === "neutral" ? "N" : v.side === "left" ? "L" : "R"), " ", v.who), h("span", { class: "how" }, v.quoted_directly ? "quoted" : "paraphrased")))
            )
          )
        : h("p", { class: "muted" }, "No one is quoted or paraphrased."),
      h(
        "div",
        { class: "stats" },
        h("div", { class: "stat" }, h("strong", null, String(r.sourcing.named_sources)), h("span", null, "named sources")),
        h("div", { class: "stat" }, h("strong", null, String(r.sourcing.anonymous_sources)), h("span", null, "unnamed sources"))
      ),
      r.sourcing.note ? h("p", null, r.sourcing.note) : null
    )
  );

  if (r.figure_tone.length) {
    wrap.append(
      section(
        "Tone toward people and parties",
        h("p", { class: "sub" }, "How the reporter's own words treat them, not what others say about them."),
        h(
          "ul",
          { class: "items" },
          r.figure_tone.map((f) =>
            h("li", { class: "item" }, h("div", { class: "tone-row" }, h("span", { class: "tone-name" }, f.figure), h("span", { class: `pill tone-${f.tone}` }, cap(f.tone))), f.example ? h("p", null, f.example) : null)
          )
        )
      )
    );
  }
  return wrap;
}

function renderChecks(e) {
  const r = e.result;
  const wrap = h("div", { class: "tab-panel" });
  const fc = e.factchecks || {};

  wrap.append(
    section(
      `Claims to double-check (${r.unsupported_claims.length})`,
      r.unsupported_claims.length
        ? h(
            "ul",
            { class: "items" },
            r.unsupported_claims.map((c, i) =>
              h(
                "li",
                { class: "item" },
                locateButton(`c${i}`, c.quote, "claim", "claim"),
                c.issue ? h("p", null, c.issue) : null,
                Array.isArray(fc[i]) && fc[i].length
                  ? h(
                      "div",
                      { class: "factcheck" },
                      h("strong", null, "Fact-checkers have looked at something similar"),
                      fc[i].map((x) =>
                        h("p", null, `${x.publisher}${x.rating ? ` rated it “${x.rating}”` : ""}: `, h("a", { href: x.url, target: "_blank", rel: "noopener" }, x.title || "read the fact-check"))
                      ),
                      h("p", { class: "hint" }, "These matches may not be the exact same claim.")
                    )
                  : null
              )
            )
          )
        : h("p", { class: "muted" }, "No claims stood out as stated without evidence."),
      fc.error ? h("p", { class: "hint" }, `Fact-check lookup: ${fc.error}`) : null
    )
  );

  if (r.missing_context.length) {
    wrap.append(section("What's missing", h("ul", { class: "bullets" }, r.missing_context.map((m) => h("li", null, m)))));
  }
  if (r.reader_questions.length) {
    wrap.append(section("Questions to ask", h("ul", { class: "bullets" }, r.reader_questions.map((q) => h("li", null, q)))));
  }
  return wrap;
}

function renderScore(e) {
  const r = e.result;
  const wrap = h("div", { class: "tab-panel" });
  wrap.append(
    section(
      "Slant score",
      h("p", { class: "sub" }, "How strongly the article slants, whichever way it leans."),
      h("div", { class: "score-top" }, h("span", { class: "score-num" }, String(r.overall_score), h("span", { class: "score-of" }, " / 100")), h("span", { class: "score-word" }, scoreWord(r.overall_score))),
      h("div", { class: "meter", role: "img", "aria-label": `Slant score ${r.overall_score} out of 100` }, h("div", { class: "meter-fill", style: `width:${r.overall_score}%` })),
      h("p", null, `${TYPE_LABELS[r.article_type]}. ${r.type_note}`)
    )
  );

  if (r.dimensions.length) {
    wrap.append(
      section(
        "Breakdown",
        h("p", { class: "sub" }, "Tap a row to see why. 0 means no problem found."),
        h(
          "div",
          { class: "dims" },
          r.dimensions.map((d) =>
            h(
              "details",
              { class: "dim" },
              h(
                "summary",
                null,
                h("span", null, DIMENSION_LABELS[d.name]),
                h("span", { class: "dim-bar" }, h("span", { class: `dim-fill ${d.score >= 60 ? "hi" : d.score >= 30 ? "mid" : "lo"}`, style: `width:${Math.max(d.score, 3)}%` })),
                h("span", { class: "dim-score" }, d.score === 0 ? "None" : String(d.score))
              ),
              h("p", { class: "dim-note" }, d.note)
            )
          )
        )
      )
    );
  }

  const ex = e.extract;
  const coverageLine =
    e.mode === "selection"
      ? `Checked your selected passage (${ex.wordCount.toLocaleString()} words).`
      : ex.sampled
      ? `Long article: read about ${Math.round(ex.coverage * 100)}% of its ${ex.wordCount.toLocaleString()} words, from the start, middle and end.`
      : `Read the full article (${ex.wordCount.toLocaleString()} words).`;
  wrap.append(
    h(
      "p",
      { class: "footnote" },
      `${coverageLine} Checked ${timeAgo(e.at)} with ${blModelShort(e.model)}${e.blind ? " in blind mode" : ""}${e.second ? ", with a second check" : ""}. Automated checks can be wrong, so use this as a starting point for your own judgment.`
    )
  );
  return wrap;
}

/* ---------------- feedback ---------------- */

function renderFeedback(e) {
  let pick = null;
  const note = h("textarea", { placeholder: "Optional: why do you think so?" });
  const addTest = h("input", { type: "checkbox", checked: true });
  const btns = LEAN_LABELS.map((l) =>
    h("button", {
      type: "button",
      onclick: (ev) => {
        pick = l;
        btns.forEach((b) => b.classList.toggle("on", b === ev.currentTarget));
      },
    }, l)
  );
  return h(
    "div",
    { class: "feedback" },
    h("h3", null, "What lean would you give it?"),
    h("p", { class: "hint" }, `Bias Lens said ${e.result.lean}. Your answer is saved in this browser and can be exported from the test set page.`),
    h("div", { class: "lean-pick" }, btns),
    note,
    h("label", { class: "check" }, addTest, h("span", null, "Add this article to my test set")),
    h(
      "div",
      { class: "row" },
      h("button", { class: "btn small ghost", type: "button", onclick: () => { state.feedbackOpen = false; renderResult({ keepScroll: true }); } }, "Cancel"),
      h(
        "button",
        {
          class: "btn small primary",
          type: "button",
          onclick: async () => {
            if (!pick) return toast("Pick a lean first.");
            await saveFeedback(pick, note.value.trim(), addTest.checked);
          },
        },
        "Save"
      )
    )
  );
}

async function saveFeedback(userLean, note, addToTests) {
  const e = state.entry;
  const meta = e.extract.meta || {};
  const { feedback = [], testSet = [] } = await chrome.storage.local.get(["feedback", "testSet"]);
  feedback.push({ url: meta.url, title: meta.title, site: meta.site, tool: e.result.lean, user: userLean, note, model: e.model, blind: e.blind, at: Date.now() });

  if (addToTests) {
    let text = "";
    try {
      const ex = e.mode === "selection" ? null : await readPage(state.tab.id);
      text = ex?.text || "";
    } catch {}
    if (e.mode === "selection") text = state.lastSelectionText || "";
    if (text) {
      const id = "mine-" + (meta.url || Date.now());
      const item = { id, title: meta.title, site: meta.site, url: meta.url, date: meta.published || "", topic: "", expected: userLean, expectedScale: 5, text, origin: "mine", note };
      const at = testSet.findIndex((t) => t.id === id);
      if (at >= 0) testSet[at] = item;
      else testSet.push(item);
    } else {
      toast("Saved, but the article text couldn't be read again for the test set.");
    }
  }
  await chrome.storage.local.set({ feedback, testSet });
  state.feedbackOpen = false;
  renderResult({ keepScroll: true });
  toast(addToTests ? "Saved and added to your test set." : "Saved.");
}

/* ---------------- result ---------------- */

function renderResult({ keepScroll = false } = {}) {
  const e = state.entry;
  const r = e.result;
  const ratings = blOutletRatings(e.extract.meta?.url);
  const conf = leanConfidence(r, { wordCount: e.extract.wordCount, second: e.second });
  const root = $("result");
  const y = window.scrollY;
  root.replaceChildren();

  if (e.mode === "selection") root.append(h("p", { class: "notice" }, "This covers only the passage you selected."));
  if (r.us_politics === "none") root.append(h("p", { class: "notice" }, "Bias Lens is built for US politics, and this story isn't mainly about that. Take the lean with extra caution."));

  root.append(renderVerdict(e, conf, ratings));
  if (state.feedbackOpen) root.append(renderFeedback(e));

  const tabs = [
    ["why", "Why", () => renderWhy(e, conf)],
    ["wording", `Wording${r.flags.length + r.partisan_terms.length ? ` (${r.flags.length + r.partisan_terms.length})` : ""}`, () => renderWording(e)],
    ["sources", "Sources", () => renderSources(e)],
    ["checks", `Checks${r.unsupported_claims.length ? ` (${r.unsupported_claims.length})` : ""}`, () => renderChecks(e)],
    ["score", "Score", () => renderScore(e)],
  ];
  if (!tabs.some(([id]) => id === state.view)) state.view = "why";

  const bar = h("div", { class: "tabs", role: "tablist" });
  const panels = h("div", null);
  const select = (id) => {
    state.view = id;
    bar.querySelectorAll("button").forEach((b) => {
      const on = b.dataset.tab === id;
      b.classList.toggle("on", on);
      b.setAttribute("aria-selected", on ? "true" : "false");
      b.tabIndex = on ? 0 : -1;
    });
    panels.querySelectorAll("[data-panel]").forEach((p) => p.classList.toggle("hidden", p.dataset.panel !== id));
  };
  tabs.forEach(([id, label, make], idx) => {
    bar.append(
      h(
        "button",
        {
          role: "tab",
          dataset: { tab: id },
          onclick: () => select(id),
          onkeydown: (ev) => {
            if (ev.key !== "ArrowRight" && ev.key !== "ArrowLeft") return;
            const next = tabs[(idx + (ev.key === "ArrowRight" ? 1 : tabs.length - 1)) % tabs.length][0];
            select(next);
            bar.querySelector(`[data-tab="${next}"]`).focus();
          },
        },
        label
      )
    );
    const panel = make();
    panel.dataset.panel = id;
    panel.setAttribute("role", "tabpanel");
    panels.append(panel);
  });
  root.append(bar, panels);
  select(state.view);

  showView("result");
  syncHighlightUi();
  if (keepScroll) window.scrollTo(0, y);
}

function syncHighlightUi() {
  const t = $("hl-toggle");
  if (t) t.checked = state.highlightsOn;
  document.querySelectorAll("[data-locate]").forEach((btn) => {
    const missing = state.highlightsOn && !state.foundIds.has(btn.dataset.locate);
    btn.classList.toggle("missing", missing);
    const label = btn.querySelector(".locate");
    if (label) label.textContent = missing ? "Not found" : "Show";
  });
}

/* ---------------- highlighting ---------------- */

function highlightItems() {
  const r = state.entry.result;
  return [
    ...r.partisan_terms.map((t, i) => ({ id: `t${i}`, text: t.term, kind: "term", severity: t.side, tip: `Bias Lens: ${t.side}-coded term. Neutral: ${t.neutral_alternative}` })),
    ...r.flags.map((p, i) => ({ id: `p${i}`, text: p.phrase, kind: "phrase", severity: p.severity, tip: `Bias Lens (${BIAS_TYPES[p.bias_type].label}): ${p.why}` })),
    ...r.unsupported_claims.map((c, i) => ({ id: `c${i}`, text: c.quote, kind: "claim", severity: "claim", tip: `Bias Lens, check this: ${c.issue}` })),
  ];
}

async function applyHighlights() {
  if (!state.tab?.id || !state.entry) return;
  try {
    const found = await runInTab(state.tab.id, highlightOnPage, [highlightItems()]);
    state.foundIds = new Set(found || []);
    state.highlightsOn = true;
  } catch {
    state.foundIds = new Set();
    state.highlightsOn = false;
    toast("Couldn't highlight on this page.");
  }
  syncHighlightUi();
}

async function clearHighlights() {
  if (state.tab?.id) {
    try {
      await runInTab(state.tab.id, clearPageHighlights);
    } catch {}
  }
  state.highlightsOn = false;
  syncHighlightUi();
}

async function locate(id) {
  if (!state.highlightsOn) await applyHighlights();
  if (!state.foundIds.has(id)) {
    toast("That wording isn't on the page exactly as quoted.");
    return;
  }
  try {
    let ok = await runInTab(state.tab.id, scrollToHighlight, [id]);
    if (!ok) {
      await applyHighlights();
      if (state.foundIds.has(id)) ok = await runInTab(state.tab.id, scrollToHighlight, [id]);
    }
  } catch {}
}

/* ---------------- copy report ---------------- */

async function copyReport() {
  const e = state.entry;
  const r = e.result;
  const m = e.extract.meta || {};
  const { allsides, mbfc } = blOutletRatings(m.url);
  const conf = leanConfidence(r, { wordCount: e.extract.wordCount, second: e.second });
  const wc = e.wordcheck;
  const lines = [
    `Bias Lens report: ${m.title || "Untitled"}`,
    `${m.site || ""}${m.author ? `, by ${m.author}` : ""}`,
    m.url || "",
    "",
    `Lean of this article: ${r.lean} (${conf.level} confidence)`,
    `Why: ${r.lean_evidence}`,
    r.lean_counter ? `Pointing the other way: ${r.lean_counter}` : "",
    `Confidence: ${conf.reasons.join(" ")}`,
    `AllSides rating: ${allsides ? `${allsides.name}${allsides.section === "opinion" ? " opinion" : ""}, ${allsides.bias}` : "not in the list"}`,
    `Media Bias/Fact Check rating: ${mbfc ? `${mbfc.bias}, ${mbfc.factual} factual reporting` : "not in the list"}`,
    `How it was checked: ${e.blind ? "blind (outlet name hidden)" : "outlet rating shared as background"}, ${blModelShort(e.model)}${e.second ? `, second check said ${e.second.lean}` : ""}`,
    `US politics: ${r.us_politics}. Type: ${TYPE_LABELS[r.article_type]}. Main frame: ${FRAMES[r.main_frame]}.`,
    `Slant score: ${r.overall_score}/100 (${scoreWord(r.overall_score)})`,
    "",
    r.summary,
  ].filter((x, i) => x !== "" || i === 3 || i === 13);
  if (r.lean_signals.length) {
    lines.push("", "Signals:");
    r.lean_signals.forEach((s) => lines.push(`- [${s.direction}, ${s.strength}, ${BASIS_LABELS[s.basis].toLowerCase()}] ${s.signal}`));
  }
  if (wc) {
    lines.push("", `Word check (no AI): ${wc.leftCount} left-coded, ${wc.rightCount} right-coded${wc.left.length || wc.right.length ? ` (${[...wc.left, ...wc.right].map((t) => t.term).join(", ")})` : ""}`);
  }
  if (r.voices.length) {
    lines.push("", "Voices:");
    r.voices.forEach((v) => lines.push(`- ${v.who} (${v.side}${v.quoted_directly ? "" : ", paraphrased"})`));
  }
  lines.push("", `Sources: ${r.sourcing.named_sources} named, ${r.sourcing.anonymous_sources} unnamed. ${r.sourcing.note}`);
  if (r.partisan_terms.length) {
    lines.push("", "Partisan terms:");
    r.partisan_terms.forEach((t) => lines.push(`- "${t.term}" (${t.side}-coded). Neutral: ${t.neutral_alternative}`));
  }
  if (r.figure_tone.length) {
    lines.push("", "Tone toward people and parties:");
    r.figure_tone.forEach((f) => lines.push(`- ${f.figure}: ${f.tone}. ${f.example}`));
  }
  lines.push("", "Breakdown:", ...r.dimensions.map((d) => `- ${DIMENSION_LABELS[d.name]}: ${d.score}. ${d.note}`));
  if (r.flags.length) {
    lines.push("", "Flagged wording:");
    r.flags.forEach((p) => lines.push(`- "${p.phrase}" [${BIAS_TYPES[p.bias_type].label}]: ${p.why}${p.neutral_alternative ? ` More neutral: ${p.neutral_alternative}` : ""}`));
  }
  if (r.unsupported_claims.length) {
    lines.push("", "Claims to double-check:");
    r.unsupported_claims.forEach((c) => lines.push(`- "${c.quote}": ${c.issue}`));
  }
  if (r.missing_context.length) {
    lines.push("", "What's missing:");
    r.missing_context.forEach((x) => lines.push(`- ${x}`));
  }
  try {
    await navigator.clipboard.writeText(lines.join("\n").trim());
    toast("Report copied.");
  } catch {
    toast("Couldn't copy. Try again.");
  }
}

/* ---------------- context-menu requests ---------------- */

async function consumePending() {
  const { pendingRequest } = await chrome.storage.session.get("pendingRequest");
  if (!pendingRequest || Date.now() - pendingRequest.at > 15000) return;
  await chrome.storage.session.remove("pendingRequest");
  if (!state.tab || state.tab.id !== pendingRequest.tabId) await loadTab();
  analyze(pendingRequest.mode, pendingRequest.selectionText);
}

/* ---------------- functions injected into the page ---------------- */
// These run inside the article's tab, so each must be self-contained.
// extractArticle uses Readability, which readPage() injects first.

function extractArticle(budget) {
  const clean = (s) => (s || "").replace(/\s+/g, " ").trim();
  const attr = (sel, a = "content") => {
    const el = document.querySelector(sel);
    return el ? clean(el.getAttribute(a) || "") : "";
  };
  const textOf = (sel) => {
    const el = document.querySelector(sel);
    return el ? clean(el.innerText || el.textContent) : "";
  };

  // Structured data (most news sites publish this)
  let ld = null;
  for (const s of document.querySelectorAll('script[type="application/ld+json"]')) {
    let data;
    try {
      data = JSON.parse(s.textContent);
    } catch {
      continue;
    }
    const queue = [data];
    while (queue.length && !ld) {
      const it = queue.shift();
      if (!it || typeof it !== "object") continue;
      if (Array.isArray(it)) {
        queue.push(...it);
        continue;
      }
      if (it["@graph"]) queue.push(...[].concat(it["@graph"]));
      const t = [].concat(it["@type"] || []).join(" ");
      if (/Article|BlogPosting|Review|Report/i.test(t)) ld = it;
    }
    if (ld) break;
  }
  ld = ld || {};

  const ldAuthor = []
    .concat(ld.author || [])
    .map((a) => (typeof a === "string" ? a : a && a.name))
    .filter(Boolean)
    .join(", ");
  let author = clean(
    ldAuthor || attr('meta[name="author"]') || attr('meta[name="byl"]') || textOf('[rel="author"]') || textOf('[itemprop="author"]') || textOf('[class*="byline"]')
  ).replace(/^by\s+/i, "");
  if (/^https?:/i.test(author) || author.length > 120) author = "";

  const domain = location.hostname.replace(/^www\./, "");
  const meta = {
    title: clean(attr('meta[property="og:title"]') || ld.headline || textOf("h1") || document.title),
    site: clean(attr('meta[property="og:site_name"]') || (ld.publisher && ld.publisher.name) || domain),
    author,
    published: attr('meta[property="article:published_time"]') || clean(typeof ld.datePublished === "string" ? ld.datePublished : "") || attr("time[datetime]", "datetime"),
    description: attr('meta[name="description"]') || attr('meta[property="og:description"]'),
    domain,
    url: location.href,
  };

  const JUNK =
    "nav,aside,footer,figure,figcaption,form,button,[role='navigation'],[role='complementary'],[aria-hidden='true'],[class*='related'],[class*='newsletter'],[class*='promo'],[class*='share'],[class*='advert'],[class*='comments'],#comments,[class*='recommend'],[class*='trending'],[class*='teaser'],[class*='also-read'],[class*='more-from'],[class*='read-more'],[class*='sidebar'],[class*='widget'],[class*='outbrain'],[class*='taboola'],[class*='most-read'],[class*='breaking-news-banner']";
  // Cookie, consent and paywall boxes. These are removed from a copy of the page before reading.
  const CONSENT =
    "[id*='cookie' i],[class*='cookie' i],[id*='consent' i],[class*='consent' i],[id*='gdpr' i],[class*='gdpr' i],[id^='onetrust' i],[class*='onetrust' i],[id*='didomi' i],[class*='didomi' i],[id^='sp_message' i],[class*='sp_message' i],[id*='truste' i],[class*='truste' i],[class*='qc-cmp' i],[id*='qc-cmp' i],[class*='privacy-banner' i],[class*='privacy-manager' i],[id*='privacy-manager' i],[class*='paywall' i],[id*='paywall' i],[class*='tp-modal' i],[class*='tp-backdrop' i],[class*='fc-consent' i]";

  const collect = (root, isLive) => {
    const seen = new Set();
    const out = [];
    root.querySelectorAll("p, h2, h3, h4, li, blockquote, pre").forEach((el) => {
      if (isLive) {
        const junk = el.closest(JUNK);
        if (junk && root.contains(junk) && junk !== root) return;
      }
      if (el.closest(CONSENT)) return;
      if (el.matches("li, blockquote") && el.querySelector("p")) return;
      const t = clean(isLive ? el.innerText || el.textContent : el.textContent);
      const isHead = /^H[2-4]$/.test(el.tagName);
      if (!t || (!isHead && t.length < 25) || seen.has(t)) return;
      // Skip "related story" promo lines: short blocks that are mostly link text, or all-caps link headlines.
      if (!isHead && t.length < 300) {
        let linkLen = 0;
        el.querySelectorAll("a").forEach((a) => (linkLen += clean(a.textContent).length));
        if (linkLen / t.length > 0.7) return;
        if (el.querySelector("a") && t.length > 20 && t === t.toUpperCase() && /[A-Z]/.test(t)) return;
      }
      seen.add(t);
      out.push(isHead ? `## ${t}` : t);
    });
    return out;
  };
  const words = (arr) => (arr.join(" ").match(/\S+/g) || []).length;

  // 1. Readability (the engine behind Firefox Reader View), on a copy with consent boxes removed.
  let blocks = [];
  let method = "reader";
  let readerable = true;
  try {
    const copy = document.cloneNode(true);
    copy.querySelectorAll(CONSENT).forEach((el) => {
      if (!/^(HTML|BODY|MAIN|ARTICLE)$/.test(el.tagName)) el.remove();
    });
    if (typeof isProbablyReaderable === "function") readerable = isProbablyReaderable(copy, { minContentLength: 120 });
    if (typeof Readability === "function") {
      const art = new Readability(copy, { charThreshold: 400 }).parse();
      if (art && art.content) {
        const d = new DOMParser().parseFromString(art.content, "text/html");
        blocks = collect(d.body, false);
        if (words(blocks) < 80 && art.textContent) {
          blocks = art.textContent.split(/\n+/).map(clean).filter((t) => t.length >= 25);
        }
      }
    }
  } catch {}

  // 2. The site's own structured article text, when it's longer.
  if (typeof ld.articleBody === "string" && ld.articleBody.length > 600) {
    const ldBlocks = ld.articleBody.split(/\n+/).map(clean).filter((t) => t.length >= 25);
    if (words(ldBlocks) > words(blocks) * 1.25) {
      blocks = ldBlocks;
      method = "structured";
    }
  }

  // 3. Fallback: find the element with the most paragraph text on the live page.
  if (words(blocks) < 150) {
    const paraLen = (root) => {
      let n = 0;
      root.querySelectorAll("p").forEach((p) => {
        const t = p.innerText || "";
        if (t.length > 40 && !p.closest(JUNK) && !p.closest(CONSENT)) n += t.length;
      });
      return n;
    };
    const candidates = new Set(
      document.querySelectorAll("article, main, [role='main'], [itemprop='articleBody'], [class*='article-body'], [class*='articleBody'], [class*='story-body'], [class*='post-content'], [class*='entry-content']")
    );
    const byParent = new Map();
    document.querySelectorAll("p").forEach((p) => {
      const parent = p.parentElement;
      if (parent && !p.closest(CONSENT)) byParent.set(parent, (byParent.get(parent) || 0) + (p.innerText || "").length);
    });
    let bestParent = null;
    let bestLen = 0;
    byParent.forEach((len, el) => {
      if (len > bestLen) {
        bestLen = len;
        bestParent = el;
      }
    });
    if (bestParent) candidates.add(bestParent);
    const scored = [...candidates].map((el) => ({ el, score: paraLen(el), size: (el.innerText || "").length }));
    const max = Math.max(0, ...scored.map((c) => c.score));
    const root = max > 0 ? scored.filter((c) => c.score >= max * 0.85).sort((a, b) => a.size - b.size)[0].el : document.body;
    const fb = collect(root, true);
    if (words(fb) > words(blocks)) {
      blocks = fb;
      method = "fallback";
    }
  }

  const full = blocks.join("\n\n");
  const wordCount = (full.match(/\S+/g) || []).length;

  // Is this really an article?
  const lower = full.toLowerCase();
  const consentHits = (lower.match(/\b(cookies?|consent|privacy (policy|settings|choices)|personal (data|information)|our partners|vendors|opt[ -]out|legitimate interest|tracking technolog\w*|advertising preferences|manage (settings|preferences))\b/g) || []).length;
  const paywallHit = /(subscribe (now )?to (continue|keep) reading|already a subscriber|to continue reading,? (please )?(log in|sign in|subscribe)|this (article|content) is (only )?(available|for) (to )?subscribers|create a free account to continue)/i.test(lower);
  let problem = "none";
  if (wordCount < 120) problem = "too_short";
  if (consentHits >= 4 && consentHits / Math.max(wordCount, 1) > 0.02 && wordCount < 900) problem = "cookie_notice";
  else if (paywallHit && wordCount < 450) problem = "paywall";
  else if (!readerable && wordCount < 200) problem = "not_an_article";

  // Long articles: keep the start, middle and end.
  let text = full;
  let sampled = false;
  let coverage = 1;
  if (full.length > budget) {
    sampled = true;
    const n = blocks.length;
    let hEnd = 0;
    let usedH = 0;
    while (hEnd < n && usedH + blocks[hEnd].length <= budget * 0.5) usedH += blocks[hEnd++].length + 2;
    if (hEnd === 0) {
      text = full.slice(0, budget);
      coverage = budget / full.length;
    } else {
      let tStart = n;
      let usedT = 0;
      while (tStart - 1 > hEnd && usedT + blocks[tStart - 1].length <= budget * 0.25) usedT += blocks[--tStart].length + 2;
      const mStart = Math.max(hEnd, Math.floor(n * 0.45));
      let mEnd = mStart;
      let usedM = 0;
      while (mEnd < tStart && usedM + blocks[mEnd].length <= budget * 0.25) usedM += blocks[mEnd++].length + 2;
      const gap = "[… part of the article skipped …]";
      const parts = [blocks.slice(0, hEnd).join("\n\n")];
      if (mStart > hEnd && mEnd > mStart) parts.push(gap);
      if (mEnd > mStart) parts.push(blocks.slice(mStart, mEnd).join("\n\n"));
      if (tStart > Math.max(mEnd, hEnd)) parts.push(gap);
      if (tStart < n) parts.push(blocks.slice(tStart).join("\n\n"));
      text = parts.join("\n\n");
      coverage = Math.min(1, (usedH + usedM + usedT) / full.length);
    }
  }

  const selection = (window.getSelection ? String(window.getSelection()) : "").trim().slice(0, budget);
  return { meta, text, wordCount, sampled, coverage, selection, problem, method };
}

function highlightOnPage(items) {
  const ATTR = "data-bias-lens";

  // Remove old highlights
  document.querySelectorAll(`mark[${ATTR}]`).forEach((m) => {
    const parent = m.parentNode;
    if (!parent) return;
    while (m.firstChild) parent.insertBefore(m.firstChild, m);
    parent.removeChild(m);
    parent.normalize();
  });

  if (!document.getElementById("bias-lens-style")) {
    const st = document.createElement("style");
    st.id = "bias-lens-style";
    st.textContent = `
      mark[${ATTR}]{background:rgba(214,170,40,.30)!important;color:inherit!important;border-radius:2px;padding:0 1px;box-shadow:inset 0 -2px 0 #c9a227;cursor:help}
      mark[${ATTR}].bl-high{background:rgba(214,92,86,.28)!important;box-shadow:inset 0 -2px 0 #d65c56}
      mark[${ATTR}].bl-low{background:rgba(92,148,196,.22)!important;box-shadow:inset 0 -2px 0 #5c94c4}
      mark[${ATTR}].bl-term.bl-left{background:rgba(92,148,196,.26)!important;box-shadow:inset 0 -2px 0 #3f7fb8}
      mark[${ATTR}].bl-term.bl-right{background:rgba(192,100,60,.26)!important;box-shadow:inset 0 -2px 0 #c0643c}
      mark[${ATTR}].bl-claim{background:rgba(140,122,166,.14)!important;box-shadow:none;border-bottom:2px dashed #8c7aa6}
      mark[${ATTR}].bl-pulse{animation:bl-pulse 1.8s ease-out}
      @keyframes bl-pulse{0%{outline:3px solid rgba(45,98,168,1);outline-offset:2px}100%{outline:3px solid rgba(45,98,168,0);outline-offset:10px}}
      @media (prefers-reduced-motion: reduce){mark[${ATTR}].bl-pulse{animation:none;outline:3px solid #2d62a8}}`;
    (document.head || document.documentElement).appendChild(st);
  }

  const QUOTES1 = "‘’‚‛′`´";
  const QUOTES2 = "“”„‟″";
  const DASHES = "‐‑‒–—―";
  const normChar = (c) => {
    if (/\s/.test(c)) return " ";
    if (QUOTES1.includes(c)) return "'";
    if (QUOTES2.includes(c)) return '"';
    if (DASHES.includes(c)) return "-";
    return c.toLowerCase()[0];
  };
  const norm = (s) => {
    let out = "";
    for (const ch of s) {
      const c = normChar(ch);
      if (c === " " && (out === "" || out.endsWith(" "))) continue;
      out += c;
    }
    return out.trim();
  };

  // Index every visible-ish text node into one normalized string
  const SKIP = "script,style,noscript,textarea,select,option,svg,canvas,iframe,[contenteditable],#bias-lens-style";
  const nodes = [];
  const hay = [];
  const map = []; // pairs: node index, offset
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
    acceptNode(n) {
      const p = n.parentElement;
      if (!p || !n.nodeValue || p.closest(SKIP)) return NodeFilter.FILTER_REJECT;
      return NodeFilter.FILTER_ACCEPT;
    },
  });
  let last = " ";
  let node;
  while ((node = walker.nextNode())) {
    const v = node.nodeValue;
    const ni = nodes.push(node) - 1;
    for (let i = 0; i < v.length; i++) {
      const c = normChar(v[i]);
      if (c === " " && last === " ") continue;
      hay.push(c);
      map.push(ni, i);
      last = c;
    }
  }
  const H = hay.join("");
  const isWord = (c) => !!c && /[\p{L}\p{N}]/u.test(c);

  const findAll = (needle, limit) => {
    const out = [];
    let from = 0;
    while (out.length < limit) {
      const i = H.indexOf(needle, from);
      if (i === -1) break;
      const e = i + needle.length;
      const okStart = !isWord(needle[0]) || !isWord(H[i - 1]);
      const okEnd = !isWord(needle[needle.length - 1]) || !isWord(H[e]);
      if (okStart && okEnd) out.push(i);
      from = i + 1;
    }
    return out;
  };

  const taken = [];
  const overlaps = (s, e) => taken.some(([a, b]) => s < b && e > a);
  const ranges = [];
  const found = [];

  const ordered = [...items].sort((a, b) => (b.text || "").length - (a.text || "").length);
  for (const item of ordered) {
    const limit = item.kind === "claim" ? 1 : 3;
    let needle = norm(item.text || "");
    if (needle.length < 2) continue;
    let pos = findAll(needle, limit);
    if (!pos.length) {
      const stripped = needle.replace(/^["'\s.,;:!?-]+|["'\s.,;:!?-]+$/g, "");
      if (stripped.length > 2 && stripped !== needle) {
        needle = stripped;
        pos = findAll(needle, limit);
      }
    }
    if (!pos.length && needle.length > 70) {
      needle = needle.slice(0, 60).replace(/\s+\S*$/, "");
      pos = findAll(needle, 1);
    }
    let hit = false;
    for (const s of pos) {
      const e = s + needle.length;
      if (overlaps(s, e)) {
        // Already inside (or around) another highlight: point this item at that one.
        const other = ranges.find((r) => s < r.e && e > r.s);
        if (other) {
          other.also.push(item.id);
          hit = true;
        }
        continue;
      }
      taken.push([s, e]);
      ranges.push({ s, e, item, also: [] });
      hit = true;
    }
    if (hit) found.push(item.id);
  }

  // Wrap from the end of the document backwards so earlier offsets stay valid
  ranges.sort((a, b) => b.s - a.s);
  for (const { s, e, item, also } of ranges) {
    const segs = [];
    for (let k = s; k < e; k++) {
      const ni = map[2 * k];
      const off = map[2 * k + 1];
      const lastSeg = segs[segs.length - 1];
      if (lastSeg && lastSeg.ni === ni) lastSeg.b = off + 1;
      else segs.push({ ni, a: off, b: off + 1 });
    }
    for (let j = segs.length - 1; j >= 0; j--) {
      const { ni, a, b } = segs[j];
      const n = nodes[ni];
      if (!n.parentNode || a >= n.nodeValue.length) continue;
      let target = a > 0 ? n.splitText(a) : n;
      if (b - a < target.nodeValue.length) target.splitText(b - a);
      if (!target.nodeValue.trim()) continue;
      const mark = document.createElement("mark");
      mark.setAttribute(ATTR, item.id);
      if (also.length) mark.setAttribute("data-bias-lens-also", also.join(" "));
      mark.className = `bl-${item.kind} bl-${item.severity}`;
      mark.title = item.tip;
      target.parentNode.insertBefore(mark, target);
      mark.appendChild(target);
    }
  }
  return found;
}

function clearPageHighlights() {
  document.querySelectorAll("mark[data-bias-lens]").forEach((m) => {
    const parent = m.parentNode;
    if (!parent) return;
    while (m.firstChild) parent.insertBefore(m.firstChild, m);
    parent.removeChild(m);
    parent.normalize();
  });
  document.getElementById("bias-lens-style")?.remove();
}

function scrollToHighlight(id) {
  const marks = [...document.querySelectorAll(`mark[data-bias-lens="${id}"], mark[data-bias-lens-also~="${id}"]`)];
  const target = marks.find((m) => m.getClientRects().length) || marks[0];
  if (!target) return false;
  target.scrollIntoView({ behavior: "smooth", block: "center" });
  marks.forEach((m) => {
    m.classList.remove("bl-pulse");
    void m.offsetWidth;
    m.classList.add("bl-pulse");
  });
  return true;
}

/* ---------------- startup ---------------- */

async function init() {
  const win = await chrome.windows.getCurrent();
  state.windowId = win.id;

  const again = () => analyze(state.lastRequest.mode, state.lastRequest.selectionText);
  $("analyze-btn").addEventListener("click", () => analyze("page"));
  $("analyze-sel-btn").addEventListener("click", () => analyze("selection"));
  $("unreadable-sel").addEventListener("click", () => analyze("selection"));
  $("unreadable-retry").addEventListener("click", again);
  $("retry-btn").addEventListener("click", again);
  $("again-btn").addEventListener("click", again);
  $("copy-btn").addEventListener("click", copyReport);
  $("feedback-btn").addEventListener("click", () => {
    if (!state.entry) return;
    state.feedbackOpen = !state.feedbackOpen;
    renderResult({ keepScroll: !state.feedbackOpen });
    if (state.feedbackOpen) document.querySelector(".feedback")?.scrollIntoView({ behavior: "smooth", block: "center" });
  });
  $("hl-toggle").addEventListener("change", (e) => (e.target.checked ? applyHighlights() : clearHighlights()));
  $("settings-btn").addEventListener("click", () => chrome.runtime.openOptionsPage());
  document.addEventListener("click", (e) => {
    if (e.target.closest("[data-open-settings]")) {
      e.preventDefault();
      chrome.runtime.openOptionsPage();
    }
  });

  chrome.tabs.onActivated.addListener(({ windowId }) => {
    if (windowId === state.windowId) loadTab();
  });
  chrome.tabs.onUpdated.addListener((tabId, info, tab) => {
    if (!tab.active || tab.windowId !== state.windowId) return;
    if (info.url && urlKey(info.url) !== urlKey(state.tab?.url)) loadTab();
    else if (info.status === "complete" && state.entry && state.highlightsOn) applyHighlights();
    else if (info.title && !state.entry && !state.inFlight) renderPageCard({ site: hostOf(tab.url), title: tab.title });
  });
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "session" && changes.pendingRequest?.newValue) consumePending();
    if (area === "local" && (changes.apiKey || changes.blindMode)) refreshIdle();
  });

  await loadTab();
  await consumePending();
}

if (typeof chrome !== "undefined" && chrome.tabs) init();
