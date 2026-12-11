import { beforeEach, expect, mock, test } from 'bun:test';

let platform = 'android';
let config = { webClientId: 'saved-web-client-id', iOSClientId: null };
let authErrors = [];
const configCalls = [];
const initializeCalls = [];
const loginCalls = [];
const authCalls = [];
const logoutCalls = [];

mock.module('@capacitor/core', () => ({
  Capacitor: {
    isNativePlatform: () => true,
    getPlatform: () => platform,
  },
}));

mock.module('@/integrations/supabase/client', () => ({
  supabase: {
    functions: {
      invoke: async (name, options) => {
        configCalls.push({ name, options });
        return { data: config, error: null };
      },
    },
    auth: {
      signInWithIdToken: async credentials => {
        authCalls.push(credentials);
        return { error: authErrors[authCalls.length - 1] ?? null };
      },
    },
  },
}));

mock.module('@capgo/capacitor-social-login', () => ({
  SocialLogin: {
    initialize: async options => initializeCalls.push(options),
    login: async options => {
      loginCalls.push(options);
      return { result: { responseType: 'online', idToken: 'google-id-token' } };
    },
    logout: async options => logoutCalls.push(options),
  },
}));

const { signInWithNativeGoogle } = await import('./nativeGoogleAuth');

beforeEach(() => {
  platform = 'android';
  config = { webClientId: 'saved-web-client-id', iOSClientId: null };
  authErrors = [];
  configCalls.length = 0;
  initializeCalls.length = 0;
  loginCalls.length = 0;
  authCalls.length = 0;
  logoutCalls.length = 0;
});

test('Android Google sign-in needs only the saved Web client ID', async () => {
  await signInWithNativeGoogle();

  expect(configCalls).toEqual([{ name: 'google-auth-config', options: { method: 'GET' } }]);
  expect(initializeCalls[0].google).toEqual({
    webClientId: 'saved-web-client-id',
    mode: 'online',
  });
  expect(initializeCalls[0].google.iOSClientId).toBeUndefined();
});

test('Google receives the nonce digest and auth receives the raw nonce', async () => {
  await signInWithNativeGoogle();

  const rawNonce = authCalls[0].nonce;
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(rawNonce));
  const expectedDigest = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');

  expect(loginCalls[0].options.nonce).toBe(expectedDigest);
  expect(loginCalls[0].options.nonce).not.toBe(rawNonce);
  expect(authCalls[0]).toEqual({ provider: 'google', token: 'google-id-token', nonce: rawNonce });
});

test('iPhone reports the missing iOS client ID before opening Google', async () => {
  platform = 'ios';

  await expect(signInWithNativeGoogle()).rejects.toThrow('Google iOS client ID');
  expect(loginCalls).toHaveLength(0);
});

test('a cached token with the wrong nonce is cleared and retried once', async () => {
  authErrors = [{ message: 'Nonce mismatch' }, null];

  await signInWithNativeGoogle();

  expect(logoutCalls).toEqual([{ provider: 'google' }]);
  expect(loginCalls).toHaveLength(2);
  expect(authCalls).toHaveLength(2);
  expect(authCalls[0].nonce).not.toBe(authCalls[1].nonce);
});
