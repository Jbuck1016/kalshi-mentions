// Unified sync logic. Three jobs:
//   discoverSeries() — list category=Mentions, filter soccer, upsert series rows.
//   refreshSettled() — for every soccer series, pull events + all markets, upsert.
//   refreshOpen()    — for every soccer series, pull markets with status=open, update price columns.
//
// Edge Function entry points and the local CLI both call into this file so
// behavior is identical in cloud cron and local hand-runs.

import { getAdminClient } from "./db.ts";
import {
  KalshiEvent,
  KalshiMarket,
  KalshiSeries,
  listEvents,
  listMarkets,
  listSeries,
} from "./kalshi.ts";
import { isSoccerMentionsSeries } from "./soccer.ts";

type Stats = Record<string, number | string | string[]>;

const num = (v: unknown): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

const ts = (v: unknown): string | null => {
  if (typeof v !== "string" || !v) return null;
  return v;
};

function toSeriesRow(s: KalshiSeries, isSoccer: boolean) {
  return {
    ticker: s.ticker,
    title: s.title ?? null,
    category: s.category ?? null,
    frequency: s.frequency ?? null,
    is_soccer: isSoccer,
    product_metadata: (s.product_metadata as object) ?? null,
    tags: (s.tags as unknown as object) ?? null,
    raw_json: s,
    last_synced_at: new Date().toISOString(),
  };
}

function toEventRow(e: KalshiEvent) {
  return {
    event_ticker: e.event_ticker,
    series_ticker: e.series_ticker!,
    title: e.title ?? null,
    sub_title: e.sub_title ?? null,
    category: e.category ?? null,
    mutually_exclusive: e.mutually_exclusive ?? null,
    strike_period: e.strike_period ?? null,
    product_metadata: (e.product_metadata as object) ?? null,
    raw_json: e,
    last_synced_at: new Date().toISOString(),
  };
}

function toMarketRow(m: KalshiMarket, seriesTicker: string) {
  return {
    ticker: m.ticker,
    event_ticker: m.event_ticker,
    series_ticker: seriesTicker,
    yes_sub_title: m.yes_sub_title ?? null,
    no_sub_title: m.no_sub_title ?? null,
    rules_primary: m.rules_primary ?? null,
    rules_secondary: m.rules_secondary ?? null,
    status: m.status ?? null,
    result: m.result ?? null,
    last_price_dollars: num(m.last_price_dollars),
    volume_fp: num(m.volume_fp),
    open_interest_fp: num(m.open_interest_fp),
    open_time: ts(m.open_time),
    close_time: ts(m.close_time),
    settlement_ts: ts(m.settlement_ts),
    settlement_value_dollars: num(m.settlement_value_dollars),
    raw_json: m,
    last_synced_at: new Date().toISOString(),
  };
}

async function startRun(job: string): Promise<number> {
  const sb = getAdminClient();
  const { data, error } = await sb
    .from("sync_runs")
    .insert({ job })
    .select("id")
    .single();
  if (error) throw error;
  return data!.id as number;
}

async function finishRun(id: number, ok: boolean, stats: Stats, error?: unknown) {
  const sb = getAdminClient();
  await sb.from("sync_runs").update({
    finished_at: new Date().toISOString(),
    ok,
    stats: stats as object,
    error: error ? (error instanceof Error ? error.message : String(error)) : null,
  }).eq("id", id);
}

// ---------- discoverSeries ----------

export async function discoverSeries(): Promise<Stats> {
  const runId = await startRun("discover-series");
  try {
    const sb = getAdminClient();
    const all = await listSeries("Mentions");
    const soccer = all.filter((s) => isSoccerMentionsSeries(s.ticker, s.title, s.category));
    const rows = soccer.map((s) => toSeriesRow(s, true));

    if (rows.length > 0) {
      const { error } = await sb.from("series").upsert(rows, { onConflict: "ticker" });
      if (error) throw error;
    }

    const stats: Stats = {
      mentions_total: all.length,
      soccer_series_found: soccer.length,
      soccer_tickers: soccer.map((s) => s.ticker),
    };
    await finishRun(runId, true, stats);
    return stats;
  } catch (e) {
    await finishRun(runId, false, {}, e);
    throw e;
  }
}

// ---------- refreshSettled ----------

export async function refreshSettled(): Promise<Stats> {
  const runId = await startRun("refresh-settled");
  try {
    const sb = getAdminClient();

    // Pull every soccer series we know about (auto-onboarded via discoverSeries).
    const { data: seriesRows, error: serr } = await sb
      .from("series")
      .select("ticker")
      .eq("is_soccer", true);
    if (serr) throw serr;
    const tickers = (seriesRows ?? []).map((r) => r.ticker as string);

    let totalEvents = 0;
    let totalMarkets = 0;
    const perSeries: Record<string, { events: number; markets: number }> = {};

    for (const seriesTicker of tickers) {
      const events = await listEvents(seriesTicker);
      if (events.length > 0) {
        const eventRows = events.map(toEventRow);
        const { error } = await sb.from("events").upsert(eventRows, { onConflict: "event_ticker" });
        if (error) throw error;
      }

      const markets = await listMarkets(seriesTicker);
      if (markets.length > 0) {
        const marketRows = markets.map((m) => toMarketRow(m, seriesTicker));
        // Chunked upsert to avoid huge single-row payloads.
        const CHUNK = 500;
        for (let i = 0; i < marketRows.length; i += CHUNK) {
          const slice = marketRows.slice(i, i + CHUNK);
          const { error } = await sb.from("markets").upsert(slice, { onConflict: "ticker" });
          if (error) throw error;
        }
      }

      perSeries[seriesTicker] = { events: events.length, markets: markets.length };
      totalEvents += events.length;
      totalMarkets += markets.length;
    }

    const stats: Stats = {
      series_processed: tickers.length,
      total_events: totalEvents,
      total_markets: totalMarkets,
      per_series: perSeries as unknown as string,
    };
    await finishRun(runId, true, stats);
    return stats;
  } catch (e) {
    await finishRun(runId, false, {}, e);
    throw e;
  }
}

// ---------- refreshOpen ----------

export async function refreshOpen(): Promise<Stats> {
  const runId = await startRun("refresh-open");
  try {
    const sb = getAdminClient();
    const { data: seriesRows, error: serr } = await sb
      .from("series")
      .select("ticker")
      .eq("is_soccer", true);
    if (serr) throw serr;
    const tickers = (seriesRows ?? []).map((r) => r.ticker as string);

    let totalOpen = 0;
    const perSeries: Record<string, number> = {};

    for (const seriesTicker of tickers) {
      // Only "open" is a valid query filter. Kalshi rejects "active"/"finalized" with 400.
      // The market.status field in responses can still surface other strings (e.g. "active"),
      // so verify.ts treats both as "live" when counting from the stored rows.
      const live = await listMarkets(seriesTicker, "open");

      if (live.length > 0) {
        const rows = live.map((m) => toMarketRow(m, seriesTicker));
        const { error } = await sb.from("markets").upsert(rows, { onConflict: "ticker" });
        if (error) throw error;
      }

      perSeries[seriesTicker] = live.length;
      totalOpen += live.length;
    }

    const stats: Stats = {
      series_processed: tickers.length,
      total_open_markets: totalOpen,
      per_series: perSeries as unknown as string,
    };
    await finishRun(runId, true, stats);
    return stats;
  } catch (e) {
    await finishRun(runId, false, {}, e);
    throw e;
  }
}
