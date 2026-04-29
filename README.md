# Kalshi Soccer/Football Mentions — Phase 1 Data Layer

Pulls every event + market in every Kalshi soccer/football mentions series and
keeps Supabase in sync. Two scheduled jobs:

- **Daily 03:00 UTC** — discovery: re-list `category=Mentions`, filter for
  soccer/football keywords, auto-onboard new series.
- **Daily 03:15 UTC** — full settled refresh: events + every market for every
  soccer series (settled, finalized, and any in-flight).
- **Every 10 min** — open-market refresh: live price/volume snapshots for
  markets currently accepting orders.

Phase 2 (later): Next.js dashboard on Vercel reading from this Supabase project.

## Layout

```
.
├── supabase/
│   ├── config.toml
│   ├── migrations/
│   │   ├── 20260428000001_init_schema.sql      # series / events / markets / sync_runs
│   │   ├── 20260428000002_extensions.sql       # pg_cron, pg_net, vault
│   │   └── 20260428000003_cron.sql             # 3 cron schedules + invoke_edge_function()
│   └── functions/
│       ├── _shared/                            # kalshi.ts / db.ts / soccer.ts / auth.ts / sync.ts
│       ├── discover-series/index.ts
│       ├── refresh-settled/index.ts
│       └── refresh-open/index.ts
├── scripts/
│   ├── sync.ts          # local CLI: deno run … sync.ts {discover|settled|open|all}
│   ├── verify.ts        # prints series list, counts, sample rows
│   └── seed-vault.sql   # one-time: write project_url + cron_secret into Vault
├── .env.example
├── .gitignore
└── README.md
```

## One-time setup

You need: Supabase CLI (`brew install supabase/tap/supabase`) and Deno
(`brew install deno`).

```bash
cd /Users/jackbuckingham/code/kalshi-mentions

# 1. Init git
git init
git add .
git commit -m "phase 1: kalshi soccer mentions data layer scaffold"

# 2. Link to your already-created Supabase project (kalshi-mentions, us-west-1).
#    Project ref is in the dashboard URL: https://supabase.com/dashboard/project/<REF>
supabase link --project-ref <REF>

# 3. Push schema, extensions, and cron migrations.
supabase db push

# 4. Local env for CLI scripts.
cp .env.example .env.local
# Fill SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY (Project Settings → API).
# Generate CRON_SECRET:
#   openssl rand -hex 32
# Put the same value in .env.local, in the seed-vault.sql script, and in the
# Edge Function secrets (next step).

# 5. Edge Function secrets (Supabase will inject these into the runtime).
supabase secrets set CRON_SECRET="$(grep ^CRON_SECRET .env.local | cut -d= -f2)"

# 6. Deploy the three Edge Functions.
supabase functions deploy discover-series
supabase functions deploy refresh-settled
supabase functions deploy refresh-open

# 7. Seed the Vault with project_url + cron_secret so pg_cron can call the
#    functions. Open Supabase SQL editor, paste scripts/seed-vault.sql with
#    your real values substituted, run it.
```

## First-run verification (the Phase 1 deliverable)

```bash
# Run discovery + full settled pull + open-market pull, locally.
deno run -A --env-file=.env.local scripts/sync.ts all

# Print the deliverable: series list, counts, sample rows.
deno run -A --env-file=.env.local scripts/verify.ts
```

Expected output sections:
1. **Soccer mentions series** — every ticker in the `series` table with
   `is_soccer=true`. Today: KXEPLMENTION, KXUEFAMENTION.
2. **Counts by series** — events, total markets, settled markets, open markets.
3. **Sample rows** — one row dumped from each of `series`, `events`, `markets`.
4. **Recent sync_runs** — last six job runs with stats and any errors.

## Operating notes

- Kalshi's regular `/markets` and `/events` endpoints only return events newer
  than the historical cutoff (`GET /historical/cutoff` → currently
  `2026-02-27`). Older settled events live behind `/historical/markets`, which
  this code does **not** yet pull (initial probe with `series_ticker` returned
  empty; that endpoint likely needs a different param shape and we'll wire it
  up once we know what's actually retrievable).
- Rate-limit handling in `_shared/kalshi.ts`: 200 ms between requests + 1→16 s
  exponential backoff on 429 / 5xx (5 retries). Burst probe: 60 sequential
  `/markets?limit=1000` calls finished in 3.66 s without throttling.
- Soccer filter is keyword-based with an explicit denylist for known American
  football mentions tickers. See `_shared/soccer.ts`.
- All upserts use the Kalshi ticker as the primary key. Re-runs are idempotent.

## Cross-machine sync

Mac and PC share via git. PowerShell-friendly note: paths in this repo have no
square brackets, so no `-LiteralPath` quoting needed. On Windows install
Supabase CLI via `scoop install supabase` and Deno via `irm https://deno.land/install.ps1 | iex`.
