# Firebase setup

## Current state and remaining cloud setup

The actual `dhagawellness` cloud Firestore database and Admin Authentication are reachable using the local server credentials. A read-only cloud probe confirmed that unassigned/unauthenticated conversation access is denied. Anonymous sign-in is **disabled** in the cloud project (`ADMIN_ONLY_OPERATION`); Email/Password is enabled. The app remains in emulator mode until cloud setup is complete. These observations do not prove that the cloud's deployed rules match the latest local rules.

1. Firebase Console → Authentication → Sign-in method: **enable Anonymous**. Keep Email/Password enabled for staff. Enable email enumeration protection and a password policy of at least 12 characters. Add `localhost` and your Vercel/custom domains to Authorized domains. Guest sessions require Anonymous; recovery uses server-issued custom tokens.
2. Project settings → General → Your apps → Web app: copy config to `NEXT_PUBLIC_FIREBASE_*` in `.env.local` (already populated locally). Match `FIREBASE_PROJECT_ID` to that project. Firebase Web config/API keys are public identifiers required by the browser SDK, not server credentials; restrict the key to appropriate Firebase APIs. Security comes from Auth, rules and server authorization. See https://firebase.google.com/docs/projects/api-keys.
3. Firestore: create the `(default)` database in production mode if absent. Authenticate the Firebase CLI with `npx firebase login`, then deploy **only the free text-chat resources**:

   ```powershell
   npx firebase deploy --project dhagawellness --only "firestore:rules,firestore:indexes"
   ```

   Wait until the `doctorId + updatedAt` index is enabled. Local rules enforce per-conversation membership, assigned/active/password-ready doctors, server-only writes, and a maximum query limit of 50. Admins can read only requests shared with or assigned to them; they cannot read other accepted chats.

4. Set `FIREBASE_SERVICE_ACCOUNT_JSON` privately to a single-line JSON service-account credential for this project, or use a supported managed service identity. The local credential is present and passed the cloud probe. Never paste it into chat, commit it, prefix it with `NEXT_PUBLIC_`, or put it in `next.config.ts`. Supply least-privilege Auth administration and Firestore access; custom-token signing must also be permitted. Generate separate random 32+ character `RECOVERY_PEPPER` and `RATE_LIMIT_SECRET`; the development `local-*` defaults are rejected for live traffic. Keep a secure backup of the recovery pepper: changing it invalidates existing recovery codes.
5. For live mode set `NEXT_PUBLIC_USE_EMULATORS=false` and **remove** `FIREBASE_AUTH_EMULATOR_HOST`, `FIRESTORE_EMULATOR_HOST`, and `FIREBASE_STORAGE_EMULATOR_HOST`. Do not mix cloud Auth with emulator Firestore. Leave `NEXT_PUBLIC_ENABLE_STORAGE=false`. Restart locally/rebuild on Vercel after public environment changes.
6. Create the initial admin through the trusted CLI, then sign into `/staff` and change the temporary password:

   ```powershell
   npm run bootstrap -- admin@your-company.example admin
   ```

   Use the admin UI to create an initial doctor; the doctor must change their temporary password. No guest requests are admitted until an active doctor exists. The server-only `ADMIN_ACCOUNTS_JSON` environment list contains **dummy** email/password/WhatsApp entries as requested. It is private provisioning/contact configuration, not an alternate authentication mechanism; provisioning runs only when the bootstrap command is explicitly invoked. Replace or remove the dummy entries locally; real access still requires a Firebase Auth account plus its server-created staff role. WhatsApp messages are not sent.

7. Run `npm run check:cloud`. It explicitly probes the configured cloud project, reads one non-confidential probe document, checks Admin Auth, and attempts one temporary anonymous login which it deletes afterwards. It never prints account data, tokens or private keys. Do not run emulator integration tests against confidential cloud data.

## Local emulators and verification

