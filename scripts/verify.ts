// Phase 1 verification — prints exactly what the brief asks for:
//   1. List of every soccer mentions series ticker found.
//   2. Total counts: settled events, settled markets, open markets, by series.
//   3. One sample row from each table.
//
// Usage:
//   deno run -A --env-file=.env.local scripts/verify.ts

import { getAdminClient } from "../supabase/functions/_shared/db.ts";

const sb = getAdminClient();

function hr(label: string) {
  console.log("\n" + "=".repeat(8) + " " + label + " " + "=".repeat(8));
}

async function main() {
  // (1) Soccer series tickers.
  hr("Soccer mentions series");
  const { data: series, error: serr } = await sb
    .from("series")
    .select("ticker, title, last_synced_at")
    .eq("is_soccer", true)
    .order("ticker");
  if (serr) throw serr;
  if (!series || series.length === 0) {
    console.log("(none — run discover first)");
  } else {
    for (const s of series) {
      console.log(`${s.ticker.padEnd(20)} | ${s.title ?? ""}`);
    }
  }

  // (2) Counts by series.
  hr("Counts by series");
  console.log(["series".padEnd(20), "events", "markets_total", "settled", "open"].join(" | "));
  console.log("-".repeat(80));
  let gEvents = 0, gMarkets = 0, gSettled = 0, gOpen = 0;
  for (const s of series ?? []) {
    const ticker = s.ticker as string;
    const [{ count: ev }, { count: mt }, { count: ms }, { count: mo }] = await Promise.all([
      sb.from("events").select("event_ticker", { count: "exact", head: true }).eq("series_ticker", ticker),
      sb.from("markets").select("ticker", { count: "exact", head: true }).eq("series_ticker", ticker),
      sb.from("markets").select("ticker", { count: "exact", head: true }).eq("series_ticker", ticker).in("status", ["finalized", "settled"]),
      sb.from("markets").select("ticker", { count: "exact", head: true }).eq("series_ticker", ticker).in("status", ["open", "active"]),
    ]);
    console.log([ticker.padEnd(20), String(ev ?? 0), String(mt ?? 0), String(ms ?? 0), String(mo ?? 0)].join(" | "));
    gEvents += ev ?? 0; gMarkets += mt ?? 0; gSettled += ms ?? 0; gOpen += mo ?? 0;
  }
  console.log("-".repeat(80));
  console.log([
    "TOTAL".padEnd(20), String(gEvents), String(gMarkets), String(gSettled), String(gOpen),
  ].join(" | "));

  // (3) Sample rows.
  hr("Sample series row");
  const { data: sSample } = await sb.from("series").select("*").eq("is_soccer", true).limit(1).maybeSingle();
  console.log(JSON.stringify(sSample, null, 2));

  hr("Sample event row");
  const { data: eSample } = await sb.from("events").select("*").limit(1).maybeSingle();
  console.log(JSON.stringify(eSample, null, 2));

  hr("Sample market row");
  const { data: mSample } = await sb.from("markets").select("*").limit(1).maybeSingle();
  console.log(JSON.stringify(mSample, null, 2));

  // Bonus: latest sync_runs entries so we can see job history.
  hr("Recent sync_runs");
  const { data: runs } = await sb
    .from("sync_runs")
    .select("id, job, started_at, finished_at, ok, stats, error")
    .order("started_at", { ascending: false })
    .limit(6);
  for (const r of runs ?? []) {
    console.log(`#${r.id} ${r.job} ok=${r.ok} ${r.started_at} -> ${r.finished_at ?? "(running)"} err=${r.error ?? ""}`);
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.stack ?? e.message : String(e));
  Deno.exit(1);
});
