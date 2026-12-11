import dotenv from 'dotenv';
import path from 'path';

// Load server environment variables cleanly (never bundled into frontend)
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

import express from 'express';
import cors from 'cors';
import { initDatabase, upsertUserProfile, getUserProfile } from './lib/db';
import { resolveRequestUserId } from './lib/firebaseVerify';
import { HttpRequest, HttpResponse } from './lib/responses';
import { handler as listDevices } from './handlers/listDevices';
import { handler as getDevice } from './handlers/getDevice';
import { handler as listProviders } from './handlers/listProviders';
import { handler as startDiagnosis } from './handlers/startDiagnosis';
import { handler as analyzeDiagnosis } from './handlers/analyzeDiagnosis';
import { handler as getDiagnosis } from './handlers/getDiagnosis';
import { handler as saveRepairHistory } from './handlers/saveRepairHistory';
import { handler as listRepairHistory } from './handlers/listRepairHistory';
import { handler as inspectVision } from './handlers/inspectVision';
import { handler as marketVerdict } from './handlers/marketVerdict';
import { handler as replacementChat } from './handlers/replacementChat';

const app = express();

const allowedOrigins = process.env.CORS_ORIGIN
  ? process.env.CORS_ORIGIN.split(',').map((o) => o.trim())
  : ['https://renewix-8a159.web.app', 'https://renewix-8a159.firebaseapp.com', 'http://localhost:5173', 'http://localhost:4173'];

app.use(
  cors({
    origin: (origin, cb) => {
      if (!origin || allowedOrigins.includes('*') || allowedOrigins.includes(origin)) {
        cb(null, true);
      } else {
        cb(null, true); // Allow Firebase preview channels & localhost dev
      }
    },
    methods: ['GET', 'POST', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Guest-Id'],
  })
);
app.use(express.json({ limit: '25mb' }));

// Convert Express Request/Response cleanly to HttpRequest/HttpResponse handlers
const adaptHandler =
  (fn: (req: HttpRequest) => Promise<HttpResponse>, overrideBody?: (req: express.Request) => void) =>
  async (req: express.Request, res: express.Response) => {
    try {
      if (overrideBody) overrideBody(req);
      const httpReq: HttpRequest = {
        body: req.body,
        headers: req.headers,
        pathParameters: req.params as Record<string, string | undefined>,
        queryStringParameters: req.query,
        rawPath: req.path,
      };
      const result = await fn(httpReq);
      const parsedBody = result.body ? JSON.parse(result.body) : {};
      res.status(result.statusCode || 200).json(parsedBody);
    } catch (err) {
      console.error('[Server] Route error:', err);
      res.status(500).json({ success: false, error: { code: 'INTERNAL_ERROR', message: 'Internal Server Error' } });
    }
  };

// Health check
app.get('/health', (_req, res) => {
  res.json({
    ok: true,
    service: 'renewix-api',
    database: process.env.DATABASE_URL ? 'postgresql' : 'in-memory-fallback',
    auth: 'firebase-auth',
    timestamp: new Date().toISOString(),
  });
});

// Public Firebase Web Config endpoint (for local dev when /__/firebase/init.json isn't served)
app.get('/auth/config', (_req, res) => {
  res.json({
    apiKey: process.env.FIREBASE_WEB_API_KEY || '',
    authDomain: process.env.FIREBASE_AUTH_DOMAIN || 'renewix-8a159.firebaseapp.com',
    projectId: process.env.FIREBASE_PROJECT_ID || 'renewix-8a159',
    storageBucket: process.env.FIREBASE_STORAGE_BUCKET || 'renewix-8a159.firebasestorage.app',
    messagingSenderId: process.env.FIREBASE_MESSAGING_SENDER_ID || '696320216658',
    appId: process.env.FIREBASE_APP_ID || '1:696320216658:web:8bc679db1056866284198b',
  });
});

// User Profile & Notification Phone Persistence (PostgreSQL)
app.get('/auth/profile', async (req, res) => {
  try {
    const userId = await resolveRequestUserId(req.headers);
    const email = typeof req.query.email === 'string' ? req.query.email : undefined;
    const profile = await getUserProfile(userId, email);
    res.json({ success: true, data: { profile } });
  } catch (err) {
    res.status(401).json({ success: false, error: { code: 'UNAUTHORIZED', message: 'Invalid token' } });
  }
});

app.post('/auth/profile', async (req, res) => {
  try {
    const userId = await resolveRequestUserId(req.headers);
    const { email, fullName, phoneNumber } = req.body || {};
    const saved = await upsertUserProfile({
      userId,
      email: typeof email === 'string' ? email.trim() : undefined,
      fullName: typeof fullName === 'string' ? fullName.trim() : undefined,
      phoneNumber: typeof phoneNumber === 'string' ? phoneNumber.trim() : undefined,
    });
    res.json({ success: true, data: { profile: saved } });
  } catch (err) {
    res.status(400).json({ success: false, error: { code: 'PROFILE_ERROR', message: 'Failed to save user profile' } });
  }
});

// Core Diagnostic & Marketplace Routes
app.get('/devices', adaptHandler(listDevices));
app.get('/devices/:deviceId', adaptHandler(getDevice));
app.get('/providers', adaptHandler(listProviders));
app.post('/diagnosis/start', adaptHandler(startDiagnosis));
app.post('/diagnosis/analyze', adaptHandler(analyzeDiagnosis));
app.post('/diagnosis/market-verdict', adaptHandler(marketVerdict));
app.post('/replacement/recommendations', adaptHandler(replacementChat));
app.post('/replacement/chat', adaptHandler(replacementChat));
app.get('/diagnosis/:id', adaptHandler(getDiagnosis));
app.post('/repair-history', adaptHandler(saveRepairHistory));
app.get('/repair-history', adaptHandler(listRepairHistory));

// Server-side Vision Proxy Routes (keeps GROQ_API_KEY & GEMINI_API_KEY off frontend)
app.post('/vision/inspect', adaptHandler(inspectVision));
app.post(
  '/vision/detect-specs',
  adaptHandler(inspectVision, (req) => {
    req.body = req.body || {};
    req.body.action = 'specs';
  })
);
app.post(
  '/vision/inspect-damage',
  adaptHandler(inspectVision, (req) => {
    req.body = req.body || {};
    req.body.action = 'damage';
  })
);

const PORT = Number(process.env.PORT) || 3001;

initDatabase()
  .then(() => {
    app.listen(PORT, () => {
      console.info(`[Renewix API] Running on http://localhost:${PORT} (Zero-AWS · PostgreSQL + Firebase Auth)`);
    });
  })
  .catch((err) => {
    console.error('[Renewix API] Fatal startup error:', err);
    process.exit(1);
  });