Use Node **24.12+**, Java 21, and `npm install`. `.env.example` provides all variables; `.env.local` is ignored by Git. With `NEXT_PUBLIC_USE_EMULATORS=true`, both SDKs use **demo-dhaga** even when real Web config is saved locally. Server cloud credentials are ignored in this mode. The server supplies default emulator hosts when absent. The example file explicitly sets them to `127.0.0.1:9099`, `127.0.0.1:8080`, and `127.0.0.1:9199` respectively. Run `npm run emulators` and `npm run dev` in separate terminals. Emulator UI: http://127.0.0.1:4000.

- `npm run lint`, `npm run typecheck`, `npm run build`: application checks.
- `npm run test:rules`: starts fresh Firestore/Storage emulators and verifies role gates, query bounds, immutable client writes, audio isolation and upload-ticket expiry. Storage rules are tested locally without activating cloud Storage.
- `npm run test:api`: requires the app and fresh Auth/Firestore emulators already running (Storage too when its feature flag is enabled). Uses disposable test accounts. Tests pending → accepted → completed, mandatory password changes, both directions of text chat, real-time inbox/message/status snapshots, recovery, rate limiting, unauthorized access and disabled-upload rejection. Set `TEST_BASE_URL` for a different local port. `NEXT_PUBLIC_ENABLE_STORAGE=false` is the default.
- `node --test tests/activities.test.mjs`: activity timing checks.

Manually verify the final browser flow in two separate sessions: submit a text request and save its code; sign in as the doctor; accept; exchange messages; recover as the guest; complete with remarks. Confirm switching conversations/signing out removes unused subscriptions. Browser visual/interaction verification was unavailable in this environment.

## Real-time behavior and Spark costs

Firestore `onSnapshot()` supplies inbox/request notifications, unread counts, selected-conversation status, and messages. There is no Socket.IO, custom WebSocket backend, or application polling. The browser connects to Firebase directly; Vercel only runs short-lived authenticated Next.js API writes.

The inbox and selected chat each listen to at most **50 recent documents**. Older records load in bounded cursor pages only when requested; older pages are not kept as extra live listeners. The doctor reuses inbox conversation data instead of opening a redundant selected-conversation listener. Guests use one conversation listener plus one message listener. Effects return unsubscribe handlers; changing selection, roles or signing out cleans them up. Profile subscriptions depend on stable role values. Read acknowledgements run only while the document is visible and the count is nonzero; redundant read acknowledgements do not write. Push notifications contain generic text only. No notification-token queries occur until VAPID is configured.

Spark permits the core Auth/Firestore text workflow within its quotas (currently 50,000 document reads and 20,000 writes/day; monitor Console usage). Listener initial results, changes, reconnections, security-rule dependent reads, API transactions and pagination consume quota. Exceeding quota can interrupt service: this implementation minimizes reads but cannot guarantee zero usage limits. See https://firebase.google.com/docs/firestore/pricing. Persistent browser disk caching is deliberately not enabled for confidential chats. Counters expire logically; do **not** enable billed TTL/PITR/backups on Spark. Arrange retention/cleanup separately before employee rollout; TTL can be considered only after billing approval.

## Vercel

Import this Next.js repository into Vercel. Select **Node 24.x** (latest available patch), use `npm run build`, and configure environment values separately for Preview and Production. Use isolated Firebase projects for public previews; never expose a production-backed preview broadly. API routes explicitly use the Node runtime, not Edge. Set the server-only credential, recovery and rate-limit secrets privately in Vercel settings. Keep emulator mode off and all emulator hosts absent. Public config/feature flags are embedded at build time, so redeploy after changing them. Configure trusted-proxy handling only when the host overwrites the client IP header; otherwise recovery attempts share a conservative global quota. Hosting and Firebase have separate quotas/plans. See https://vercel.com/docs/functions/runtimes/node-js/node-js-versions.

## Storage and push later

