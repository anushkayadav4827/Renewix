import { Pool } from 'pg';
import fs from 'fs';
import path from 'path';

export interface DeviceRecord {
  deviceId: string;
  name: string;
  icon: string;
  commonSymptoms: string[];
}

export interface DiagnosticRuleRecord {
  deviceId: string;
  ruleId: string;
  symptomLabel: string;
  questions: Array<{ id: string; text: string; expectedSignal?: 'yes' | 'no' }>;
  dangerousFlags: string[];
  possibleIssues: string[];
}

export interface RepairDataRecord {
  deviceId: string;
  issueId: string;
  issueLabel: string;
  isDemoData: boolean;
  partsAvailability: 'GOOD' | 'MEDIUM' | 'POOR';
  repairComplexity: 'LOW' | 'MEDIUM' | 'HIGH';
  repairCostMinINR: number;
  repairCostMaxINR: number;
  replacementCostMinINR: number;
  replacementCostMaxINR: number;
  expectedRepairTimeDays: number;
  expectedRemainingUsabilityYears: number;
}

export interface ProviderRecord {
  providerId: string;
  isMockData: boolean;
  name: string;
  city: string;
  rating: number;
  categories: string[];
  contact: string;
  phone?: string;
  address?: string;
  type?: string;
  timing?: string;
  mapsUrl?: string;
  verified?: boolean;
}

export interface SessionRecord {
  sessionId: string;
  userId: string;
  deviceId: string;
  ruleId?: string;
  problemText: string;
  intakeData?: any;
  answers: Record<string, boolean>;
  generatedQuestions?: any[];
  totalQuestionsAsked?: number;
  usedFallbackQuestions?: boolean;
  status: 'IN_PROGRESS' | 'COMPLETE' | 'FAILED';
  result?: any;
  createdAt: string;
}

export interface HistoryRecord {
  userId: string;
  sessionId: string;
  deviceId: string;
  issueId: string;
  problemText: string;
  score?: number;
  decision?: string;
  savedAt: string;
}

export interface UserProfileRecord {
  userId: string;
  email?: string;
  fullName?: string;
  phoneNumber?: string;
  updatedAt: string;
}

// ─── Seed File Loader ──────────────────────────────────────────────────────────

function resolveSeedDir(): string {
  const candidates = [
    path.resolve(__dirname, '../../../data/seed'),
    path.resolve(__dirname, '../../data/seed'),
    path.resolve(process.cwd(), 'data/seed'),
    path.resolve(process.cwd(), '../data/seed'),
  ];
  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, 'devices.json'))) return dir;
  }
  return candidates[0];
}

function readJsonSeed<T>(fileName: string): T[] {
  const seedPath = path.join(resolveSeedDir(), fileName);
  if (!fs.existsSync(seedPath)) return [];
  try {
    return JSON.parse(fs.readFileSync(seedPath, 'utf-8'));
  } catch (err) {
    console.warn(`[db] Failed reading seed ${fileName}:`, err);
    return [];
  }
}

// ─── PostgreSQL Connection & In-Memory Fallback ──────────────────────────────

let pool: Pool | null = null;
let usePostgres = false;
let initialized = false;

// In-memory store used automatically when DATABASE_URL is not configured locally
const memDevices = new Map<string, DeviceRecord>();
const memRules = new Map<string, DiagnosticRuleRecord[]>();
const memRepairData = new Map<string, RepairDataRecord>();
const memProviders: ProviderRecord[] = [];
const memSessions = new Map<string, SessionRecord>();
const memHistory = new Map<string, HistoryRecord[]>();
const memCache = new Map<string, { payload: any; expiresAt: number }>();
const memProfiles = new Map<string, UserProfileRecord>();

