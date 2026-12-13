// TargetSS - create a Razorpay order for the signed-in student.
// Deploy:  supabase functions deploy create-order
// Secrets: supabase secrets set RAZORPAY_KEY_ID=... RAZORPAY_KEY_SECRET=...
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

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

    const { plan_id } = await req.json();
    const admin = createClient(url, service);
    const { data: plan } = await admin.from("plans").select("*")
      .eq("id", plan_id).eq("active", true).single();
    if (!plan) return json({ error: "Plan not found." }, 400);

    const rp = await fetch("https://api.razorpay.com/v1/orders", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Basic " + btoa(`${keyId}:${keySecret}`),
      },
      body: JSON.stringify({
        amount: plan.price_inr * 100,          // paise
        currency: "INR",
        receipt: `tss_${Date.now()}`,
        notes: { user_id: user.id, plan_id: plan.id },
      }),
    });
    const order = await rp.json();
    if (!rp.ok) return json({ error: order?.error?.description ?? "Could not create order." }, 502);

    return json({ order_id: order.id, amount: order.amount, currency: "INR", key_id: keyId,
                  plan_name: plan.name, email: user.email });
  } catch (e) {
    return json({ error: String(e) }, 500);
  }
});

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status, headers: { ...cors, "Content-Type": "application/json" },
  });
}
