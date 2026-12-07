# Renewix

**Repair Before Replacement.**

Renewix is a circular-electronics diagnostic and repair intelligence platform that helps users figure out whether a broken laptop, smartphone, tablet, or audio device is worth repairing before buying a replacement.

## Features

- Structured clinical symptom diagnosis + AI vision auto-detection
- Multimodal reasoning (`Groq` & `Gemini`) with deterministic Repairability Score (`0–100`)
- Live marketplace repair-vs-replace cost comparison (`SerpApi`)
- Dangerous-symptom safety interrupt (smoke/sparks/swollen battery -> urgent technician guidance)
- Live GPS & locality-aware local repair workshop discovery (`OpenStreetMap` + `SerpApi Google Maps` + `Google Places`)
- Optional Firebase Authentication (`Email/Password`, `Phone SMS OTP`, `Google Sign-In`) with guest access and saved PostgreSQL history

## Architecture

```
React 18 + Vite SPA (Firebase Hosting — Zero Client Secrets)
        │  HTTPS (Optional Firebase JWT)
        ▼
Express.js 5 API Server (Node 20 — Render)
   ├── Groq & Gemini       -> hardware vision inspection + symptom arbitration
   ├── PostgreSQL (pg)     -> devices, rules, repair benchmarks, profiles, history
   └── OSM + SerpApi/Places-> live market pricing + exact hyperlocal repair shops
```

Full diagrams in [`architecture.md`](./architecture.md).

## Tech Stack (Zero-AWS)

Firebase Hosting, Firebase Authentication, Express.js 5, PostgreSQL (`pg`), Groq SDK, Gemini Vision API, OpenStreetMap (Nominatim & Overpass), and SerpApi / Google Places.

## Setup

See [`Documentation.md`](./Documentation.md) for local and cloud setup instructions.

```bash
npm install
npm run db:seed            # optional: seed PostgreSQL tables from DATABASE_URL
npm run server:backend     # builds & starts Express API on port 3001
npm run dev:frontend       # starts Vite frontend on port 5173
```

## Deployment

```bash
# Frontend (Firebase Hosting)
cd frontend && npm run build && cd ..
firebase deploy --only hosting --project renewix-8a159

# Backend + PostgreSQL
# Deploy via Render Blueprint (`render.yaml`)
```

## Testing

```bash
npm run test:unit
```

## Project Structure

```
/frontend     React + TS + Vite SPA + Firebase Auth integration
/backend      Express.js 5 API server, PostgreSQL client, deterministic engines
/render.yaml  Render blueprint for Express API + PostgreSQL
/docs         Architecture, schema, setup & technical documentation
```
