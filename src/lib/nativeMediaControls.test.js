import { expect, mock, test } from 'bun:test';

const permissionChecks = [];
const permissionRequests = [];
const createdNotifications = [];
const mediaStateUpdates = [];

mock.module('@capacitor/core', () => ({
  Capacitor: {
    isNativePlatform: () => true,
    getPlatform: () => 'android',
  },
}));

mock.module('capacitor-music-controls-plugin-v3', () => ({
  MusicControls: {
    listen: async () => undefined,
    create: async options => createdNotifications.push(options),
    updateIsPlaying: async () => undefined,
    updateElapsed: async () => undefined,
  },
}));

mock.module('./iosNowPlaying', () => ({ NowPlayingNative: {} }));
mock.module('./mediaSession', () => ({
  mediaSession: {
    updatePlaybackState: (isPlaying, currentTime) => mediaStateUpdates.push({ isPlaying, currentTime }),
  },
}));

mock.module('@capacitor/local-notifications', () => ({
  LocalNotifications: {
    checkPermissions: async () => {
      permissionChecks.push('check');
      return { display: 'prompt' };
    },
    requestPermissions: async () => {
      permissionRequests.push('request');
      return { display: 'denied' };
    },
  },
}));

globalThis.document = { addEventListener: () => undefined };
globalThis.window = { location: { origin: 'https://localhost' } };

const { nativeMediaControls } = await import('./nativeMediaControls');

test('refusing Android notifications never blocks playback controls and permission is requested once', async () => {
  nativeMediaControls.setCallbacks({
    onPlay: () => undefined,
    onPause: () => undefined,
    onPrevious: () => undefined,
    onNext: () => undefined,
  });
  const track = { title: 'Track 1', artist: 'TKPlaylist', duration: 30 };

  await nativeMediaControls.updateTrack(track, 'Playlist 1');
  await nativeMediaControls.updateTrack({ ...track, title: 'Track 2' }, 'Playlist 1');
  await nativeMediaControls.updatePlaybackState(true, 4);

  expect(permissionChecks).toHaveLength(1);
  expect(permissionRequests).toHaveLength(1);
  expect(createdNotifications).toHaveLength(2);
  expect(mediaStateUpdates).toEqual([{ isPlaying: true, currentTime: 4 }]);
});
