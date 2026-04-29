// Kalshi public read-only API client.
// - Cursor-based pagination
// - Polite inter-request delay (200ms default)
// - Exponential backoff on 429 / 5xx (1s, 2s, 4s, 8s, 16s; max 5 retries)

const BASE = "https://api.elections.kalshi.com/trade-api/v2";
const REQUEST_DELAY_MS = 200;
const MAX_RETRIES = 5;

export type KalshiSeries = {
  ticker: string;
  title?: string;
  category?: string;
  frequency?: string;
  tags?: string[];
  product_metadata?: Record<string, unknown>;
  [k: string]: unknown;
};

export type KalshiEvent = {
  event_ticker: string;
  series_ticker?: string;
  title?: string;
  sub_title?: string;
  category?: string;
  mutually_exclusive?: boolean;
  strike_period?: string;
  product_metadata?: Record<string, unknown>;
  [k: string]: unknown;
};

export type KalshiMarket = {
  ticker: string;
  event_ticker: string;
  status?: string;
  result?: string;
  yes_sub_title?: string;
  no_sub_title?: string;
  rules_primary?: string;
  rules_secondary?: string;
  last_price_dollars?: string;
  volume_fp?: string;
  open_interest_fp?: string;
  open_time?: string;
  close_time?: string;
  settlement_ts?: string;
  settlement_value_dollars?: string;
  [k: string]: unknown;
};

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

async function fetchJson(url: string): Promise<any> {
  let attempt = 0;
  while (true) {
    const resp = await fetch(url, {
      headers: { "Accept": "application/json", "User-Agent": "kalshi-mentions/0.1" },
    });
    if (resp.ok) {
      await sleep(REQUEST_DELAY_MS);
      return await resp.json();
    }
    const transient = resp.status === 429 || (resp.status >= 500 && resp.status < 600);
    if (!transient || attempt >= MAX_RETRIES) {
      const body = await resp.text();
      throw new Error(`Kalshi ${resp.status} ${resp.statusText} for ${url}: ${body.slice(0, 200)}`);
    }
    const backoffMs = Math.min(16000, 1000 * 2 ** attempt);
    attempt += 1;
    console.warn(`[kalshi] ${resp.status} on ${url}, retry ${attempt}/${MAX_RETRIES} after ${backoffMs}ms`);
    await sleep(backoffMs);
  }
}

async function* paginate<T>(path: string, params: Record<string, string | number>, key: string): AsyncGenerator<T> {
  let cursor = "";
  while (true) {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) qs.set(k, String(v));
    if (cursor) qs.set("cursor", cursor);
    const url = `${BASE}${path}?${qs.toString()}`;
    const data = await fetchJson(url);
    const items: T[] = data[key] ?? [];
    for (const item of items) yield item;
    cursor = data.cursor ?? "";
    if (!cursor) return;
  }
}

export async function listSeries(category: string): Promise<KalshiSeries[]> {
  const out: KalshiSeries[] = [];
  for await (const s of paginate<KalshiSeries>("/series", { category, limit: 1000 }, "series")) {
    out.push(s);
  }
  return out;
}

export async function getSeries(ticker: string): Promise<KalshiSeries> {
  const data = await fetchJson(`${BASE}/series/${encodeURIComponent(ticker)}`);
  return data.series as KalshiSeries;
}

export async function listEvents(seriesTicker: string): Promise<KalshiEvent[]> {
  const out: KalshiEvent[] = [];
  for await (const e of paginate<KalshiEvent>("/events", { series_ticker: seriesTicker, limit: 200 }, "events")) {
    out.push(e);
  }
  return out;
}

export async function listMarkets(seriesTicker: string, status?: string): Promise<KalshiMarket[]> {
  const params: Record<string, string | number> = { series_ticker: seriesTicker, limit: 1000 };
  if (status) params.status = status;
  const out: KalshiMarket[] = [];
  for await (const m of paginate<KalshiMarket>("/markets", params, "markets")) {
    out.push(m);
  }
  return out;
}

export async function getHistoricalCutoff(): Promise<{ market_settled_ts: string; orders_updated_ts: string; trades_created_ts: string }> {
  return await fetchJson(`${BASE}/historical/cutoff`);
}
