-- Enable extensions used by scheduled jobs.
-- pg_cron: schedule SQL to run on a cron expression.
-- pg_net:  asynchronous HTTP from inside Postgres (used to invoke Edge Functions).
-- vault:   encrypted secret storage (holds CRON_SECRET + service role key for cron use).

create extension if not exists pg_cron with schema extensions;
create extension if not exists pg_net  with schema extensions;
create extension if not exists supabase_vault;

-- pg_cron creates the cron schema; allow postgres role usage (Supabase default).
grant usage on schema cron to postgres;
