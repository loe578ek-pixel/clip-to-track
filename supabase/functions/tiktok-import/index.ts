import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";

// Free public resolver (no key, ~1 request/second, no availability guarantee).
const RESOLVERS = ["https://www.tikwm.com/api/", "https://tikwm.com/api/"];
const BROWSER_HEADERS = {
  "Content-Type": "application/x-www-form-urlencoded",
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  Accept: "application/json, text/plain, */*",
  "Accept-Language": "en-US,en;q=0.9",
  Origin: "https://www.tikwm.com",
  Referer: "https://www.tikwm.com/",
};
const retryable = (status: number) => status === 403 || status >= 500;

// www twice (one retry), then the bare domain; stops on success or a non-retryable status like 429.
async function resolve(link: string): Promise<Response> {
  const attempts = [RESOLVERS[0], RESOLVERS[0], RESOLVERS[1]];
  let res: Response | undefined;
  for (const endpoint of attempts) {
    res = await fetch(endpoint, { method: "POST", headers: BROWSER_HEADERS, body: new URLSearchParams({ url: link, hd: "1" }) });
    if (res.ok || !retryable(res.status)) return res;
    console.error(`Resolver attempt ${endpoint} failed [${res.status}] cf-ray=${res.headers.get("cf-ray")} server=${res.headers.get("server")}`);
    await res.body?.cancel();
  }
  return res!;
}
const TIKTOK_LINK = /^https:\/\/([a-z0-9-]+\.)?tiktok\.com\//i;
const MEDIA_HOSTS = [/\.tiktokcdn\.com$/i, /\.tiktokcdn-us\.com$/i, /(^|\.)tikwm\.com$/i, /\.byteoversea\.com$/i, /\.ibyteimg\.com$/i];
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  try {
    const params = new URL(req.url).searchParams;
    const media = params.get("media");
    if (media) {
      let host = "";
      try { const u = new URL(media); if (u.protocol === "https:") host = u.hostname; } catch { /* invalid */ }
      if (!host || !MEDIA_HOSTS.some(rule => rule.test(host))) return json({ error: "Unsupported media address" }, 400);
      const res = await fetch(media, { headers: { "User-Agent": "Mozilla/5.0", Referer: "https://www.tiktok.com/" } });
      if (!res.ok || !res.body) return json({ error: "Video download failed", status: res.status }, 502);
      return new Response(res.body, { headers: { ...corsHeaders, "Content-Type": "video/mp4", ...(res.headers.get("content-length") ? { "Content-Length": res.headers.get("content-length")! } : {}) } });
    }

    const link = (params.get("url") ?? "").trim();
    if (link.length > 500 || !TIKTOK_LINK.test(link)) return json({ error: "Paste a valid TikTok video link" }, 400);
    const res = await resolve(link);
    if (!res.ok) {
      const details = await res.text().catch(() => "");
      console.error(`Resolver failed [${res.status}] cf-ray=${res.headers.get("cf-ray")} server=${res.headers.get("server")}: ${details.slice(0, 500)}`);
      return json({ error: res.status === 429 ? "The TikTok service is busy, try again in a few seconds" : "The TikTok service is unavailable", status: res.status }, 502);
    }
    const body = await res.json();
    const data = body?.data;
    const mediaUrl = data?.hdplay || data?.play;
    if (body?.code !== 0 || !mediaUrl) return json({ error: body?.msg ? `TikTok video unavailable: ${body.msg}` : "This TikTok video could not be found (it may be private or a photo post)" }, 404);
    const absolute = mediaUrl.startsWith("http") ? mediaUrl : `https://www.tikwm.com${mediaUrl}`;
    return json({
      id: String(data.id ?? ""),
      title: typeof data.title === "string" ? data.title.trim() : "",
      artist: data.author?.nickname || data.author?.unique_id || "",
      mediaUrl: absolute,
    });
  } catch (e) {
    console.error("tiktok-import error", e);
    return json({ error: (e as Error).message }, 500);
  }
});