`NEXT_PUBLIC_ENABLE_STORAGE=false` hides voice recording, prevents reads/uploads, rejects upload/voice API attempts server-side and avoids initializing Storage. `lib/attachments.ts` owns the optional client adapter; text-chat code does not need restructuring to enable it. Existing audio shows an unavailable notice while disabled. General file attachments are not implemented; their future adapter can follow the same ticket/access pattern.

Cloud Storage for Firebase requires Blaze billing (https://firebase.google.com/docs/storage/faqs-storage-changes-announced-sept-2024). No billing or Storage service was enabled. After explicit approval: configure the bucket and region, copy its exact name to client/server variables, deploy `storage.rules`, approve Storage-to-Firestore rule access, configure bucket CORS for the app origin and authenticated GET, then set `NEXT_PUBLIC_ENABLE_STORAGE=true` and rebuild. Uploads require a server-issued five-minute ticket, are limited to ten/15 minutes per identity, and allow audio under 5 MB. Voice recording uses WebM and has a two-minute recording limit. Enable other attachment types only with their own MIME/size rules and UI.

For optional FCM push: generate Web Push certificates in Firebase Console, set `NEXT_PUBLIC_FIREBASE_VAPID_KEY`, and redeploy. Push requires HTTPS/localhost and browser permission; it is not emulated. In-app request notifications work without FCM. No private text, audio or recovery code is included in push notifications. Email notifications contain only a generic update and a secure portal link.

## Privacy limits

Recovery codes are random eight-digit bearer credentials stored only as keyed hashes; new requests also require matching employee/contact details when recovering. Legacy requests still use their bearer code alone. Codes do not expire in this MVP. All sensitive writes pass through token verification, role/membership checks, rate limits and transaction-validated lifecycle transitions. Before rollout agree clinical response hours, retention/deletion, shared-device guidance, abuse protection and offboarding. Deactivate staff and revoke refresh tokens when needed. No paid services, automated WhatsApp messaging or analytics were activated.

## Admin chat requests and WhatsApp handoff

- New requests require an employee code (including family conversations), an international WhatsApp number and a recipient. These are self-reported details, not employment or phone verification. Guests select one active care-team member or the shared team. Admins and doctors can accept/decline with mandatory remarks; a transaction gives a shared request to exactly one accepting member. After a decision, other members lose conversation and message access. Accepted chats remain private to that owner and the guest.
- `/staff` defaults to the chat inbox for admins as well as doctors. Admins also have a Manage team tab, full-name/WhatsApp fields, and admin/doctor account creation. Employee-code search is always scoped to the signed-in member's conversations. Deep links such as `/staff?chat=...` require staff authentication and authorization; knowing a link never grants access.
- Requests show status, decision remarks, recipient, assigned provider and contact details. The guest's existing Firebase session restores its current request on reload. Recovery from another browser requires the eight-digit recovery code plus employee code and WhatsApp number. Legacy requests without employee metadata retain their original bearer-code recovery. Employee code alone never reveals a family's private request or its remarks.
- Queue cards display aggregate waiting/open counts and, for a submitted pending request, the number of earlier pending requests in the same recipient queue. Refresh is explicit: there is no polling and no names, numbers or messages from other requests are exposed. Queue order is indicative; clinical priority can change service order.
- `ADMIN_ACCOUNTS_JSON` now includes `name`, `fullName`, `email`, `password`, and `whatsapp`. All current template entries use `+923075011252` as requested. `ADMIN_DEFAULT_WHATSAPP` sets the fallback. Replace dummy entries privately, then run `npm run bootstrap -- --admins` to explicitly provision their Firebase accounts/profiles. New accounts require password changes; reruns update profile metadata without resetting existing passwords. Dummy entries are rejected outside emulators. The list remains server-only and is not itself an authentication provider.
- `APP_BASE_URL=http://localhost:3000` generates the portal links in notifications. Replace it with the HTTPS deployment URL before going live. Localhost links only work on the development computer; an admin opening the message on a phone cannot reach that local app. Do not put recovery codes or Firebase tokens in these URLs.
- Deploy the updated rules and indexes before live use: `npx firebase deploy --project dhagawellness --only "firestore:rules,firestore:indexes"`. New indexes cover participant inboxes, employee-code searches and queue aggregates. Existing single-doctor requests need the optional migration: `node --env-file=.env.local scripts/migrate-conversations.mjs` previews the count; add `--apply` to backfill participant/recipient IDs. This does not invent employee codes or contact numbers and does not alter messages. Back up production data and review before applying.

## Working local startup and accepted-chat sign-in

- Use `npm run dev` with Node 24.12+ and Java 21. It starts Auth/Firestore emulators when needed, waits for readiness, explicitly provisions the development admins from `ADMIN_ACCOUNTS_JSON` in the emulators, and then starts Next.js. Emulator exports/imports live under ignored `.firebase/emulator-data`. Existing Firebase users are not password-reset on each start. `npm run dev:web` starts only Next.js when Firebase is managed separately. Local dummy admin passwords are seed inputs for Firebase Authentication, not hardcoded login checks in the app. A freshly seeded admin must change its password on first sign-in.
- The earlier local failure was caused by running the web app without its Auth/Firestore emulator processes. Real-cloud Anonymous authentication was also disabled when last probed. The launcher does not enable paid services or change live provider settings. Configure providers, provision non-dummy cloud staff and deploy the latest rules/indexes before switching off emulator mode.
- At most one pending or accepted conversation is permitted per normalized employee code, including family members. A server transaction checks existing active requests and holds a private `employeeRequests` lock. Concurrent browser sessions cannot create two requests. Decline/completion releases the lock; accepting preserves it. Employee codes are self-reported and are not HR identity verification.
- On acceptance the assigned care provider provisions Firebase Email/Password login on the guest's existing Auth UID, preserving its conversation membership. The generated `dhaga-...` username is mapped internally to a non-deliverable `@chat.dhaga.invalid` Firebase email alias; no personal email is required. `/chat-login` signs in through Firebase Authentication and opens only that guest's conversation. Original recovery remains available with the private code/contact details.
- The accepting provider receives a generated password once, with a Copy private login details button. The provider shares these securely with the employee; guest email delivery is not implemented. Credentials are never included in the app sign-in URL, FCM, logs or Firestore. Only the Auth password hash is retained by Firebase. The username and issuance status are conversation metadata.
- If Auth provisioning fails after acceptance, the request remains accepted and the provider can use Prepare chat login. After a reload, Reset chat login generates a replacement password; the previous one stops working. Only the assigned provider is allowed to issue/reset these details, and concurrent issuance is serialized by a short-lived private job. Changing the guest's password may invalidate the original anonymous session; the guest can use the supplied login or private recovery to continue.
- Keep `APP_BASE_URL=http://localhost:3000` locally. A phone opening a localhost link cannot reach your development computer; use the deployed HTTPS origin once hosted. Update the Firebase Authorized domains and redeploy after environment changes.

## ENV is the support-recipient source

When `ADMIN_ACCOUNTS_JSON` is populated, **Talk to someone lists those ENV staff**, not an unrelated Firestore roster. Each entry has email, initial password, WhatsApp number, and optionally name/fullName. The server keeps email/password private and returns only an opaque recipient ID and display name. Notification email addresses are separate from staff Firebase login emails. The directory no longer depends on a database-backed rate-limit counter, so repeated visits cannot empty the recipient selector. Existing portal-only installations can omit the ENV list to use their Firestore roster.

On request submission the server resolves/provisions the selected ENV accounts through Firebase Auth and ensures their staff profiles exist. It does not reset existing passwords or reactivate disabled accounts. New ENV accounts must change their initial password. Restart the app after editing ENV. Dummy credentials remain emulator-only.


## Gmail notifications

1. In the Gmail sender account, enable Google 2-Step Verification and create an App Password: https://support.google.com/accounts/answer/185833 . Use an eligible account; Google may restrict App Passwords for managed accounts.
2. In `.env.local` (and Vercel server environment), set `GMAIL_USER` to that Gmail address, `GMAIL_APP_PASSWORD` to its App Password, and `EMAIL_ENABLED=true`. Never use your normal Google password or a NEXT_PUBLIC variable. Gmail SMTP uses Nodemailer's TLS Gmail preset. Restart/redeploy after changes.
3. `ADMIN_DEFAULT_NOTIFICATION_EMAIL=faheem_siddiqi@yahoo.com` is already configured. Every selected ENV admin uses this recipient unless their `ADMIN_ACCOUNTS_JSON` entry sets `notificationEmail`. This does not change their Firebase login email/password. Shared destinations receive one email per event, sent separately to avoid exposing recipient lists.
4. Submit a request and send a guest follow-up after acceptance. Emails contain a generic update and authenticated staff-portal link, without messages, employee codes, phone numbers, passwords or recovery codes. Voice/files stay in the private portal.
5. Requests/messages commit before email delivery. Missing configuration, Gmail quota limits, rejection or connection errors return an independent notification warning; the saved chat still works through Firestore listeners. No automatic retries or duplicate chat submissions are needed. SMTP acceptance is not proof of inbox delivery. There is no durable retry queue in this MVP.

WhatsApp intimation and sharing links have been removed. Phone numbers remain contact/recovery metadata. The assigned provider can copy guest login details securely from the portal. No paid email service is activated. Nodemailer (MIT) is the only added runtime dependency: https://github.com/nodemailer/nodemailer . Gmail setup: https://nodemailer.com/usage/using-gmail/ .

### Shared email sender and readiness check

All server email goes through `lib/email.ts`. Existing care-team notifications use the same helper:

```ts
import { sendEmail } from "@/lib/email";

const status = await sendEmail({
  to: "recipient@example.com", // or an array; delivered separately for privacy
  subject: "Your subject",
  text: "Plain-text message",
  html: "<p>Optional HTML message</p>",
  replyTo: "support@example.com", // optional
});
```

The helper returns `sent`, `unavailable` (disabled/missing credentials or no recipients), or `failed`. It keeps credentials on the server, validates recipients and headers, disables file/URL attachment access, and bounds SMTP timeouts. Call it from trusted server code in the Node.js runtime; do not expose an unrestricted email-sending endpoint. Escape user-provided content before including it in HTML. Partial recipient failure returns `failed`; some recipients may already have been accepted, so do not blindly retry the full list.

After configuring the Gmail variables described above, run `npm run check:email`. This verifies SMTP connectivity and authentication without sending a message and exits unsuccessfully unless ready. Run `npm run test:email` for the isolated sender tests. A successful SMTP check still requires an actual test message and inbox check to confirm end-to-end delivery.

### Current local care-team entry

The local environment care-team list contains Faheem Siddiqi (`name: Faheem`, designation `HRO`), email/notification destination `faheem_siddiqi@yahoo.com`, and WhatsApp contact `+923075011252`. A private generated temporary password is stored only in `.env.local`; the example uses a dummy password. The selector displays full name and designation. Email and WhatsApp stay in server-side configuration. Restart `npm run dev` after editing the list because the development orchestrator passes environment values to Next.js at startup. The local Firebase emulator account has been provisioned; this does not provision a production Firebase account.

### Fixed directory and team-chat preview

The employee request selector currently reads `lib/care-team-directory.ts` directly, showing Faheem Siddiqi � HRO without a directory API call. Keep its opaque ID consistent with the server environment account email. This file contains public names/designations only. Faheem's fixed local development password is in `.env.local`, and was synchronized with the running Auth emulator and verified by signing in. Existing first-login password change remains required. Production credentials are not changed.

The care-team portal has a Team chat tab for admins and doctors. This is a layout preview with a group conversation, team directory, empty conversation area and disabled composer. No team messaging backend, persistence or send logic has been added.

### Request UX and queue tracking

New requests capture a support category and return a private six-character alphanumeric token plus a separate per-recipient ticket number. Tokens contain letters and digits and omit easily confused characters. Recovery accepts the new tokens (case-insensitive) and existing eight-digit numeric codes, and still checks employee code and contact number. Tokens are hashed server-side and are not included in notification emails. Ticket numbers are allocated transactionally and are display references, never recovery credentials. Queue position counts earlier pending requests in the selected recipient's queue; it refreshes every minute while visible and on demand, and remains an estimate rather than a response-time promise.

The staff inbox includes employee-code search, Requested/Accepted/Rejected/Completed status tabs and request-category filtering over loaded conversations; Load older conversations expands the history. Existing permission boundaries remain in place. New-request emails use an explicit new-care-request subject with a private portal link. Inline action errors and notices now use dismissible toast feedback, and the password-update button has additional top spacing. Team-to-team messaging remains a UI preview.

Validation: `node --experimental-strip-types --test tests/request-token.test.mjs`; `npm run test:email`; `node --env-file=.env.local tests/request-flow.mjs` (emulators and dev server required). The integration check creates and removes its own test requests and users; its request notifications use the configured sender like normal requests.

### Shared toast library

Sonner is installed and mounted once via `components/app-toaster.tsx` in the root layout. All notification calls go through `lib/toast.ts`: `notify.error(error)`, `notify.success(message)`, or `notify.info(message)`. `FeedbackToast` is a state/subscription bridge to the same helper, not a custom toast renderer. The library manages stacking, dismissal and timing, and identical notifications share an ID to avoid duplicates. Native form validation also reports the first invalid field through the shared toaster and focuses that field. Persistent request status and queue content remain in their normal panels.

### Email, password recovery and conversation continuation

Automated care-request, conversation-update and password-reset emails use the shared `lib/email-template.ts` layout. Each includes a concise message, branded CTA button, plain-text fallback and escaped content. Notification emails never include employee/contact details, conversation text or private access codes.

`/forgot-password` is linked from sign-in pages. The server sends a Firebase-generated, expiring, single-use reset action through the existing Gmail sender; `/reset-password` validates the action, confirms the new password, and handles expired/used links. Reset responses are identical for registered and unknown addresses, and requests are rate limited. Guest aliases are not deliverable email addresses: guest users use Continue Conversation instead. Password-reset delivery requires the existing Gmail configuration; the API does not reveal whether a particular email address is registered or whether its message was delivered.

Continue Conversation is shared by the home page and `/chat-login`. New requests use registered phone number and ticket number plus employee code and private access code for verification; neither phone nor ticket is treated as proof of identity alone. Six-character codes and older eight-digit codes remain supported. Older requests without ticket numbers have an explicit compatibility option. Accepted requests reopen under the same Firebase UID and retain the same access controls. Existing username/password login remains an optional older-sign-in path. Duplicate active employee requests are rejected with a direct continuation action.

Queue cards are shown before submission and within tracked requests. They refresh every 15 seconds while the page is visible, refresh when it becomes visible again, and immediately refresh on the user's request-status changes. They show the current user's ticket, status and position, plus public counts and the most recently opened ticket number. Only numeric aggregate data and ticket references are exposed publicly. `openedAt` is recorded on acceptance; older tickets without that timestamp are not presented as a recent opening. Queue polling has a separate rate-limit bucket from messaging.

Before production rollout: set `APP_BASE_URL` to the public HTTPS site URL, configure Firebase/SMTP for that environment, and deploy the new `conversations` index on `queueKey` + `openedAt` from `firestore.indexes.json`. Emulator tests do not require deploying indexes. Tests: `tests/email-template.test.mjs`, `tests/password-reset.mjs`, and the expanded `tests/request-flow.mjs` cover escaped CTAs, private reset responses, reset confirmation/single-use protection, ticket verification, safe queue progress, accepted-chat continuation and duplicate prevention. Integration tests require emulators and a fresh shared rate-limit window and create/clean up their own test data.
