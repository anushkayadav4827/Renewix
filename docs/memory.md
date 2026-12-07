# memory.md — Renewix

(Application state, persistence, AI data boundaries, and privacy model.)

## 1. Frontend & Auth State

- Diagnostic flow state holds the active `sessionId`, selected device, symptom intake data, user answers, and verdict payload.
- **Guest Mode:** A scoped UUID (`X-Guest-Id`) persists in `localStorage` so users can run full diagnostics and view history without logging in.
- **Authenticated Mode (Firebase Auth):** Users signing up or logging in via Email/Password, Phone SMS OTP, or Google receive a Firebase ID token sent in `Authorization: Bearer <token>`.
- **Zero Client Secrets:** No `VITE_*` API keys, database URLs, or third-party AI credentials are ever stored or bundled client-side. Firebase public web config is fetched from `/__/firebase/init.json` on Hosting or `/auth/config` locally.

## 2. Database Persistence (PostgreSQL)

Stored via `pg` in PostgreSQL (`backend/src/db/schema.sql`) with in-memory fallback for zero-config local dev:
- `diagnosis_sessions`: stores active/completed diagnostic sessions (`IN_PROGRESS` → `COMPLETE`) keyed by `session_id` and `user_id` (`uid` or guest ID).
- `repair_history`: saves completed outcomes per `user_id` (`UNIQUE (user_id, session_id)`).
- `user_profiles`: stores `user_id`, `email`, `full_name`, and `phone_number` (auto-fetched for SMS/WhatsApp price-drop alerts and repair slot bookings).
- `devices`, `diagnostic_rules`, `repair_data`, `providers`: catalog, rules, benchmarks, and service centers.
- `cache_entries`: short-lived external API lookup cache (`expires_at`).

## 3. AI Data Boundaries

Backend AI endpoints (`/diagnosis/analyze`, `/diagnosis/market-verdict`, `/vision/*`) receive only what is strictly needed for inspection or reasoning:
- Selected device category, problem description, structured answers, or the uploaded inspection image.
- **Never sent to AI models:** Passwords, Firebase tokens, phone numbers, user PII, or database connection details.
- Deterministic pricing and repairability scores are always computed in backend TypeScript engines (`repairabilityEngine.ts`, `repairVsReplaceEngine.ts`) from `repair_data`, never hallucinated by LLMs.

## 4. Privacy & Access Control

- **Login Optional:** No mandatory sign-in blocks accessing diagnostics or nearby repair shops.
- **Strict Login Check:** Clicking Google Sign-In or Phone OTP on the Login tab rejects brand-new accounts (`isNewUser`) and prompts users to Sign Up first.
- **Session Isolation:** Each user/guest can read only sessions and history matching their verified `user_id` or `X-Guest-Id`.
