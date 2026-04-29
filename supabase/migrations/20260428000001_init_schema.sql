-- Phase 1: Kalshi soccer/football mentions data layer.
-- Tables: series, events, markets. All identifiers are Kalshi tickers.

create table if not exists public.series (
  ticker            text primary key,
  title             text,
  category          text,
  frequency         text,
  is_soccer         boolean not null default false,
  product_metadata  jsonb,
  tags              jsonb,
  raw_json          jsonb not null,
  last_synced_at    timestamptz not null default now(),
  created_at        timestamptz not null default now()
);

create index if not exists series_is_soccer_idx on public.series (is_soccer) where is_soccer = true;

create table if not exists public.events (
  event_ticker      text primary key,
  series_ticker     text not null references public.series(ticker) on delete cascade,
  title             text,
  sub_title         text,
  category          text,
  mutually_exclusive boolean,
  strike_period     text,
  product_metadata  jsonb,
  raw_json          jsonb not null,
  last_synced_at    timestamptz not null default now(),
  created_at        timestamptz not null default now()
);

create index if not exists events_series_idx on public.events (series_ticker);

create table if not exists public.markets (
  ticker                    text primary key,
  event_ticker              text not null references public.events(event_ticker) on delete cascade,
  series_ticker             text not null references public.series(ticker) on delete cascade,
  yes_sub_title             text,
  no_sub_title              text,
  rules_primary             text,
  rules_secondary           text,
  status                    text,
  result                    text,
  last_price_dollars        numeric(12,4),
  volume_fp                 numeric(20,4),
  open_interest_fp          numeric(20,4),
  open_time                 timestamptz,
  close_time                timestamptz,
  settlement_ts             timestamptz,
  settlement_value_dollars  numeric(12,4),
  raw_json                  jsonb not null,
  last_synced_at            timestamptz not null default now(),
  created_at                timestamptz not null default now()
);

create index if not exists markets_event_idx   on public.markets (event_ticker);
create index if not exists markets_series_idx  on public.markets (series_ticker);
create index if not exists markets_status_idx  on public.markets (status);
create index if not exists markets_open_idx    on public.markets (status) where status = 'active';

-- Sync run log for observability of cron jobs.
create table if not exists public.sync_runs (
  id            bigserial primary key,
  job           text not null,
  started_at    timestamptz not null default now(),
  finished_at   timestamptz,
  ok            boolean,
  stats         jsonb,
  error         text
);

create index if not exists sync_runs_job_started_idx on public.sync_runs (job, started_at desc);
