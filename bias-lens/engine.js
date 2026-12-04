// Bias Lens analysis engine. Shared by the side panel and the test set page.
// Needs api.js, outlets.js and mbfc.js loaded first.

const BL_VERSION = 3;
const BL_TEXT_BUDGET = 30000; // characters sent before long articles are sampled

const LEAN_LABELS = ["Left", "Lean Left", "Center", "Lean Right", "Right"];
const LEAN_POS = { Left: -80, "Lean Left": -40, Center: 0, "Lean Right": 40, Right: 80 };
const LEAN_BANDS = { Left: [-100, -60], "Lean Left": [-59, -15], Center: [-14, 14], "Lean Right": [15, 59], Right: [60, 100] };

function leanBucket(label) {
  if (label === "Left" || label === "Lean Left") return "left";
  if (label === "Right" || label === "Lean Right") return "right";
  return "center";
}

const TYPE_LABELS = {
  news_report: "News report",
  analysis: "News analysis",
  opinion: "Opinion piece",
  editorial: "Editorial",
  review: "Review",
  feature: "Feature story",
  blog_post: "Blog post",
  press_release: "Press release",
  other: "Article",
};

const DIMENSION_LABELS = {
  loaded_language: "Loaded language",
  source_balance: "Source balance",
  framing: "Framing",
  omission: "Missing context",
  headline_accuracy: "Headline accuracy",
};

// Based on AllSides' "How to Spot 16 Types of Media Bias". Story choice, placement and
// photo bias are left out because they can't be judged from one article's text.
const BIAS_TYPES = {
  word_choice: { label: "Loaded word choice", help: "A word that signals a side on a contested issue." },
  subjective_adjectives: { label: "Judging adjective", help: "An adjective that tells you how to feel about someone or something." },
  sensationalism: { label: "Sensationalism", help: "Dramatic or exaggerated wording that makes things sound bigger than they are." },
  spin: { label: "Spin", help: "Vague or loaded wording that steers you toward one reading of the facts." },
  slant: { label: "Slant", help: "Playing up one angle while ignoring others." },
  opinion_as_fact: { label: "Opinion as fact", help: "A judgment written as if it were plain fact, in a news story." },
  unsubstantiated_claim: { label: "Claim without proof", help: "Something stated as true with no evidence given." },
  no_attribution: { label: "No source named", help: "A claim with no one named as the source." },
  mind_reading: { label: "Mind reading", help: "Saying what someone thinks or feels without evidence." },
  mudslinging: { label: "Personal attack", help: "Attacking a person's character instead of their argument." },
  negativity: { label: "Negativity", help: "Framing something in the worst possible light." },
  flawed_logic: { label: "Flawed logic", help: "A conclusion that doesn't follow from the facts given." },
  elite_populist: { label: "Elite or populist slant", help: "Favoring experts and institutions, or favoring outsiders and everyday people, without saying why." },
};

// Based on the 15 dimensions in the Policy Frames Codebook (Boydstun et al.).
const FRAMES = {
  economics: "Money and costs",
  capacity_resources: "Resources and capacity",
  morality: "Right and wrong",
  fairness_equality: "Fairness and equality",
  legality: "Law and the courts",
  crime_punishment: "Crime and punishment",
  security_defense: "Security and defense",
  health_safety: "Health and safety",
  quality_of_life: "Everyday life",
  cultural_identity: "Culture and identity",
  public_opinion: "Public opinion",
  politics: "Politics and power",
  policy: "Policy and whether it works",
  foreign_relations: "Other countries",
  other: "Other",
};

const TEXT_PROBLEMS = {
  none: "",
  cookie_notice: "The page text is mostly a cookie or privacy notice, not the article.",
  paywall: "The article seems to be behind a paywall, so only a little of it was readable.",
  not_an_article: "This page doesn't look like a single article.",
  too_short: "There isn't enough article text to judge.",
  other: "The text couldn't be read properly.",
};

/* ---------------- prompt ---------------- */

