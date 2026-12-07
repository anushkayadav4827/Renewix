# architecture.md — Renewix

## 1. Architectural Principles

- **Zero-AWS & Open-Source Stack**: No AWS services (no Lambda, DynamoDB, Cognito, S3, CloudFront, API Gateway, or Bedrock). Uses Firebase Hosting + Firebase Auth for identity/SPA delivery, Express 5 on Node.js 20 for the REST API, and PostgreSQL (`pg`) for persistence.
- **Zero Client-Side Secret Exposure**: Zero `VITE_*` API keys or secrets exist in `frontend/dist/assets/*.js`. All AI, map, and database credentials live strictly in server environment variables.
- **Zero-Sales-Bias Deterministic Engines**: AI handles visual inspection, symptom classification, and market context synthesis only; repairability scoring and repair-vs-replace verdicts are deterministic TypeScript calculations backed by `repair_data`.
- **Optional Authentication & Guest Access**: Full diagnostic functionality works without login via scoped guest sessions (`X-Guest-Id`). Users can sign up/sign in via Email/Password, Phone SMS OTP, or Google.

---

## 2. High-Level System Architecture

```mermaid
flowchart TB
    Browser["Browser SPA (React 18 + Vite 5 + Tailwind CSS)"]
    FH["Firebase Hosting (renewix-8a159.web.app)\nStatic SPA + /__/firebase/init.json"]
    FA["Firebase Authentication\nEmail/Password · Phone SMS OTP · Google"]
    API["Express 5 REST API (backend/src/server.ts)\nHosted on Render (render.yaml)"]
    PG[("PostgreSQL (backend/src/db/schema.sql)\n+ In-Memory Fallback when DATABASE_URL unset")]
    AI["Groq & Gemini Vision/LLM\n(Server-Side Keys Only)"]
    Maps["OpenStreetMap + SerpApi + Google Places\n(Live GPS & Local Repair Discovery)"]

    Browser -->|HTTPS| FH
    Browser -->|Sign Up / Sign In / OTP| FA
    Browser -->|HTTPS + Bearer ID Token or X-Guest-Id| API
    API -->|x509 Cert Verify via firebaseVerify.ts| FA
    API -->|pg Pool| PG
    API -->|Server Proxy| AI
    API -->|Server Proxy| Maps
```

---

## 3. Authentication & Strict Sign-Up Flow

```mermaid
flowchart LR
    U[User on /auth] -->|Sign Up tab| SU["Email / Phone SMS OTP / Google"]
    U -->|Login tab| LG["Email / Phone SMS OTP / Google"]
    U -->|Optional| Guest["Continue Without Login (X-Guest-Id)"]

    SU --> Create["Create Account + Save Profile to PostgreSQL (user_profiles)"]
    LG --> Check{"Existing Account?"}
    Check -- "Google / Phone: isNewUser=true" --> Reject["Delete auto-created user, sign out, prompt Sign Up first"]
    Check -- "Verified Existing User" --> Token["Issue Firebase ID Token -> Sync Profile & Phone"]
    Token --> API["Express API (firebaseVerify.ts)"]
    Guest --> API
```

- **Login Guard (`frontend/src/lib/firebaseAuth.ts`)**: When signing in on the Login tab via Google or Phone SMS OTP, `getAdditionalUserInfo(cred)?.isNewUser` is checked immediately. If true, the auto-created user record is deleted, signed out, and a friendly error (`auth/unregistered-google` / `auth/unregistered-phone`) directs the user to Sign Up first.
- **Phone Number Notification Sync**: Authenticated users' phone numbers are stored in `user_profiles` and automatically pre-filled in Price Drop alert and booking forms (`ReplacementDeals.tsx`, `ProviderNetwork.tsx`, `ProfileSettings.tsx`).

---

## 4. AI & Diagnostic Flow (Safety & Deterministic Boundaries)

```mermaid
flowchart LR
    Input["Device + Symptoms + Answers (JSON)"] --> Safety{"Dangerous Symptom Check"}
    Safety -- "Swollen battery / Smoke / Sparks" --> Urgent["Immediate Safety Stop Screen"]
    Safety -- Safe --> AI["Groq Vision/LLM (+ Gemini Fallback)"]
    AI --> Zod["Server-side Response Validation + Fallback Rules"]
    Zod --> Score["Deterministic repairabilityEngine + repairVsReplaceEngine"]
    Score --> DB[("PostgreSQL diagnosis_sessions")]
    DB --> Client["Score, Cost Comparison & Market Verdict"]
```

- **Vision Inspection**: `/vision/inspect`, `/vision/detect-specs`, and `/vision/inspect-damage` run on Express (`backend/src/server.ts`) using server-side `GROQ_API_KEY` (`qwen/qwen3.8-27b`) and `GEMINI_API_KEY` fallback.
- **Market Arbitration**: `/diagnosis/market-verdict` combines Groq LLM (`openai/gpt-oss-120b`) with live replacement pricing via SerpApi (`google_shopping`).

---

## 5. Local Repair Network & Live Geolocation Flow

1. Browser requests GPS coordinates (`navigator.geolocation`) and triggers reverse geocoding + nearby shop queries.
2. OpenStreetMap **Nominatim** (high-precision zoom 18) and **Overpass** mirrors + **SerpApi (`google_maps`)** / optional server-side **Google Places API** resolve nearby repair centers around the user's true coordinates or searched locality.
3. Users can open exact shop pins and turn-by-turn directions directly in Google Maps or book a repair slot using their auto-fetched profile phone number.

---

## 6. Deployment Topology

| Component | Service | Configuration |
|---|---|---|
| **Frontend SPA** | Firebase Hosting (`renewix-8a159`) | `firebase deploy --only hosting --project renewix-8a159` |
| **Authentication** | Firebase Auth | Email/Password, Phone OTP, Google; initialized from `/__/firebase/init.json` |
| **Backend API** | Render Web Service (`renewix-api`) | Defined in `render.yaml` (`node backend/dist/server.js`) |
| **Database** | Render Managed PostgreSQL (`renewix-postgres`) | Connected via `DATABASE_URL`; initialized with `backend/src/db/schema.sql` & `npm run db:seed` |
