# Rules.md — Renewix

## Platform & Infrastructure Rules

- **Zero-AWS Policy:** Do not introduce AWS SDK dependencies, Lambda, DynamoDB, Cognito, S3, CloudFront, API Gateway, or Bedrock. Keep the stack open-source/portable: Express 5 REST API, PostgreSQL (`pg`), Firebase Hosting + Firebase Auth, and Render (`render.yaml`).
- **Zero Client Secrets:** Never prefix server API keys (`GROQ_API_KEY`, `GEMINI_API_KEY`, `SERPAPI_KEY`, `GOOGLE_PLACE_API`, `DATABASE_URL`) with `VITE_` or expose them in browser bundles.

## Coding Rules

- TypeScript strict mode across frontend and backend.
- Keep business scoring/comparison logic deterministic in `backend/src/lib/` (`repairabilityEngine.ts`, `repairVsReplaceEngine.ts`, `dangerousSymptomCheck.ts`).
- Do not commit secrets, `.env` files, or dead commented-out credential blocks.

## AI & Safety Rules

- Dangerous-symptom detection (`dangerousSymptomCheck.ts`) must run **before** any LLM/AI call.
- AI reasoning (Groq / Gemini) proposes likely issues, visual damage observations, and follow-up questions only—it never fabricates repairability scores or provider lists.
- Never show unvalidated/broken AI output directly; always preserve safe fallback behavior.

## Security & Authentication Rules

- HTTPS everywhere (`https://renewix-8a159.web.app` + Express API on Render).
- Verify Firebase ID tokens server-side against Google's public x509 certificates ([`firebaseVerify.ts`](file:///c:/Users/Asus/Desktop/BACK2LIFE/backend/src/lib/firebaseVerify.ts)).
- Login tab enforces Sign-Up-First across Email/Password, Google (`isNewUser` rejection), and Phone SMS OTP.
- Guest access (`X-Guest-Id`) must always remain available without forcing login.

## Database Rules

- Relational PostgreSQL schema in [`backend/src/db/schema.sql`](file:///c:/Users/Asus/Desktop/BACK2LIFE/backend/src/db/schema.sql) with an in-memory local fallback when `DATABASE_URL` is omitted.
- Store user notification phone numbers in `user_profiles.phone_number` for automatic alert/booking pre-fill.

## Testing Rules

- Run `npm run build` and `npm run test:unit` after every backend or frontend change.
- Scan `frontend/dist/assets/*.js` after every build to confirm zero secret leakage.