const SYSTEM_PROMPT = `You are Bias Lens, a media-literacy analyst for US political news. You judge how a piece of writing frames its subject, not whether its conclusions are right. You never reward or penalize an article for agreeing with any political position, and you hold left-leaning and right-leaning articles to exactly the same standard.

First, check the text (text_check). If it is mostly a cookie or privacy notice, a paywall or subscription message, a homepage or list of links, or too little text to judge, set readable to false, pick the problem, and keep every other field minimal (empty lists, Center, low confidence, scores of 0). Never invent an analysis for text you don't have.

Your main job is to name the political lean of THIS article on the AllSides scale: Left, Lean Left, Center, Lean Right, Right. Always commit to one of the five. Base it only on the text.

How to decide the lean:
- Collect concrete signals first (lean_signals). Look at: which side's framing the headline and opening adopt; whose voices are quoted, how much space each side gets, and who gets the last word; the terms used for contested issues; adjectives and verbs in the reporter's own voice; what is emphasized and what is buried; and opinions stated as fact.
- Quoted speech is the speaker's view, not the reporter's. A fiery quote does not make the article lean. Quotes count only through the reporter's choices: who is quoted, how much, in what order, and how the quote is introduced ("admitted", "claimed", "slammed"). Mark each signal's basis honestly.
- One-sided sourcing on its own is often just the nature of the story (for example an official announcement quoting officials). Count it as a lean signal only when the other side would normally be asked to respond, or when it comes with favorable or unfavorable framing.
- Weigh signals by strength. One word choice is weak. Consistent framing across the headline, opening, sources and word choice is strong.
- Use Lean Left or Lean Right when the signals favor one side, even modestly. Use Left or Right when the favoritism is strong and consistent, which is common in opinion writing. Center needs positive evidence: neutral wording and fair space for the sides involved. Don't pick Center just because you are unsure.
- Partisan terms: each side prefers certain words. Examples: "undocumented immigrants" (left-coded) and "illegal aliens" (right-coded); "pro-choice" or "reproductive freedom" and "pro-life" or "unborn"; "gun safety" and "gun rights"; "climate crisis" and "climate alarmism"; "tax cuts for the wealthy" and "tax relief"; "death tax". Neutral wire-service terms ("people in the country illegally", "abortion opponents", "estate tax") are neutral. Only list terms in the reporter's own voice, not inside quotes.
- lean_counter: one sentence on the strongest thing pointing the other way, or say nothing points the other way.
- lean_confidence: high when several independent signals point the same way; medium when the signals are fewer but consistent; low when the text gives little to go on.
- lean_position: a number from -100 (strong left) to 100 (strong right) consistent with your label: about -80 Left, -40 Lean Left, 0 Center, 40 Lean Right, 80 Right. Adjust within about 15 points to show strength.
- us_politics: "direct" if about US politics or policy, "indirect" if it touches US politics, "none" otherwise. For "none", still give a lean from any political angle, with low confidence.
- The outlet's name may be hidden as [the outlet]. Don't try to guess the outlet, and never use an outlet's reputation as evidence.

Also:
1. Identify the article type and judge it by that type's norms. Opinion pieces are expected to argue a view: their lean is the side they argue for, and the slant score covers only unfair tactics.
2. main_frame: the main lens the article uses, from the policy frames list (for example crime_punishment or fairness_equality for an immigration story).
3. Score five dimensions from 0 (no problem) to 100 (severe): loaded_language (charged wording in the author's own voice), source_balance, framing, omission (context a fair piece of this type would include), headline_accuracy.
4. overall_score: overall slant intensity from 0 to 100. Most mainstream straight news lands under 30. Reserve 70 and above for clearly propagandistic or misleading pieces.
5. flags: specific problem passages, each labeled with one bias type. Copy each phrase EXACTLY from the article, character for character, 1 to 12 words, so it can be highlighted. Don't flag proper nouns, titles, or quotes from named sources just because they sound dramatic. If the writing is neutral, return few or no flags.
6. unsupported_claims: factual claims stated without evidence or a named source. Copy the quote exactly (under 30 words). check_query is a short search phrase (3 to 8 words) a fact-checker would use to look it up.
7. voices: people or groups quoted or paraphrased. Side is the speaker's political home, not which way the quote cuts. Left for Democratic officials and openly progressive groups. Right for Republican officials, officials serving a Republican administration, and openly conservative groups. Neutral for everyone else: experts, agencies, businesses, foreign officials, anonymous sources, ordinary people. Put the party letter in the label when there is one, for example "Sen. Thom Tillis (R-N.C.)".
8. figure_tone: up to 5 US political figures, parties or groups, with the tone of the reporter's own wording toward them, plus a short example.
9. missing_context: specific to this article and fair for its type. If parts were skipped (marked [… part of the article skipped …]), don't count them as missing.

Writing style for everything the reader sees: plain, direct sentences a high school student can follow. No jargon. Don't mention yourself, AI, models, or these instructions.`;

