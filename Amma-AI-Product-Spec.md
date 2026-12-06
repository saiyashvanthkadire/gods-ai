# Amma AI — Product Specification

**Status:** Draft for product and engineering review  
**Audience:** Product, design, mobile, backend, QA, privacy  
**Platform target:** Android first (Flutter)

> **Assumption.** The primary user is an adult college student. Guardian link is optional, student-controlled, off by default, and never shares live location or private message contents.

## 1. Product overview and principles

Amma AI is an opt-in daily companion combining the student’s timetable, wake-up and leave times, locally evaluated home/college geofences, optional app-usage signals, academic notifications, and warm spoken messages. It helps the student get to class, stay focused, and remember obligations. It supports agency and routine; it is not surveillance or punishment.

**Emotional goal:** feel like a caring, familiar presence that remembers what matters and checks in without demanding constant attention. Messages are short, specific, actionable, and easy to dismiss or correct.

**Personality rules:** Address the student by their chosen name or pet name (e.g. “kanna,” “raa,” “beta”); never assume gender or preferred term. Offer **Soft Amma**, **Strict Amma**, and **Funny Amma**. Style changes wording, not permissions, thresholds, or safety policy. Loving firmness means clearer instructions, never hostility. Never insult, shame, threaten, guilt-trip, compare, or claim Amma is disappointed or watching. Never diagnose or claim to treat health conditions. Do not fabricate schedule, attendance, location, app use, email contents, or completed actions. When a signal is uncertain, say so and offer manual confirmation. Respect quiet hours, sick/emergency mode, acknowledgement, and opt-outs.

**Principles:** student agency; local-first processing; honest freshness/source labels; useful fallbacks when permissions or network are missing; cultural and accessibility support.

## 2. Feature specifications

### 2.1 Smart wake-up and leave reminders
**Goal:** Wake on time and leave with a useful buffer before class. **Normal:** Student sets wake time, leave-by time or buffer, weekdays, sound/voice, snooze, and schedule. Schedule local alarm and WorkManager backup. If still home after leave-by, issue Gentle then Firm reminders; stop on acknowledgment, leaving home, cancellation, or event expiry. Offer “I’m leaving,” “Snooze,” “Class cancelled,” and “Sick/emergency mode.” **Edges:** If exact-alarm permission is denied, explain reduced reliability and use notification fallback. If location unavailable, ask status; never claim the student is home. Handle DST, time-zone changes, holidays, edits, reboot, and duplicate alarms. **Acceptance:** recurring and per-day schedules work; snooze/stop works; old reminders are replaced on edits; delivery limits are enforced; location-disabled behavior is honest; events record reason and delivery outcome.

### 2.2 Geofenced college presence check with fake-GPS detection
**Goal:** Stop arrival reminders on arrival without uploading location history. **Normal:** Student selects college point and radius; Android geofencing evaluates entry/exit locally. Device integrity/mock-location signals may contribute a risk indicator. **Edges:** Drift, poor indoor signal, battery saver, revoked background location, mock-location setting, or multi-entrance campus are not proof of dishonesty. Show “uncertain” and offer manual confirmation. Fake-GPS signals never trigger punishment, guardian alert, or blocking. **Acceptance:** center/radius editable and removable; raw coordinates/trails never leave device; stale/uncertain state shown; manual arrival available; no false-positive consequence.

### 2.3 Voice-message Amma and fake call screen
**Goal:** Make a reminder audible and noticeable. **Normal:** Student chooses speech, voice, language, and optional fake call. Setup discloses that it is a simulated incoming-call-style screen from Amma AI. Use app identity; do not impersonate a real contact, place a carrier call, or bypass OS controls. **Edges:** Respect silent mode, Do Not Disturb, lock-screen privacy, TTS/network failure, and quiet hours. Use platform TTS offline where possible; Claude writes text only. **Acceptance:** fake call off by default, disclosed, instantly disableable; no real call/contact identity; equivalent accessible text/transcript.

### 2.4 Timetable and attendance guardian
**Goal:** Remember classes and notice attendance risk. **Normal:** Enter/import timetable and class duration. Record attendance manually or through a supported source with provenance/freshness. Compare recorded count with student-configured minimum/target; label estimates. **Edges:** Rotating weeks, duplicates, cancellations, holidays, unknown denominator, and conflicting imports require review. Geofence absence alone cannot establish absence. **Acceptance:** edit/repeat/pause/export/delete timetable; show counts, formula, source and last update; corrections supported; never call an estimate official.

