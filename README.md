# Kondivore

**Fuel for your training.** A voice-first AI fueling assistant for runners and triathletes: it plans meals around the training day, tracks carbs, protein and fat against daily targets, and can be talked to hands-free in the kitchen.

Kondivore is a solo-founder product in a live pilot in Vienna. This repository is shared for review; the code is not open source (see Notice).

## What it does

- **Training-aware meal planning.** Recipes are generated for the day's load (rest, long run, race day) and adapt once the day's carb target is already met.
- **Voice assistant.** Talk to the app through Gemini Live while cooking: ask what to eat before a long run, swap an ingredient, log a meal.
- **Photo input.** Scan a fridge or pantry to build an inventory; photograph a meal to estimate its macros.
- **Pantry and substitutions.** Expiry tracking, and swaps that use what is already in the kitchen, perishables first.
- **Households.** Several people with their own dietary constraints (vegan, gluten-free and so on) feed into the same generation prompts.
- **Installable web app (PWA)** with push notifications for expiring items and the weekly plan.

## Architecture

| Layer | Choice |
|---|---|
| Frontend | React 19, Vite, TypeScript, Tailwind CSS |
| Backend | Express (`server.ts`), bundled with esbuild to `dist/server.cjs` |
| AI | Gemini through `@google/genai`, server-side only |
| Data and auth | Firebase Auth and Firestore |
| Hosting | Google AI Studio / Cloud Run |

The browser never holds the Gemini key. Text and image calls go through authenticated `/api` routes. Voice sessions use a single-use ephemeral token minted by the server.

## Design decisions worth reading

- **Cost and abuse controls.** Per-user monthly AI allowance (EUR 5), a daily ceiling for all users together (EUR 8) and a per-user request limit (60 a minute), switched on for the first outside testers (`src/services/aiCostConfig.ts`, `aiUsage.ts`, `rateLimit.ts`). The owner, set by the `DIGEST_ADMIN_EMAIL` secret, is exempt from the first two. If Firestore cannot be reached, the server falls back to its own running totals and emails an alert. Google's monthly spend cap is the hard stop. When a limit is reached, only the AI pauses; saved recipes, pantry and plans keep working.
- **Voice sessions are bounded.** The client disconnects after three quiet minutes or ten minutes in total, and the server-issued token expires in twelve.
- **Timeouts everywhere.** 60 s on Gemini calls, 120 s on app API calls, so a stalled upstream never hangs the app.
- **Failures are loud.** Client crashes, server errors and Gemini refusals (credits, spend cap) raise rate-limited email alerts to the maintainer.
- **Security.** Every `/api` route requires a verified Firebase ID token; Firestore rules are owner-scoped; request bodies are size-capped; security headers are set.
- **Health data is opt-in.** The app asks for an 18+ confirmation and explicit consent to process health-related data before use.
- **One-line rebrand.** All user-facing naming is in `src/brand.ts`.

## Run it locally

```bash
npm ci
cp .env.example .env     # set GEMINI_API_KEY
npm run dev
npm run lint             # tsc --noEmit
```

Firebase configuration is in `firebase-applet-config.json` (a public web config; access is enforced by `firestore.rules`). Server-side email alerts use a Gmail app password supplied as the `App_Password` secret and are skipped if it is not set.

## Deletion requests that arrive by email

Users can delete everything themselves in Profile > Delete account. If someone emails instead:

1. **Check it is them.** Only act on a request sent from the account's own email address, and finish within one month (GDPR Article 12). If they can still sign in, reply with the in-app route: it is the quickest and most complete.
2. **If they can't sign in,** open the Firebase console, find their User UID under Authentication, and in Firestore delete the document `users/{UID}` (this includes its subcollections), `aiUsage/{UID}`, `digestSubscriptions/{UID}`, `pilotTesters/{email}` and every `feedback` document with that `uid`. In `recipes` documents with that `uid`, set `uid` to `deleted-user` and `reason` to empty. Delete the Authentication account last.
3. **Clear the inbox.** Search the feedback inbox for their email address and UID, delete those feedback emails, then reply that it is done.

## Weekly email digest (Alpha)

A personal weekly email, built from fixed rules (no AI) in `src/services/digest/`. People switch it on in the app and confirm by email; every issue has a one-click stop link. Nothing is sent on a timer.

Secrets in AI Studio: `DIGEST_ADMIN_EMAIL` (the sign-in email that may test and send) and `DIGEST_POSTAL_ADDRESS` (Lytform LLC's full postal address, printed in every issue). Users are offered it only once `DIGEST_OPEN_TO_USERS` in `digestConfig.ts` is true, which must wait until the privacy policy describes the digest.

To send: Profile > Weekly email > Check this week's batch, then Send. On a Sunday it covers the week ending that day; on other days, the last full week.

## Status

Pilot stage. Not yet charging; no automated test suite yet.

## Notice

Copyright (c) 2026 Sudip Khan. All rights reserved. The source is published for review and discussion; it may not be copied, redistributed or used to run a competing service without written permission.
