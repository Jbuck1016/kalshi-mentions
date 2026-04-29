// Shared-secret auth for cron-callable Edge Functions.
// pg_cron + pg_net include `Authorization: Bearer <CRON_SECRET>` when invoking.

export function checkCronSecret(req: Request): { ok: true } | { ok: false; resp: Response } {
  const secret = Deno.env.get("CRON_SECRET");
  if (!secret) {
    return { ok: false, resp: new Response("CRON_SECRET not configured", { status: 500 }) };
  }
  const auth = req.headers.get("authorization") ?? "";
  const expected = `Bearer ${secret}`;
  // Constant-time-ish comparison.
  if (auth.length !== expected.length) {
    return { ok: false, resp: new Response("unauthorized", { status: 401 }) };
  }
  let diff = 0;
  for (let i = 0; i < auth.length; i++) diff |= auth.charCodeAt(i) ^ expected.charCodeAt(i);
  if (diff !== 0) {
    return { ok: false, resp: new Response("unauthorized", { status: 401 }) };
  }
  return { ok: true };
}
