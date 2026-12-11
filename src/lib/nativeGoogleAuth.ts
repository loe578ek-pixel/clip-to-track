import { Capacitor } from '@capacitor/core';
import { supabase } from '@/integrations/supabase/client';

interface GoogleClientIds {
  webClientId: string;
  iOSClientId?: string;
}

async function getGoogleClientIds(): Promise<GoogleClientIds> {
  let webClientId = import.meta.env.VITE_GOOGLE_WEB_CLIENT_ID?.trim();
  let iOSClientId = import.meta.env.VITE_GOOGLE_IOS_CLIENT_ID?.trim();

  if (!webClientId || (Capacitor.getPlatform() === 'ios' && !iOSClientId)) {
    const { data, error } = await supabase.functions.invoke('google-auth-config', { method: 'GET' });
    if (error) throw new Error(`Could not load Google sign-in configuration: ${error.message}`);
    webClientId ||= data?.webClientId?.trim();
    iOSClientId ||= data?.iOSClientId?.trim() || undefined;
  }

  if (!webClientId) throw new Error('Google sign-in is missing its Web client ID.');
  if (Capacitor.getPlatform() === 'ios' && !iOSClientId) {
    throw new Error('Google sign-in on iPhone needs the Google iOS client ID. Add GOOGLE_IOS_CLIENT_ID and sync the app.');
  }
  return { webClientId, iOSClientId };
}

function randomNonce(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
}

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
}

// Public OAuth client identifiers are loaded from the saved app configuration.
export async function signInWithNativeGoogle(): Promise<void> {
  if (!Capacitor.isNativePlatform()) throw new Error('Native Google sign-in is only available in the mobile app.');

  const platform = Capacitor.getPlatform();
  const { webClientId, iOSClientId } = await getGoogleClientIds();
  const { SocialLogin } = await import('@capgo/capacitor-social-login');
  await SocialLogin.initialize({
    google: platform === 'ios'
      ? { webClientId, iOSClientId, iOSServerClientId: webClientId, mode: 'online' }
      : { webClientId, mode: 'online' },
  });

  // Google receives the SHA-256 digest; the auth service receives the raw
  // nonce and performs the same digest when validating the ID token.
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const rawNonce = randomNonce();
    const { result } = await SocialLogin.login({
      provider: 'google',
      options: {
        scopes: ['email', 'profile'],
        forcePrompt: true,
        nonce: await sha256Hex(rawNonce),
      },
    });
    if (result.responseType !== 'online' || !result.idToken) {
      throw new Error('Google did not return an identity token.');
    }

    const { error } = await supabase.auth.signInWithIdToken({
      provider: 'google',
      token: result.idToken,
      nonce: rawNonce,
    });
    if (!error) return;

    // A cached Google token can occasionally carry an old nonce. Clear it and
    // retry once; every other error is returned unchanged for the UI toast.
    if (attempt === 0 && /nonce/i.test(error.message)) {
      await SocialLogin.logout({ provider: 'google' }).catch(() => undefined);
      continue;
    }
    throw error;
  }
}