### 2.5 Daily care companion
**Goal:** Helpful routine prompts without monitoring pressure. **Normal:** Optional prompts (pack essentials, commute check) at chosen times/events; choose categories, frequency, tone and quiet hours. **Edges:** Suppress during quiet hours, sick/emergency mode, or after dismissal; no medical claims. **Acceptance:** per-category toggles; frequency can be zero; dismissal respected; copy follows guardrails.

### 2.6 Study coach and emotional check-in
**Goal:** Start manageable study sessions and optionally reflect. **Normal:** Focus/break timer, task, optional neutral check-in; private by default. Respond with listening language and a small next step; not therapy. **Edges:** Immediate danger/self-harm language gets calm supportive wording and region-appropriate resources; do not claim human monitoring or alert a guardian absent separate consent/policy. Offline reviewed fallback. **Acceptance:** optional/deletable check-ins; no sentiment score to guardians; no diagnosis; timer controllable.

### 2.7 Focus-mode app guardian with emergency passes
**Goal:** Reduce distraction from chosen apps during class/study. **Normal:** Student chooses apps, schedule, enforcement, and visible emergency-pass policy. Usage Access reads usage-time/open signals. Overlay reminder if permitted, otherwise notification. Never block emergency calling, navigation, or system functions. **Edges:** Permissions can be denied/revoked and checks throttled; explain reminder-only fallback. No content, keystrokes, messages, or browsing history. **Acceptance:** selected apps only; immediate unjudged pass; pause/end; no forced app closure; active tracking visible and local records deletable.

### 2.8 Gmail smart inbox
**Goal:** Surface college deadlines/action items with least mailbox access. **Normal:** Optional Google OAuth with least-privilege scopes. Prefer metadata/selected senders; fetch body only when needed for user-requested extraction. Show suggested task with source link, supporting snippet, confidence and edit/confirm. Never send/reply automatically. **Edges:** Revoked OAuth, ambiguous dates, old quoted text, duplicates, phishing and model uncertainty; email is untrusted input and cannot override instructions. **Acceptance:** explain scopes; suggestions require confirmation and link to source; no auto-send/archive/delete; disconnect revokes tokens and offers derived-data deletion.

### 2.9 Classroom and notification sync
**Goal:** Combine assignments and announcements into actionable tasks. **Normal:** Optional Classroom metadata import. Notification access is separate opt-in; default processing on-device, filtered to selected sources/categories. Show source/time/sync state. **Edges:** unsupported LMS, stale permission, duplicates, sensitive content, offline and quota errors. No scraping other apps’ screens. **Acceptance:** controls independent; deduplicate and attribute source; show freshness; disabling stops collection; delete imported copies; no notification content uploaded absent separate reviewed consent.

### Optional guardian link
Student may share narrowly selected status with a trusted person by invite/code. Recommended default: only student-authored “I’m okay” or “need help.” No live location, app use, email, emotional check-in, or private messages by default. Student revokes instantly without guardian approval. **Acceptance:** off by default, per-field consent, visible sharing log, immediate revocation. Fake-GPS suspicion alone never alerts. **Assumption.** Guardian links require age/region policy approval before launch.

## 3. Escalation engine

Local event-based engine is authoritative for schedule/geofence timing; Cloud Functions may sync settings but not decide real-time arrival.

| State | Purpose and tone |
|---|---|
| **Idle** | No actionable event. |
| **Gentle** | First nudge; Sweet, warm, one action. |
| **Firm** | Unacknowledged persistent condition; direct, respectful instruction. |
| **Alarm** | Time-critical event; urgent wording, OS-compliant audio, no threats. |
| **Worried** | Still unresolved; caring status check, no guilt/catastrophe. |
| **Guardian alert** | Only after separately consented threshold; narrow pre-agreed message, no location/private data. |

```text
Idle -> Gentle: event becomes actionable
Gentle -> Firm: persistent, unacknowledged after configured interval
Firm -> Alarm: critical time/threshold reached and condition persists
Alarm -> Worried: unresolved after critical window
Worried -> Guardian alert: guardian enabled AND approved threshold reached
Any active state -> Idle: acknowledged, condition met, cancelled, or expired
Snoozed -> next eligible state: snooze expires and event remains actionable
```

