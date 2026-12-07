# Documentation.md — Renewix

## 1. Prerequisites

- Node.js 20+, npm 10+
- Groq API key (`GROQ_API_KEY`) from [console.groq.com](https://console.groq.com)
- PostgreSQL 15+ (optional locally — backend falls back cleanly to pre-seeded in-memory mode if `DATABASE_URL` is omitted)
- Firebase CLI (`npm install -g firebase-tools`) for hosting deploys

## 2. Local Development

```bash
git clone <repo>
cd BACK2LIFE
npm install
npm run db:seed               # optional: loads seed data into PostgreSQL if DATABASE_URL is set
npm run server:backend        # builds & starts Express 5 server at http://localhost:3001
npm run dev:frontend          # Vite dev server, http://localhost:5173
```

Frontend runs with zero client-side environment exposure (`VITE_` secrets removed). API endpoints route to `http://localhost:3001` locally or the configured backend service in production.

## 3. Firebase Configuration

- Enable **Email/Password**, **Phone** (SMS OTP), and **Google** providers in **Firebase Console → Authentication → Sign-in method** for project `renewix-8a159`.
- Firebase Hosting automatically injects runtime config at `/__/firebase/init.json`; locally, the backend serves `GET /auth/config`.

## 4. Environment Variables

**Backend (`backend/.env`):**
- Required for AI diagnostics: `GROQ_API_KEY`, `GROQ_MODEL_ID=openai/gpt-oss-120b`
- Optional persistence & Firebase verification: `DATABASE_URL`, `FIREBASE_PROJECT_ID=renewix-8a159`, `FIREBASE_WEB_API_KEY`, `FIREBASE_AUTH_DOMAIN`
- Optional external integrations: `GEMINI_API_KEY`, `SERPAPI_KEY`, `GOOGLE_PLACE_API`
- **Frontend:** Zero-Exposure client architecture (no client `.env` or `VITE_` API secrets needed).

## 5. Database Setup (PostgreSQL)

Run `backend/src/db/schema.sql` (auto-initialized on startup by `backend/src/lib/db.ts` when `DATABASE_URL` is provided) and seed reference data with `npm run db:seed`.

## 6. Backend Server Setup

`backend/src/server.ts` serves all REST routes on Express 5 (`PORT=3001`), keeping all external API keys and JWT validation (`firebaseVerify.ts`) strictly server-side.

## 7. Deployment

```bash
# Build workspaces
npm run build

# Deploy Frontend to Firebase Hosting
firebase deploy --only hosting --project renewix-8a159

# Deploy Backend + PostgreSQL via Render Blueprint (`render.yaml`)
```

## 8. Testing

```bash
npm run build              # compiles backend & frontend TypeScript bundles
npm run test:unit          # runs deterministic scoring & verdict unit tests (backend)
```

## 9. Troubleshooting

- **Missing local Postgres:** Expected when developing quickly — leave `DATABASE_URL` unset and `db.ts` automatically runs in-memory with pre-seeded devices, rules, repair data, and providers.
- **`auth/account-not-registered` on Google/Phone Login:** Users must complete Sign Up first before logging in; guest mode ("Continue Without Login") works immediately without an account.
- **CORS errors in browser:** Confirm Firebase Hosting origin (`renewix-8a159.web.app`) and localhost origins are allowed in `backend/src/server.ts`.

## 10. Security

- Zero AWS SDKs or credentials anywhere in the repo.
- Zero `VITE_` secrets compiled into `frontend/dist/assets/*.js`.
- External API keys (`GROQ_API_KEY`, `GEMINI_API_KEY`, `SERPAPI_KEY`, `GOOGLE_PLACE_API`) stay strictly server-side.