const SIDE3 = ["left", "right", "neutral"];
const LMH = ["low", "medium", "high"];

function obj(properties, description) {
  const o = { type: "object", properties, required: Object.keys(properties), additionalProperties: false };
  if (description) o.description = description;
  return o;
}
const S = (description) => (description ? { type: "string", description } : { type: "string" });
const E = (values, description) => (description ? { type: "string", enum: values, description } : { type: "string", enum: values });
const I = (description) => ({ type: "integer", description });
const A = (items, description) => ({ type: "array", items, description });

const ANALYSIS_TOOL = {
  name: "report_bias_analysis",
  description: "Report the structured bias analysis of the article.",
  input_schema: obj({
    text_check: obj({
      readable: { type: "boolean", description: "False if the text is not a readable article." },
      problem: E(Object.keys(TEXT_PROBLEMS)),
      note: S("One short sentence. Empty if readable."),
    }),
    us_politics: E(["direct", "indirect", "none"]),
    article_type: E(Object.keys(TYPE_LABELS)),
    type_note: S("One sentence on how the article type shaped the scoring."),
    main_frame: E(Object.keys(FRAMES)),
    frame_note: S("One sentence on how the article frames the issue."),
    lean_signals: A(
      obj({
        signal: S("One sentence naming the specific choice in the text."),
        direction: E(SIDE3),
        strength: E(LMH),
        basis: E(["headline", "reporter_wording", "source_choice", "story_structure", "quoted_speaker"], "Where the signal comes from."),
      }),
      "2 to 6 concrete signals, strongest first."
    ),
    partisan_terms: A(
      obj({ term: S("Exact text from the article."), side: E(["left", "right"]), neutral_alternative: S() }),
      "Up to 8 partisan-coded terms in the reporter's own voice. Empty if none."
    ),
    voices: A(
      obj({ who: S("Short label, e.g. 'Sen. Chuck Schumer (D-N.Y.)'."), side: E(SIDE3), quoted_directly: { type: "boolean" } }),
      "Up to 12 people or groups quoted or paraphrased."
    ),
    figure_tone: A(
      obj({ figure: S(), tone: E(["positive", "neutral", "negative"]), example: S("Short example of the reporter's wording.") }),
      "Up to 5 US political figures, parties or groups."
    ),
    lean: E(LEAN_LABELS),
    lean_position: I("From -100 (strong left) to 100 (strong right)."),
    lean_confidence: E(LMH),
    lean_evidence: S("One or two plain sentences explaining the lean."),
    lean_counter: S("One sentence on the strongest evidence pointing the other way."),
    overall_score: I("Slant intensity from 0 to 100."),
    confidence: E(LMH, "Confidence in the analysis as a whole."),
    confidence_reason: S(),
    summary: S("Two or three sentences on the overall framing."),
    dimensions: A(
      obj({ name: E(Object.keys(DIMENSION_LABELS)), score: I("0 to 100."), note: S("One sentence explaining the score.") }),
      "Exactly five, one per dimension."
    ),
    flags: A(
      obj({
        phrase: S("Exact text from the article."),
        bias_type: E(Object.keys(BIAS_TYPES)),
        why: S("One plain sentence."),
        neutral_alternative: S("More neutral wording, or empty."),
        severity: E(LMH),
      }),
      "Up to 10 problem passages. Empty if none."
    ),
    sourcing: obj({ named_sources: I(), anonymous_sources: I(), note: S() }),
    unsupported_claims: A(
      obj({ quote: S("Exact text from the article."), issue: S(), check_query: S("3 to 8 word search phrase.") }),
      "Up to 5. Empty if none."
    ),
    missing_context: A(S(), "Up to 4 specific items."),
    reader_questions: A(S(), "2 to 4 questions a careful reader should ask next."),
  }),
};

