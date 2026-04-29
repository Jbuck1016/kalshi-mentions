-- One-time vault seeding for pg_cron-driven Edge Function invocation.
-- Run this in the Supabase SQL editor AFTER replacing the placeholder values.
-- Both secrets are read by public.invoke_edge_function() at cron fire time.

-- Re-running this script is safe: it updates the value if the secret already exists.

-- Project URL (no trailing slash).
do $$
declare
  v_id uuid;
begin
  select id into v_id from vault.secrets where name = 'project_url';
  if v_id is null then
    perform vault.create_secret('https://YOUR-PROJECT-REF.supabase.co', 'project_url');
  else
    perform vault.update_secret(v_id, 'https://YOUR-PROJECT-REF.supabase.co');
  end if;
end $$;

-- Cron secret (must match the CRON_SECRET env var on the Edge Functions).
do $$
declare
  v_id uuid;
begin
  select id into v_id from vault.secrets where name = 'cron_secret';
  if v_id is null then
    perform vault.create_secret('REPLACE-WITH-CRON-SECRET', 'cron_secret');
  else
    perform vault.update_secret(v_id, 'REPLACE-WITH-CRON-SECRET');
  end if;
end $$;
