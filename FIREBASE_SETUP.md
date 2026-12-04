# Single environment configuration

There is exactly one environment file: **`.env`**. It contains the existing private live Firebase, owner and Gmail configuration. It is excluded from Git and Vercel source uploads. Never commit or share it.

## Local use

Run `npm run dev`. Next.js loads `.env` automatically. Local development uses the same live Firebase backend as Vercel, including real users and messages. `APP_BASE_URL` is blank, so local email links use `http://localhost:3000`.

For isolated development only, use `npm run dev:emulators`. This applies temporary in-memory overrides from `scripts/emulator-env.mjs`; it does not create another environment file or alter `.env`. Integration tests use the same overrides and require the emulator web server. Real email delivery is disabled only in this isolated test mode.

## Vercel deployment

1. Import the Next.js repository and use Node 24.x with the default build settings.
2. Import the variables from `.env` into Vercel Settings > Environment Variables for Production. JSON fields must be raw JSON in the dashboard, without dotenv shell quotes. Keep service-account credentials, Gmail password, owner credentials and recovery/rate-limit secrets server-only.
3. Keep Automatically expose System Environment Variables enabled. With `APP_BASE_URL` blank, production links use Vercel's production domain and preview links use their deployment URL. You can later set `APP_BASE_URL` to a custom HTTPS origin.
4. Redeploy after environment changes: public Firebase values are embedded at build time.

Production uses `NEXT_PUBLIC_USE_EMULATORS=false`, matching live Firebase browser/server project IDs, no emulator hosts, `EMAIL_ENABLED=true`, and independent private recovery/rate-limit secrets. Storage and optional inbound-email polling remain disabled. No paid service was enabled.

`npm run check:env` validates `.env` without displaying credentials or contacting Firebase. Builds/server initialization on Vercel reject mixed emulator/live configuration, missing credentials, development secrets and localhost email links.

## Firebase readiness

Cloud Admin Authentication, Firestore access and Gmail SMTP connectivity were verified. **Anonymous guest sign-in is still disabled in the live Firebase project.** Enabling it was blocked by automatic approval review pending explicit authorization. Guest request submission cannot work in live mode until it is enabled. This configuration consolidation does not change the production authentication boundary.

Deploy the tested Firestore rules/indexes to the same project before using the hosted app. Add the actual Vercel/custom hostname to Firebase Authentication Authorized domains. These are Firebase settings, not extra environment files.

The prepared commands are `npm run check:cloud` for connectivity and `npm run firebase:deploy` for rules/indexes; deployment is not run automatically. No Vercel deployment or environment import has been performed.

## Accounts and chat

`faheem_siddiqi@yahoo.com` is the only admin and also a care provider. Its authoritative password is in `ADMIN_ACCOUNTS_JSON`. Other members are invited by email through Manage Team and choose their own passwords; Firebase Authentication stores their password hashes. The admin can edit details/email, enable/disable or delete accounts. The table uses a modal for editing.

Accepting a request requires no remarks; rejecting/completing requires remarks. Guests sign in with employee ID/private access code after acceptance. Messages, unread counts and receipts use Firestore listeners. Email reminders are opt-in per accepted chat. Sessions expire two hours after sign-in. Team-to-team messaging is still a preview, and optional voice storage is disabled.

## Verification

- `npm run check:env` and `npm run test:env`
- `npm run check:email` verifies SMTP without sending a message
- `npm run test:chat`, `npm run test:team`, and email tests with the emulator web server
- `npm run lint` and `npm run build`

The prior browser visual/back-navigation check was blocked by unavailable browser automation; API/listener/rules tests do not replace that browser check.


### Vercel build-stage URL availability

A missing domain no longer aborts `next.config` loading or route-module initialization. Provided origins are still checked; hosted email-link generation still rejects localhost and requires a real origin. Keep Vercel's **Automatically expose System Environment Variables** enabled, or set `APP_BASE_URL` in the single `.env` and Vercel environment to the deployed HTTPS origin. Preview resolution can fall back to the production domain if a preview URL is unavailable. No environment file was added.