function loadInMemorySeeds() {
  if (memDevices.size > 0) return;

  const rawDevices = readJsonSeed<any>('devices.json');
  for (const d of rawDevices) {
    memDevices.set(d.deviceId, {
      deviceId: d.deviceId,
      name: d.name,
      icon: d.icon || d.deviceId,
      commonSymptoms: d.commonSymptoms || [],
    });
  }

  const rawRules = readJsonSeed<any>('diagnosticRules.json');
  for (const r of rawRules) {
    const devId = (r.PK || '').replace('DEVICE#', '') || r.deviceId;
    if (!devId) continue;
    const list = memRules.get(devId) || [];
    list.push({
      deviceId: devId,
      ruleId: r.ruleId,
      symptomLabel: r.symptomLabel,
      questions: r.questions || [],
      dangerousFlags: r.dangerousFlags || [],
      possibleIssues: r.possibleIssues || [],
    });
    memRules.set(devId, list);
  }

  const rawRepair = readJsonSeed<any>('repairData.json');
  for (const rep of rawRepair) {
    const devId = (rep.PK || '').replace('DEVICE#', '') || rep.deviceId;
    if (!devId || !rep.issueId) continue;
    memRepairData.set(`${devId}::${rep.issueId}`, {
      deviceId: devId,
      issueId: rep.issueId,
      issueLabel: rep.issueLabel,
      isDemoData: !!rep.isDemoData,
      partsAvailability: rep.partsAvailability,
      repairComplexity: rep.repairComplexity,
      repairCostMinINR: Number(rep.repairCostMinINR) || 0,
      repairCostMaxINR: Number(rep.repairCostMaxINR) || 0,
      replacementCostMinINR: Number(rep.replacementCostMinINR) || 0,
      replacementCostMaxINR: Number(rep.replacementCostMaxINR) || 0,
      expectedRepairTimeDays: Number(rep.expectedRepairTimeDays) || 2,
      expectedRemainingUsabilityYears: Number(rep.expectedRemainingUsabilityYears) || 2.5,
    });
  }

  const rawProviders = readJsonSeed<any>('providers.json');
  for (const p of rawProviders) {
    memProviders.push({
      providerId: p.providerId,
      isMockData: !!p.isMockData,
      name: (p.name || '').replace(/\s*\(Demo\)/gi, '').trim(),
      city: p.city || 'Bengaluru',
      rating: Number(p.rating) || 4.5,
      categories: p.categories || ['smartphone'],
      contact: p.contact || '',
      phone: p.phone,
      address: p.address || p.contact,
      type: p.type,
      timing: p.timing,
      mapsUrl: p.mapsUrl,
      verified: p.verified ?? true,
    });
  }

  console.info(
    `[db] In-memory store initialized: ${memDevices.size} devices, ${memRepairData.size} repair profiles, ${memProviders.length} providers.`
  );
}

export async function initDatabase(): Promise<void> {
  if (initialized) return;

  const dbUrl = process.env.DATABASE_URL;
  if (!dbUrl) {
    console.info('[db] DATABASE_URL not set — using built-in in-memory store (zero-config local mode).');
    loadInMemorySeeds();
    usePostgres = false;
    initialized = true;
    return;
  }

  try {
    const needsSsl = !dbUrl.includes('localhost') && !dbUrl.includes('127.0.0.1');
    pool = new Pool({
      connectionString: dbUrl,
      ssl: needsSsl ? { rejectUnauthorized: false } : undefined,
      max: 10,
      idleTimeoutMillis: 30000,
    });

    await pool.query('SELECT 1');

    // Run schema creation
    const schemaCandidates = [
      path.resolve(__dirname, '../db/schema.sql'),
      path.resolve(__dirname, '../../src/db/schema.sql'),
    ];
    let schemaSql = '';
    for (const p of schemaCandidates) {
      if (fs.existsSync(p)) {
        schemaSql = fs.readFileSync(p, 'utf-8');
        break;
      }
    }

    if (schemaSql) {
      await pool.query(schemaSql);
    }

    // Auto-seed PostgreSQL if empty
    const countRes = await pool.query('SELECT COUNT(*)::int AS cnt FROM devices');
    if ((countRes.rows[0]?.cnt || 0) === 0) {
      await seedPostgresData();
    }

    usePostgres = true;
    initialized = true;
    console.info('[db] PostgreSQL connected & schema verified.');
  } catch (err) {
    console.error('[db] PostgreSQL connection failed, falling back to in-memory store:', (err as Error).message);
    loadInMemorySeeds();
    usePostgres = false;
    initialized = true;
  }
}

