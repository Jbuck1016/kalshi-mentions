-- Schedule the three Edge Functions via pg_cron + pg_net.
--
-- Prerequisites BEFORE running this migration:
--   1. Edge Functions deployed: discover-series, refresh-settled, refresh-open.
--   2. Two Vault secrets created (one-time, idempotent — see scripts/seed-vault.sql):
--        - 'project_url'  -> https://<project-ref>.supabase.co
--        - 'cron_secret'  -> the shared secret value matching the CRON_SECRET function env var
--
-- The migration does NOT create the secrets (they hold credentials and should be
-- written via the Supabase dashboard or a separate, untracked seed script).

-- Idempotent: drop existing schedules under our names, then recreate.
do $$
declare
  job_name text;
begin
  for job_name in
    select jobname from cron.job
    where jobname in ('discover-series-daily','refresh-settled-daily','refresh-open-10min')
  loop
    perform cron.unschedule(job_name);
  end loop;
end $$;

-- Helper: post to an Edge Function with the cron-secret header.
create or replace function public.invoke_edge_function(fn_name text)
returns bigint
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  url     text;
  secret  text;
  req_id  bigint;
begin
  select decrypted_secret into url    from vault.decrypted_secrets where name = 'project_url';
  select decrypted_secret into secret from vault.decrypted_secrets where name = 'cron_secret';

  if url is null or secret is null then
    raise exception 'invoke_edge_function: missing vault secret(s) project_url/cron_secret';
  end if;

  select net.http_post(
    url     := url || '/functions/v1/' || fn_name,
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || secret
    ),
    body    := '{}'::jsonb,
    timeout_milliseconds := 60000
  ) into req_id;

  return req_id;
end;
$$;

-- Daily series discovery: 03:00 UTC.
select cron.schedule(
  'discover-series-daily',
  '0 3 * * *',
  $$ select public.invoke_edge_function('discover-series'); $$
);

-- Daily settled refresh: 03:15 UTC (after discovery so any new series are picked up).
select cron.schedule(
  'refresh-settled-daily',
  '15 3 * * *',
  $$ select public.invoke_edge_function('refresh-settled'); $$
);

-- Open market price snapshots: every 10 minutes.
select cron.schedule(
  'refresh-open-10min',
  '*/10 * * * *',
  $$ select public.invoke_edge_function('refresh-open'); $$
);