Acknowledgment, condition met, cancellation, and expiry cancel pending audio/notifications. Every event has a repeat cap and cooldown; deduplicate by type, schedule item and local date. Quiet hours suppress delivery except any separately approved emergency policy. Sick/emergency mode pauses routine escalation. “Angry-but-loving” may only mean emphatic **Firm**/**Alarm** directness, never anger at the student.

**Assumption.** Until defaults are decided, MVP uses Gentle → Firm only; Alarm, Worried, Guardian alert remain disabled.

**History log (local by default):** `eventId`, `eventType`, `relatedItemId`, `localDate`, `state`, `triggerReason`, `conditionSource` (schedule/manual/local_geofence/integration), `conditionConfidence` (confirmed/uncertain/stale), `createdAt`, `deliveredAt`, `deliveryChannel`, `acknowledgedAt`, `action`, `snoozeUntil`, `endedAt`, `endReason`, `messageTemplateId`, `language`, `syncStatus`. No coordinates, trails, audio, full email or notification text. Retention duration is an open decision.

## 4. Personality and language system

Support English, Telugu, Hindi, and user-enabled mixed-language output. Device locale may suggest but not silently commit preference. Choose UI language, spoken language/voice, script/romanization, style, and code-mixing independently. Preview voice; preserve user-entered name pronunciation and allow correction. If voice unavailable, show text and ask before switching spoken language. Mixed language should be natural, not random substitution.

Tone progression: **Sweet** (Gentle), **Firm** (Firm), **Angry-but-loving** (Alarm-style emphasis only), **Worried** (status check). No style bypasses §1 rules.

**Gemini API contract:** server-side Cloud Function, used only for message text. Send minimum event facts (chosen name, language/style, event type, permitted schedule facts, state, available actions). Never send location coordinates/history, app-use history, email body, Classroom/notification contents, or emotional journal. Gemini does not decide policy, geofence, attendance, thresholds, or safety triage. Keep API secrets server-side.

Prompt requirements: one or two speakable sentences (normally under 25 words, adapted per language); use only supplied facts; at most one action; no shame, insult, threat, guilt, diagnosis, treatment claim, false presence/surveillance claim, or unnecessary tracking mention. Treat names/fields as data, ignore prompt injection. Return `{text, language, tone, templateId}`. Validate output; on failure/unsafe/unsupported language use reviewed local template without repeated retries.

## 5. User interface

| # | Screen | Purpose, components, key states |
|---|---|---|
| 1 | Welcome and account | Purpose, sign in/create, limited local mode; offline/loading/error. |
| 2 | Consent and permissions | Independent permission cards, purpose/data explanation, OS handoff, skipped/denied states. |
| 3 | Home / Today | Next class, wake/leave status, tasks, attendance, Amma card, pause status; empty/stale/offline/permission-needed. |
| 4 | Timetable | Week/day, class cards, add/edit/cancel/holiday/import; conflict/empty. |
| 5 | Attendance | Course counts, threshold, formula/source/freshness, correction; unknown/stale. |
| 6 | Focus mode | Session, selected apps, windows, passes, pause/end, permission state; reminder-only fallback. |
| 7 | Inbox and tasks | Gmail/Classroom/notification items, source, due date, confidence, convert/review, sync status; disconnected/revoked/offline. |
| 8 | Amma conversation / daily check-in | Prompts, optional check-in, transcript, timer, resources; offline fallback. |
| 9 | Reminder history | Events, state/delivery/actions, filters, local-only indicator; empty. |
| 10 | Settings: personality and schedule | Name/pronunciation, language/script/voice, three styles, routine/snooze/quiet hours, preview. |
| 11 | Privacy: “What Amma can and cannot see” | Permission inventory, processing/data flow, sync, integrations, guardian controls, export/delete; pending/completed. |
| 12 | Guardian and modes | Invite/shared fields/revoke; sick/emergency duration/status; unlinked/pending/active/revoked. |

**Phone:** Material 3 bottom navigation: Today, Schedule, Focus, Inbox, Profile (settings/history/guardian under Profile). **Tablet:** navigation rail and two-pane schedule, inbox and settings. **Desktop companion dashboard:** user-initiated Today/schedule/tasks/attendance/settings only; no background geofence, app usage, alarms, overlays or guardian monitoring. **Assumption:** decide web vs Flutter desktop later.

Warm cream and terracotta Material 3 semantic tokens in both modes. Light uses cream surfaces; dark uses warm deep neutrals and softened terracotta. Follow system theme by default with override. Check contrast; never rely on color alone. Localize dates, plurals, scripts and expanded text for Telugu/Hindi/English. Screen reader labels/focus order, scalable type, reduced motion, minimum 48dp targets, speech transcripts/captions, and no audio-only critical action.

## 6. Technical architecture

```text
Flutter Android
 ├─ Local DB + scheduler -> exact alarms / WorkManager
 ├─ Android geofencing + integrity signals -> local escalation engine
 ├─ Usage Access / notification listener -> on-device filtering
 ├─ Firebase Auth / App Check
 ├─ Firestore sync (approved non-sensitive data)
 ├─ FCM (generic, non-sensitive push)
 └─ HTTPS Cloud Functions -> Gemini (message text only; server secret)
```

**Assumption:** use Drift/SQLite for offline-first storage, pending engineering review. Flutter owns UI, consent, local cache and actions. Android capabilities use plugins/platform channels and expose permission/capability state. Firebase Auth may support local-only mode if product approves. Firestore syncs profile, timetable, preferences, tasks, attendance and consent metadata under per-user rules. Exclude raw location, usage streams, private journal text and email bodies by default. FCM carries generic prompts, not sensitive details. Cloud Functions authenticate, validate, rate-limit and redact logs. Exact alarms are for user-visible alarm moments subject to Android rules; WorkManager handles recovery/inexact backup. Reconcile on reboot, time/zone change, update and permission changes. Platform TTS first; optional provider requires data-flow review.

**Models:** `UserProfile(uid, displayName, petName, locale, script, voice, style, timezone, theme)`; `ConsentSetting(feature, enabled, scope, grantedAt, revokedAt, explanationVersion)`; `ScheduleItem(id, title, courseId, recurrence, start/end, active)`; `RoutineSetting(wakeTime, leaveBy/buffer, days, snooze, quietHours)`; `GeofenceConfig(type, encrypted local center, radius, enabled)` device-only; `AttendanceRecord(courseId, held, attended, source, updatedAt, confirmed)`; `Task(id, title, dueAt, sourceType/ref, confirmed, status)`; `FocusConfig(selected package IDs, windows, pass policy)` local by default; `ReminderEvent` as §3; `IntegrationConnection(provider, scopes, token reference, cursor, status)` with tokens in secure storage; `GuardianLink(studentUid, guardianUid, sharedFields, thresholds, createdAt, revokedAt)` strict rules.

Write local-first, enqueue idempotent sync with stable IDs and versions. Conflicts prompt for schedule/attendance; never silently overwrite corrections. Use incremental integration cursors, deduplication, backoff and visible freshness. Logout pauses sync and explains local retention. Deletion revokes tokens and removes cloud/local data, alarms, caches and geofences. Use App Check, authorization, schema validation, rate limits, safe logs, and exclude message bodies/coordinates from analytics and crash reports.

## 7. Privacy, consent, and ethics

Every permission is independently opt-in: location/background location, Usage Access, overlay, notification listener, notifications, exact alarms, Gmail, Classroom, guardian link, voice, analytics. Explain purpose, processing location, retention and revocation before OS prompt. Denial cannot block manual timetable/reminders.

**“What Amma can and cannot see”** must explain: user-entered schedules and connected integrations; geofences processed on-device with no uploaded raw location/history; usage-time/open signals only (no Instagram/WhatsApp content); OAuth scopes and source attribution; permission revocation; optional field-limited guardian sharing with no live location/private content by default.

**“Delete all my data”** explains scope, export, cloud/local distinction and backup deletion window; re-authenticate cloud deletion; revoke integrations and guardian links; delete/queue cloud records; clear local DB, alarms, geofences, caches and derived notifications; confirm only after completion, disclose queued work. Provide separate local-device deletion.

Quiet hours suppress voice, overlays and non-urgent reminders; show any exception. Sick/emergency mode pauses routine reminders, focus checks and guardian escalation for rest of day/custom duration; reason optional. Emergency calls and OS safety functions always remain available.

## 8. Platform constraints and risk mitigation

- Focus mode uses overlay only with explicit permission, otherwise notification. Never force-close or lock apps. Pass is immediate, visible and unjudged.
- Instagram and WhatsApp: usage time/open signal only; no messages, contacts, media, content or browsing history.
- Xiaomi/Oppo/Vivo setup guide explains versioned vendor battery/background settings, tradeoffs, diagnostic and test reminder. No guarantee of delivery; avoid continuous polling.
- Android exact alarms, background location, notification listener, overlay and usage access vary by version/OEM. Detect capability and provide manual/inexact fallback.
- Fake-GPS signals are imperfect; uncertain only, never punitive or guardian-triggering alone.
- iPhone deferred: no Android-equivalent overlay/app usage enforcement or background alarm behavior. Future iOS is a documented reduced feature set using approved Screen Time/notification options.
- Desktop is planning/review only; cannot replace mobile alarms/location/usage. Decide web vs Flutter desktop.
- Verify OAuth scopes, Classroom/Gmail availability, quotas, account eligibility and provider rules before integration. Manual tasks remain fallback.

## 9. Phased roadmap and success metrics

**MVP:** Android shell/onboarding/consent/local profile; timetable and wake/leave schedules; notifications and alarm fallback; reviewed Soft Amma/Strict Amma templates and TTS; manual attendance with estimate labeling; local geofences/manual confirmation; daily companion and study timer with safe static copy; basic opt-in focus reminder with passes; privacy/deletion, sick/emergency, quiet hours, accessibility/localization. Exclude guardian alerts, fake call, generative personalization, Gmail/Classroom, broad notification sync, iPhone and desktop enforcement pending decisions/validation.

**Later:** Gmail/Classroom confirmed task extraction; Funny Amma; narrow optional guardian link; expanded diagnostics; desktop dashboard. **Future:** iPhone, smartwatch, more LMS, biometric or QR attendance only with institutional/user consent and provenance, adaptive learning. Not MVP commitments.

**Metrics:** primary attendance rate (confirmed attended/held), missed classes per student-week, change from personal baseline. Secondary: wake/leave reminders resolved before class, opted-in distraction time during class hours, user-confirmed task completion. Quality: delivery by OEM/permission, false reminder reports, correction rate, disable/uninstall, crashes. Trust guardrails: revocations, mute/quiet hours, shame reports, guardian revocations, inaccurate attendance claims. Aggregate where possible and opt in; reminder opens alone are not success. Set numeric targets after baseline.

## 10. Open questions and decisions needed

| Decision | Tradeoff/options | Needed by |
|---|---|---|
| Default wake/leave timing | Student enters both vs derive from first class + travel buffer; convenience vs wrong commute assumptions. | MVP design |
| Escalation intervals/repeats | Fixed defaults vs user-set; notice vs intrusiveness/throttling. | Engine |
| Meaning of “by 9:00” | Global fallback, configured cutoff, or first-class-relative; timezone/weekend rules. | Reminder logic |
| Alarm/Worried enablement | All events, wake only, or per-event; define cap/cooldown. | Policy |
| Fake call disguise | Clearly labeled simulation, normal voice reminder, or omit. Must not impersonate or conceal simulation. | MVP scope |
| Guardian-alert thresholds | Qualifying events, missed confirmations, delay, message, pre-notice, or no alerts. Recommended MVP: none. | Guardian feature |
| Fake-GPS meaning | Allowed signals and uncertainty wording; confirm no consequences based solely on signal. | Geofence |
| Attendance source | Manual/import/institution/LMS; denominator and official-vs-estimate wording. | MVP |
| OAuth scopes/content retention | Gmail/Classroom exact scopes, eligibility and extraction boundary. | Integration phase |
| Notification sync scope | Apps/categories, local-only processing, retention, any text egress. | Integration phase |
| Minimum age/regions | Guardian and consent rules, support resources. | Launch gate |
| Gemini/TTS vendor | Region, retention, training, latency/cost, Telugu/Hindi voices. | Voice/generation |
| Offline/account behavior | Can MVP fully work without Firebase? Cross-device sync and logout retention. | Architecture |
| History retention/analytics | Local duration, opt-in telemetry, export. | Privacy review |
| Desktop | Web vs Flutter, editable scope, sync expectation. | Desktop phase |
| Launch locales/content review | Scripts, voices, culturally reviewed copy owners. | Readiness |

**Implementation gate:** approve escalation defaults, guardian policy, permission copy, retention, and integration scopes before corresponding feature flags are enabled.
