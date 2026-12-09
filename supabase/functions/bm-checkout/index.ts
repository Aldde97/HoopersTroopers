// Starts a Stripe Checkout for the signed-in player: the one-time "full game" unlock (empty body), or a store item
// (body {item, pid, slot}: superstar signing, transfer money, wage money; priced here in US cents, no Stripe products needed).
// Secrets (Supabase > Edge Functions > Secrets): STRIPE_SECRET_KEY, STRIPE_PRICE_ID, SITE_URL (https://hooperstroopers.pages.dev).
// SUPABASE_URL and SUPABASE_SECRET_KEYS are provided by Supabase.
import { createClient } from "jsr:@supabase/supabase-js@2";

// New-style project keys come as JSON dictionaries; fall back to the legacy service role key.
const keyOf = (name: string, legacy: string) => {
  try { const o = JSON.parse(Deno.env.get(name) || "{}"); const v = o.default || Object.values(o)[0]; if (v) return String(v); } catch (_) { /* not JSON */ }
  return Deno.env.get(legacy) || "";
};
const SECRET = keyOf("SUPABASE_SECRET_KEYS", "SUPABASE_SERVICE_ROLE_KEY");

const SITE = (Deno.env.get("SITE_URL") || "https://hooperstroopers.pages.dev").replace(/\/$/, "");
const ALLOWED = new Set([
  SITE,
  "https://basketball-manager.live",
  "https://hooperstroopers.pages.dev",
  "http://localhost:8796",
  "http://localhost:8797",
]);
// store items: price in US cents and the name shown on the Stripe page
const STORE: Record<string, { cents: number; name: string; desc: string }> = {
  star: { cents: 499, name: "Superstar signing", desc: "Sign any player in the game. The club owner pays his wages for 3 seasons." },
  tr2: { cents: 199, name: "Transfer money +2M", desc: "The club owner adds 2M to your transfer budget." },
  tr5: { cents: 399, name: "Transfer money +5M", desc: "The club owner adds 5M to your transfer budget." },
  tr10: { cents: 699, name: "Transfer money +10M", desc: "The club owner adds 10M to your transfer budget." },
  wg5: { cents: 199, name: "Wage money +5M", desc: "The club owner adds 5M to your wage budget." },
  wg10: { cents: 399, name: "Wage money +10M", desc: "The club owner adds 10M to your wage budget." },
  wg25: { cents: 699, name: "Wage money +25M", desc: "The club owner adds 25M to your wage budget." },
  wg50: { cents: 999, name: "Wage money +50M", desc: "The club owner adds 50M to your wage budget." },
};
const cors = (origin: string) => ({
  "Access-Control-Allow-Origin": ALLOWED.has(origin) ? origin : SITE,
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Vary": "Origin",
});
const json = (body: unknown, status: number, origin: string) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors(origin), "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  const origin = req.headers.get("Origin") || "";
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors(origin) });
  if (req.method !== "POST") return json({ error: "method" }, 405, origin);

  const jwt = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, SECRET, { auth: { persistSession: false } });
  const { data: { user } } = await admin.auth.getUser(jwt);
  if (!user) return json({ error: "Sign in first." }, 401, origin);

  const back = ALLOWED.has(origin) ? origin : SITE;
  let body: Record<string, unknown> = {};
  try { body = await req.json(); } catch (_) { /* empty body: full game */ }
  const sku = typeof body.item === "string" ? body.item : "";
  let form: URLSearchParams;
  if (sku) {
    const it = STORE[sku];
    if (!it) return json({ error: "Unknown item." }, 400, origin);
    const pid = Number.isInteger(body.pid) && (body.pid as number) >= 0 ? String(body.pid) : "";
    if (sku === "star" && !pid) return json({ error: "Choose a player first." }, 400, origin);
    const slot = typeof body.slot === "string" ? body.slot.slice(0, 64) : "";
    const meta: Record<string, string> = { kind: "store", sku, user_id: user.id, pid, slot };
    form = new URLSearchParams({
      mode: "payment",
      "line_items[0][price_data][currency]": "usd",
      "line_items[0][price_data][unit_amount]": String(it.cents),
      "line_items[0][price_data][product_data][name]": it.name,
      "line_items[0][price_data][product_data][description]": it.desc,
      "line_items[0][quantity]": "1",
      client_reference_id: user.id,
      success_url: `${back}/play/?store=1&sid={CHECKOUT_SESSION_ID}`,
      cancel_url: `${back}/play/?store=0`,
    });
    for (const [k, v] of Object.entries(meta)) { form.set(`metadata[${k}]`, v); form.set(`payment_intent_data[metadata][${k}]`, v); }
  } else {
  const { data: owned } = await admin.from("purchases").select("user_id").eq("user_id", user.id).maybeSingle();
  if (owned) return json({ paid: true }, 200, origin);
  form = new URLSearchParams({
    mode: "payment",
    "line_items[0][price]": Deno.env.get("STRIPE_PRICE_ID")!,
    "line_items[0][quantity]": "1",
    client_reference_id: user.id,
    "metadata[user_id]": user.id,
    "payment_intent_data[metadata][user_id]": user.id,
    success_url: `${back}/play/?paid=1`,
    cancel_url: `${back}/play/?paid=0`,
  });
  }
  if (user.email) form.set("customer_email", user.email);
  const r = await fetch("https://api.stripe.com/v1/checkout/sessions", {
    method: "POST",
    headers: { Authorization: `Bearer ${Deno.env.get("STRIPE_SECRET_KEY")}`, "Content-Type": "application/x-www-form-urlencoded" },
    body: form,
  });
  const s = await r.json();
  if (!r.ok || !s.url) { console.error("stripe", r.status, s?.error?.message); return json({ error: "The payment page could not be opened." }, 502, origin); }
  return json({ url: s.url, id: s.id }, 200, origin);
});