export async function seedPostgresData(): Promise<void> {
  if (!pool) return;
  console.info('[db] Seeding PostgreSQL database from data/seed/*.json...');

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const rawDevices = readJsonSeed<any>('devices.json');
    for (const d of rawDevices) {
      await client.query(
        `INSERT INTO devices (device_id, name, icon, common_symptoms)
         VALUES ($1, $2, $3, $4::jsonb)
         ON CONFLICT (device_id) DO UPDATE SET name = EXCLUDED.name, icon = EXCLUDED.icon, common_symptoms = EXCLUDED.common_symptoms`,
        [d.deviceId, d.name, d.icon || d.deviceId, JSON.stringify(d.commonSymptoms || [])]
      );
    }

    const rawRules = readJsonSeed<any>('diagnosticRules.json');
    for (const r of rawRules) {
      const devId = (r.PK || '').replace('DEVICE#', '') || r.deviceId;
      if (!devId || !r.ruleId) continue;
      await client.query(
        `INSERT INTO diagnostic_rules (rule_id, device_id, symptom_label, questions, dangerous_flags, possible_issues)
         VALUES ($1, $2, $3, $4::jsonb, $5::jsonb, $6::jsonb)
         ON CONFLICT (device_id, rule_id) DO UPDATE
           SET symptom_label = EXCLUDED.symptom_label, questions = EXCLUDED.questions, dangerous_flags = EXCLUDED.dangerous_flags, possible_issues = EXCLUDED.possible_issues`,
        [
          r.ruleId,
          devId,
          r.symptomLabel,
          JSON.stringify(r.questions || []),
          JSON.stringify(r.dangerousFlags || []),
          JSON.stringify(r.possibleIssues || []),
        ]
      );
    }

    const rawRepair = readJsonSeed<any>('repairData.json');
    for (const rep of rawRepair) {
      const devId = (rep.PK || '').replace('DEVICE#', '') || rep.deviceId;
      if (!devId || !rep.issueId) continue;
      await client.query(
        `INSERT INTO repair_data (device_id, issue_id, issue_label, is_demo_data, parts_availability, repair_complexity, repair_cost_min_inr, repair_cost_max_inr, replacement_cost_min_inr, replacement_cost_max_inr, expected_repair_time_days, expected_remaining_usability_years)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
         ON CONFLICT (device_id, issue_id) DO UPDATE SET issue_label = EXCLUDED.issue_label, repair_cost_min_inr = EXCLUDED.repair_cost_min_inr, repair_cost_max_inr = EXCLUDED.repair_cost_max_inr`,
        [
          devId,
          rep.issueId,
          rep.issueLabel,
          !!rep.isDemoData,
          rep.partsAvailability || 'MEDIUM',
          rep.repairComplexity || 'MEDIUM',
          Number(rep.repairCostMinINR) || 0,
          Number(rep.repairCostMaxINR) || 0,
          Number(rep.replacementCostMinINR) || 0,
          Number(rep.replacementCostMaxINR) || 0,
          Number(rep.expectedRepairTimeDays) || 2,
          Number(rep.expectedRemainingUsabilityYears) || 2.5,
        ]
      );
    }

    const rawProviders = readJsonSeed<any>('providers.json');
    for (const p of rawProviders) {
      await client.query(
        `INSERT INTO providers (provider_id, name, city, rating, categories, contact, phone, address, type, timing, maps_url, verified)
         VALUES ($1,$2,$3,$4,$5::jsonb,$6,$7,$8,$9,$10,$11,$12)
         ON CONFLICT (provider_id) DO UPDATE SET name = EXCLUDED.name, city = EXCLUDED.city, rating = EXCLUDED.rating`,
        [
          p.providerId,
          (p.name || '').replace(/\s*\(Demo\)/gi, '').trim(),
          p.city || 'Bengaluru',
          Number(p.rating) || 4.5,
          JSON.stringify(p.categories || ['smartphone']),
          p.contact || '',
          p.phone || null,
          p.address || p.contact || null,
          p.type || null,
          p.timing || null,
          p.mapsUrl || null,
          p.verified ?? true,
        ]
      );
    }

    await client.query('COMMIT');
    console.info('[db] PostgreSQL seeded successfully.');
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('[db] PostgreSQL seed failed:', err);
    throw err;
  } finally {
    client.release();
  }
}

// ─── Domain Data Access Functions ────────────────────────────────────────────

export async function getAllDevices(): Promise<DeviceRecord[]> {
  await initDatabase();
  if (!usePostgres || !pool) {
    return Array.from(memDevices.values());
  }
  const res = await pool.query('SELECT device_id, name, icon, common_symptoms FROM devices ORDER BY name ASC');
  return res.rows.map((r) => ({
    deviceId: r.device_id,
    name: r.name,
    icon: r.icon,
    commonSymptoms: r.common_symptoms || [],
  }));
}

