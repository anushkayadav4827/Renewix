# architecture.md — Renewix

## 1. High-Level Architecture

Renewix follows a **Zero-AWS**, modular web architecture powered by **Firebase Hosting**, **Firebase Authentication**, **Express.js 5**, and **PostgreSQL**:

```
┌──────────────────────────────────────────────┐
│     React 18 + Vite SPA (Firebase Hosting)   │
│  Home | Auth | Intake | Triage | Verdict |   │
│         Providers | Dashboard                │
└──────────────────────┬───────────────────────┘
                       │ HTTPS JSON (Optional Firebase JWT)
                       ▼
┌──────────────────────────────────────────────┐
│       Express.js 5 API Server (Node 20)      │
│  /auth/* | /devices | /diagnosis/* |         │
│  /repair-history | /providers | /vision/*    │
└───────┬──────────────────────┬───────────────┘
        │                      │
        ▼                      ▼
┌───────────────────┐  ┌──────────────────────────────────────┐
│ PostgreSQL (`pg`) │  │ External API Proxies (Server-Side)   │
│ • devices         │  │ • Groq / Gemini Vision & Arbitrage   │
│ • diagnostic_rules│  │ • SerpApi (Live Shopping & Maps)     │
│ • repair_data     │  │ • Google Places Text Search API      │
│ • diagnosis_sess. │  │ • OpenStreetMap (Nominatim/Overpass) │
│ • repair_history  │  └──────────────────────────────────────┘
│ • providers       │
│ • user_profiles   │
│ • cache_entries   │
└───────────────────┘
```

## 2. Component Architecture

- **Frontend (`frontend/`)**: React 18 + TypeScript + Vite SPA hosted on Firebase Hosting with zero `VITE_` secrets. Fetches Firebase runtime config via `/__/firebase/init.json` (production) or `/auth/config` (local).
- **Backend API (`backend/src/server.ts`)**: Express.js 5 TypeScript server exposing diagnostic orchestration, vision inspection proxies, hyperlocal shop lookup, and profile/history endpoints.
- **Deterministic Engines (`backend/src/lib/`)**: Pure TypeScript functions for safety checks, Repairability Score (`0–100`), financial Repair-vs-Replace comparison, and PostgreSQL (`db.ts`) with automatic in-memory fallback.

## 3. Cloud & Open-Source Architecture (Deployment View)

```mermaid
flowchart TB
    User[Browser / Mobile SPA] -->|HTTPS| FH[Firebase Hosting CDN]
    User -->|Auth: Email, SMS OTP, Google| FA[Firebase Authentication]
    User -->|REST API + Optional Bearer JWT| API[Express.js API - Render]
    API -->|RS256 JWKS Verify| FA
    API -->|pg Pool / SQL| PG[(PostgreSQL - Render)]
    API -->|Vision & Reasoning| AI[Groq & Gemini APIs]
    API -->|Live Pricing & Shops| Maps[SerpApi + Google Places + OpenStreetMap]
```

## 4. Frontend Flow

1. User opens Renewix on Firebase Hosting (login is **optional**; guest access works immediately).
2. If signing in via `/auth`, user chooses **Email & Password**, **Phone Number + SMS OTP**, or **Google Sign-In** (new accounts must register via Sign Up before logging in).
3. User uploads an image (optional) -> `/vision/detect-specs` & `/vision/inspect-damage` auto-populate device metadata.
4. User submits problem description & intake details -> `POST /diagnosis/start`.
5. Interactive yes/no triage answers -> `POST /diagnosis/analyze` -> displays **Repairability Score** & **Repair vs. Replace Verdict**.
6. `/providers` uses Browser Geolocation (OpenStreetMap Nominatim + Overpass / SerpApi / Google Places) to list verified nearby workshops with one-click Google Maps links.

## 5. Backend / Diagnostic Flow

```mermaid
sequenceDiagram
    participant FE as React SPA
    participant API as Express.js Server
    participant DB as PostgreSQL (pg)
    participant AI as Groq / Gemini API

    FE->>API: POST /diagnosis/start {deviceId, problemText, intake}
    API->>DB: Load device rules + safety flags
    API->>DB: Insert diagnosis_sessions (IN_PROGRESS)
    API-->>FE: {sessionId, questions, dangerousFlag}

    FE->>API: POST /diagnosis/analyze {sessionId, answers}
    API->>DB: Load session + repair_data benchmarks
    API->>AI: Structured JSON symptom & arbitrage analysis
    AI-->>API: {likelyIssue, explanation}
    API->>API: Run Deterministic Repairability & Verdict Engines
    API->>DB: Update diagnosis_sessions (COMPLETE, result)
    API-->>FE: {likelyIssue, score, comparison}
```

