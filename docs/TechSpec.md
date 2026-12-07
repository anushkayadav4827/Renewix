# TechSpec.md — Renewix

## 1. Technology Stack

- **Frontend:** React 18 + TypeScript + Vite, Tailwind CSS
- **Backend:** Node.js 20 + TypeScript, Express.js 5 (`backend/src/server.ts`)
- **Database:** PostgreSQL via `pg` (`backend/src/lib/db.ts`, with automatic in-memory fallback when `DATABASE_URL` is unset)
- **AI & Vision:** Groq SDK (`openai/gpt-oss-120b` + vision models) & Gemini Vision API (strictly proxied server-side)
- **Maps & Market Data:** OpenStreetMap (Nominatim & Overpass), SerpApi (Google Shopping & Google Maps), Google Places Text Search API
- **CDN / Hosting:** Firebase Hosting (`renewix-8a159.web.app`)
- **Auth:** Firebase Authentication (**Email/Password**, **Phone SMS OTP**, **Google Sign-In**) + Optional Guest Mode
- **Backend Hosting:** Render Blueprint (`render.yaml` — `renewix-api` + `renewix-postgres`)

## 2. Frontend Architecture

- Vite SPA using React Router (`HashRouter`) for `/` (Home), `/auth`, `/intake`, `/triage`, `/verdict`, `/providers`, and `/dashboard`.
- Zero client-side secrets: no `VITE_` API credentials anywhere in `frontend/`; Firebase runtime configuration loads from `/__/firebase/init.json` on Firebase Hosting or `GET /auth/config` locally.
- Auth UI supports **Email & Password** (with Show/Hide password eye toggles), **Phone Number + SMS OTP** (`RecaptchaVerifier`), and **Google Sign-In**, while keeping login strictly optional ("Continue Without Login").

## 3. Backend Architecture

Express 5 TypeScript server (`backend/src/server.ts`) organizing domain logic cleanly under `backend/src/lib/`:

- `db.ts`: PostgreSQL connection pool + schema initialization + pre-seeded in-memory dev fallback
- `firebaseVerify.ts`: RS256 JWKS verification of Firebase ID tokens (no heavy Admin SDK credential files needed)
- `repairabilityEngine.ts` & `repairVsReplaceEngine.ts`: Deterministic scoring (`0–100`) and financial verdict math
- `groqClient.ts` & `visionService.ts`: Hardware image inspection & diagnostic arbitrage
- `marketLookup.ts` & `placesLookup.ts`: SerpApi pricing, OpenStreetMap geocoding, Overpass & Google Places local workshop discovery

## 4. Service Summary

| Component | Role |
| --- | --- |
| Firebase Hosting | Global HTTPS CDN for the Vite SPA + `/__/firebase/init.json` |
| Firebase Auth | Email/Password, SMS Phone OTP, and Google Sign-In identity provider |
| Express.js 5 API | REST entry point, Zod input validation, and server-side API key isolation |
| PostgreSQL (`pg`) | Relational persistence across 8 tables (`user_profiles`, `repair_history`, etc.) |
| Groq & Gemini APIs | Vision spec/damage detection and structured diagnostic reasoning |
| OpenStreetMap + SerpApi | Live marketplace price verification and exact GPS local workshop lookup |

## 5. API Architecture

REST JSON over HTTPS. Core routes: `/health`, `/auth/config`, `/auth/profile`, `/devices`, `/devices/:deviceId`, `/diagnosis/start`, `/diagnosis/analyze`, `/diagnosis/market-verdict`, `/diagnosis/:sessionId`, `/repair-history`, `/providers`, and `/vision/*`.

## 6. Database

Relational PostgreSQL schema (`backend/src/db/schema.sql`) storing devices, diagnostic rules, repair benchmarks, providers, triage sessions, saved history, API response cache (`cache_entries`), and `user_profiles`. Full definitions in [`schema.md`](./schema.md).

## 7. Security & Secret Isolation

- All sensitive keys (`GROQ_API_KEY`, `GEMINI_API_KEY`, `SERPAPI_KEY`, `GOOGLE_PLACE_API`, `DATABASE_URL`) reside exclusively in `backend/.env` / server environment variables.
- Input payloads are validated with `zod` before reaching database queries or external APIs.
- Authenticated routes verify Firebase RS256 ID tokens while leaving core diagnostic and provider routes open for guest access.

## 8. Authentication & Authorization

- **Optional Guest Mode:** Anonymous/guest sessions can complete triage, view verdicts, and browse local shops without signing in.
- **Strict Sign-Up Enforcement:** Both **Google Sign-In** and **Phone OTP** reject unregistered accounts when triggered on the Login tab (`auth/account-not-registered`), directing first-time users to Sign Up first before logging in.
- **Phone Autofill:** Signed-in users sync `phone_number` into `user_profiles` so notifications and provider bookings auto-populate seamlessly.

## 9. Deployment Strategy

- **Frontend:** `npm run build` in `frontend/` followed by `firebase deploy --only hosting --project renewix-8a159`.
- **Backend + PostgreSQL:** Provisioned via `render.yaml` (`renewix-api` Node web service + free-tier `renewix-postgres`).

## 10. Testing Strategy

- `npm run build`: TypeScript + Vite production build verification across both workspaces.
- `npm run test:unit`: Deterministic unit tests (`backend/dist/tests/engines.test.js`) covering safety gates, Repairability Score math, and Repair-vs-Replace verdicts.