export async function getDeviceById(deviceId: string): Promise<DeviceRecord | null> {
  await initDatabase();
  if (!usePostgres || !pool) {
    return memDevices.get(deviceId) || null;
  }
  const res = await pool.query('SELECT device_id, name, icon, common_symptoms FROM devices WHERE device_id = $1', [deviceId]);
  if (res.rows.length === 0) return null;
  const r = res.rows[0];
  return {
    deviceId: r.device_id,
    name: r.name,
    icon: r.icon,
    commonSymptoms: r.common_symptoms || [],
  };
}

export async function getRulesForDevice(deviceId: string): Promise<DiagnosticRuleRecord[]> {
  await initDatabase();
  if (!usePostgres || !pool) {
    return memRules.get(deviceId) || [];
  }
  const res = await pool.query(
    'SELECT device_id, rule_id, symptom_label, questions, dangerous_flags, possible_issues FROM diagnostic_rules WHERE device_id = $1',
    [deviceId]
  );
  return res.rows.map((r) => ({
    deviceId: r.device_id,
    ruleId: r.rule_id,
    symptomLabel: r.symptom_label,
    questions: r.questions || [],
    dangerousFlags: r.dangerous_flags || [],
    possibleIssues: r.possible_issues || [],
  }));
}

export async function getRuleById(deviceId: string, ruleId: string): Promise<DiagnosticRuleRecord | null> {
  await initDatabase();
  if (!usePostgres || !pool) {
    return (memRules.get(deviceId) || []).find((r) => r.ruleId === ruleId) || null;
  }
  const res = await pool.query(
    'SELECT device_id, rule_id, symptom_label, questions, dangerous_flags, possible_issues FROM diagnostic_rules WHERE device_id = $1 AND rule_id = $2',
    [deviceId, ruleId]
  );
  if (res.rows.length === 0) return null;
  const r = res.rows[0];
  return {
    deviceId: r.device_id,
    ruleId: r.rule_id,
    symptomLabel: r.symptom_label,
    questions: r.questions || [],
    dangerousFlags: r.dangerous_flags || [],
    possibleIssues: r.possible_issues || [],
  };
}

export async function getRepairData(deviceId: string, issueId: string): Promise<RepairDataRecord | null> {
  await initDatabase();
  if (!usePostgres || !pool) {
    return memRepairData.get(`${deviceId}::${issueId}`) || null;
  }
  const res = await pool.query('SELECT * FROM repair_data WHERE device_id = $1 AND issue_id = $2', [deviceId, issueId]);
  if (res.rows.length === 0) return null;
  const r = res.rows[0];
  return {
    deviceId: r.device_id,
    issueId: r.issue_id,
    issueLabel: r.issue_label,
    isDemoData: r.is_demo_data,
    partsAvailability: r.parts_availability,
    repairComplexity: r.repair_complexity,
    repairCostMinINR: Number(r.repair_cost_min_inr),
    repairCostMaxINR: Number(r.repair_cost_max_inr),
    replacementCostMinINR: Number(r.replacement_cost_min_inr),
    replacementCostMaxINR: Number(r.replacement_cost_max_inr),
    expectedRepairTimeDays: Number(r.expected_repair_time_days),
    expectedRemainingUsabilityYears: Number(r.expected_remaining_usability_years),
  };
}

export async function getSeedProviders(deviceId: string, city?: string): Promise<ProviderRecord[]> {
  await initDatabase();
  if (!usePostgres || !pool) {
    return memProviders.filter((p) => {
      const catMatch = p.categories.includes(deviceId);
      const cityMatch = !city || p.city.toLowerCase().includes(city.toLowerCase());
      return catMatch && cityMatch;
    });
  }
  const params: any[] = [JSON.stringify([deviceId])];
  let sql = 'SELECT * FROM providers WHERE categories @> $1::jsonb';
  if (city) {
    params.push(`%${city.toLowerCase()}%`);
    sql += ' AND LOWER(city) LIKE $2';
  }
  const res = await pool.query(sql, params);
  return res.rows.map((r) => ({
    providerId: r.provider_id,
    isMockData: false,
    name: r.name,
    city: r.city,
    rating: Number(r.rating),
    categories: r.categories || [],
    contact: r.contact,
    phone: r.phone || undefined,
    address: r.address || r.contact,
    type: r.type || undefined,
    timing: r.timing || undefined,
    mapsUrl: r.maps_url || undefined,
    verified: r.verified,
  }));
}