## 6. AI Flow (Groq & Gemini Boundary)

```mermaid
flowchart LR
    In[Symptom + Answers / Device Photo] --> AI[Groq / Gemini: Reasoning & Vision Only]
    AI --> Out[Structured JSON: likelyIssues, detectedSpecs, safetyWarning]
    Out --> Val{Zod schema valid?}
    Val -- no --> Retry[Fallback / Rule Match]
    Val -- yes --> Engine[Deterministic Repairability + Repair-vs-Replace Engines]
    Retry --> Engine
    Engine --> Result[Final result returned to user]
```

The AI never computes the Repairability Score blindly, never fabricates repair shop contacts, and all external API keys (`GROQ_API_KEY`, `GEMINI_API_KEY`, `SERPAPI_KEY`, `GOOGLE_PLACE_API`) remain strictly server-side.

## 7. Database Flow

Express routes read `devices`, `diagnostic_rules`, and `repair_data` to run clinical triage, store active triage state in `diagnosis_sessions`, persist saved reports in `repair_history`, sync user notification contact details in `user_profiles`, and cache SerpApi market/place results in `cache_entries`. If `DATABASE_URL` is omitted locally, `backend/src/lib/db.ts` falls back transparently to a pre-seeded in-memory dataset. See `schema.md` for full SQL table definitions.

## 8. Security & Secrets Flow

Frontend contains **zero** embedded credentials (`VITE_` API secrets were removed). Media inspection images are sent transiently as base64 payloads over HTTPS to `/vision/*` endpoints, processed server-side, and never require S3 buckets or pre-signed credentials.

## 9. Repair Provider Flow

`GET /providers` combines live GPS coordinates (`lat`, `lng`) or searched locality (`locationQuery`) with **OpenStreetMap Nominatim** (reverse/forward geocoding), **Overpass API**, **SerpApi Google Maps**, and **Google Places API**, merging with verified baseline `providers` records in PostgreSQL.

## 10. Authentication Flow

```mermaid
flowchart LR
    U[User] -->|Optional Sign-Up / Login| FA[Firebase Auth: Email, SMS OTP, Google]
    FA -->|RS256 ID Token| API[Express API - firebaseVerify.ts]
    U -->|Guest Mode - No Token Required| API
    API -->|Upsert Name, Email, Phone| PG[(user_profiles table)]
```

Login is optional across the entire platform. On `/auth`, Google Sign-In and Phone OTP enforce prior account creation when invoked in Login mode (`isNewUser` rejected with a prompt to Sign Up first).

## 11. Error Flow

Express route handlers wrap calls in Zod schema validation and `try/catch` blocks that map failures to clean JSON error responses without leaking stack traces or server credentials.

## 12. Security Flow

```mermaid
flowchart TB
    U[Browser] -->|HTTPS| FH[Firebase Hosting CDN]
    U -->|HTTPS + Optional Bearer JWT| API[Express.js Server]
    API -->|Zod Input Validation + RS256 Check| PG[(PostgreSQL)]
    API -->|Server-Only Env Keys| EXT[Groq / Gemini / SerpApi / Google Places]
```

## 13. Deployment Architecture

- **Frontend**: Deployed to **Firebase Hosting** (`firebase deploy --only hosting --project renewix-8a159`) serving the Vite production bundle with `/__/firebase/init.json` auto-config.
- **Backend + Database**: Defined in root `render.yaml` (`renewix-api` web service + `renewix-postgres` managed PostgreSQL), zero AWS resources required.

## 14. Stack Choices — Rationale

| Service / Tool         | Why it's used                                                  | Required in Prod? |
| ---------------------- | -------------------------------------------------------------- | ----------------- |
| Firebase Hosting       | Fast global HTTPS CDN + automatic `/__/firebase/init.json`     | Yes               |
| Firebase Auth          | Built-in Email/Password, SMS Phone OTP, and Google Sign-In     | Yes               |
| Express.js 5 (Node 20) | Lightweight REST API & secure proxy for all AI/Maps keys       | Yes               |
| PostgreSQL (`pg`)      | Open-source relational storage for profiles, history & rules   | Yes (in-mem local)|
| Groq & Gemini APIs     | Fast reasoning (`gpt-oss-120b`) + multimodal device inspection | Yes               |
| OpenStreetMap + SerpApi| Accurate GPS geocoding, local workshops & live pricing         | Recommended       |
