import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";

const PROJECT_ID = "proj186ef51c";
const ENTITLEMENT_ID = "entl791f8c96aa"; // RevenueCat "premium"
const GATEWAY = "https://connector-gateway.lovable.dev/udc_revenuecat/v2";
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  try {
    const auth = req.headers.get("Authorization");
    if (!auth) return json({ error: "Missing authorization" }, 401);
    const url = Deno.env.get("SUPABASE_URL")!;
    const userClient = createClient(url, Deno.env.get("SUPABASE_PUBLISHABLE_KEY") ?? Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: auth } } });
    const { data: { user }, error } = await userClient.auth.getUser();
    if (error || !user) return json({ error: "Invalid session" }, 401);

    const lovableKey = Deno.env.get("LOVABLE_API_KEY");
    const rcKey = Deno.env.get("UDC_REVENUECAT_API_KEY");
    if (!lovableKey || !rcKey) return json({ error: "Subscription check is not configured" }, 500);
    const res = await fetch(`${GATEWAY}/projects/${PROJECT_ID}/customers/${encodeURIComponent(user.id)}/active_entitlements`, {
      headers: { Authorization: `Bearer ${lovableKey}`, "X-Connection-Api-Key": rcKey },
    });
    let premium = false;
    let expiresAt: string | null = null;
    if (res.ok) {
      const data = await res.json();
      const item = (data.items ?? []).find((e: any) => e.entitlement_id === ENTITLEMENT_ID);
      if (item && (!item.expires_at || item.expires_at > Date.now())) {
        premium = true;
        expiresAt = item.expires_at ? new Date(item.expires_at).toISOString() : null;
      }
    } else if (res.status !== 404) {
      const details = await res.text();
      console.error(`RevenueCat check failed [${res.status}]: ${details}`);
      return json({ error: "Subscription check failed", status: res.status, details }, 502);
    }

    const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const { error: updateError } = await admin.from("profiles")
      .update({ is_premium: premium, premium_expires_at: expiresAt }).eq("id", user.id);
    if (updateError) throw updateError;
    return json({ isPremium: premium, expiresAt });
  } catch (e) {
    console.error("sync-premium error", e);
    return json({ error: (e as Error).message }, 500);
  }
});