// 5분마다 실행되어, 지금이 알림 시간인 사람에게 알림을 보냅니다.
// 알림에는 내용을 담지 않고, 문구는 휴대폰의 앱(sw.js)이 보여줍니다.
// Secrets: CRON_SECRET, VAPID_PRIVATE_JWK, VAPID_CONTACT(https:// 주소 또는 mailto:)
import { createClient } from "npm:@supabase/supabase-js@2";
import { vapidHeader } from "./vapid.js";

Deno.serve(async (req) => {
  const secret = Deno.env.get("CRON_SECRET");
  if (!secret || req.headers.get("x-cron-secret") !== secret) return new Response("forbidden", { status: 403 });

  const key = Deno.env.get("VAPID_PRIVATE_JWK")!, contact = Deno.env.get("VAPID_CONTACT")!;
  if (!key || !contact) return new Response("VAPID secrets are not set", { status: 503 });
  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const { data, error } = await sb.rpc("take_due_reminders");
  if (error) return new Response(error.message, { status: 500 });

  const results = await Promise.allSettled(data.map(async ({ endpoint }: { endpoint: string }) => {
    const res = await fetch(endpoint, {
      method: "POST",
      headers: { Authorization: await vapidHeader(endpoint, key, contact), TTL: "7200", Urgency: "normal" },
      signal: AbortSignal.timeout(10000),
    });
    if (res.status === 404 || res.status === 410) await sb.from("push_subscriptions").delete().eq("endpoint", endpoint);
    if (!res.ok) throw new Error(`push ${res.status}`);
  }));
  const failed = results.filter((r) => r.status === "rejected");
  failed.forEach((r) => console.error((r as PromiseRejectedResult).reason?.message));
  return Response.json({ sent: results.length - failed.length, failed: failed.length });
});
