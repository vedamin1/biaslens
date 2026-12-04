// Bias Lens test set page

const $ = (id) => document.getElementById(id);
const t = { mine: [], results: {}, feedback: [], running: false, stop: false };

function h(tag, props, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === "class") el.className = v;
    else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? "" : v);
  }
  for (const c of children.flat()) {
    if (c == null || c === false) continue;
    el.append(c instanceof Node ? c : String(c));
  }
  return el;
}

function toast(msg) {
  const el = $("toast");
  el.textContent = msg;
  el.classList.remove("hidden");
  clearTimeout(toast._t);
  toast._t = setTimeout(() => el.classList.add("hidden"), 2400);
}

function cases() {
  const which = $("which").value;
  if (which === "starter") return BL_STARTER_SET;
  if (which === "mine") return t.mine;
  return [...BL_STARTER_SET, ...t.mine];
}

// hit: right answer. near: right side but one step off (5-step labels only). miss: wrong side.
function grade(c, lean) {
  if (!lean) return null;
  if (c.expectedScale === 3) return leanBucket(lean) === leanBucket(c.expected) ? "hit" : "miss";
  if (lean === c.expected) return "hit";
  const steps = Math.abs(LEAN_LABELS.indexOf(lean) - LEAN_LABELS.indexOf(c.expected));
  return leanBucket(lean) === leanBucket(c.expected) || steps === 1 ? "near" : "miss";
}

const GRADE_TEXT = { hit: "Right", near: "Close", miss: "Wrong" };

