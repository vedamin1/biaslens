# Bias Lens 3.0

A Chrome extension that shows which way a news article leans and why: the wording, who gets quoted, how the story is framed, and what's left out. It highlights what it finds right on the page.

## Updating from 2.x

1. Delete everything inside your existing `bias-lens` folder.
2. Copy all the files from this new `bias-lens` folder into it. Keep the folder in the same place so Chrome keeps your saved API key.
3. Go to `chrome://extensions` and click the reload arrow on Bias Lens.
4. Old saved results are ignored, so check articles again to see the new report.

## Fresh install

1. Unzip, open `chrome://extensions`, turn on Developer mode, click Load unpacked, and pick the `bias-lens` folder.
2. Click the Bias Lens icon, open Settings (the slider icon), paste your Anthropic API key, click Test key, then Save.

## What's new in 3.0

- **Blind mode (on by default).** The outlet's name is hidden during the check, so the article is judged only on its own words. AllSides and Media Bias/Fact Check ratings show afterward for comparison and no longer change the result or the confidence.
- **Confidence comes from the evidence.** It goes up or down based on how many signals point each way and how strong they are. Quotes count less than the reporter's own words. The panel explains why under "Why this confidence."
- **No more fake results.** Pages that are mostly a cookie notice, a paywall, or not an article get a clear "couldn't read this page" message instead of a made-up score.
- **Better article reading.** Uses Mozilla Readability (the engine behind Firefox Reader View), strips cookie and consent boxes, and uses the site's own article text when it's available.
- **No more blank reports.** The report format is enforced, and the check retries automatically if anything comes back empty.
- **Bias types.** Each flagged phrase is labeled with a type from AllSides' guide to media bias, like spin, opinion as fact, or mind reading.
- **Framing.** Shows the main frame the story uses, like crime and punishment or fairness and equality.
- **Word check.** A simple count of partisan phrases in the reporter's own words. It runs without AI, as a second opinion.
- **Second rating source.** Media Bias/Fact Check ratings for about 3,900 sites, including factual reporting.
- **Double-check (optional).** Runs the check twice and lowers confidence if the two disagree.
- **Fact-check lookup (optional).** With a free Google Fact Check Tools key, claims are searched in Google's fact-check database.
- **"Is this right?" button.** Save your own answer for any article. It can also add the article to your test set.
- **Test set page.** Runs Bias Lens on 30 articles with known answers (10 Left, 10 Center, 10 Right) and shows how many it gets right, plus where it goes wrong. Open it from the flask icon in the panel.
- **New design.** Light and dark themes, a clearer verdict, a sticky action bar, and five tabs: Why, Wording, Sources, Checks, Score.

## Sources and credits

- AllSides Media Bias Chart v12 ratings, entered by hand in `outlets.js`.
- Media Bias/Fact Check ratings from Burdisso et al. (2024), github.com/idiap/Factual-Reporting-and-Political-Bias-Web-Interactions (Apache 2.0), in `mbfc.js`.
- Starter test set from Baly et al. (2020), "We Can Detect Your Bias," github.com/ramybaly/Article-Bias-Prediction (Apache 2.0), in `data/starter-set.js`.
- Bias types based on AllSides' "How to Spot 16 Types of Media Bias."
- Frames based on the Policy Frames Codebook (Boydstun et al.).
- Partisan phrase ideas from Gentzkow, Shapiro and Taddy's research on partisan speech in Congress.
- Mozilla Readability (Apache 2.0) in `lib/`.
- Fonts: Public Sans and Source Serif 4 (SIL Open Font License) in `fonts/`.

## Notes

- Your API key stays in this browser and only goes to Anthropic.
- A typical check costs about 5 cents with Sonnet. The whole 30-article test set costs about $1.50 with Sonnet, or well under 10 cents with Haiku.
- Chrome blocks extensions on chrome:// pages and the Chrome Web Store.
