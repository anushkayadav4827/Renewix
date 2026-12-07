# Renewix — Circular Electronics Repairability & Diagnostic Platform

**Renewix** helps consumers decide whether to **repair or replace** aging or damaged electronics using visual AI diagnostics, structured symptom interviews, repair-vs-replace financial & CO2 telemetry, and live verified local repair shop lookup.

- **Live Web App (Firebase Hosting):** `https://renewix-8a159.web.app`
- **Architecture:** Zero-AWS · Zero Client Secret Exposure · Express 5 + PostgreSQL + Firebase Auth

---

## Core Capabilities

1. **Zero-Sales-Bias Repairability Engine**: Scores repairability across parts availability, repair complexity, replacement cost, and environmental e-waste impact.
2. **AI Visual Inspection & Spec Detection**: Server-proxied computer vision (`qwen/qwen3.8-27b` via Groq with Gemini fallback) detects device models and physical damage from uploaded photos without exposing API keys in the browser.
3. **Interactive Diagnostic Interview & Market Arbitration**: Generates structured troubleshooting questions, repair verdicts, and live replacement comparisons (`openai/gpt-oss-120b` + SerpApi `google_shopping`).
4. **Live GPS & Verified Local Repair Network**: Uses browser geolocation paired with OpenStreetMap (`nominatim` reverse geocoding + `overpass` mirrors) and SerpApi/Google Places lookup to surface nearby repair shops accurately and open directions in Google Maps.
5. **Flexible Authentication & Guest Mode**:
   - **Email & Password**, **Phone Number (SMS OTP)**, and **Google Sign-In** via Firebase Authentication.
   - **Sign-Up-First Enforcement** on the Login tab (Email, Google, and Phone OTP verify `isNewUser` and block unregistered login attempts with user-friendly prompts).
   - **Show/Hide Password Toggle** (`Eye` / `EyeOff`) for Password and Confirm Password fields.
   - **Continue Without Login**: Full diagnostic access via scoped `X-Guest-Id` sessions—login is optional.
   - **Phone Notification Auto-Fetch**: Automatically loads saved user phone numbers from PostgreSQL (`user_profiles`) into price-drop alert and repair slot booking forms (or lets users type/update one manually).

---

## Architecture Overview

```
Browser (React 18 + Vite 5 + Tailwind CSS + Firebase Auth JS SDK v11)
   │
   ├──► Firebase Hosting (https://renewix-8a159.web.app)
   │       └─ Serves static SPA & dynamic /__/firebase/init.json (Zero VITE_* secrets)
   │
   └──► Express 5 REST API (backend/src/server.ts · Render via render.yaml)
           ├─ Firebase ID Token Verification (Google x509 certs via firebaseVerify.ts)
           ├─ PostgreSQL (pg pool via backend/src/db/schema.sql + in-memory dev fallback)
           ├─ AI Vision & LLM Arbitration (Groq + Gemini fallback, server-side keys only)
           └─ Maps & Market Lookup (OpenStreetMap Nominatim/Overpass + SerpApi + Google Places)
```

### Zero-Exposure Security Model
- **No `VITE_*` Secrets**: No API keys (`GROQ_API_KEY`, `GEMINI_API_KEY`, `SERPAPI_KEY`, `GOOGLE_PLACE_API`, or database URLs) are compiled into `frontend/dist/assets/*.js`.
- **Dynamic Firebase Init**: Production loads Firebase config from Firebase Hosting's runtime endpoint (`/__/firebase/init.json`); local development fetches safe public config from `GET /auth/config`.
- **Token Verification**: Authenticated API requests carry a Firebase ID token (`Authorization: Bearer <token>`), verified against Google's public x509 certificates in `backend/src/lib/firebaseVerify.ts`.

---

## Database Schema (PostgreSQL)

