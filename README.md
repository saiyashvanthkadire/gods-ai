# GodsI AI

GodsI AI is a responsive React/Vite companion for college students. It runs as an offline-capable web app and installable PWA. Firebase-backed sign-in, sync, and closed-tab push are optional and remain disabled until configured.

## Run locally

Requirements: Node.js 20+ and npm.

```sh
npm install
copy .env.example .env.local
npm run dev
```

Open the Vite URL in a browser. The demo starts with sample timetable, attendance, and tasks; these are clearly demo fixtures and can be edited. Data is persisted locally. To build the web app use `npm run build -w apps/web`. Shared escalation logic: `npm run build -w packages/engine`. Cloud Functions: `npm run build -w functions`. Chrome focus extension: `npm run build -w apps/extension`.

## Android app

The Android host wraps the built React app in a local WebView and adds the native UsageStatsManager/WorkManager integration. Install Android Studio with Android SDK 35, JDK 17 or newer, and Gradle 8.9 (the project uses Android Gradle Plugin 8.7.3). Build the web bundle and copy it into the native project with:

```sh
npm run android:prepare
```

Then open the `android` folder in Android Studio, sync Gradle, and run the `app` configuration on a device or emulator. On the device, open **Focus guard**, select the apps, allow Usage Access in Android Settings, allow notifications, and turn on reminders. The selected app list currently covers Instagram, YouTube, WhatsApp, Facebook, TikTok, Clash of Clans, Free Fire, and BGMI. Add package IDs to the allow-list in `UsageTracking.kt` to support more apps.

Usage Access is an Android special permission and the student must grant it in system Settings. WorkManager checks no more frequently than every 15 minutes; Doze mode and manufacturer battery controls can delay a reminder. The browser-only PWA cannot read other apps' usage. The Android host stores app selection, thresholds, and reminder state locally; no usage totals are sent to Firebase.

## Firebase setup

Create a Firebase project, enable Email/Google authentication, Firestore, Cloud Messaging, and Cloud Functions in `asia-south1`. Copy web app settings into `.env.local` using `.env.example`. Configure App Check and set `VITE_FIREBASE_APP_CHECK_SITE_KEY` for callable functions, then deploy `firestore.rules`, indexes, and functions. Set the server secret with `firebase functions:secrets:set ANTHROPIC_API_KEY`. Google OAuth requires a configured OAuth consent screen and authorized origins; enable Gmail API, Classroom API, and Calendar API only if the corresponding opt-in integrations are used.

The one-minute push scheduler requires a Firebase billing plan that supports scheduled functions. Browser background push also requires HTTPS, notification permission, a supported browser, and Firebase web push configuration. In this demo/offline mode, foreground reminders use browser notifications where available. Browser scheduling cannot guarantee alarms when the browser or device is stopped.

## Talk with Amma

The chat calls the authenticated `chatWithAmma` Firebase callable. It sends the current turn plus at most 11 recent turns to Claude using the server-side `ANTHROPIC_API_KEY`; conversation text is not written to Firestore. Configure Firebase Auth and App Check, set the Functions secret, and deploy Functions. Voice input uses the browser or Android speech-recognition service after the student taps **Speak**. Only the transcript text is sent to the chat function. Amma reads replies with browser speech synthesis or Android text-to-speech; the student can mute voice replies. Speech recognition providers may process audio under their own terms.

## Chrome focus extension

Build `npm run build -w apps/extension`, then load `apps/extension/dist` as an unpacked extension from `chrome://extensions`. Rules are stored in Chrome Sync on that browser profile. The extension uses a dismissible focus overlay and does not close or block other apps. It currently does not synchronize its rule list with the web account.

## Product scope and platform limits

Location is processed by the browser and coordinates are not uploaded or retained as a route history. A PWA cannot provide reliable closed-browser geofencing or exact Android alarm delivery. For that reason its location check runs while the app is open, with a manual arrival option. The native Android wrapper can read foreground usage-time totals for the student's selected apps only; it does not read app content. The desktop layout is a companion dashboard, not a native desktop agent. iPhone background execution, Screen Time controls, and reliable push alarms need a native iOS implementation and are future scope.

Gmail and Classroom access are read-only and opt-in. Gmail extraction reads sender, subject, and a short snippet for local classification, stores only extracted task fields, and leaves each item pending review. Google access tokens are used for a user-started sync and are not stored for background polling.

## Verification

`packages/engine` contains unit cases for state transitions, geofence decisions, attendance recovery, and localized fallback copy. Run `npm test -w packages/engine` where the installed platform permits Vitest/Rollup to load. Type checking/build commands are listed above. Before release, complete the included manual screen-reader, phone/tablet/desktop resize, permissions, offline, OAuth, push, and device battery-optimization checks on physical Android devices.

See [Amma-AI-Product-Spec.md](Amma-AI-Product-Spec.md) for the product contract and unresolved product decisions.
