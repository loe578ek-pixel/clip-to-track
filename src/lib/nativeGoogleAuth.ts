import { Capacitor } from '@capacitor/core';
import { supabase } from '@/integrations/supabase/client';

// Public OAuth client identifiers, supplied for this app (never client secrets).
export async function signInWithNativeGoogle(): Promise<void> {
  const webClientId = import.meta.env.VITE_GOOGLE_WEB_CLIENT_ID;
  const iOSClientId = import.meta.env.VITE_GOOGLE_IOS_CLIENT_ID;
  if (!webClientId || (Capacitor.getPlatform() === 'ios' && !iOSClientId)) {
    throw new Error('Google sign-in is not configured for this mobile build yet.');
  }
  const { SocialLogin } = await import('@capgo/capacitor-social-login');
  await SocialLogin.initialize({ google: { webClientId, iOSClientId, iOSServerClientId: webClientId, mode: 'online' } });
  const { result } = await SocialLogin.login({ provider: 'google', options: { scopes: ['email', 'profile'], forcePrompt: true } });
  if (result.responseType !== 'online' || !result.idToken) throw new Error('Google did not return an identity token.');
  const { error } = await supabase.auth.signInWithIdToken({ provider: 'google', token: result.idToken });
  if (error) throw error;
}