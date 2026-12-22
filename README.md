 # GodsI AI (Amma AI)

**GodsI AI** is a warm, local-first daily companion for college students — built around **Amma**, a caring mother-style AI presence that helps students wake up on time, reach class, track attendance, manage study routines, cut down distractions, and keep up with college deadlines.

It ships as an offline-capable **React/Vite PWA** and includes a **shared escalation engine**, a **native Android WebView host** (with Usage Access, WorkManager reminders, native Speech/TTS, contacts, app launching, and OAuth deep-linking), an **Express + Gemini AI API server**, **Firebase Cloud Functions v2**, a **Chrome/Edge Manifest V3 focus extension**, and a **Flutter UI design-system prototype**.

> **Privacy-first by design:** Firebase, Google integrations, location checks, and Guardian links are all optional. The web app works out of the box in offline demo mode with data persisted locally in IndexedDB/localStorage.

---

## Table of Contents

- [Key Features](#key-features)
- [Architecture & Project Structure](#architecture--project-structure)
- [Tech Stack](#tech-stack)
- [Prerequisites](#prerequisites)
- [Complete Setup & Run Guide](#complete-setup--run-guide)
  - [1. Install Dependencies](#1-install-dependencies)
  - [2. Configure Environment Variables](#2-configure-environment-variables)
  - [3. Run the Web App Locally (Demo / Offline Mode)](#3-run-the-web-app-locally-demo--offline-mode)
  - [4. Run the Express AI API Server](#4-run-the-express-ai-api-server)
  - [5. Set Up Firebase (Optional Cloud Features)](#5-set-up-firebase-optional-cloud-features)
  - [6. Set Up & Deploy Cloud Functions](#6-set-up--deploy-cloud-functions)
  - [7. Configure Google OAuth (Gmail, Classroom & Calendar)](#7-configure-google-oauth-gmail-classroom--calendar)
  - [8. Build & Run the Android App](#8-build--run-the-android-app)
  - [9. Build & Load the Chrome Focus Extension](#9-build--load-the-chrome-focus-extension)
  - [10. Run the Flutter UI Gallery Prototype](#10-run-the-flutter-ui-gallery-prototype)
- [Application Routes](#application-routes)
- [API Endpoints & Cloud Functions](#api-endpoints--cloud-functions)
- [Escalation Engine](#escalation-engine)
- [Available Scripts](#available-scripts)
- [Testing, Linting & Verification](#testing-linting--verification)
- [Security, Privacy & Platform Limits](#security-privacy--platform-limits)
- [Troubleshooting](#troubleshooting)
- [Related Documentation](#related-documentation)

---

## Key Features

- **Smart Wake-Up, Leave & Arrival Flow** — Configure wake-up, leave-by, and reach-college times with repeating routines, holiday skipping, sick/emergency pause mode, snooze caps (max 2), and an escalating alarm/reminder lifecycle.
- **Simulated Call & Alarm Screens** — Full-screen alarm (`/alarm`) and clearly disclosed simulated Amma call experience (`/calling`) with spoken reminders and dismissible actions.
- **Timetable & Attendance Guardian** — Manage weekly schedules, holidays, and per-subject attendance records; automatically calculate how many consecutive classes are needed to hit your target percentage (default 80%).
- **Daily Care & Study Coach** — Lightweight care prompts (essentials, water, commute checks), mood check-ins, and manageable study/focus blocks.
- **Talk with Amma (Multilingual AI Chat)** — Natural conversation powered by **Google Gemini** (`gemini-4-hydrogen` with automatic fallback to `gemini-3.5-flash-lite`) via the Express API or Cloud Functions, with automatic offline companion fallback when unconfigured or signed out.
- **Voice Commands & Speech** — Tap-to-speak input and TTS playback (browser Web Speech API or native Android `SpeechRecognizer` / `TextToSpeech`). On Android, voice commands can open installed apps and pre-fill WhatsApp/SMS chats via contact lookup.
- **Four Languages & Three Amma Styles** — Independent UI/spoken language support for **English (`en`)**, **Telugu (`te`)**, **Hindi (`hi`)**, and **Tenglish (`tenglish`)**, plus **Soft Amma**, **Strict Amma**, and **Funny Amma** tones.
- **Geofenced College Presence Check** — Client-side Haversine geofencing using Leaflet maps for home, college, and per-class pins. Handles poor GPS accuracy honestly as `uncertain` and always offers manual confirmation; raw coordinates are never uploaded.
- **Focus Mode & Screen Time Tracking** — Browser focus timer and daily web active-time tracking; native Android **Focus Guard** (`UsageStatsManager` + `WorkManager`) for selected apps; companion Chrome/Edge extension with dismissible focus overlays and daily passes.
- **Gmail Smart Inbox (Opt-in, Read-only)** — Scans allow-listed college senders/domains for exam, assignment, notice, and class updates, creating pending-review tasks with source links.
- **Google Classroom & Calendar Sync (Opt-in, Read-only)** — Imports published coursework deadlines and calendar events for user review before adding them to your task list.
- **Optional Guardian Link** — Off by default. Students can generate a 24-hour expiring 10-character hex invite code, choose whether to share daily attendance summaries or missed-reminder check-in alerts, and revoke access instantly. No live location, chat text, email, or app-usage data is ever shared.
- **Local-First & Offline Capable** — PWA with Workbox service worker caching, Dexie/IndexedDB persistence, local event/history log, and optional Firestore background sync when signed in.

---

## Architecture & Project Structure

The repository is an **npm workspaces** monorepo with accompanying Android and Flutter projects:

```text
GodsI ai/
├── apps/
│   ├── web/                 # React 18 + Vite 6 + TypeScript PWA (@amma/web)
│   │   ├── public/          # icon.svg & firebase-messaging-sw.js
│   │   └── src/
│   │       ├── components/  # Reusable UI, AccountPanel, Screen Time & AndroidUsageCard
│   │       ├── locales/     # en.json, te.json, hi.json, tenglish.json
│   │       ├── screens/     # 17 feature screens (Home, Timetable, Chat, Focus, etc.)
│   │       ├── services/    # API, Firebase, sync, geo, speech, OAuth, voiceCommands, Dexie DB
│   │       ├── shell/       # App.tsx shell, routing, sidebar/bottom nav, onboarding
│   │       ├── state/       # Zustand store
│   │       └── types/       # Ambient type definitions
│   ├── api/                 # Express + Firebase Admin + Gemini REST API server (api)
│   │   └── src/             # server.js, ai.js
│   ├── extension/           # Chrome/Edge Manifest V3 focus extension (@amma/focus-extension)
│   └── android/
│       └── copy-web.mjs     # Copies apps/web/dist into android/app/src/main/assets/www
├── packages/
│   └── engine/              # Shared TypeScript core logic (@amma/engine)
│       └── src/             # Escalation FSM, attendance recovery, geofence math, fallback copy
├── functions/               # Firebase Cloud Functions v2 (asia-south1, @amma/functions)
│   └── src/index.ts         # Callables, scheduled push/summary jobs, Gemini & Google API sync
├── android/                 # Native Android host (Kotlin, AGP 8.7.3, SDK 35, Gradle 8.9)
│   └── app/src/main/java/com/amma/ai/
│       ├── MainActivity.kt  # WebViewAssetLoader, AmmaNative bridge, Speech/TTS, OAuth, Contacts
│       └── UsageTracking.kt # UsageStatsManager + WorkManager periodic checks & notifications
├── lib/                     # Flutter UI design-system & gallery prototype (amma_ai)
│   ├── main.dart
│   └── core/                # Theme tokens, components, responsive scaffold, UI gallery
├── firebase.json            # Hosting, Functions (Node 20), Firestore & Emulator config
├── firestore.rules          # Owner-only user data & guardian-read summary rules
├── firestore.indexes.json   # Collection group index for scheduled reminders
├── .env.example             # Environment variable template
├── pubspec.yaml             # Flutter package manifest
└── Amma-AI-Product-Spec.md  # Full product specification & guardrails
```

```mermaid
flowchart LR
    subgraph Clients
        Web["Web / PWA<br/>(apps/web)"]
        Android["Android WebView Host<br/>(android/ + AmmaNative)"]
        Ext["Chrome Focus Extension<br/>(apps/extension)"]
    end

    Engine["Shared Engine<br/>(packages/engine)"]
    LocalDB["Local Storage<br/>(Dexie / IndexedDB + Zustand)"]
    API["Express AI API<br/>(apps/api :3000)"]
    CF["Cloud Functions v2<br/>(functions/ asia-south1)"]
    FB["Firebase<br/>(Auth, Firestore, FCM, App Check)"]
    Gemini["Google Gemini API<br/>(gemini-4-hydrogen / 3.5-flash-lite)"]
    Google["Google APIs<br/>(Gmail, Classroom, Calendar)"]

    Web --> Engine
    Web --> LocalDB
    Android --> Web
    Web --> API
    Web --> FB
    Web --> CF
    API --> FB
    API --> Gemini
    CF --> Engine
    CF --> FB
    CF --> Gemini
    CF --> Google
    Ext -. "Chrome Sync (local rules)" .-> Ext
```

---

## Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Web / PWA Frontend** (`apps/web`) | React 18, TypeScript 5.7, Vite 6, `vite-plugin-pwa` (Workbox), React Router 6, Zustand 5, Dexie 4 (IndexedDB), `i18next` / `react-i18next`, Leaflet 1.9, Recharts 2, Lucide Icons, Firebase JS SDK 11 |
| **Shared Logic Engine** (`packages/engine`) | TypeScript 5.7 (ESM), pure deterministic state machine, Haversine geofencing, attendance recovery math, localized fallback copy |
| **Express AI API** (`apps/api`) | Node.js 20+, Express 4, `@google/genai`, `firebase-admin` 13, `helmet`, `cors`, `express-rate-limit`, `dotenv` |
| **Serverless Backend** (`functions`) | Firebase Cloud Functions v2 (Node 20, `asia-south1`), `firebase-admin` 13, `@google/genai`, Firestore, Cloud Messaging (FCM), Cloud Scheduler, App Check |
| **Android Host** (`android`) | Kotlin 2.0.21, Android Gradle Plugin 8.7.3, Gradle 8.9, Android SDK 35 (`minSdk 23`, `targetSdk 35`), Java 17 (core library desugaring), `androidx.webkit` (`WebViewAssetLoader`), `androidx.work` (WorkManager), `UsageStatsManager`, `SpeechRecognizer`, `TextToSpeech` |
| **Browser Extension** (`apps/extension`) | Chrome / Edge Manifest V3, Service Worker, Content Script, `chrome.storage.sync`, `chrome.alarms`, custom build script (`build.mjs`) |
| **Flutter Prototype** (`lib`) | Flutter (Dart `>=3.3.0 <4.0.0`), Material 3 semantic tokens & responsive UI gallery |
| **Testing & Tooling** | Vitest 2, React Testing Library, `@testing-library/jest-dom`, `jsdom`, TypeScript `tsc`, `@rollup/wasm-node`, `flutter_lints` |

---

## Prerequisites

- **Node.js 20+** and **npm** (required for web, engine, API, functions, and extension)
- **Android Studio** with **Android SDK 35**, **JDK 17+**, and Gradle wrapper (included; Gradle 8.9) — *only needed for Android builds*
- **Firebase CLI** (`npm install -g firebase-tools`) — *only needed for deploying rules, indexes, functions, hosting, or running emulators*
- **Google Gemini API Key** — *only needed for live AI chat and AI-generated reminder copy*
- **Flutter SDK (Dart 3.3+)** — *only needed to run the `lib/` UI gallery*

---

## Complete Setup & Run Guide

### 1. Install Dependencies

From the workspace root:

```sh
npm install
```

This installs dependencies across all npm workspaces (`apps/web`, `packages/engine`, `functions`, `apps/extension`, and `apps/api`).

> **Note:** The root `package.json` aliases `rollup` to `@rollup/wasm-node` for cross-platform compatibility (including Windows environments without native Rollup binaries).

---

### 2. Configure Environment Variables

Copy the template to `.env.local` in the workspace root:

- **Windows (PowerShell):**
  ```powershell
  Copy-Item .env.example .env.local
  ```
- **Windows (CMD):**
  ```cmd
  copy .env.example .env.local
  ```
- **macOS / Linux:**
  ```sh
  cp .env.example .env.local
  ```

#### Frontend variables (`apps/web` — loaded from workspace root `.env.local`)

| Variable | Required | Description |
| :--- | :---: | :--- |
| `VITE_API_URL` | No | Base URL for the Express AI API (`apps/api`). Defaults to `http://localhost:3000`. |
| `VITE_FIREBASE_API_KEY` | For Firebase | Firebase Web App API key. |
| `VITE_FIREBASE_AUTH_DOMAIN` | For Firebase | Firebase Auth domain (e.g., `<project-id>.firebaseapp.com`). |
| `VITE_FIREBASE_PROJECT_ID` | For Firebase | Firebase project ID (matches `.firebaserc`). |
| `VITE_FIREBASE_APP_ID` | For Firebase | Firebase Web App ID. |
| `VITE_FIREBASE_MESSAGING_SENDER_ID` | For Firebase | Firebase Cloud Messaging sender ID. |
| `VITE_FIREBASE_VAPID_KEY` | For Web Push | Web Push VAPID public key for FCM background notifications. |
| `VITE_FIREBASE_APP_CHECK_SITE_KEY` | For Callables | reCAPTCHA v3 site key for Firebase App Check (required by `functions` callables). |
| `VITE_GOOGLE_CLIENT_ID` | For Google Sync | Google OAuth 2.0 Client ID for read-only Gmail, Classroom, and Calendar sync. |

#### Express API server variables (`apps/api` — also reads workspace root `.env.local`)

| Variable | Required | Description |
| :--- | :---: | :--- |
| `PORT` | No | Port for the Express server (default: `3000`). |
| `FRONTEND_URL` / `FRONTEND_URLS` | No | Comma-separated allowed CORS origins (default: `http://localhost:5173`). |
| `GEMINI_API_KEY` | Yes (for AI) | Server-side Gemini API key. **Never** prefix with `VITE_` or expose to the browser. |
| `FIREBASE_PROJECT_ID` | No | Overrides the project ID read from the service account JSON. |
| `FIREBASE_SERVICE_ACCOUNT_JSON` | For Auth | Raw JSON string of a Firebase Admin service account key. Alternatively, place the file at workspace root as `firebase-service-account.json` (gitignored). |

#### Cloud Functions secret (`functions/`)

Never put `GEMINI_API_KEY` in client code. Set it as a Firebase Functions secret:

```sh
firebase functions:secrets:set GEMINI_API_KEY
```

---

### 3. Run the Web App Locally (Demo / Offline Mode)

```sh
npm run dev
```

Open the local URL printed by Vite (typically `http://localhost:5173`; configured with `--host 0.0.0.0` so devices on your LAN can also reach it).

- The app starts with clearly marked demo timetable, attendance, and task fixtures that you can edit or replace.
- All local data is stored in browser IndexedDB (`amma-ai-local` via Dexie) and `localStorage`.
- If Firebase is unconfigured, the app runs smoothly in offline/guest companion mode.

To build the production web bundle:

```sh
npm run build -w apps/web
```

To preview the production build locally:

```sh
npm run preview -w apps/web
```

---

### 4. Run the Express AI API Server

`apps/web/src/services/ammaChat.ts` and `apps/web/src/services/messages.ts` currently send authenticated `POST` requests to `VITE_API_URL` (`http://localhost:3000/api/chat` and `/api/messages`).

1. Ensure `.env.local` has `GEMINI_API_KEY` set (and optionally `PORT` and `FRONTEND_URLS`).
2. Provide Firebase Admin credentials via **either**:
   - Placing `firebase-service-account.json` in the workspace root (already listed in `.gitignore`), **or**
   - Setting `FIREBASE_SERVICE_ACCOUNT_JSON` in the environment.
3. Start the API server (with watch mode for development):

```sh
npm run dev -w apps/api
```

Or run without watch mode:

```sh
npm run start -w apps/api
```

Verify the server is healthy:

```sh
curl http://localhost:3000/health
```

Expected response:

```json
{ "status": "ok", "service": "mother-ai-api", "firebaseConfigured": true }
```

---

### 5. Set Up Firebase (Optional Cloud Features)

1. Create a Firebase project in the [Firebase Console](https://console.firebase.google.com/) (or update `.firebaserc` with your project ID; default is `godsi-ai`).
2. Enable **Authentication** (Email/Password and Google sign-in providers).
3. Enable **Cloud Firestore**.
4. Enable **Cloud Messaging** (generate a Web Push certificate key for `VITE_FIREBASE_VAPID_KEY`).
5. Enable **App Check** with **reCAPTCHA v3** and put the site key in `VITE_FIREBASE_APP_CHECK_SITE_KEY`.
6. Deploy Firestore rules and collection-group indexes:

```sh
firebase deploy --only firestore:rules,firestore:indexes
```

7. *(Optional)* Run Firebase Hosting after building the web app:

```sh
npm run build -w apps/web
firebase deploy --only hosting
```

`firebase.json` serves `apps/web/dist`, rewrites all routes to `/index.html`, and disables caching on `/sw.js`.

#### Local Firebase Emulators

Configured in `firebase.json` (Auth `:9099`, Functions `:5001`, Firestore `:8080`, Emulator UI `:4000`):

```sh
npm run emulate -w functions
```

---

### 6. Set Up & Deploy Cloud Functions

Cloud Functions live in `functions/src/index.ts`, target **Node.js 20**, and deploy to region **`asia-south1`**.

```sh
npm run build -w packages/engine
npm run build -w functions
firebase functions:secrets:set GEMINI_API_KEY
firebase deploy --only functions
```

> **Billing note:** The `scheduleReminderPush` (`every 1 minutes`) and `refreshGuardianSummaries` (`every day 20:00`, `Asia/Kolkata`) scheduled functions require a Firebase plan (Blaze) that supports Cloud Scheduler.

---

### 7. Configure Google OAuth (Gmail, Classroom & Calendar)

The Gmail and Classroom integrations are **strictly opt-in and read-only**.

1. In Google Cloud Console, configure the **OAuth consent screen** and add your **authorized JavaScript origins** (e.g., `http://localhost:5173` and your production domain).
2. Enable only the APIs you intend to use:
   - **Gmail API** (`gmail.readonly`)
   - **Google Classroom API** (`classroom.courses.readonly`, `classroom.coursework.me.readonly`)
   - **Google Calendar API** (`calendar.events.readonly`)
3. Copy the OAuth Web Client ID into `VITE_GOOGLE_CLIENT_ID` in `.env.local`.
4. For the Android app, `MainActivity.kt` handles the `godsi://oauth` custom scheme redirect and delivers the session token to the WebView (`amma-native-oauth` event).

> **Token handling:** Google access tokens are scoped to a user-initiated sync in `sessionStorage` and are never stored in Firestore for background polling.

---

### 8. Build & Run the Android App

The Android host (`com.amma.ai`) wraps the built React app using `WebViewAssetLoader` (no cleartext traffic, local offline asset serving) and bridges native Android features via `window.AmmaNative`.

1. Build the web app and copy the bundle into `android/app/src/main/assets/www`:

```sh
npm run android:prepare
```

2. Open the `android/` directory in **Android Studio** (SDK 35, JDK 17+, Gradle 8.9 / AGP 8.7.3).
3. Wait for Gradle sync to complete, then run the `app` configuration on a device or emulator (`minSdk 23`, `targetSdk 35`).
   - Alternatively, build a debug APK from the terminal:
     ```sh
     cd android
     .\gradlew.bat assembleDebug   # Windows
     # ./gradlew assembleDebug     # macOS / Linux
     ```
     Output: `android/app/build/outputs/apk/debug/app-debug.apk`.

#### First-time Android device setup for Focus Guard

1. Open **Focus mode** inside the app.
2. Select the apps to monitor. Currently allow-listed in `UsageTracking.kt`:
   - Instagram (`com.instagram.android`)
   - YouTube (`com.google.android.youtube`)
   - WhatsApp (`com.whatsapp`)
   - Facebook (`com.facebook.katana`)
   - TikTok (`com.zhiliaoapp.musically`)
   - Clash of Clans (`com.supercell.clashofclans`)
   - Free Fire (`com.dts.freefireth`)
   - BGMI (`com.pubg.imobile`)
   *(Edit `PACKAGE_SET` in `android/app/src/main/java/com/amma/ai/UsageTracking.kt` to add more package IDs.)*
3. Grant **Usage Access** in Android system Settings (special permission).
4. Grant **Notification permission** (`POST_NOTIFICATIONS` on Android 13+) and turn on reminders.

#### Native capabilities exposed via `AmmaNative` (`MainActivity.kt`)

- **Usage Tracking & Focus Guard:** status, selected-app & all-app today usage totals, save/clear config, settings deep-links (`UsageStatsManager` + `WorkManager`, min 15-min periodic interval).
- **Speech & TTS:** native `SpeechRecognizer` (with dialog fallback) and `TextToSpeech` playback.
- **Notifications:** local notification dispatch and permission checks.
- **Location:** last-known location and WebView geolocation permission bridging.
- **Voice Actions:** contacts permission/search (`READ_CONTACTS`), launchable app discovery & opening, WhatsApp (`wa.me`/`whatsapp`), SMS chat pre-fill, and generic share intents.
- **External Links & OAuth:** safe external browser launching and `godsi://oauth` callback handoff.

> **Important Android limits:** WorkManager checks run no more frequently than every 15 minutes; Doze mode and OEM battery savers may delay reminders. Only foreground usage totals are read—no app content is accessed. When signed in with Usage Access granted, daily aggregate totals sync to your owner-only `users/{uid}/screenTime/{date}` Firestore document.

---

### 9. Build & Load the Chrome Focus Extension

The extension (`@amma/focus-extension`) displays a gentle, dismissible focus overlay on distracting websites (`instagram.com`, `youtube.com`, `reddit.com`) during your configured schedule windows, with configurable daily passes.

1. Build the extension:

```sh
npm run build -w apps/extension
```

2. Open `chrome://extensions` (or `edge://extensions`).
3. Enable **Developer mode**.
4. Click **Load unpacked** and select `apps/extension/dist`.
5. Click the extension icon (or open its Options page) to configure enabled domains, time windows, active days, reminder message, and daily pass count (default: 2/day).

> Rules are stored in `chrome.storage.sync` for that browser profile and are not currently synchronized with your GodsI AI web account. The extension never closes tabs or blocks other apps.

---

### 10. Run the Flutter UI Gallery Prototype

The repository also includes a Flutter design-system prototype (`lib/`, `pubspec.yaml`) showcasing the Material 3 theme tokens (`AmmaTheme`, `AmmaTokens`), `ResponsiveScaffold`, and `UiGallery`:

```sh
flutter pub get
flutter run
```

---

## Application Routes

| Route | Screen | Description |
| :--- | :--- | :--- |
| `/` | `HomePage` | Daily dashboard: next class, wake/leave status, attendance snapshot, quick actions |
| `/timetable` | `TimetablePage` | Weekly/daily schedule, class management, holidays |
| `/attendance` | `AttendancePage` | Subject counts, target %, recovery-class calculator |
| `/care` | `CarePage` | Daily care checklist, mood check-in, study coach |
| `/reminders` | `RemindersPage` | Routine and custom reminder management |
| `/alarm` | `AlarmPage` | Full-screen escalating alarm experience |
| `/calling` | `CallPage` | Simulated Amma incoming-call reminder screen |
| `/chat` | `ChatPage` | Talk with Amma (multilingual Gemini chat + voice) |
| `/voice` | `VoiceActionsPage` | Voice command runner (apps, WhatsApp/SMS on Android) |
| `/focus` | `FocusPage` | Focus timer, daily screen time, Android Focus Guard card |
| `/map` | `GeofencePage` | Leaflet map for Home, College, and per-class geofence pins |
| `/history` | `HistoryPage` | Local reminder and geofence activity log |
| `/gmail` | `GmailPage` | Opt-in read-only Gmail task scanner & review queue |
| `/classroom` | `ClassroomPage` | Opt-in Google Classroom & Calendar deadline sync |
| `/guardian` | `GuardianPage` | Optional guardian invite codes, sharing controls & revocation |
| `/settings` | `SettingsPage` | Profile, language, Amma style, quiet hours, sick mode, account & privacy |
| `/login`, `/auth` | `AuthPage` | Firebase sign-in / sign-up or continue as guest |

---

## API Endpoints & Cloud Functions

### Express AI API (`apps/api`, default `http://localhost:3000`)

All `/api/*` routes require a valid Firebase ID token in `Authorization: Bearer <idToken>` and are protected by `helmet`, strict CORS, JSON size limits (`1mb`), and IP rate limiting (100 req / 15 min).

| Method & Path | Auth | Rate Limit (per user) | Description |
| :--- | :---: | :---: | :--- |
| `GET /` | No | — | Health banner (`MOTHER AI API is running.`) |
| `GET /health` | No | — | JSON status with `firebaseConfigured` flag |
| `POST /api/chat` | Bearer | 15 / min | Sends up to 12 recent turns (≤ 700 chars each, ≤ 5000 total) to Gemini; returns `{ reply }` |
| `POST /api/messages` | Bearer | 10 / min | Generates a short (≤ 30 words) reminder line for `{ name, event, time, language, tone }`; 20-min in-memory cache |

### Firebase Cloud Functions v2 (`functions/src/index.ts`, region `asia-south1`)

All callable functions enforce **Firebase Auth** and **App Check** (`enforceAppCheck: true`).

| Export | Type | Purpose |
| :--- | :--- | :--- |
| `generateAmmaMessage` | Callable | Gemini-generated short reminder message with validation & localized fallback (10/min limit) |
| `chatWithAmma` | Callable | Stateless multi-turn Amma chat (up to 12 turns, 15/min limit; content not logged or stored) |
| `saveReminder` | Callable | Persists validated escalation reminder schedule to Firestore |
| `recordReminderAction` | Callable | Handles `acknowledge`, `snooze` (max 2), `satisfy`, or `cancel` transactions |
| `createGuardianInvite` | Callable | Generates a hashed 10-char hex invite code valid for 24 hours |
| `acceptGuardianInvite` | Callable | Links a guardian account using a valid invite code |
| `revokeGuardianLink` | Callable | Immediately revokes all active guardian links and removes access |
| `deleteAccountData` | Callable | Recursively deletes `users/{uid}` data and clears guardian references |
| `scanGmailInbox` | Callable | Read-only scan of allow-listed senders (past 30 days, max 25 emails) into pending tasks |
| `syncClassroom` | Callable | Read-only import of active Classroom coursework & next 120 days of Calendar events |
| `scheduleReminderPush` | Scheduled (`every 1 minutes`, `Asia/Kolkata`) | Dispatches due FCM push reminders respecting quiet hours & sick mode; triggers optional guardian alert on step index 2 |
| `refreshGuardianSummaries` | Scheduled (`every day 20:00`, `Asia/Kolkata`) | Computes aggregate attendance % into `guardianSummaries/{studentUid}` for opted-in guardians |

---

## Escalation Engine

`@amma/engine` (`packages/engine/src/index.ts`) provides the shared, deterministic logic used across the web app and backend:

- **States:** `IDLE` → `GENTLE` → `FIRM` → `ALARM` → `WORRIED` → `GUARDIAN_ALERT` (only if guardian alerts are enabled and attempt threshold reached)
- **Transitions:** `createEvent`, `advance`, `acknowledge`, `satisfy`, `snooze` (max 2), `cancel`, `isStopped`, `stateForAttempt`
- **Attendance Math:** `recoveryClasses(attended, held, target = 0.8)`
- **Geofence Helpers:** `haversineMeters`, `evaluateGeofence` (returns `confirmed` / `uncertain` / `unverified`), `impossibleSpeed`
- **Offline Copy:** `fallbackMessages(language, tone)` for `en`, `te`, `hi`, and `tenglish` across `gentle`, `firm`, `alarm`, and `worried` tones

---

## Available Scripts

### Root workspace commands

| Command | Description |
| :--- | :--- |
| `npm run dev` | Start the web dev server (`apps/web`) |
| `npm run build` | Build `packages/engine`, `apps/web`, `functions`, and `apps/extension` |
| `npm test` | Run unit & component tests in `packages/engine` and `apps/web` |
| `npm run lint` | Type-check `apps/web` and `functions` (`tsc --noEmit`) |
| `npm run android:prepare` | Build `apps/web` and copy `dist/` into `android/app/src/main/assets/www` |

### Per-workspace commands

| Command | Description |
| :--- | :--- |
| `npm run build -w packages/engine` | Compile `@amma/engine` |
| `npm run test -w packages/engine` | Run Vitest suite for escalation, geofence, attendance, and fallback copy |
| `npm run build -w apps/web` | Type-check & build the Vite PWA bundle |
| `npm run preview -w apps/web` | Preview the production web build |
| `npm run test -w apps/web` | Run Vitest component & service tests |
| `npm run dev -w apps/api` | Run Express API with `node --watch` |
| `npm run start -w apps/api` | Run Express API once |
| `npm run build -w functions` | Compile Firebase Cloud Functions TypeScript |
| `npm run emulate -w functions` | Start Auth, Firestore & Functions emulators |
| `npm run build -w apps/extension` | Package the Chrome/Edge extension into `apps/extension/dist` |

---

## Testing, Linting & Verification

Run automated checks from the workspace root:

```sh
npm test
npm run lint
npm run build
```

Test suites currently cover:
- **`packages/engine`**: Escalation state transitions, geofence decisions, attendance recovery calculations, and localized fallback messages.
- **`apps/web`**: Store state, Amma chat fallback, Google sync parsing, notifications & geofencing, class location alerts, screen time, voice commands, and key screens/components (`AttendancePage`, `AuthPage`, `GeofencePage`, `RemindersPage`, `VoiceActionsPage`, `AndroidUsageCard`).

### Pre-release manual checklist

- Verify screen-reader labels, focus order, and keyboard navigation.
- Test responsive layouts across phone, tablet, and desktop breakpoints.
- Test offline mode (airplane mode / service worker caching) and reconnection sync.
- Verify Android permissions flows (Usage Access, Notifications, Location, Microphone, Contacts), `godsi://oauth` redirect, and OEM battery-optimization behavior on physical devices.
- Confirm web push notifications over HTTPS with valid `VITE_FIREBASE_VAPID_KEY`.

---

## Security, Privacy & Platform Limits

### Security & privacy guarantees

- **Owner-only Firestore rules (`firestore.rules`):** Users can only read/write their own `/users/{uid}` subtree. `/guardianSummaries/{studentUid}` is read-only for UIDs explicitly listed in `guardianUids` and writable only by Admin/Cloud Functions. Everything else is denied by default.
- **No sensitive uploads:** Location coordinates/routes are evaluated on-device and never uploaded. AI chat conversations are request-scoped and intentionally not stored in Firestore or logs. On Android, Focus Guard reads foreground usage totals only (never app content); when signed in with Usage Access granted, daily aggregate totals are synced to your owner-only `users/{uid}/screenTime/{date}` document and are never shared with guardians.
- **Read-only Google scopes:** Gmail and Classroom only request `readonly` scopes, require explicit user action to sync, and leave extracted items pending review.
- **Secret hygiene:** `.env.local`, `.secret.local`, and `firebase-service-account.json` (and `.json.json`) are listed in `.gitignore`. Keep `GEMINI_API_KEY` server-side only.
- **AI safety guardrails:** Both `apps/api` and `functions` enforce tone/word-count rules, block abusive phrases, treat user/email text as untrusted input, and include supportive fallback responses for distress or self-harm language.

### Platform limits

- **Web / PWA:** Cannot read other apps' usage, perform reliable closed-browser geofencing, or guarantee exact alarms when the browser/device is stopped. Foreground location checks run while open, with manual arrival confirmation available.
- **Android:** Usage Access requires manual system Settings opt-in. WorkManager runs at ≥ 15-minute intervals and may be delayed by Doze mode or manufacturer battery restrictions.
- **Desktop:** Companion dashboard only (not a native background desktop agent).
- **iOS:** Background execution, Screen Time controls, and reliable native push alarms require a future native iOS app.

---

## Troubleshooting

- **Amma replies in local companion mode instead of Gemini:**
  - Verify you are signed in with Firebase Auth.
  - Ensure `apps/api` is running (`npm run dev -w apps/api`), `VITE_API_URL` points to it (default `http://localhost:3000`), and `GEMINI_API_KEY` is set in `.env.local`.
  - Check `http://localhost:3000/health` to confirm `firebaseConfigured: true`.
- **Cloud Function call blocked with `permission-denied`:**
  - Confirm Firebase App Check is configured and `VITE_FIREBASE_APP_CHECK_SITE_KEY` is set in `.env.local`.
- **Push notifications not arriving on web:**
  - Web push requires HTTPS (or `localhost`), browser notification permission, a valid `VITE_FIREBASE_VAPID_KEY`, and deployed scheduled functions on a billing-enabled Firebase project.
- **Gmail/Classroom sync returns scope or token errors:**
  - Confirm `VITE_GOOGLE_CLIENT_ID` is set, the required read-only APIs are enabled in Google Cloud Console, and your origin is authorized. Reconnect to obtain a fresh access token.
- **Android WebView shows stale UI after editing `apps/web`:**
  - Re-run `npm run android:prepare` before rebuilding in Android Studio.
- **Android Focus Guard not showing usage stats:**
  - Confirm **Usage Access** is toggled on for **GodsI AI** in Android Settings and at least one allow-listed app is selected.

---

## Related Documentation

- [Amma-AI-Product-Spec.md](Amma-AI-Product-Spec.md) — Product contract, personality rules, escalation design, UI screen specs, and open product decisions.
