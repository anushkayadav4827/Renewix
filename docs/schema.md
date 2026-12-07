# schema.md — Renewix

Open-source **PostgreSQL** relational database defined in `backend/src/db/schema.sql` (replaces the legacy DynamoDB single-table layout), with an automatic pre-seeded in-memory fallback when `DATABASE_URL` is omitted locally.

## 1. Table Design

| Table                | Primary Key                          | Key Indexes & Constraints                              | Purpose                                            |
| -------------------- | ------------------------------------ | ------------------------------------------------------ | -------------------------------------------------- |
| `devices`            | `device_id` (`TEXT`)                 | —                                                      | Device categories & `common_symptoms` (`JSONB`)    |
| `diagnostic_rules`   | `(device_id, rule_id)`               | `REFERENCES devices(device_id) ON DELETE CASCADE`      | Clinical questions, dangerous flags & possible issues |
| `repair_data`        | `(device_id, issue_id)`              | —                                                      | Benchmarked repair/replacement cost & usability data |
| `providers`          | `provider_id` (`TEXT`)               | `idx_providers_city` on `LOWER(city)`                  | Baseline local repair workshops                    |
| `diagnosis_sessions` | `session_id` (`TEXT`)                | `idx_sessions_user` on `(user_id, created_at DESC)`    | In-progress & completed diagnosis session state    |
| `repair_history`     | `id` (`SERIAL`)                      | `UNIQUE (user_id, session_id)`, `idx_history_user`     | User-saved diagnostic summaries                    |
| `cache_entries`      | `cache_key` (`TEXT`)                 | `idx_cache_expiry` on `(expires_at)`                   | TTL cache for SerpApi market prices & place queries|
| `user_profiles`      | `user_id` (`TEXT`)                   | `idx_user_profiles_email` on `LOWER(email)`            | Authenticated user name, email & phone number      |

## 2. Core Access Patterns

| # | Access Pattern | Implementation |
| --- | --- | --- |
| 1 | List all supported devices | `SELECT * FROM devices ORDER BY name` |
| 2 | Fetch rules for a device | `SELECT * FROM diagnostic_rules WHERE device_id = $1` |
| 3 | Lookup repair benchmark | `SELECT * FROM repair_data WHERE device_id = $1 AND issue_id = $2` |
| 4 | Save/update diagnosis session | `INSERT ... ON CONFLICT (session_id) DO UPDATE` on `diagnosis_sessions` |
| 5 | List user repair history | `SELECT * FROM repair_history WHERE user_id = $1 ORDER BY saved_at DESC` |
| 6 | Lookup user profile & phone | `SELECT * FROM user_profiles WHERE user_id = $1` |
| 7 | Query baseline providers by city | `SELECT * FROM providers WHERE LOWER(city) = LOWER($1)` |
| 8 | Cache market prices / places | `SELECT payload FROM cache_entries WHERE cache_key = $1 AND expires_at > NOW()` |

## 3. Relationships

- `diagnostic_rules` references `devices(device_id)` with `ON DELETE CASCADE`.
- `diagnosis_sessions` stores the complete `intake_data`, `answers`, `generated_questions`, and `result` JSONB payloads keyed by `session_id` and `user_id` (Firebase UID or guest ID).
- `repair_history` stores saved verdict snapshots scoped by `user_id` with uniqueness enforced per `(user_id, session_id)`.
- `user_profiles` stores optional `full_name`, `email`, and `phone_number` (verified or manually supplied) for notification autofill across the app.
