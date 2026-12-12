# TKPlaylist — Android setup

Package / application ID: `app.lovable.cliptotrack`

The project uses Capacitor 7 throughout. Do not use `npm install --legacy-peer-deps`, and do not add a `server.url` to `capacitor.config.ts`.

## 1. Install and generate Android

From the project folder:

```bash
npm install
npm run build
npx cap add android
```

Run `npx cap add android` only when the `android/` folder does not exist. For later updates, use:

```bash
npm install
npm run build
npx cap sync android
```

## 2. Keep AndroidX Browser compatible with Capacitor 7

`@capgo/capacitor-social-login` can pull `androidx.browser:browser:1.9.0`, which requires a newer Android Gradle Plugin than Capacitor 7 uses. In the **root** `android/build.gradle`, add the `configurations.all` block inside the existing `allprojects` block:

```gradle
allprojects {
    repositories {
        google()
        mavenCentral()
    }

    configurations.all {
        resolutionStrategy.force 'androidx.browser:browser:1.8.0'
    }
}
```

Keep the existing repositories and any other existing statements. Do not create a second `allprojects` block.

## 3. Google sign-in

The saved **Web client ID** is loaded by the app from `google-auth-config`; no client secret is used or shipped.

In Google Cloud Console, create an **Android OAuth client** with:

- Package name: `app.lovable.cliptotrack`
- The SHA-1 certificate fingerprint of each signing key you use (debug and release/Play).

The Web and Android OAuth clients must belong to the same Google Cloud project used for Google sign-in. Add the Android SHA-1 before testing; otherwise Google can report that no eligible account/credential is available.

### Debug SHA-1

With the Android debug keystore installed by Android Studio:

```bash
keytool -list -v -alias androiddebugkey -keystore ~/.android/debug.keystore -storepass android -keypass android
```

On Windows, the default path is usually `%USERPROFILE%\.android\debug.keystore`.

### Play Store SHA-1

In Play Console, open **Setup → App integrity → App signing**, then copy the **SHA-1 certificate fingerprint** from the App signing key certificate. Create/update an Android OAuth client with that SHA-1 as well. If you use an upload key for local release builds, add its SHA-1 too.

## 4. Lock-screen notification and background audio

The app already publishes title, artwork, play/pause, previous and next through `navigator.mediaSession`, and uses the free `capacitor-music-controls-plugin-v3` foreground media notification on Android.

In the generated `android/app/src/main/AndroidManifest.xml`, keep these permissions directly under `<manifest>`:

```xml
<uses-permission android:name="android.permission.FOREGROUND_SERVICE" />
<uses-permission android:name="android.permission.FOREGROUND_SERVICE_MEDIA_PLAYBACK" />
<uses-permission android:name="android.permission.POST_NOTIFICATIONS" />
<uses-permission android:name="android.permission.WAKE_LOCK" />
<uses-permission android:name="android.permission.MEDIA_CONTENT_CONTROL" />
```

On Android 13 or newer, the app asks for notification permission when the first track is prepared. Allow notifications to see the lock-screen controls; refusing does not block audio playback. The media service supplied by the plugin must remain in the merged manifest. Do not enable battery restrictions that stop TKPlaylist's media service while audio is playing.

For a missing small notification icon, create `android/app/src/main/res/drawable/notification.xml` as a simple white vector icon; the existing media code refers to the resource name `notification`.

## 5. RevenueCat

The app selects the public RevenueCat SDK key by platform. Keep the existing iOS key unchanged and keep the Android Play Store key in `REVENUECAT_ANDROID_API_KEY` in `src/lib/revenueCat.ts`.

Create the monthly and yearly Google Play products, attach them to the RevenueCat `default` offering as `$rc_monthly` and `$rc_annual`, and use the same `premium` entitlement on both stores.

## 6. Build and run

```bash
npx cap sync android
npx cap open android
```

In Android Studio, wait for Gradle sync, select a device with a Google account, then Run. Test Google sign-in, audio with the screen locked, notification play/pause/previous/next, and a monthly/yearly purchase using a Play license-testing account.
