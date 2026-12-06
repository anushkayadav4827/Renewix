import jwt from 'jsonwebtoken';

const FIREBASE_PROJECT_ID = process.env.FIREBASE_PROJECT_ID || 'renewix-8a159';
const CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

let cachedCerts: Record<string, string> = {};
let certsExpiresAt = 0;

async function getFirebasePublicCerts(): Promise<Record<string, string>> {
  if (Date.now() < certsExpiresAt && Object.keys(cachedCerts).length > 0) {
    return cachedCerts;
  }

  const res = await fetch(CERTS_URL);
  if (!res.ok) {
    throw new Error(`Failed to fetch Firebase public certs: HTTP ${res.status}`);
  }

  const cacheControl = res.headers.get('cache-control') || '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/);
  const maxAgeSec = maxAgeMatch ? parseInt(maxAgeMatch[1], 10) : 3600;

  cachedCerts = (await res.json()) as Record<string, string>;
  certsExpiresAt = Date.now() + maxAgeSec * 1000;
  return cachedCerts;
}

/**
 * Verifies a Firebase Auth ID Token and returns the UID (`sub`).
 * Rejects expired, forged, or cross-project tokens.
 */
export async function verifyFirebaseIdToken(token: string): Promise<{ uid: string; email?: string }> {
  const decodedHeader = jwt.decode(token, { complete: true });
  const kid = decodedHeader?.header?.kid;
  if (!kid) {
    throw new Error('Invalid Firebase token header');
  }

  const certs = await getFirebasePublicCerts();
  const cert = certs[kid];
  if (!cert) {
    throw new Error('Firebase signing key not found');
  }

  const payload = jwt.verify(token, cert, {
    algorithms: ['RS256'],
    audience: FIREBASE_PROJECT_ID,
    issuer: `https://securetoken.google.com/${FIREBASE_PROJECT_ID}`,
  }) as jwt.JwtPayload;

  if (!payload.sub) {
    throw new Error('Firebase token missing subject UID');
  }

  return {
    uid: payload.sub,
    email: typeof payload.email === 'string' ? payload.email : undefined,
  };
}

/**
 * Extracts authenticated Firebase UID or scoped guest session ID from request headers.
 */
export async function resolveRequestUserId(headers: Record<string, any>): Promise<string> {
  const authHeader = headers['authorization'] || headers['Authorization'];
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    if (token && token.split('.').length === 3) {
      const verified = await verifyFirebaseIdToken(token);
      return verified.uid;
    }
  }

  const guestHeader = headers['x-guest-id'] || headers['X-Guest-Id'];
  if (typeof guestHeader === 'string' && guestHeader.trim()) {
    return `guest_${guestHeader.trim().slice(0, 64)}`;
  }

  return 'guest_anonymous';
}
