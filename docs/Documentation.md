# Documentation.md — Renewix

## 1. Prerequisites

- **Node.js 20+** and **npm**
- **PostgreSQL 15+** (optional for quick local dev — backend automatically falls back to in-memory storage if `DATABASE_URL` is unset)
- **Firebase CLI** (`npm install -g firebase-tools`) for deploying frontend to Firebase Hosting (`renewix-8a159`)

## 2. Local Development

```bash
git clone <repo>
cd BACK2LIFE
npm install
npm run db:seed               # Applies schema.sql and seeds PostgreSQL tables
npm run server:backend        # Starts Express 5 REST API (http://localhost:3001)
npm run dev:frontend          # Starts Vite React SPA dev server
```

Frontend runs with zero client-side environment secret exposure (`VITE_*` variables are intentionally not used). Requests route automatically to `http://localhost:3001` locally or `https://renewix-api.onrender.com` in production.

## 3. Firebase Authentication Configuration

In Firebase Console for project `renewix-8a159` (**Authentication → Sign-in method**), ensure the following providers are enabled:
- **Email/Password**
- **Phone** (SMS OTP with invisible reCAPTCHA)
- **Google**

On Firebase Hosting (`https://renewix-8a159.web.app`), client Firebase configuration loads automatically from `/__/firebase/init.json`. Locally, the frontend fetches safe public configuration from `GET /auth/config`.

## 4. Environment Variables

All secrets are stored strictly server-side in root `.env` / `backend/.env` (never exposed to browser bundles). See [`.env.example`](file:///c:/Users/Asus/Desktop/BACK2LIFE/.env.example):

- `PORT` (default `3001`)
- `DATABASE_URL` (PostgreSQL connection string)
- `FIREBASE_PROJECT_ID` (`renewix-8a159`)
- `FIREBASE_WEB_API_KEY` (served via `/auth/config` for local dev only)
- `GROQ_API_KEY` and `GROQ_MODEL_ID` (`qwen/qwen3.8-27b`)
- `GEMINI_API_KEY` (Vision fallback)
- `SERPAPI_KEY` (`google_maps` & `google_shopping` live lookups)
- `GOOGLE_PLACE_API` (optional server-side Google Places enrichment)

**Frontend:** Zero client-side secrets. Zero `VITE_*` variables in `frontend/dist/assets/*.js`.

## 5. Database Setup

[`backend/src/db/schema.sql`](file:///c:/Users/Asus/Desktop/BACK2LIFE/backend/src/db/schema.sql) defines 8 PostgreSQL tables: `devices`, `diagnostic_rules`, `repair_data`, `providers`, `diagnosis_sessions`, `repair_history`, `cache_entries`, and `user_profiles`. Run `npm run db:seed` against your target `DATABASE_URL` before first launch.

## 6. Deployment

### Frontend (Firebase Hosting)
```bash
npm run build
firebase deploy --only hosting --project renewix-8a159
```

### Backend & Database (Render)
Deploy directly using [`render.yaml`](file:///c:/Users/Asus/Desktop/BACK2LIFE/render.yaml), which provisions `renewix-api` (Node.js 20 + Express 5) and `renewix-postgres` (Managed PostgreSQL). Configure the API keys in the Render service environment dashboard.

## 7. Testing & Verification

```bash
npm run build          # Builds frontend (Vite) and backend (TypeScript)
npm run test:unit      # Runs unit test suite (22 tests)
```

## 8. Security Checklist

- Zero `VITE_*` secrets or embedded third-party keys in compiled `frontend/dist/assets/*.js`.
- Firebase ID tokens verified on protected backend endpoints against Google public x509 certificates ([`backend/src/lib/firebaseVerify.ts`](file:///c:/Users/Asus/Desktop/BACK2LIFE/backend/src/lib/firebaseVerify.ts)).
- Login tab enforces Sign-Up-First across Email/Password, Google (`isNewUser` check), and Phone OTP.
- Guest access supported safely via scoped `X-Guest-Id` headers without storing PII.

## 9. Troubleshooting

- **Firebase `auth/unregistered-google` or `auth/unregistered-phone`:** Expected when clicking Login with a Google account or Phone number that has not completed Sign Up first. Switch to the Sign Up tab to register.
- **Firebase `auth/configuration-not-found`:** Ensure Email/Password, Phone, and Google providers are enabled in Firebase Authentication → Sign-in method.
- **CORS errors:** Confirm requests originate from `https://renewix-8a159.web.app` or local Vite dev ports allowed by `backend/src/server.ts`.
- **PostgreSQL unavailable locally:** Unset `DATABASE_URL` in `.env` to use the built-in in-memory store for quick local testing.
