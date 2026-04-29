import { checkCronSecret } from "../_shared/auth.ts";
import { refreshSettled } from "../_shared/sync.ts";

Deno.serve(async (req: Request) => {
  const auth = checkCronSecret(req);
  if (!auth.ok) return auth.resp;
  try {
    const stats = await refreshSettled();
    return new Response(JSON.stringify({ ok: true, stats }, null, 2), {
      headers: { "content-type": "application/json" },
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return new Response(JSON.stringify({ ok: false, error: msg }), {
      status: 500,
      headers: { "content-type": "application/json" },
    });
  }
});