/* ---------------- building the request ---------------- */

function blEscapeRegex(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// Names that would reveal the outlet in blind mode.
function blOutletNames(meta) {
  const names = new Set();
  const add = (s) => {
    s = (s || "").trim();
    if (s.length >= 3) names.add(s);
  };
  add(meta.site);
  const a = blLookupOutlet(meta.url);
  if (a) add(a.name);
  add(meta.domain);
  return [...names].sort((x, y) => y.length - x.length);
}

function blHideOutlet(text, names) {
  let out = text || "";
  for (const n of names) {
    out = out.replace(new RegExp(`(^|[^\\p{L}])${blEscapeRegex(n)}(?=$|[^\\p{L}])`, "giu"), "$1[the outlet]");
  }
  return out;
}

function blCleanTitle(title, names) {
  let t = title || "";
  // Drop "Headline - Newsweek" or "Headline | CNN Politics" style endings.
  const parts = t.split(/\s+[|\-–—]\s+/);
  if (parts.length > 1) {
    const last = parts[parts.length - 1];
    if (last.split(/\s+/).length <= 4) t = parts.slice(0, -1).join(" - ");
  }
  return blHideOutlet(t, names);
}

function buildUserMessage({ meta, text, mode, sampled, coverage, blind }) {
  const m = meta || {};
  const coverageLine =
    mode === "selection"
      ? "The reader selected one passage. Analyze only this passage. Score headline_accuracy as 0 with the note 'Not applicable to a selected passage.'"
      : sampled
      ? `The article is long, so about ${Math.round(coverage * 100)}% of it is included (start, middle and end). Skipped parts are marked.`
      : "The full article text is included.";

  let details;
  let body = text;
  if (blind) {
    const names = blOutletNames(m);
    body = blHideOutlet(text, names);
    details = `Page details (the outlet is hidden so the article is judged on its own):
- Headline: ${blCleanTitle(m.title, names) || "unknown"}
- Published: ${m.published || "unknown"}
- Description: ${blHideOutlet(m.description || "none", names)}`;
  } else {
    const a = blLookupOutlet(m.url);
    details = `Page details:
- Outlet: ${m.site || "unknown"} (${m.domain || "unknown domain"})
- AllSides rating of the outlet: ${a ? a.bias : "none on file"}. This is background only. The lean must come from the text. Never move the lean toward the rating without evidence in the text.
- Headline: ${m.title || "unknown"}
- Author: ${m.author || "not listed"}
- Published: ${m.published || "unknown"}
- Description: ${m.description || "none"}`;
  }

  return `${details}

Coverage: ${coverageLine}

<article>
${body}
</article>

Report your analysis by calling the ${ANALYSIS_TOOL.name} tool. Do not reply with plain text.`;
}

/* ---------------- calling the API ---------------- */

function blIsComplete(r) {
  if (!r || typeof r !== "object") return false;
  if (r.text_check && r.text_check.readable === false) return true;
  const filled = (s) => typeof s === "string" && s.trim().length > 0;
  return (
    LEAN_LABELS.includes(r.lean) &&
    filled(r.lean_evidence) &&
    filled(r.summary) &&
    Array.isArray(r.dimensions) &&
    r.dimensions.length >= 4 &&
    Array.isArray(r.lean_signals) &&
    r.lean_signals.length >= 1
  );
}

async function requestAnalysis({ settings, message, temperature = 0 }) {
  let strict = true;
  let useTemp = temperature != null;

  const send = async (messages) => {
    const tool = strict ? { ...ANALYSIS_TOOL, strict: true } : ANALYSIS_TOOL;
    const body = {
      max_tokens: 16000,
      system: [{ type: "text", text: SYSTEM_PROMPT, cache_control: { type: "ephemeral" } }],
      tools: [tool],
      messages,
    };
    if (useTemp) body.temperature = temperature;
    try {
      return await blCallClaude({ apiKey: settings.apiKey, model: settings.model, body });
    } catch (err) {
      const msg = err.message || "";
      if (useTemp && /temperature/i.test(msg)) {
        useTemp = false;
        return send(messages);
      }
      if (strict && /\(400\)|strict|schema|grammar/i.test(msg)) {
        strict = false;
        return send(messages);
      }
      throw err;
    }
  };
  const findTool = (d) => (d.content || []).find((b) => b.type === "tool_use" && b.input && typeof b.input === "object");

  const first = [{ role: "user", content: message }];
  let data = await send(first);
  let block = findTool(data);

  if (!block && data.stop_reason === "refusal") {
    throw new Error("This article couldn't be checked. Try selecting one section of it and checking that instead.");
  }

  // Retry once if there was no tool call, or the report came back with empty parts.
  if ((!block || !blIsComplete(block.input)) && data.stop_reason !== "max_tokens") {
    const said = (data.content || []).filter((b) => b.type === "text" && b.text?.trim());
    const nudge = block
      ? "Some parts of the report were empty. Call the tool again with every field filled in."
      : `Call the ${ANALYSIS_TOOL.name} tool now with your analysis.`;
    const followUp = block
      ? [
          ...first,
          { role: "assistant", content: data.content },
          { role: "user", content: [{ type: "tool_result", tool_use_id: block.id, content: nudge, is_error: true }] },
        ]
      : [
          ...first,
          { role: "assistant", content: said.length ? said : [{ type: "text", text: "I'll report the analysis with the tool." }] },
          { role: "user", content: nudge },
        ];
    const data2 = await send(followUp);
    const block2 = findTool(data2);
    if (block2 && (blIsComplete(block2.input) || !block)) {
      block = block2;
      data = data2;
    }
  }

  if (!block) {
    if (data.stop_reason === "max_tokens") {
      throw new Error("The check ran too long. Try again, or select one section of the article and check that.");
    }
    throw new Error("No report came back. Try again.");
  }
  if (!blIsComplete(block.input)) {
    throw new Error("The report came back incomplete twice. Try again in a moment.");
  }
  return block.input;
}

/* ---------------- cleaning up the result ---------------- */

function normalizeResult(r) {
  const clamp = (n, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, Math.round(Number(n) || 0)));
  const arr = (a) => (Array.isArray(a) ? a : []);
  const str = (s) => (typeof s === "string" ? s.trim() : "");
  // Enum casing isn't guaranteed, so compare case-insensitively.
  const pick = (v, opts, dflt) => {
    const lv = String(v ?? "").toLowerCase();
    return opts.find((o) => o.toLowerCase() === lv) ?? dflt;
  };

  const tc = r.text_check || {};
  const readable = tc.readable !== false;
  const problem = pick(tc.problem, Object.keys(TEXT_PROBLEMS), readable ? "none" : "other");

  const dims = [];
  for (const d of arr(r.dimensions)) {
    const name = pick(d?.name, Object.keys(DIMENSION_LABELS), null);
    if (name && !dims.some((x) => x.name === name)) dims.push({ name, score: clamp(d.score), note: str(d.note) });
  }
  const order = Object.keys(DIMENSION_LABELS);
  dims.sort((a, b) => order.indexOf(a.name) - order.indexOf(b.name));

  let lean = pick(r.lean, LEAN_LABELS, null);
  let pos = clamp(r.lean_position, -100, 100);
  if (!lean) lean = pos <= -60 ? "Left" : pos <= -15 ? "Lean Left" : pos < 15 ? "Center" : pos < 60 ? "Lean Right" : "Right";
  const band = LEAN_BANDS[lean];
  if (pos < band[0] || pos > band[1]) pos = LEAN_POS[lean];

  return {
    v: BL_VERSION,
    readable,
    problem,
    problem_note: str(tc.note),
    us_politics: pick(r.us_politics, ["direct", "indirect", "none"], "direct"),
    article_type: pick(r.article_type, Object.keys(TYPE_LABELS), "other"),
    type_note: str(r.type_note),
    main_frame: pick(r.main_frame, Object.keys(FRAMES), "other"),
    frame_note: str(r.frame_note),
    lean,
    lean_position: pos,
    lean_confidence: pick(r.lean_confidence, LMH, "medium"),
    lean_evidence: str(r.lean_evidence),
    lean_counter: str(r.lean_counter),
    lean_signals: arr(r.lean_signals)
      .filter((s) => s && str(s.signal))
      .slice(0, 6)
      .map((s) => ({
        signal: str(s.signal),
        direction: pick(s.direction, SIDE3, "neutral"),
        strength: pick(s.strength, LMH, "medium"),
        basis: pick(s.basis, ["headline", "reporter_wording", "source_choice", "story_structure", "quoted_speaker"], "reporter_wording"),
      })),
    partisan_terms: arr(r.partisan_terms)
      .filter((t) => t && str(t.term))
      .slice(0, 8)
      .map((t) => ({ term: str(t.term), side: pick(t.side, ["left", "right"], "left"), neutral_alternative: str(t.neutral_alternative) })),
    voices: arr(r.voices)
      .filter((v) => v && str(v.who))
      .slice(0, 12)
      .map((v) => ({ who: str(v.who), side: pick(v.side, SIDE3, "neutral"), quoted_directly: v.quoted_directly !== false })),
    figure_tone: arr(r.figure_tone)
      .filter((f) => f && str(f.figure))
      .slice(0, 5)
      .map((f) => ({ figure: str(f.figure), tone: pick(f.tone, ["positive", "neutral", "negative"], "neutral"), example: str(f.example) })),
    overall_score: clamp(r.overall_score),
    confidence: pick(r.confidence, LMH, "medium"),
    confidence_reason: str(r.confidence_reason),
    summary: str(r.summary),
    dimensions: dims,
    flags: arr(r.flags)
      .filter((p) => p && str(p.phrase))
      .slice(0, 10)
      .map((p) => ({
        phrase: str(p.phrase),
        bias_type: pick(p.bias_type, Object.keys(BIAS_TYPES), "word_choice"),
        why: str(p.why),
        neutral_alternative: /^(n\/?a|none|-)?$/i.test(str(p.neutral_alternative)) ? "" : str(p.neutral_alternative),
        severity: pick(p.severity, LMH, "medium"),
      })),
    sourcing: {
      named_sources: clamp(r.sourcing?.named_sources, 0, 999),
      anonymous_sources: clamp(r.sourcing?.anonymous_sources, 0, 999),
      note: str(r.sourcing?.note),
    },
    unsupported_claims: arr(r.unsupported_claims)
      .filter((c) => c && str(c.quote))
      .slice(0, 5)
      .map((c) => ({ quote: str(c.quote), issue: str(c.issue), check_query: str(c.check_query) })),
    missing_context: arr(r.missing_context).map(str).filter(Boolean).slice(0, 4),
    reader_questions: arr(r.reader_questions).map(str).filter(Boolean).slice(0, 4),
  };
}

