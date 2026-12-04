// AllSides Media Bias Chart v12 ratings, entered by Ved from allsides.com on 2026-10-15.
// Source: https://www.allsides.com/media-bias/media-bias-chart
// AllSides rates political perspective only, not accuracy. Domains were added by hand.

const BL_OUTLETS = {
 "alternet.org": {
  "name": "AlterNet",
  "bias": "Left"
 },
 "theatlantic.com": {
  "name": "The Atlantic",
  "bias": "Left"
 },
 "thedailybeast.com": {
  "name": "The Daily Beast",
  "bias": "Left"
 },
 "democracynow.org": {
  "name": "Democracy Now!",
  "bias": "Left"
 },
 "theguardian.com": {
  "name": "The Guardian",
  "bias": "Left"
 },
 "huffpost.com": {
  "name": "HuffPost",
  "bias": "Left"
 },
 "theintercept.com": {
  "name": "The Intercept",
  "bias": "Left"
 },
 "jacobin.com": {
  "name": "Jacobin",
  "bias": "Left"
 },
 "motherjones.com": {
  "name": "Mother Jones",
  "bias": "Left"
 },
 "ms.now": {
  "name": "MS NOW",
  "bias": "Left"
 },
 "msnbc.com": {
  "name": "MS NOW",
  "bias": "Left"
 },
 "thenation.com": {
  "name": "The Nation",
  "bias": "Left"
 },
 "newyorker.com": {
  "name": "The New Yorker",
  "bias": "Left"
 },
 "slate.com": {
  "name": "Slate",
  "bias": "Left"
 },
 "vox.com": {
  "name": "Vox",
  "bias": "Left"
 },
 "nytimes.com": {
  "name": "New York Times",
  "opinion": "Left",
  "bias": "Lean Left"
 },
 "abcnews.go.com": {
  "name": "ABC News",
  "bias": "Lean Left"
 },
 "apnews.com": {
  "name": "Associated Press",
  "bias": "Lean Left"
 },
 "axios.com": {
  "name": "Axios",
  "bias": "Lean Left"
 },
 "cbsnews.com": {
  "name": "CBS News",
  "bias": "Lean Left"
 },
 "cnbc.com": {
  "name": "CNBC",
  "bias": "Lean Left"
 },
 "cnn.com": {
  "name": "CNN",
  "bias": "Lean Left"
 },
 "businessinsider.com": {
  "name": "Insider",
  "bias": "Lean Left"
 },
 "nbcnews.com": {
  "name": "NBC News",
  "bias": "Lean Left"
 },
 "npr.org": {
  "name": "NPR",
  "bias": "Lean Left"
 },
 "politico.com": {
  "name": "Politico",
  "bias": "Lean Left"
 },
 "propublica.org": {
  "name": "ProPublica",
  "bias": "Lean Left"
 },
 "semafor.com": {
  "name": "Semafor",
  "bias": "Lean Left"
 },
 "time.com": {
  "name": "TIME",
  "bias": "Lean Left"
 },
 "usatoday.com": {
  "name": "USA Today",
  "bias": "Lean Left"
 },
 "washingtonpost.com": {
  "name": "The Washington Post",
  "bias": "Lean Left"
 },
 "news.yahoo.com": {
  "name": "Yahoo News",
  "bias": "Lean Left"
 },
 "join1440.com": {
  "name": "1440",
  "bias": "Center"
 },
 "bbc.com": {
  "name": "BBC News",
  "bias": "Center"
 },
 "bbc.co.uk": {
  "name": "BBC News",
  "bias": "Center"
 },
 "bloomberg.com": {
  "name": "Bloomberg",
  "bias": "Center"
 },
 "csmonitor.com": {
  "name": "Christian Science Monitor",
  "bias": "Center"
 },
 "forbes.com": {
  "name": "Forbes",
  "bias": "Center"
 },
 "thehill.com": {
  "name": "The Hill",
  "bias": "Center"
 },
 "marketwatch.com": {
  "name": "MarketWatch",
  "bias": "Center"
 },
 "morningbrew.com": {
  "name": "Morning Brew",
  "bias": "Center"
 },
 "newsnationnow.com": {
  "name": "NewsNation",
  "bias": "Center"
 },
 "newsweek.com": {
  "name": "Newsweek",
  "bias": "Center"
 },
 "reason.com": {
  "name": "Reason",
  "bias": "Center"
 },
 "reuters.com": {
  "name": "Reuters",
  "bias": "Center"
 },
 "san.com": {
  "name": "Straight Arrow News",
  "bias": "Center"
 },
 "readtangle.com": {
  "name": "Tangle",
  "bias": "Center"
 },
 "wsj.com": {
  "name": "Wall Street Journal",
  "bias": "Center"
 },
 "theamericanconservative.com": {
  "name": "The American Conservative",
  "bias": "Lean Right"
 },
 "dailymail.co.uk": {
  "name": "Daily Mail",
  "bias": "Lean Right"
 },
 "thedispatch.com": {
  "name": "The Dispatch",
  "bias": "Lean Right"
 },
 "theepochtimes.com": {
  "name": "The Epoch Times",
  "bias": "Lean Right"
 },
 "foxbusiness.com": {
  "name": "Fox Business",
  "bias": "Lean Right"
 },
 "thefp.com": {
  "name": "The Free Press",
  "bias": "Lean Right"
 },
 "justthenews.com": {
  "name": "Just the News",
  "bias": "Lean Right"
 },
 "nationalreview.com": {
  "name": "National Review",
  "bias": "Lean Right",
  "opinion": "Right"
 },
 "realclearpolitics.com": {
  "name": "RealClearPolitics",
  "bias": "Lean Right"
 },
 "washingtonexaminer.com": {
  "name": "Washington Examiner",
  "bias": "Lean Right"
 },
 "washingtontimes.com": {
  "name": "The Washington Times",
  "bias": "Lean Right"
 },
 "zerohedge.com": {
  "name": "ZeroHedge",
  "bias": "Lean Right"
 },
 "spectator.org": {
  "name": "The American Spectator",
  "bias": "Right"
 },
 "theblaze.com": {
  "name": "Blaze Media",
  "bias": "Right"
 },
 "breitbart.com": {
  "name": "Breitbart",
  "bias": "Right"
 },
 "cbn.com": {
  "name": "CBN",
  "bias": "Right"
 },
 "dailycaller.com": {
  "name": "Daily Caller",
  "bias": "Right"
 },
 "dailywire.com": {
  "name": "The Daily Wire",
  "bias": "Right"
 },
 "foxnews.com": {
  "name": "Fox News",
  "bias": "Right"
 },
 "thefederalist.com": {
  "name": "The Federalist",
  "bias": "Right"
 },
 "ijr.com": {
  "name": "Independent Journal Review",
  "bias": "Right"
 },
 "nypost.com": {
  "name": "New York Post",
  "bias": "Right"
 },
 "newsmax.com": {
  "name": "Newsmax",
  "bias": "Right"
 },
 "oann.com": {
  "name": "One America News Network (OAN)",
  "bias": "Right"
 },
 "thepostmillennial.com": {
  "name": "The Post Millennial",
  "bias": "Right"
 },
 "freebeacon.com": {
  "name": "Washington Free Beacon",
  "bias": "Right"
 }
};

const BL_LEAN_POSITION = { "Left": -80, "Lean Left": -40, "Center": 0, "Lean Right": 40, "Right": 80 };

// Returns { name, bias, position, section, domain } or null.
function blLookupOutlet(url) {
  let u;
  try { u = new URL(url); } catch { return null; }
  const host = u.hostname.toLowerCase().replace(/^www\./, "");
  const parts = host.split(".");
  // Try the full host, then each parent domain (edition.cnn.com -> cnn.com).
  for (let i = 0; i < parts.length - 1; i++) {
    const cand = parts.slice(i).join(".");
    // news.yahoo.com is rated, plain yahoo.com is not.
    const e = BL_OUTLETS[cand];
    if (!e) continue;
    const isOpinion = /\/(opinions?|commentary|editorials?|columns?|perspectives?|op-ed)(\/|$)/i.test(u.pathname);
    const bias = isOpinion && e.opinion ? e.opinion : e.bias;
    return {
      name: e.name,
      bias,
      position: BL_LEAN_POSITION[bias] ?? 0,
      section: isOpinion && e.opinion ? "opinion" : "news",
      domain: cand,
    };
  }
  return null;
}
