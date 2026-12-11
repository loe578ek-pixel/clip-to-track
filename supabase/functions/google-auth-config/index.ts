import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

// OAuth client IDs are public application identifiers, not client secrets.
// Reading them here lets native builds use the saved values without embedding
// them in the JavaScript bundle or changing any Cloud auth settings.
Deno.serve((req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "GET") return json({ error: "Method not allowed" }, 405);

  const webClientId = Deno.env.get("GOOGLE_OAUTH_CLIENT_ID")?.trim();
  if (!webClientId) return json({ error: "Google sign-in is not configured yet." }, 503);

  return json({
    webClientId,
    iOSClientId: Deno.env.get("GOOGLE_IOS_CLIENT_ID")?.trim() || null,
  });
});