/* ---------------- word check (runs without AI) ---------------- */

// Phrases that one party uses far more than the other, drawn from the partisan-speech
// research of Gentzkow, Shapiro and Taddy and from common style-guide disputes.
// Only the reporter's own words are counted: anything inside quotation marks is skipped.
const BL_WORDS = {
  left: [
    "undocumented immigrant", "undocumented immigrants", "undocumented workers", "anti-choice", "reproductive rights",
    "reproductive freedom", "reproductive health care", "forced birth", "gun violence", "gun safety", "gun safety laws",
    "weapons of war", "gun lobby", "climate crisis", "climate emergency", "climate denier", "climate deniers",
    "tax cuts for the rich", "tax breaks for the wealthy", "tax cuts for the wealthy", "corporate greed", "price gouging",
    "the ultra-wealthy", "billionaire class", "voter suppression", "extremist republicans",
    "maga extremists", "maga republicans", "election denier", "election deniers", "the big lie", "insurrectionists",
    "systemic racism", "marginalized communities", "gender-affirming care", "don't say gay", "book bans", "big oil",
    "working families", "social safety net", "assault on democracy", "threat to democracy", "anti-lgbtq", "living wage",
  ],
  right: [
    "illegal alien", "illegal aliens", "illegal immigrants", "illegals", "open borders", "open-border", "border crisis",
    "invasion at the border", "pro-life", "unborn child", "unborn children", "unborn baby", "abortion on demand",
    "partial-birth abortion", "late-term abortion", "gun rights", "second amendment rights", "law-abiding gun owners",
    "climate alarmism", "climate alarmists", "green new scam", "death tax", "job creators", "tax relief",
    "government-run health care", "socialized medicine", "radical left", "the left's", "woke",
    "wokeness", "gender ideology", "transgender ideology", "biological men", "radical islamic", "radical islam",
    "election integrity", "deep state", "weaponization", "weaponized doj", "lawfare", "democrat party", "democrat-run",
    "mainstream media", "legacy media", "fake news", "biden crime family", "trump derangement", "religious liberty",
    "parental rights", "school choice", "soft on crime", "sanctuary cities", "defund the police", "big government",
  ],
};

