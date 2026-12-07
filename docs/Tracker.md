# Tracker.md — Renewix

Status values: `DONE`, `IN PROGRESS`, `TODO`

| Task ID | Task | Status | Verification |
| --- | --- | --- | --- |
| T01 | Repo & workspace build tooling (`frontend` + `backend`) | DONE | `npm run build` passes |
| T02 | PostgreSQL 8-table schema (`schema.sql`) + in-memory fallback (`db.ts`) | DONE | Seed & queries verified |
| T03 | Seed script (`seedPostgres.ts`) for devices, rules, repair benchmarks & providers | DONE | `npm run db:seed` |
| T04 | Express 5 REST API (`server.ts`) replacing legacy AWS Lambda/API Gateway | DONE | All 16 endpoints active |
| T05 | Repairability & Repair-vs-Replace deterministic engines + Dangerous-symptom guard | DONE | `npm run test:unit` (22 tests) |
| T06 | Server-side AI Vision & Arbitration proxy (`GROQ_API_KEY`, `GEMINI_API_KEY`) | DONE | Zero client exposure verified |
| T07 | Live GPS + Nominatim / Overpass / SerpApi / Google Places shop lookup | DONE | Accurate coordinate queries |
| T08 | Zero-AWS migration & full deletion of legacy CloudFormation/S3/DynamoDB/Cognito stacks | DONE | Stacks removed from AWS `us-east-1` |
| T09 | Firebase Auth (Email/Password, Phone SMS OTP, Google) + x509 verification (`firebaseVerify.ts`) | DONE | Strict Sign-Up-First on Login |
| T10 | Show/Hide password toggles + auto-fetched user phone notifications + guest access | DONE | Synced with `user_profiles` |
| T11 | Firebase Hosting deployment (`https://renewix-8a159.web.app`) + Render config (`render.yaml`) | DONE | Live deployment active |
| T12 | Documentation & `README.md` update matching Zero-AWS architecture | DONE | Docs & `schema.md` updated |
