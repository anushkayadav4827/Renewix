# schema.md — Renewix (PostgreSQL)

Renewix uses an open-source **PostgreSQL** relational database defined in [`backend/src/db/schema.sql`](file:///c:/Users/Asus/Desktop/BACK2LIFE/backend/src/db/schema.sql), accessed through `pg` connection pooling in [`backend/src/lib/db.ts`](file:///c:/Users/Asus/Desktop/BACK2LIFE/backend/src/lib/db.ts). When `DATABASE_URL` is omitted locally, `db.ts` provides a seamless in-memory fallback.

---

## 1. Tables Overview

| Table | Primary Key | Purpose |
|---|---|---|
| `devices` | `device_id` | Supported device categories & common symptom codes |
| `diagnostic_rules` | `(device_id, rule_id)` | Structured diagnostic questionnaires, safety flags & candidate issues |
| `repair_data` | `(device_id, issue_id)` | Parts availability, complexity, cost benchmarks & remaining usability |
| `providers` | `provider_id` | Local repair service providers & contact metadata |
| `diagnosis_sessions` | `session_id` | Active and completed user/guest diagnostic sessions |
| `repair_history` | `id` (`UNIQUE (user_id, session_id)`) | Saved diagnostic outcomes and verdicts |
| `cache_entries` | `cache_key` | TTL-indexed JSON response cache for external API lookups |
| `user_profiles` | `user_id` | Authenticated user metadata & notification `phone_number` |

---

## 2. Indexes & Constraints

- **`diagnostic_rules.device_id`** references `devices(device_id) ON DELETE CASCADE`.
- **`idx_providers_city`** on `providers (LOWER(city))` for case-insensitive city lookup.
- **`idx_sessions_user`** on `diagnosis_sessions (user_id, created_at DESC)` for fast user/guest history lookup.
- **`idx_history_user`** on `repair_history (user_id, saved_at DESC)` with `UNIQUE (user_id, session_id)` to prevent duplicate saves.
- **`idx_cache_expiry`** on `cache_entries (expires_at)` for cache invalidation.

---

## 3. Core Column Reference

### `devices`
- `device_id TEXT PRIMARY KEY` (e.g., `laptop`, `smartphone`, `headphones`)
- `name TEXT NOT NULL`
- `icon TEXT NOT NULL DEFAULT 'smartphone'`
- `common_symptoms JSONB NOT NULL DEFAULT '[]'`

### `diagnostic_rules`
- `rule_id TEXT NOT NULL`, `device_id TEXT NOT NULL`
- `symptom_label TEXT NOT NULL`
- `questions JSONB NOT NULL DEFAULT '[]'`
- `dangerous_flags JSONB NOT NULL DEFAULT '[]'`
- `possible_issues JSONB NOT NULL DEFAULT '[]'`

### `repair_data`
- `device_id TEXT NOT NULL`, `issue_id TEXT NOT NULL`, `issue_label TEXT NOT NULL`
- `is_demo_data BOOLEAN NOT NULL DEFAULT FALSE`
- `parts_availability TEXT NOT NULL`, `repair_complexity TEXT NOT NULL`
- `repair_cost_min_inr INTEGER`, `repair_cost_max_inr INTEGER`
- `replacement_cost_min_inr INTEGER`, `replacement_cost_max_inr INTEGER`
- `expected_repair_time_days INTEGER DEFAULT 2`
- `expected_remaining_usability_years NUMERIC(4,2) DEFAULT 2.5`

### `providers`
- `provider_id TEXT PRIMARY KEY`, `name TEXT NOT NULL`, `city TEXT NOT NULL`
- `rating NUMERIC(3,2) DEFAULT 4.5`, `categories JSONB DEFAULT '[]'`
- `contact TEXT NOT NULL`, `phone TEXT`, `address TEXT`, `type TEXT`, `timing TEXT`, `maps_url TEXT`
- `verified BOOLEAN NOT NULL DEFAULT TRUE`

### `diagnosis_sessions`
- `session_id TEXT PRIMARY KEY`, `user_id TEXT NOT NULL`, `device_id TEXT NOT NULL`, `rule_id TEXT`
- `problem_text TEXT NOT NULL`, `intake_data JSONB`, `answers JSONB DEFAULT '{}'`
- `generated_questions JSONB DEFAULT '[]'`, `total_questions_asked INTEGER DEFAULT 0`
- `used_fallback_questions BOOLEAN DEFAULT FALSE`
- `status TEXT NOT NULL DEFAULT 'IN_PROGRESS'`, `result JSONB`
- `created_at TIMESTAMPTZ`, `updated_at TIMESTAMPTZ`

### `repair_history`
- `id SERIAL PRIMARY KEY`, `user_id TEXT NOT NULL`, `session_id TEXT NOT NULL`
- `device_id TEXT NOT NULL`, `issue_id TEXT NOT NULL`, `problem_text TEXT NOT NULL`
- `score INTEGER`, `decision TEXT`, `saved_at TIMESTAMPTZ DEFAULT NOW()`

### `user_profiles`
- `user_id TEXT PRIMARY KEY`, `email TEXT`, `full_name TEXT`, `phone_number TEXT`

---

## 4. Seeding & Migrations

Run the schema and seed script via:

```bash
npm run db:seed
```

The seed script ([`backend/src/scripts/seedPostgres.ts`](file:///c:/Users/Asus/Desktop/BACK2LIFE/backend/src/scripts/seedPostgres.ts)) applies [`backend/src/db/schema.sql`](file:///c:/Users/Asus/Desktop/BACK2LIFE/backend/src/db/schema.sql) and inserts baseline device catalogs, diagnostic rules, repair benchmarks, and provider records idempotently.
