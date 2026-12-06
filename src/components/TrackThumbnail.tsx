import { useEffect, useRef, useState } from 'react';
import { getTrackArtwork } from '@/lib/trackArtwork';

interface ThumbnailTrack { id: string; videoFilePath?: string }

/** Only visible rows request artwork; all lists share the lock-screen cache. */
export function TrackThumbnail({ track, className = 'h-10 w-10' }: { track: ThumbnailTrack; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [src, setSrc] = useState('/app-icon.png');
  useEffect(() => {
    let cancelled = false;
    setSrc('/app-icon.png');
    const element = ref.current;
    if (!element) return;
    const observer = new IntersectionObserver(entries => {
      if (!entries.some(entry => entry.isIntersecting)) return;
      observer.disconnect();
      void getTrackArtwork(track).then(artwork => {
        if (!cancelled && artwork) setSrc(artwork);
      }).catch(() => undefined);
    });
    observer.observe(element);
    return () => { cancelled = true; observer.disconnect(); };
  }, [track.id, track.videoFilePath]);
  return <span ref={ref} className={`block shrink-0 overflow-hidden rounded-lg bg-muted ${className}`}>
    <img src={src} alt="" aria-hidden="true" className="h-full w-full object-cover" decoding="async" onError={() => { if (src !== '/app-icon.png') setSrc('/app-icon.png'); }} />
  </span>;
}