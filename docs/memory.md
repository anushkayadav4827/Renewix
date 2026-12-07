# memory.md — Renewix

(This document describes application **state and context management** across the frontend, Express backend, and PostgreSQL persistence layer.)

## 1. Frontend State

- React state and route state hold the active `sessionId`, selected device, problem description, intake specs, in-progress answers, and verdict payload.
- `localStorage`: stores the guest `sessionId`, cached user profile/phone details (for instant notification autofill), and guest repair history fallback when offline or unauthenticated.
- Zero secrets, API keys, or cloud credentials are stored client-side.

## 2. Diagnostic Session State

- Created server-side by `POST /diagnosis/start` (`diagnosis_sessions` table, status `IN_PROGRESS`).
- Updated by `POST /diagnosis/analyze` to status `COMPLETE` with the final score and comparison payload attached.
- Sessions are lightweight triage records keyed by `session_id` and `user_id` (authenticated Firebase UID or guest ID).

## 3. Backend State

The Express 5 backend (`backend/src/server.ts`) stores durable state in PostgreSQL (`pg`) when `DATABASE_URL` is configured, and falls back seamlessly to a pre-seeded in-memory store for local zero-config development.

## 4. PostgreSQL Persistence

- `diagnosis_sessions`: triage attempts and computed verdicts.
- `repair_history`: saved diagnostic reports scoped by `user_id` (`UNIQUE (user_id, session_id)`).
- `user_profiles`: synced `full_name`, `email`, and `phone_number` for alert/booking autofill.
- `cache_entries`: short-lived TTL cache for SerpApi market pricing & Google Places queries (`expires_at`).
- `devices`, `diagnostic_rules`, `repair_data`, `providers`: seeded reference tables.

## 5. What Information Is Sent to AI (Groq / Gemini)

Only the minimal technical context required per call:
- Device category / detected hardware model & age band
- User symptom text + structured triage answers
- Uploaded device photo (only when user explicitly triggers `/vision/detect-specs` or `/vision/inspect-damage`)

## 6. What Should NOT Be Sent to AI

- No `user_id`, Firebase tokens, email addresses, or phone numbers (PII).
- No fabricated or unverified repair shop data (shop lookup runs separately via OpenStreetMap / SerpApi / Google Places).

## 7. Session Handling

Each diagnosis step is self-contained (`POST /diagnosis/start` -> `POST /diagnosis/analyze` -> `POST /diagnosis/market-verdict`), keeping prompts focused and deterministic engines in full control of financial math and repairability scoring.

## 8. Privacy Considerations

- **Login is optional**: users can complete triage, price comparison, and local shop lookup in Guest mode without signing up.
- When users sign in via **Firebase Authentication** (Email/Password, Phone SMS OTP, or Google), verified tokens authenticate requests to `/auth/profile`, `/repair-history`, and personalized sessions via RS256 JWKS verification (`firebaseVerify.ts`).