export async function saveSession(session: SessionRecord): Promise<void> {
  await initDatabase();
  if (!usePostgres || !pool) {
    memSessions.set(`${session.userId}::${session.sessionId}`, session);
    return;
  }
  await pool.query(
    `INSERT INTO diagnosis_sessions (session_id, user_id, device_id, rule_id, problem_text, intake_data, answers, generated_questions, total_questions_asked, used_fallback_questions, status, result, created_at, updated_at)
     VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7::jsonb,$8::jsonb,$9,$10,$11,$12::jsonb,$13,NOW())
     ON CONFLICT (session_id) DO UPDATE SET
       answers = EXCLUDED.answers,
       generated_questions = EXCLUDED.generated_questions,
       total_questions_asked = EXCLUDED.total_questions_asked,
       used_fallback_questions = EXCLUDED.used_fallback_questions,
       status = EXCLUDED.status,
       result = EXCLUDED.result,
       updated_at = NOW()`,
    [
      session.sessionId,
      session.userId,
      session.deviceId,
      session.ruleId || null,
      session.problemText,
      session.intakeData ? JSON.stringify(session.intakeData) : null,
      JSON.stringify(session.answers || {}),
      JSON.stringify(session.generatedQuestions || []),
      session.totalQuestionsAsked || 0,
      !!session.usedFallbackQuestions,
      session.status,
      session.result ? JSON.stringify(session.result) : null,
      session.createdAt || new Date().toISOString(),
    ]
  );
}

export async function getSession(userId: string, sessionId: string): Promise<SessionRecord | null> {
  await initDatabase();
  if (!usePostgres || !pool) {
    return memSessions.get(`${userId}::${sessionId}`) || null;
  }
  const res = await pool.query(
    'SELECT * FROM diagnosis_sessions WHERE session_id = $1 AND user_id = $2',
    [sessionId, userId]
  );
  if (res.rows.length === 0) return null;
  const r = res.rows[0];
  return {
    sessionId: r.session_id,
    userId: r.user_id,
    deviceId: r.device_id,
    ruleId: r.rule_id || undefined,
    problemText: r.problem_text,
    intakeData: r.intake_data || undefined,
    answers: r.answers || {},
    generatedQuestions: r.generated_questions || [],
    totalQuestionsAsked: r.total_questions_asked || 0,
    usedFallbackQuestions: !!r.used_fallback_questions,
    status: r.status,
    result: r.result || undefined,
    createdAt: r.created_at instanceof Date ? r.created_at.toISOString() : String(r.created_at),
  };
}

export async function saveHistoryRecord(item: HistoryRecord): Promise<void> {
  await initDatabase();
  if (!usePostgres || !pool) {
    const list = memHistory.get(item.userId) || [];
    const idx = list.findIndex((x) => x.sessionId === item.sessionId);
    if (idx >= 0) list[idx] = item;
    else list.unshift(item);
    memHistory.set(item.userId, list);
    return;
  }
  await pool.query(
    `INSERT INTO repair_history (user_id, session_id, device_id, issue_id, problem_text, score, decision, saved_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
     ON CONFLICT (user_id, session_id) DO UPDATE SET score = EXCLUDED.score, decision = EXCLUDED.decision, saved_at = EXCLUDED.saved_at`,
    [
      item.userId,
      item.sessionId,
      item.deviceId,
      item.issueId,
      item.problemText,
      item.score ?? null,
      item.decision ?? null,
      item.savedAt,
    ]
  );
}

export async function getHistoryRecords(userId: string): Promise<HistoryRecord[]> {
  await initDatabase();
  if (!usePostgres || !pool) {
    return memHistory.get(userId) || [];
  }
  const res = await pool.query(
    'SELECT user_id, session_id, device_id, issue_id, problem_text, score, decision, saved_at FROM repair_history WHERE user_id = $1 ORDER BY saved_at DESC',
    [userId]
  );
  return res.rows.map((r) => ({
    userId: r.user_id,
    sessionId: r.session_id,
    deviceId: r.device_id,
    issueId: r.issue_id,
    problemText: r.problem_text,
    score: r.score ?? undefined,
    decision: r.decision ?? undefined,
    savedAt: r.saved_at instanceof Date ? r.saved_at.toISOString() : String(r.saved_at),
  }));
}