function hostOf(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

/* ---------------- rendering ---------------- */

function render() {
  const list = cases();
  const model = $("model").value;

  // Scores
  let done = 0, hit = 0, near = 0, miss = 0;
  for (const c of list) {
    const r = t.results[c.id];
    const g = r && grade(c, r.lean);
    if (!g) continue;
    done++;
    if (g === "hit") hit++;
    else if (g === "near") near++;
    else miss++;
  }
  const pct = (n) => (done ? `${Math.round((n / done) * 100)}%` : "–");
  $("scores").replaceChildren(
    h("div", { class: "score" }, h("strong", null, `${done} / ${list.length}`), h("span", null, "articles checked")),
    h("div", { class: "score" }, h("strong", null, pct(hit)), h("span", null, `right (${hit})`)),
    h("div", { class: "score" }, h("strong", null, pct(hit + near)), h("span", null, `right side or one step off (${hit + near})`)),
    h("div", { class: "score" }, h("strong", null, pct(miss)), h("span", null, `wrong (${miss})`))
  );

  // Cost note
  const todo = $("scope").value === "all" ? list : list.filter((c) => !t.results[c.id]);
  const cost = todo.reduce((s, c) => s + blEstimateCost(model, Math.min(c.text.length, BL_TEXT_BUDGET)), 0);
  $("run-note").textContent = todo.length
    ? `${todo.length} article${todo.length === 1 ? "" : "s"} to check, about $${cost < 0.1 ? cost.toFixed(3) : cost.toFixed(2)} with ${blModelShort(model)}.`
    : "Every article here already has a result. Pick “All of them again” to rerun.";

  // Rows
  $("rows").replaceChildren(
    ...list.map((c) => {
      const r = t.results[c.id];
      const g = r && grade(c, r.lean);
      return h(
        "tr",
        null,
        h(
          "td",
          { class: "t" },
          c.url ? h("a", { href: c.url, target: "_blank", rel: "noopener" }, c.title || "Untitled") : c.title || "Untitled",
          c.origin === "mine" ? h("span", { class: "tag" }, "mine") : null,
          h("span", { class: "site" }, [c.site, c.date ? c.date.slice(0, 10) : "", c.topic].filter(Boolean).join(", ")),
          r?.evidence ? h("div", { class: "why" }, r.evidence) : null,
          r?.error ? h("div", { class: "why" }, `Error: ${r.error}`) : null
        ),
        h("td", null, c.expected, c.expectedScale === 3 ? h("span", { class: "tag", title: "AllSides labels these as Left, Center or Right only" }, "3-way") : null),
        h("td", null, r?.lean || (r?.running ? "…" : "")),
        h("td", null, r?.conf ? r.conf[0].toUpperCase() + r.conf.slice(1) : ""),
        h("td", null, g ? h("span", { class: `res ${g}` }, GRADE_TEXT[g]) : r?.running ? h("span", { class: "res wait" }, "Checking") : "")
      );
    })
  );

  renderMatrix(list);
  renderFeedback();
}

function renderMatrix(list) {
  const B = ["left", "center", "right"];
  const name = { left: "Left", center: "Center", right: "Right" };
  const m = {};
  B.forEach((a) => B.forEach((b) => (m[a + b] = 0)));
  let wrongLeft = 0, wrongRight = 0, total = 0;
  for (const c of list) {
    const r = t.results[c.id];
    if (!r?.lean) continue;
    const exp = leanBucket(c.expected);
    const got = leanBucket(r.lean);
    m[exp + got]++;
    total++;
    if (exp !== got) {
      if (LEAN_POS[r.lean] < LEAN_POS[c.expected]) wrongLeft++;
      else wrongRight++;
    }
  }
  $("matrix").replaceChildren(
    h("thead", null, h("tr", null, h("th", null, "Answer ↓ / Bias Lens →"), B.map((b) => h("th", null, name[b])))),
    h("tbody", null, B.map((a) => h("tr", null, h("th", null, name[a]), B.map((b) => h("td", { class: a === b ? "diag" : "" }, String(m[a + b]))))))
  );
  const notes = [];
  if (!total) notes.push("Run a test to fill this in. Each row is the right answer, each column is what Bias Lens said, and the shaded boxes are correct.");
  else {
    notes.push(`The shaded boxes are correct answers. Everything else is a miss.`);
    if (wrongLeft + wrongRight) {
      notes.push(
        `When it misses, it guesses too far left ${wrongLeft} time${wrongLeft === 1 ? "" : "s"} and too far right ${wrongRight} time${wrongRight === 1 ? "" : "s"}.` +
          (Math.abs(wrongLeft - wrongRight) >= 3 ? ` That's lopsided, which hints the checker itself may tilt ${wrongLeft > wrongRight ? "left" : "right"}.` : " That's fairly even, so there's no clear tilt.")
      );
    }
    const centerMiss = m.leftcenter + m.rightcenter;
    if (centerMiss >= 3) notes.push(`${centerMiss} left or right articles were called Center. Calling slanted articles balanced is the most common miss for tools like this.`);
  }
  $("matrix-notes").replaceChildren(...notes.map((n) => h("p", null, n)));
}

function renderFeedback() {
  const rows = [...t.feedback].reverse();
  $("fb-rows").replaceChildren(
    ...(rows.length
      ? rows.map((f) =>
          h(
            "tr",
            null,
            h("td", { class: "t" }, f.url ? h("a", { href: f.url, target: "_blank", rel: "noopener" }, f.title || f.url) : f.title, h("span", { class: "site" }, `${f.site || ""}, ${new Date(f.at).toLocaleDateString()}`)),
            h("td", null, f.tool),
            h("td", null, f.user),
            h("td", null, f.note || "")
          )
        )
      : [h("tr", null, h("td", { colspan: "4", class: "muted" }, "No answers yet. Use “Is this right?” in the side panel after a check."))])
  );
}

/* ---------------- running ---------------- */

async function runOne(c, settings) {
  const site = (c.site || "").replace(/\s*\(.*?\)\s*/g, " ").split(" - ")[0].trim();
  const meta = { title: c.title, site, url: c.url, published: c.date, description: "", domain: hostOf(c.url) };
  const text = c.text.length > BL_TEXT_BUDGET ? c.text.slice(0, BL_TEXT_BUDGET) : c.text;
  t.results[c.id] = { running: true };
  render();
  try {
    const out = await blCheckText({ settings, meta, text, sampled: c.text.length > BL_TEXT_BUDGET, coverage: Math.min(1, BL_TEXT_BUDGET / c.text.length) });
    const r = out.result;
    const conf = leanConfidence(r, { wordCount: out.wordCount });
    t.results[c.id] = r.readable
      ? { lean: r.lean, conf: conf.level, evidence: r.lean_evidence, model: settings.model, at: Date.now() }
      : { error: TEXT_PROBLEMS[r.problem] || "Couldn't read the text.", model: settings.model, at: Date.now() };
  } catch (err) {
    t.results[c.id] = { error: err.message, model: settings.model, at: Date.now() };
    if (/rejected|credits|isn't allowed/i.test(err.message)) t.stop = true;
  }
  await chrome.storage.local.set({ testResults: t.results });
  render();
}

async function run() {
  if (t.running) return;
  const base = await blGetSettings();
  if (!base.apiKey) return toast("Add your API key in Settings first.");
  const settings = { ...base, model: $("model").value, blindMode: true, doubleCheck: false };
  const list = cases();
  const todo = $("scope").value === "all" ? list : list.filter((c) => !t.results[c.id] || t.results[c.id].error);
  if (!todo.length) return toast("Nothing to run.");

  t.running = true;
  t.stop = false;
  $("run-btn").disabled = true;
  $("stop-btn").classList.remove("hidden");

  const queue = [...todo];
  const worker = async () => {
    while (queue.length && !t.stop) await runOne(queue.shift(), settings);
  };
  await Promise.all([worker(), worker()]);

  for (const c of todo) if (t.results[c.id]?.running) delete t.results[c.id];
  await chrome.storage.local.set({ testResults: t.results });
  t.running = false;
  $("run-btn").disabled = false;
  $("stop-btn").classList.add("hidden");
  render();
  toast(t.stop ? "Stopped." : "Test finished.");
}

/* ---------------- export ---------------- */

function csv(rows) {
  const esc = (v) => {
    const s = String(v ?? "");
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return rows.map((r) => r.map(esc).join(",")).join("\n");
}

function download(name, text) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/csv" }));
  const a = h("a", { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/* ---------------- startup ---------------- */

async function init() {
  for (const m of BL_MODELS) $("model").append(new Option(m.label, m.id));
  const s = await blGetSettings();
  $("model").value = s.model;

  const data = await chrome.storage.local.get(["testSet", "testResults", "feedback"]);
  t.mine = data.testSet || [];
  t.results = data.testResults || {};
  t.feedback = data.feedback || [];
  for (const k of Object.keys(t.results)) if (t.results[k].running) delete t.results[k];

  ["which", "model", "scope"].forEach((id) => $(id).addEventListener("change", render));
  $("run-btn").addEventListener("click", run);
  $("stop-btn").addEventListener("click", () => {
    t.stop = true;
    toast("Stopping after the current articles finish.");
  });
  $("export-btn").addEventListener("click", () => {
    const rows = [["title", "site", "url", "date", "answer", "bias_lens", "confidence", "result", "model", "why"]];
    for (const c of cases()) {
      const r = t.results[c.id] || {};
      const g = grade(c, r.lean);
      rows.push([c.title, c.site, c.url, c.date, c.expected, r.lean || "", r.conf || "", g ? GRADE_TEXT[g] : r.error ? "Error" : "", r.model ? blModelShort(r.model) : "", r.evidence || r.error || ""]);
    }
    download("bias-lens-test-results.csv", csv(rows));
  });
  $("export-fb-btn").addEventListener("click", () => {
    const rows = [["date", "title", "site", "url", "bias_lens", "you", "note", "model", "blind"]];
    for (const f of t.feedback) rows.push([new Date(f.at).toISOString(), f.title, f.site, f.url, f.tool, f.user, f.note, f.model ? blModelShort(f.model) : "", f.blind ? "yes" : "no"]);
    download("bias-lens-answers.csv", csv(rows));
  });
  $("clear-results-btn").addEventListener("click", async () => {
    for (const c of cases()) delete t.results[c.id];
    await chrome.storage.local.set({ testResults: t.results });
    render();
    toast("Results cleared.");
  });
  $("clear-mine-btn").addEventListener("click", async () => {
    t.mine = [];
    await chrome.storage.local.set({ testSet: [] });
    render();
    toast("Your articles were removed from the test set.");
  });

  render();
}

init();
