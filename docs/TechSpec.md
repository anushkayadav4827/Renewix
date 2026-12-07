# TechSpec.md — Renewix

## 1. Technology Stack

- **Frontend:** React 18, TypeScript 5.4, Vite 5, Tailwind CSS v3, Firebase JS SDK v11 (`firebase/auth`)
- **Backend:** Node.js 20, TypeScript, Express 5 (`backend/src/server.ts`)
- **Database:** PostgreSQL (`pg` pool via `DATABASE_URL` + built-in in-memory dev fallback)
- **Authentication:** Firebase Authentication (Email/Password, Phone SMS OTP via invisible `RecaptchaVerifier`, Google OAuth) + Google x509 token verification in `backend/src/lib/firebaseVerify.ts` + optional Guest Mode (`X-Guest-Id`)
- **AI Vision & Reasoning:** Groq (`qwen/qwen3.8-27b` Vision + `openai/gpt-oss-120b` arbitration) with Gemini Vision fallback
- **Maps & Market Data:** OpenStreetMap (`nominatim` zoom 18 + `overpass` mirrors), SerpApi (`google_maps` & `google_shopping`), optional Google Places API
- **Hosting:** Firebase Hosting (`renewix-8a159.web.app`) for frontend SPA; Render (`render.yaml`) for Express API & managed PostgreSQL

## 2. Frontend Architecture

- React SPA using Hash/Browser routing across Auth, Landing, Device Diagnostics, Vision Inspection, Verdict & Comparison, Provider Network, Replacement Deals, Profile Settings, and Admin Dashboard.
- Global session & identity helpers manage Firebase ID tokens or scoped `X-Guest-Id` headers cleanly without blocking anonymous users.
- Zero `VITE_*` secrets exist anywhere in client source or compiled bundles; Firebase web config resolves dynamically via `/__/firebase/init.json` on Firebase Hosting or `GET /auth/config` locally.
- Strict Login enforcement (`frontend/src/lib/firebaseAuth.ts` & `frontend/src/pages/Auth.tsx`): checks `getAdditionalUserInfo(cred)?.isNewUser` on Google & Phone OTP logins so unregistered accounts cannot bypass Sign Up. Includes password visibility (`Eye`/`EyeOff`) toggles and phone number E.164 normalization.

## 3. Backend Architecture

Express 5 HTTP application (`backend/src/server.ts`) routing modular handlers:
- `GET /health`
- `GET /auth/config`
- `GET /auth/profile`, `POST /auth/profile`
- `GET /devices`, `GET /devices/:deviceId`
- `GET /providers` (`device`, `city`, `lat`, `lng`, `brand`)
- `POST /diagnosis/start`, `POST /diagnosis/analyze`, `POST /diagnosis/market-verdict`, `GET /diagnosis/:id`
- `POST /repair-history`, `GET /repair-history`
- `POST /vision/inspect`, `POST /vision/detect-specs`, `POST /vision/inspect-damage`

Deterministic domain logic resides in `backend/src/lib/dangerousSymptomCheck.ts`, `backend/src/lib/repairabilityEngine.ts`, and `backend/src/lib/repairVsReplaceEngine.ts`.

## 4. Database

PostgreSQL relational schema (`backend/src/db/schema.sql`) with 8 tables:
`devices`, `diagnostic_rules`, `repair_data`, `providers`, `diagnosis_sessions`, `repair_history`, `cache_entries`, `user_profiles`.
See [`schema.md`](./schema.md) for columns, keys, and indexes.

## 5. AI Integration & Safety Boundaries

- **Dangerous Symptom Guard:** Runs before any LLM call; immediately flags smoke, sparks, burning smell, or swollen battery conditions.
- **Vision & Classification:** Proxy endpoints call Groq Vision / Gemini server-side so API keys stay off the client.
- **Deterministic Pricing & Scoring:** Final repairability scores and repair-vs-replace verdicts are always computed deterministically from verified `repair_data` benchmarks and pricing rules—never invented by an LLM.

## 6. Security & Privacy

- All third-party credentials (`GROQ_API_KEY`, `GEMINI_API_KEY`, `SERPAPI_KEY`, `GOOGLE_PLACE_API`, `DATABASE_URL`) are strictly server-side.
- Bearer Firebase ID tokens are verified against Google's public x509 certificate list (`firebaseVerify.ts`).
- Guest users are isolated by client UUID (`X-Guest-Id`); no mandatory sign-in wall blocks site usage.
- Saved user phone numbers in `user_profiles` auto-populate notification alerts (`ReplacementDeals.tsx`) and repair bookings (`ProviderNetwork.tsx`).

## 7. Build, Testing & Deployment

- `npm run build` compiles backend TypeScript (`backend/dist`) and frontend Vite bundle (`frontend/dist`).
- `npm run test:unit` runs unit tests covering deterministic scoring and decision engines.
- `firebase deploy --only hosting --project renewix-8a159` publishes the static SPA.
- `render.yaml` deploys the `renewix-api` service and `renewix-postgres` database on Render.
