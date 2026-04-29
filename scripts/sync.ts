// Local CLI runner. Exercises the same sync logic the Edge Functions call.
//
// Usage (Mac/Linux):
//   deno run -A --env-file=.env.local scripts/sync.ts discover
//   deno run -A --env-file=.env.local scripts/sync.ts settled
//   deno run -A --env-file=.env.local scripts/sync.ts open
//   deno run -A --env-file=.env.local scripts/sync.ts all
//
// Requires SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY in .env.local.

import {
  discoverSeries,
  refreshOpen,
  refreshSettled,
} from "../supabase/functions/_shared/sync.ts";

const job = (Deno.args[0] ?? "all").toLowerCase();

function fmt(stats: unknown): string {
  return JSON.stringify(stats, null, 2);
}

async function main() {
  switch (job) {
    case "discover": {
      console.log("[sync] discoverSeries");
      console.log(fmt(await discoverSeries()));
      break;
    }
    case "settled": {
      console.log("[sync] refreshSettled");
      console.log(fmt(await refreshSettled()));
      break;
    }
    case "open": {
      console.log("[sync] refreshOpen");
      console.log(fmt(await refreshOpen()));
      break;
    }
    case "all": {
      console.log("[sync] discoverSeries");
      console.log(fmt(await discoverSeries()));
      console.log("[sync] refreshSettled");
      console.log(fmt(await refreshSettled()));
      console.log("[sync] refreshOpen");
      console.log(fmt(await refreshOpen()));
      break;
    }
    default: {
      console.error(`unknown job: ${job}. expected: discover | settled | open | all`);
      Deno.exit(2);
    }
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.stack ?? e.message : String(e));
  Deno.exit(1);
});
