import { Capacitor } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';

const FUNCTION_URL = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/tiktok-import`;
const KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string;
const headers = { apikey: KEY, Authorization: `Bearer ${KEY}` };

/** Pulls the first TikTok link out of pasted text (share messages include extra words). */
export function extractTikTokLink(text: string): string | null {
  const match = text.match(/https?:\/\/(?:[a-z0-9-]+\.)?tiktok\.com\/[^\s"'<>]+/i);
  return match ? match[0].replace(/^http:/i, 'https:') : null;
}

export interface TikTokVideo { id: string; title: string; artist: string; mediaUrl: string }

export async function resolveTikTok(link: string): Promise<TikTokVideo> {
  const res = await fetch(`${FUNCTION_URL}?url=${encodeURIComponent(link)}`, { headers });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error || `TikTok lookup failed (${res.status})`);
  return body as TikTokVideo;
}

/** Downloads the video. Native: straight to a cache file (no base64). Web: in memory. */
export async function downloadTikTok(video: TikTokVideo): Promise<{ file?: File; nativePath?: string }> {
  const url = `${FUNCTION_URL}?media=${encodeURIComponent(video.mediaUrl)}`;
  const name = `tiktok-${video.id || Date.now()}.mp4`;
  if (Capacitor.isNativePlatform()) {
    const result = await Filesystem.downloadFile({ url, headers, path: `tiktok-import/${name}`, directory: Directory.Cache, recursive: true });
    if (!result.path) throw new Error('Download finished without a file');
    return { nativePath: result.path };
  }
  const res = await fetch(url, { headers });
  if (!res.ok) throw new Error(`Video download failed (${res.status})`);
  return { file: new File([await res.blob()], name, { type: 'video/mp4' }) };
}
