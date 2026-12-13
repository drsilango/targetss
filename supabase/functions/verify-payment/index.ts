// TargetSS - verify a Razorpay payment and switch on the student's plan.
// Deploy:  supabase functions deploy verify-payment
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

async function hmacHex(secret: string, msg: string) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(msg));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const url = Deno.env.get("SUPABASE_URL")!;
    const anon = Deno.env.get("SUPABASE_ANON_KEY")!;
    const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const keyId = Deno.env.get("RAZORPAY_KEY_ID")!;
    const keySecret = Deno.env.get("RAZORPAY_KEY_SECRET")!;

    const userClient = createClient(url, anon, {
      global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } },
    });
    const { data: { user } } = await userClient.auth.getUser();
    if (!user) return json({ error: "Please sign in again." }, 401);

    const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = await req.json();
    const expected = await hmacHex(keySecret, `${razorpay_order_id}|${razorpay_payment_id}`);
    if (expected !== razorpay_signature) return json({ error: "Payment signature mismatch." }, 400);

    // Read the order back from Razorpay so the plan and amount cannot be tampered with
    const rp = await fetch(`https://api.razorpay.com/v1/orders/${razorpay_order_id}`, {
      headers: { Authorization: "Basic " + btoa(`${keyId}:${keySecret}`) },
    });
    const order = await rp.json();
    if (!rp.ok || order.notes?.user_id !== user.id) return json({ error: "Order does not match." }, 400);

    const admin = createClient(url, service);
    const { data: plan } = await admin.from("plans").select("*").eq("id", order.notes.plan_id).single();
    if (!plan) return json({ error: "Plan not found." }, 400);

    // Already recorded? (double click / retry)
    const { data: dup } = await admin.from("subscriptions").select("id, ends_at")
      .eq("razorpay_payment_id", razorpay_payment_id).maybeSingle();
    if (dup) return json({ ok: true, ends_at: dup.ends_at });

    // Extend from the end of any running plan
    const { data: current } = await admin.from("subscriptions").select("ends_at")
      .eq("user_id", user.id).gt("ends_at", new Date().toISOString())
      .order("ends_at", { ascending: false }).limit(1).maybeSingle();
    const start = current ? new Date(current.ends_at) : new Date();
    const end = new Date(start.getTime() + plan.duration_days * 86400000);

    const { error } = await admin.from("subscriptions").insert({
      user_id: user.id, plan_id: plan.id, starts_at: start.toISOString(), ends_at: end.toISOString(),
      amount_inr: Math.round(order.amount / 100), razorpay_order_id, razorpay_payment_id,
      source: "razorpay",
    });
    if (error) return json({ error: error.message }, 500);
    return json({ ok: true, ends_at: end.toISOString() });
  } catch (e) {
    return json({ error: String(e) }, 500);
  }
});

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status, headers: { ...cors, "Content-Type": "application/json" },
  });
}