Defined in [`backend/src/db/schema.sql`](file:///c:/Users/Asus/Desktop/BACK2LIFE/backend/src/db/schema.sql) and managed through [`backend/src/lib/db.ts`](file:///c:/Users/Asus/Desktop/BACK2LIFE/backend/src/lib/db.ts) (with an automatic in-memory fallback when `DATABASE_URL` is unset in local development):

| Table | Purpose |
|---|---|
| `devices` | Supported electronics catalog, repairability scores, and specs |
| `diagnostic_rules` | Symptom trees and diagnostic branching rules |
| `repair_data` | Component failure costs and repair pricing benchmarks |
| `providers` | Verified local repair centers and service capabilities |
| `diagnosis_sessions` | Active & completed user/guest diagnostic sessions |
| `repair_history` | User repair logs, quotes, and outcomes |
| `cache_entries` | Response caching for expensive external lookups |
| `user_profiles` | User profile metadata including notification phone numbers |

---

## Backend API Endpoints (`backend/src/server.ts`)

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/health` | Service & database health check |
| `GET` | `/auth/config` | Safe Firebase Web configuration for local dev |
| `GET` | `/auth/profile` | Fetch authenticated user's profile & phone number |
| `POST` | `/auth/profile` | Create/update user profile & notification phone number |
| `GET` | `/devices` | List supported device models |
| `GET` | `/devices/:deviceId` | Fetch detailed repairability specs for a device |
| `GET` | `/providers` | Query repair shops by `device`, `city`, `lat`, `lng`, `brand` |
| `POST` | `/diagnosis/start` | Initialize a diagnostic session |
| `POST` | `/diagnosis/analyze` | Analyze symptoms & generate repair verdict |
| `POST` | `/diagnosis/market-verdict` | AI market arbitration & replacement comparison |
| `GET` | `/diagnosis/:id` | Retrieve a saved diagnostic session |
| `POST` | `/repair-history` | Record a repair or booking entry |
| `GET` | `/repair-history` | List user/guest repair history |
| `POST` | `/vision/inspect` | Vision model inspection endpoint |
| `POST` | `/vision/detect-specs` | Auto-detect device brand/model from photo |
| `POST` | `/vision/inspect-damage` | Identify physical damage severity from photo |

---

## Local Development Setup

### 1. Prerequisites
- **Node.js 20+** and **npm**
- **PostgreSQL 15+** (optional locally — backend falls back to in-memory data if `DATABASE_URL` is omitted)
- **Firebase Project** (`renewix-8a159`) with Email/Password, Phone, and Google providers enabled in Firebase Authentication

### 2. Environment Configuration
Copy [`.env.example`](file:///c:/Users/Asus/Desktop/BACK2LIFE/.env.example) to `.env` (and `backend/.env` if running backend standalone) and configure server-side keys:

```env
PORT=3001
DATABASE_URL=postgresql://user:password@localhost:5432/renewix
FIREBASE_PROJECT_ID=renewix-8a159
FIREBASE_WEB_API_KEY=your_firebase_web_api_key
GROQ_API_KEY=your_groq_api_key
GROQ_MODEL_ID=qwen/qwen3.8-27b
GEMINI_API_KEY=your_gemini_api_key
SERPAPI_KEY=your_serpapi_key
GOOGLE_PLACE_API=your_google_places_api_key
```

> Never commit `.env` or add `VITE_` prefixes to server API keys.

### 3. Install, Seed & Run
```bash
# Install all workspace dependencies
npm install

# Seed PostgreSQL tables (devices, rules, repair_data, providers)
npm run db:seed

# Start Backend API server (http://localhost:3001)
npm run server:backend

# Start Frontend dev server (in another terminal)
npm run dev:frontend
```

### 4. Build, Test & Deploy
```bash
# Build frontend and backend TypeScript bundles
npm run build

# Run unit tests
npm run test:unit

# Deploy frontend to Firebase Hosting
firebase deploy --only hosting --project renewix-8a159
```

Backend deployment to Render is pre-configured in [`render.yaml`](file:///c:/Users/Asus/Desktop/BACK2LIFE/render.yaml) (`renewix-api` web service + `renewix-postgres` managed PostgreSQL database).

---

## Project Structure

```
BACK2LIFE/
├── frontend/                  # React 18 + Vite 5 + Tailwind SPA
│   ├── src/
│   │   ├── lib/
│   │   │   ├── firebaseAuth.ts    # Firebase Email, Phone SMS OTP, Google + strict Login guard
│   │   │   └── ...                # Decision engines & API client
│   │   └── pages/
│   │       ├── Auth.tsx           # Login / Sign Up (Email, Phone OTP, Google, Guest)
│   │       ├── DiagnosticInterview.tsx
│   │       ├── ProviderNetwork.tsx
│   │       ├── ReplacementDeals.tsx
│   │       ├── ProfileSettings.tsx
│   │       └── AdminDashboard.tsx
│   └── firebase.json / .firebaserc
├── backend/                   # Express 5 REST API
│   └── src/
│       ├── db/schema.sql          # PostgreSQL schema (8 tables)
│       ├── lib/
│       │   ├── db.ts              # pg connection pool + in-memory fallback
│       │   └── firebaseVerify.ts  # Google x509 Firebase token verification
│       ├── handlers/              # Route handlers (diagnosis, devices, providers, vision, auth)
│       ├── scripts/seedPostgres.ts
│       └── server.ts              # Express 5 app entrypoint
├── docs/                      # Architecture, schema, & technical documentation
├── render.yaml                # Render Blueprint (API + PostgreSQL)
└── .env.example               # Server environment variable template
```

---

## Documentation Index
- [`docs/architecture.md`](file:///c:/Users/Asus/Desktop/BACK2LIFE/docs/architecture.md) — System diagrams & data flow
- [`docs/schema.md`](file:///c:/Users/Asus/Desktop/BACK2LIFE/docs/schema.md) — PostgreSQL relational schema reference
- [`docs/TechSpec.md`](file:///c:/Users/Asus/Desktop/BACK2LIFE/docs/TechSpec.md) — API contracts & security model
- [`docs/Documentation.md`](file:///c:/Users/Asus/Desktop/BACK2LIFE/docs/Documentation.md) — Detailed engineering overview
