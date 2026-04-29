// Soccer/football mentions filter.
//
// Strategy: case-insensitive keyword match on the series ticker + title. Then
// exclude tickers known to be American-football / other-sport mentions (since
// "football" matches both UK soccer and US football in titles). The denylist
// is conservative — better to miss a few and have you whitelist than to silently
// pull in NFL data.

export const SOCCER_KEYWORDS = [
  "soccer",
  "football",
  "uefa",
  "fifa",
  "premier",
  "liga",
  "bundesliga",
  "mls",
  "ucl",
  "uel",
  "world cup",
  "champions league",
  "europa league",
  "epl",
  "ligue",
  "serie a",
  "concacaf",
  "conmebol",
  "copa",
  "brasileiro",
];

export const AMERICAN_FOOTBALL_TICKERS = new Set<string>([
  "KXNFLMENTION",
  "KXSNFMENTION",
  "KXTNFMENTION",
  "KXCFBMENTION",
  "KXGAMEDAYMENTION",
  "KXSBMENTION",
]);

// Other denied tickers where keywords would falsely match (e.g. cricket "Premier League").
export const KEYWORD_FALSE_POSITIVES = new Set<string>([
  "KXIPLGAME",          // Indian Premier League cricket
  "KXWPLGAME",          // Women's Indian Premier League cricket
  "KXBBLGAME",          // Bundesliga *Basketball*
  "KXBBSERIEAGAME",     // Italy Serie A *Basketball*
  "KXPREMDARTS",        // Premier League Darts
  "KXPREMCHAMP",        // Gallagher Premiership (rugby)
  "KXBUNDESLIGA2GAME",  // OK actually still soccer — leave out of denylist
  "KXT20WORLDCUP",      // Cricket World Cup
]);
// Note: KXBUNDESLIGA2GAME is German 2. Bundesliga (still soccer) — intentionally NOT denied.

const NORMALIZED_KEYWORDS = SOCCER_KEYWORDS.map((k) => k.toLowerCase());

export function isSoccerMentionsSeries(ticker: string, title?: string | null, category?: string | null): boolean {
  if (category !== "Mentions") return false;
  if (AMERICAN_FOOTBALL_TICKERS.has(ticker)) return false;
  if (KEYWORD_FALSE_POSITIVES.has(ticker)) return false;
  const haystack = `${ticker} ${title ?? ""}`.toLowerCase();
  return NORMALIZED_KEYWORDS.some((k) => haystack.includes(k));
}
