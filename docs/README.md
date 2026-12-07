# Renewix Docs Overview

**Repair Before Replacement.**

Renewix is an AI-assisted circular electronics decision platform helping users decide in under two minutes whether a damaged laptop, smartphone, or audio device should be repaired or replaced—backed by transparent repairability scoring, live GPS local repair shop discovery, and zero sales bias.

## Current Architecture

```
Browser SPA (React 18 + Vite 5 + Firebase Hosting: renewix-8a159.web.app)
   │  HTTPS + Firebase ID Token (or Guest X-Guest-Id)
   ▼
Express 5 REST API (backend/src/server.ts · Render via render.yaml)
   ├── Firebase Auth Verify → Email/Password, Phone SMS OTP, Google (x509 verify)
   ├── PostgreSQL (pg)      → devices, rules, repair_data, providers, sessions, history, profiles
   ├── Groq & Gemini AI     → server-side vision & diagnostic reasoning
   └── OSM + SerpApi/Places → accurate live geolocation & nearby repair shop lookup
```

Full architectural diagrams are in [`architecture.md`](./architecture.md).

## Documentation Guide

- [`architecture.md`](./architecture.md) — System architecture, auth flows, AI boundaries, and geolocation lookup
- [`schema.md`](./schema.md) — PostgreSQL 8-table schema (`backend/src/db/schema.sql`)
- [`TechSpec.md`](./TechSpec.md) — Technology stack, API routes, security, and deployment specs
- [`Documentation.md`](./Documentation.md) — Local development, Firebase Auth config, database seeding, and deployment
- [`memory.md`](./memory.md) — Application state, session persistence, and privacy model

## Quick Commands

```bash
npm install
npm run db:seed
npm run server:backend
npm run dev:frontend
npm run build
npm run test:unit
```
