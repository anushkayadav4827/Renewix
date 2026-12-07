-- Renewix PostgreSQL Schema (100% Open-Source Relational Database)
-- Replaces legacy AWS DynamoDB single-table layout

CREATE TABLE IF NOT EXISTS devices (
  device_id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  icon TEXT NOT NULL DEFAULT 'smartphone',
  common_symptoms JSONB NOT NULL DEFAULT '[]'::jsonb
);

CREATE TABLE IF NOT EXISTS diagnostic_rules (
  rule_id TEXT NOT NULL,
  device_id TEXT NOT NULL REFERENCES devices(device_id) ON DELETE CASCADE,
  symptom_label TEXT NOT NULL,
  questions JSONB NOT NULL DEFAULT '[]'::jsonb,
  dangerous_flags JSONB NOT NULL DEFAULT '[]'::jsonb,
  possible_issues JSONB NOT NULL DEFAULT '[]'::jsonb,
  PRIMARY KEY (device_id, rule_id)
);

CREATE TABLE IF NOT EXISTS repair_data (
  device_id TEXT NOT NULL,
  issue_id TEXT NOT NULL,
  issue_label TEXT NOT NULL,
  is_demo_data BOOLEAN NOT NULL DEFAULT FALSE,
  parts_availability TEXT NOT NULL,
  repair_complexity TEXT NOT NULL,
  repair_cost_min_inr INTEGER NOT NULL,
  repair_cost_max_inr INTEGER NOT NULL,
  replacement_cost_min_inr INTEGER NOT NULL,
  replacement_cost_max_inr INTEGER NOT NULL,
  expected_repair_time_days INTEGER NOT NULL DEFAULT 2,
  expected_remaining_usability_years NUMERIC(4,2) NOT NULL DEFAULT 2.5,
  PRIMARY KEY (device_id, issue_id)
);

CREATE TABLE IF NOT EXISTS providers (
  provider_id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  city TEXT NOT NULL,
  rating NUMERIC(3,2) NOT NULL DEFAULT 4.5,
  categories JSONB NOT NULL DEFAULT '[]'::jsonb,
  contact TEXT NOT NULL,
  phone TEXT,
  address TEXT,
  type TEXT,
  timing TEXT,
  maps_url TEXT,
  verified BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE INDEX IF NOT EXISTS idx_providers_city ON providers (LOWER(city));

CREATE TABLE IF NOT EXISTS diagnosis_sessions (
  session_id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  device_id TEXT NOT NULL,
  rule_id TEXT,
  problem_text TEXT NOT NULL,
  intake_data JSONB,
  answers JSONB NOT NULL DEFAULT '{}'::jsonb,
  generated_questions JSONB NOT NULL DEFAULT '[]'::jsonb,
  total_questions_asked INTEGER NOT NULL DEFAULT 0,
  used_fallback_questions BOOLEAN NOT NULL DEFAULT FALSE,
  status TEXT NOT NULL DEFAULT 'IN_PROGRESS',
  result JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_sessions_user ON diagnosis_sessions (user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS repair_history (
  id SERIAL PRIMARY KEY,
  user_id TEXT NOT NULL,
  session_id TEXT NOT NULL,
  device_id TEXT NOT NULL,
  issue_id TEXT NOT NULL,
  problem_text TEXT NOT NULL,
  score INTEGER,
  decision TEXT,
  saved_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, session_id)
);

CREATE INDEX IF NOT EXISTS idx_history_user ON repair_history (user_id, saved_at DESC);

CREATE TABLE IF NOT EXISTS cache_entries (
  cache_key TEXT PRIMARY KEY,
  payload JSONB NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_cache_expiry ON cache_entries (expires_at);

CREATE TABLE IF NOT EXISTS user_profiles (
  user_id TEXT PRIMARY KEY,
  email TEXT,
  full_name TEXT,
  phone_number TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_user_profiles_email ON user_profiles (LOWER(email));