export async function getCache<T>(key: string): Promise<T | null> {
  await initDatabase();
  if (!usePostgres || !pool) {
    const entry = memCache.get(key);
    if (!entry || entry.expiresAt < Date.now()) {
      memCache.delete(key);
      return null;
    }
    return entry.payload as T;
  }
  const res = await pool.query(
    'SELECT payload FROM cache_entries WHERE cache_key = $1 AND expires_at > NOW()',
    [key]
  );
  if (res.rows.length === 0) return null;
  return res.rows[0].payload as T;
}

export async function setCache(key: string, payload: unknown, ttlSeconds: number): Promise<void> {
  await initDatabase();
  if (!usePostgres || !pool) {
    memCache.set(key, { payload, expiresAt: Date.now() + ttlSeconds * 1000 });
    return;
  }
  await pool.query(
    `INSERT INTO cache_entries (cache_key, payload, expires_at)
     VALUES ($1, $2::jsonb, NOW() + ($3 || ' seconds')::interval)
     ON CONFLICT (cache_key) DO UPDATE SET payload = EXCLUDED.payload, expires_at = EXCLUDED.expires_at`,
    [key, JSON.stringify(payload), String(ttlSeconds)]
  );
}

export async function upsertUserProfile(profile: {
  userId: string;
  email?: string;
  fullName?: string;
  phoneNumber?: string;
}): Promise<UserProfileRecord> {
  await initDatabase();
  const updatedAt = new Date().toISOString();
  if (!usePostgres || !pool) {
    const existing = memProfiles.get(profile.userId);
    const merged: UserProfileRecord = {
      userId: profile.userId,
      email: profile.email ?? existing?.email,
      fullName: profile.fullName ?? existing?.fullName,
      phoneNumber: profile.phoneNumber ?? existing?.phoneNumber,
      updatedAt,
    };
    memProfiles.set(profile.userId, merged);
    if (merged.email) memProfiles.set(`EMAIL#${merged.email.toLowerCase()}`, merged);
    return merged;
  }

  const res = await pool.query(
    `INSERT INTO user_profiles (user_id, email, full_name, phone_number, updated_at)
     VALUES ($1, $2, $3, $4, NOW())
     ON CONFLICT (user_id) DO UPDATE SET
       email = COALESCE(EXCLUDED.email, user_profiles.email),
       full_name = COALESCE(EXCLUDED.full_name, user_profiles.full_name),
       phone_number = COALESCE(EXCLUDED.phone_number, user_profiles.phone_number),
       updated_at = NOW()
     RETURNING user_id, email, full_name, phone_number, updated_at`,
    [profile.userId, profile.email || null, profile.fullName || null, profile.phoneNumber || null]
  );
  const r = res.rows[0];
  return {
    userId: r.user_id,
    email: r.email || undefined,
    fullName: r.full_name || undefined,
    phoneNumber: r.phone_number || undefined,
    updatedAt: r.updated_at instanceof Date ? r.updated_at.toISOString() : String(r.updated_at),
  };
}

export async function getUserProfile(userId: string, email?: string): Promise<UserProfileRecord | null> {
  await initDatabase();
  if (!usePostgres || !pool) {
    return memProfiles.get(userId) || (email ? memProfiles.get(`EMAIL#${email.toLowerCase()}`) : undefined) || null;
  }
  const res = await pool.query(
    `SELECT user_id, email, full_name, phone_number, updated_at
     FROM user_profiles
     WHERE user_id = $1 OR ($2::text IS NOT NULL AND LOWER(email) = LOWER($2))
     LIMIT 1`,
    [userId, email || null]
  );
  if (res.rows.length === 0) return null;
  const r = res.rows[0];
  return {
    userId: r.user_id,
    email: r.email || undefined,
    fullName: r.full_name || undefined,
    phoneNumber: r.phone_number || undefined,
    updatedAt: r.updated_at instanceof Date ? r.updated_at.toISOString() : String(r.updated_at),
  };
}