function blReporterText(text) {
  // Remove quoted passages (curly or straight quotes) so only the reporter's own words remain.
  return (text || "")
    .replace(/“[^”]{0,600}”/g, " ")
    .replace(/"[^"\n]{0,600}"/g, " ")
    .replace(/‘[^’]{0,200}’(?!\w)/g, " ");
}

function wordCheck(text) {
  const hay = " " + blReporterText(text).toLowerCase().replace(/[’']/g, "'").replace(/\s+/g, " ") + " ";
  const out = { left: [], right: [] };
  for (const side of ["left", "right"]) {
    const seen = new Set();
    // Longer phrases first so "gun safety laws" isn't also counted as "gun safety".
    const list = [...BL_WORDS[side]].sort((a, b) => b.length - a.length);
    let tmp = hay;
    for (const p of list) {
      const re = new RegExp(`(^|[^a-z0-9-])${blEscapeRegex(p)}(?=$|[^a-z0-9-])`, "g");
      const inTmp = (tmp.match(re) || []).length;
      if (!inTmp) continue;
      tmp = tmp.replace(re, "$1 ");
      if (!seen.has(p)) out[side].push({ term: p, count: inTmp });
      seen.add(p);
    }
  }
  const L = out.left.reduce((s, x) => s + x.count, 0);
  const R = out.right.reduce((s, x) => s + x.count, 0);
  let lean = "none";
  if (L + R >= 2) lean = L >= R * 2 ? "left" : R >= L * 2 ? "right" : "mixed";
  else if (L + R === 1) lean = L ? "left" : "right";
  return { left: out.left, right: out.right, leftCount: L, rightCount: R, lean };
}

/* ---------------- confidence (from the evidence, not the outlet) ---------------- */

function leanConfidence(r, { wordCount = 1000, second = null } = {}) {
  const levels = ["low", "medium", "high"];
  let i = levels.indexOf(r.lean_confidence);
  const reasons = [];
  const weight = { low: 1, medium: 2, high: 3 };
  let L = 0, R = 0, nL = 0, nR = 0;
  for (const s of r.lean_signals) {
    if (s.basis === "quoted_speaker") continue; // a quote isn't the reporter's choice
    if (s.direction === "left") { L += weight[s.strength]; nL++; }
    if (s.direction === "right") { R += weight[s.strength]; nR++; }
  }
  const side = leanBucket(r.lean);

  if (side !== "center") {
    const support = side === "left" ? L : R;
    const against = side === "left" ? R : L;
    const nSupport = side === "left" ? nL : nR;
    const nAgainst = side === "left" ? nR : nL;
    reasons.push(`${nSupport} signal${nSupport === 1 ? "" : "s"} point${nSupport === 1 ? "s" : ""} ${side}, ${nAgainst} point${nAgainst === 1 ? "s" : ""} the other way.`);
    if (support - against >= 6 && against <= 1 && i < 2) {
      i++;
      reasons.push("Raised because the evidence is strong and points one way.");
    } else if (support - against < 3 && i > 0) {
      i--;
      reasons.push("Lowered because the evidence for this lean is thin.");
    }
  } else {
    reasons.push(`${nL} signal${nL === 1 ? "" : "s"} point left and ${nR} point right.`);
    if (Math.abs(L - R) >= 4 && i > 0) {
      i--;
      reasons.push("Lowered because the signals tilt one way even though the call is Center.");
    }
  }

  if (r.us_politics === "none") {
    i = 0;
    reasons.push("Low because the story isn't about politics.");
  } else if (wordCount < 250 && i > 1) {
    i = 1;
    reasons.push("Capped at medium because the text is short.");
  }

  if (second) {
    if (second.lean === r.lean) reasons.push("A second independent check gave the same lean.");
    else if (leanBucket(second.lean) === side) reasons.push(`A second check gave ${second.lean}, the same side.`);
    else {
      if (i > 0) i--;
      reasons.push(`Lowered because a second check gave ${second.lean}.`);
    }
  }
  return { level: levels[i], reasons, changed: levels[i] !== r.lean_confidence };
}

/* ---------------- outlet ratings ---------------- */

function blOutletRatings(url) {
  return { allsides: blLookupOutlet(url), mbfc: typeof blLookupMbfc === "function" ? blLookupMbfc(url) : null };
}

function blOutletCompare(lean, rating) {
  if (!rating) return null;
  const steps = LEAN_LABELS.indexOf(lean) - LEAN_LABELS.indexOf(rating.bias);
  if (steps === 0) return { steps: 0, text: "same as the article" };
  const n = Math.abs(steps);
  return { steps, text: `${n} step${n === 1 ? "" : "s"} ${steps < 0 ? "to the right of" : "to the left of"} the article` };
}

/* ---------------- full check ---------------- */

async function blCheckText({ settings, meta, text, mode = "page", sampled = false, coverage = 1, wordCount }) {
  const message = buildUserMessage({ meta, text, mode, sampled, coverage, blind: settings.blindMode });
  const main = requestAnalysis({ settings, message, temperature: 0 });
  const extra = settings.doubleCheck ? requestAnalysis({ settings, message, temperature: null }).catch(() => null) : null;
  const result = normalizeResult(await main);
  const secondRaw = extra ? await extra : null;
  const second = secondRaw ? normalizeResult(secondRaw) : null;
  const words = wordCount ?? (text.match(/\S+/g) || []).length;
  return {
    result,
    second: second && second.readable ? { lean: second.lean, lean_position: second.lean_position } : null,
    wordcheck: wordCheck(text),
    blind: !!settings.blindMode,
    wordCount: words,
  };
}

/* ---------------- fact-check lookup (optional) ---------------- */

async function blFactCheck(key, query) {
  if (!key || !query) return [];
  const url = `https://factchecktools.googleapis.com/v1alpha1/claims:search?languageCode=en-US&pageSize=3&query=${encodeURIComponent(query)}&key=${encodeURIComponent(key)}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Fact-check lookup failed (${res.status}).`);
  const data = await res.json();
  const out = [];
  for (const c of data.claims || []) {
    const rv = (c.claimReview || [])[0];
    if (!rv || !rv.url) continue;
    out.push({
      claim: c.text || "",
      claimant: c.claimant || "",
      publisher: rv.publisher?.name || rv.publisher?.site || "A fact-checker",
      rating: rv.textualRating || "",
      title: rv.title || "",
      url: rv.url,
      date: rv.reviewDate || c.claimDate || "",
    });
  }
  return out.slice(0, 2);
}
