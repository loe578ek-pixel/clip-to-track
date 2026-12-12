# Project architecture

- The existing MusicPlayer HTMLAudioElement is the sole sound and media-session owner; decorative videos must remain muted and follow it so native background playback is not replaced.
- Background video uses event-driven seeks for scrubbing and throttled drift correction with gentle rate adjustment; uninterrupted decoding preserves frame delivery while audio remains the clock.
- Retained original videos use a separate videoStorage service (native filesystem copies and web IndexedDB blobs); metadata stores persistent paths rather than temporary URLs to support offline relaunch and cleanup.
- Import operations use staged diagnostics; optional video/artwork failures are isolated from mandatory audio saving so bonus media cannot prevent playback, and native copy paths are normalized separately from WebView read URLs.
- The shared Index shell owns the optional display mode and background video; tab changes and hiding the interface must not unmount the audio player.
- Display mode and last actually played video ID use independent Preferences keys; resolve the latter against existing tracks so relaunch supports idle video without retaining deleted media or temporary URLs.
- Import endpoints come only from outroDetector's fingerprint match of the embedded TikTok jingle reference (FFT correlation over the file's tail, threshold plus end-position guard), exposed via trackMedia; unrecognized endings are never trimmed, and the same endpoint bounds audio and background video so beep and end card disappear together.
- Glass surfaces use semantic tokens and a document-level display attribute so tab surfaces and portal dialogs share the same optional theme without changing Classic defaults.
- Import identity reads optional embedded tags with music-metadata using the already loaded video buffer; trackIdentity resolves fallbacks and persisted artist flows to app/native media displays, so missing tags never block imports or trigger network lookups.
- Premium flags on profiles are server-written only: sync-premium verifies RevenueCat for the signed-in account and a trigger blocks client changes, preventing self-granted access.
- Track list thumbnails reuse the lock-screen artwork cache and capture visible rows sequentially, avoiding parallel video decoders on phones.
- TikTok link import goes through the tiktok-import function (free tikwm resolver, CDN proxy restricted to TikTok media hosts); native downloads go straight to a cache file and then reuse the normal file import path.
- Native Google sign-in loads public OAuth client IDs through google-auth-config when build variables are absent, uses only the native plugin on Capacitor, sends Google the nonce digest and auth the raw nonce; browser OAuth remains web-only.
- Android media controls synchronize navigator.mediaSession with the free MusicControls foreground notification, while the official LocalNotifications plugin requests display permission without blocking audio when denied; native dependencies remain on Capacitor 7.
