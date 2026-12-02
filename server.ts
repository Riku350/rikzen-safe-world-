import 'dotenv/config';
import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Read Firebase projectId from provisioned firebase-applet-config.json (public web config)
interface FirebaseAppletConfig {
  projectId?: string;
}

function loadFirebaseProjectId(): string {
  try {
    const configPath = path.resolve(__dirname, 'firebase-applet-config.json');
    if (fs.existsSync(configPath)) {
      const raw = fs.readFileSync(configPath, 'utf-8');
      const parsed = JSON.parse(raw) as FirebaseAppletConfig;
      if (parsed.projectId && parsed.projectId !== 'remixed-project-id') {
        return parsed.projectId;
      }
    }
  } catch {
    // Handled gracefully below
  }
  return '';
}

const FIREBASE_PROJECT_ID = loadFirebaseProjectId();

// Server-side cryptographic secrets (env-backed with ephemeral in-memory random fallback)
const VAULT_MASTER_KEY_RAW = process.env.VAULT_MASTER_KEY?.trim() || '';
const QR_SIGNING_SECRET_RAW = process.env.QR_SIGNING_SECRET?.trim() || '';

const VAULT_MASTER_KEY: Buffer = VAULT_MASTER_KEY_RAW
  ? crypto.createHash('sha256').update(VAULT_MASTER_KEY_RAW).digest()
  : crypto.randomBytes(32);

const QR_SIGNING_KEY: Buffer = QR_SIGNING_SECRET_RAW
  ? crypto.createHash('sha256').update(QR_SIGNING_SECRET_RAW).digest()
  : crypto.randomBytes(32);

const PIN_MAC_KEY: Buffer = crypto
  .createHmac('sha256', VAULT_MASTER_KEY)
  .update('rsw-pin-integrity-v1')
  .digest();

const DEVICE_CERT_KEY: Buffer = crypto
  .createHmac('sha256', QR_SIGNING_KEY)
  .update('rsw-trusted-device-cert-v1')
  .digest();

// Cache for Google's public x509 certificates for Firebase Auth ID tokens
const GOOGLE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

let cachedCerts: Record<string, string> = {};
let certsExpiresAt = 0;

async function getGooglePublicCerts(): Promise<Record<string, string>> {
  const now = Date.now();
  if (now < certsExpiresAt && Object.keys(cachedCerts).length > 0) {
    return cachedCerts;
  }
  const response = await fetch(GOOGLE_CERTS_URL);
  if (!response.ok) {
    throw new Error('Unable to fetch Firebase verification certificates.');
  }
  const cacheControl = response.headers.get('cache-control') || '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/);
  const maxAgeSeconds = maxAgeMatch ? parseInt(maxAgeMatch[1], 10) : 3600;
  cachedCerts = (await response.json()) as Record<string, string>;
  certsExpiresAt = now + Math.max(60, maxAgeSeconds) * 1000;
  return cachedCerts;
}

interface VerifiedFirebaseUser {
  uid: string;
  email: string;
  emailVerified: boolean;
  name?: string;
}

interface AuthenticatedRequest extends Request {
  user?: VerifiedFirebaseUser;
}

function decodeBase64UrlJson<T>(segment: string): T {
  const padded = segment.replace(/-/g, '+').replace(/_/g, '/');
  const buf = Buffer.from(padded, 'base64');
  return JSON.parse(buf.toString('utf-8')) as T;
}

async function verifyFirebaseIdToken(idToken: string): Promise<VerifiedFirebaseUser> {
  if (!FIREBASE_PROJECT_ID) {
    throw new Error('Firebase project configuration is missing.');
  }
  const parts = idToken.split('.');
  if (parts.length !== 3) {
    throw new Error('Malformed authentication token.');
  }

  const [headerB64, payloadB64, sigB64] = parts;
  const header = decodeBase64UrlJson<{ alg?: string; kid?: string }>(headerB64);
  if (header.alg !== 'RS256' || !header.kid) {
    throw new Error('Unsupported token algorithm.');
  }

  let certs = await getGooglePublicCerts();
  let certPem = certs[header.kid];
  if (!certPem) {
    // Refresh certs once in case of key rotation
    certsExpiresAt = 0;
    certs = await getGooglePublicCerts();
    certPem = certs[header.kid];
  }
  if (!certPem) {
    throw new Error('Unknown token signing key.');
  }

  const signedContent = Buffer.from(`${headerB64}.${payloadB64}`, 'utf-8');
  const signature = Buffer.from(sigB64.replace(/-/g, '+').replace(/_/g, '/'), 'base64');
  const isSignatureValid = crypto.verify('RSA-SHA256', signedContent, certPem, signature);
  if (!isSignatureValid) {
    throw new Error('Invalid token signature.');
  }

  const payload = decodeBase64UrlJson<{
    aud?: string;
    iss?: string;
    sub?: string;
    exp?: number;
    iat?: number;
    auth_time?: number;
    email?: string;
    email_verified?: boolean;
    name?: string;
  }>(payloadB64);

  const nowSec = Math.floor(Date.now() / 1000);
  if (payload.aud !== FIREBASE_PROJECT_ID) {
    throw new Error('Token audience mismatch.');
  }
  if (payload.iss !== `https://securetoken.google.com/${FIREBASE_PROJECT_ID}`) {
    throw new Error('Token issuer mismatch.');
  }
  if (!payload.sub || typeof payload.sub !== 'string' || payload.sub.length > 128) {
    throw new Error('Invalid token subject.');
  }
  if (!payload.exp || payload.exp <= nowSec) {
    throw new Error('Authentication token has expired.');
  }
  if (!payload.iat || payload.iat > nowSec + 300) {
    throw new Error('Invalid token issue time.');
  }
  if (payload.email_verified !== true || !payload.email) {
    throw new Error('Verified Google email is required.');
  }

  return {
    uid: payload.sub,
    email: payload.email,
    emailVerified: true,
    name: payload.name,
  };
}

async function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  const token = authHeader.slice(7).trim();
  if (!token || token.length > 8192) {
    res.status(401).json({ error: 'Invalid authorization header.' });
    return;
  }
  try {
    req.user = await verifyFirebaseIdToken(token);
    next();
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unauthorized';
    res.status(401).json({ error: message });
  }
}

// Per-user cryptographic key derivation for AES-256-GCM vault secrets
function deriveUserVaultKey(uid: string): Buffer {
  return Buffer.from(
    crypto.hkdfSync('sha256', VAULT_MASTER_KEY, Buffer.from(uid, 'utf-8'), Buffer.from('rsw-vault-aes256-gcm-v1'), 32)
  );
}

// Rate limiting & failed PIN attempt lockout tracking (in-memory)
interface LockoutState {
  failedAttempts: number;
  lockedUntil: number;
  lastAttemptAt: number;
}
const pinLockoutMap = new Map<string, LockoutState>();

// Simple sliding window IP rate limiter for public / sensitive endpoints
interface RateWindow {
  count: number;
  resetAt: number;
}
const ipRateMap = new Map<string, RateWindow>();

function checkIpRateLimit(ip: string, bucket: string, maxRequests: number, windowMs: number): boolean {
  const key = `${bucket}:${ip}`;
  const now = Date.now();
  const existing = ipRateMap.get(key);
  if (!existing || now > existing.resetAt) {
    ipRateMap.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (existing.count >= maxRequests) {
    return false;
  }
  existing.count += 1;
  return true;
}

// Short-lived, single-use Trusted-Device QR unlock challenges
interface UnlockChallenge {
  challengeId: string;
  nonce: string;
  uid: string;
  createdAt: number;
  expiresAt: number;
  status: 'pending' | 'approved' | 'consumed' | 'expired';
  approvedByDeviceId?: string;
  approvedByDeviceName?: string;
}

const unlockChallenges = new Map<string, UnlockChallenge>();

// Periodic cleanup of expired challenges and stale rate limits
setInterval(() => {
  const now = Date.now();
  for (const [id, ch] of unlockChallenges.entries()) {
    if (now > ch.expiresAt + 60_000) {
      unlockChallenges.delete(id);
    }
  }
  for (const [k, w] of ipRateMap.entries()) {
    if (now > w.resetAt) {
      ipRateMap.delete(k);
    }
  }
}, 60_000).unref();

function computeDeviceCertificate(uid: string, deviceId: string): string {
  return crypto
    .createHmac('sha256', DEVICE_CERT_KEY)
    .update(`${uid}:${deviceId}`)
    .digest('hex');
}

function computePinMac(uid: string, pinHash: string, pinSalt: string): string {
  return crypto
    .createHmac('sha256', PIN_MAC_KEY)
    .update(`${uid}:${pinHash}:${pinSalt}`)
    .digest('hex');
}

function safeEqualHex(a: string, b: string): boolean {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) {
    return false;
  }
  try {
    return crypto.timingSafeEqual(Buffer.from(a, 'hex'), Buffer.from(b, 'hex'));
  } catch {
    return false;
  }
}

function signQrPayload(payloadObj: Record<string, unknown>): string {
  const json = JSON.stringify(payloadObj);
  const encoded = Buffer.from(json, 'utf-8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', QR_SIGNING_KEY)
    .update(encoded)
    .digest('base64url');
  return `RSW1.${encoded}.${sig}`;
}

function verifyQrToken(token: string): { valid: boolean; payload?: Record<string, unknown>; reason?: string } {
  if (typeof token !== 'string' || token.length < 16 || token.length > 2048) {
    return { valid: false, reason: 'Invalid verification code format.' };
  }
  const trimmed = token.trim();
  // Support extracting verification token from a full verification URL
  let rawToken = trimmed;
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    try {
      const parsedUrl = new URL(trimmed);
      const qToken = parsedUrl.searchParams.get('verify');
      if (qToken) {
        rawToken = qToken;
      }
    } catch {
      return { valid: false, reason: 'Malformed verification URL.' };
    }
  }

  const parts = rawToken.split('.');
  if (parts.length !== 3 || parts[0] !== 'RSW1') {
    return { valid: false, reason: 'Unrecognized RIKZEN SAFE WORLD QR token.' };
  }
  const [, encoded, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', QR_SIGNING_KEY)
    .update(encoded)
    .digest('base64url');

  const sigBuf = Buffer.from(sig, 'utf-8');
  const expBuf = Buffer.from(expectedSig, 'utf-8');
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return { valid: false, reason: 'Cryptographic signature verification failed.' };
  }

  try {
    const json = Buffer.from(encoded, 'base64url').toString('utf-8');
    const payload = JSON.parse(json) as Record<string, unknown>;
    return { valid: true, payload };
  } catch {
    return { valid: false, reason: 'Corrupted QR verification payload.' };
  }
}

async function startServer(): Promise<void> {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '64kb' }));

  // Basic security response headers (iframe-safe for AI Studio)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  // Health endpoint (non-sensitive)
  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      service: 'rikzen-safe-world',
      persistentVaultKey: Boolean(VAULT_MASTER_KEY_RAW),
    });
  });

  // -------------------------------------------------------------------------
  // SECURE VAULT: AES-256-GCM ENCRYPTION & DECRYPTION (OWNER-ONLY)
  // -------------------------------------------------------------------------
  app.post('/api/vault/encrypt', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const uid = req.user!.uid;
    const { plaintext, recordId } = req.body as { plaintext?: unknown; recordId?: unknown };

    if (typeof plaintext !== 'string' || plaintext.length === 0 || plaintext.length > 8000) {
      res.status(400).json({ error: 'Secret value must be a non-empty string up to 8000 characters.' });
      return;
    }
    if (typeof recordId !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(recordId)) {
      res.status(400).json({ error: 'Valid recordId is required.' });
      return;
    }

    const key = deriveUserVaultKey(uid);
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
    cipher.setAAD(Buffer.from(`${uid}:${recordId}`, 'utf-8'));

    const encrypted = Buffer.concat([cipher.update(plaintext, 'utf-8'), cipher.final()]);
    const authTag = cipher.getAuthTag();

    res.json({
      encryptedSecret: {
        ciphertext: encrypted.toString('base64'),
        iv: iv.toString('base64'),
        authTag: authTag.toString('base64'),
        algorithm: 'AES-256-GCM',
        keyVersion: 1,
      },
    });
  });

  app.post('/api/vault/decrypt', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const uid = req.user!.uid;
    const { encryptedSecret, recordId } = req.body as {
      encryptedSecret?: {
        ciphertext?: unknown;
        iv?: unknown;
        authTag?: unknown;
        algorithm?: unknown;
      };
      recordId?: unknown;
    };

    if (typeof recordId !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(recordId)) {
      res.status(400).json({ error: 'Valid recordId is required.' });
      return;
    }
    if (
      !encryptedSecret ||
      typeof encryptedSecret.ciphertext !== 'string' ||
      typeof encryptedSecret.iv !== 'string' ||
      typeof encryptedSecret.authTag !== 'string' ||
      encryptedSecret.algorithm !== 'AES-256-GCM'
    ) {
      res.status(400).json({ error: 'Invalid encrypted secret payload.' });
      return;
    }

    try {
      const key = deriveUserVaultKey(uid);
      const iv = Buffer.from(encryptedSecret.iv, 'base64');
      const authTag = Buffer.from(encryptedSecret.authTag, 'base64');
      const ciphertext = Buffer.from(encryptedSecret.ciphertext, 'base64');

      const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
      decipher.setAAD(Buffer.from(`${uid}:${recordId}`, 'utf-8'));
      decipher.setAuthTag(authTag);

      const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
      res.json({ plaintext: decrypted.toString('utf-8') });
    } catch {
      res.status(403).json({
        error:
          'Unable to decrypt secret. Access is restricted to the original owner and active vault key.',
      });
    }
  });

  // -------------------------------------------------------------------------
  // AUTO-LOCK 6-DIGIT PIN: HASHING, VERIFICATION, RATE LIMITING & LOCKOUT
  // -------------------------------------------------------------------------
  app.get('/api/security/lockout-status', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const uid = req.user!.uid;
    const state = pinLockoutMap.get(uid);
    const now = Date.now();
    if (!state) {
      res.json({ locked: false, failedAttempts: 0, retryAfterSeconds: 0 });
      return;
    }
    const remainingMs = Math.max(0, state.lockedUntil - now);
    res.json({
      locked: remainingMs > 0,
      failedAttempts: state.failedAttempts,
      retryAfterSeconds: Math.ceil(remainingMs / 1000),
    });
  });

  app.post('/api/security/pin/hash', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const uid = req.user!.uid;
    const { pin } = req.body as { pin?: unknown };

    if (typeof pin !== 'string' || !/^\d{6}$/.test(pin)) {
      res.status(400).json({ error: 'Security PIN must be exactly 6 numeric digits.' });
      return;
    }

    const pinSalt = crypto.randomBytes(16).toString('hex');
    const pinHash = crypto.scryptSync(pin, pinSalt, 64).toString('hex');
    const pinMac = computePinMac(uid, pinHash, pinSalt);

    // Clear any prior lockout when setting a fresh PIN while authenticated & unlocked
    pinLockoutMap.delete(uid);

    res.json({ pinHash, pinSalt, pinMac });
  });

  app.post('/api/security/pin/verify', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const uid = req.user!.uid;
    const ip = req.ip || 'unknown';
    if (!checkIpRateLimit(ip, 'pin-verify', 25, 60_000)) {
      res.status(429).json({
        verified: false,
        error: 'Too many PIN verification requests. Please wait a minute.',
        retryAfterSeconds: 60,
      });
      return;
    }

    const now = Date.now();
    const state = pinLockoutMap.get(uid) || { failedAttempts: 0, lockedUntil: 0, lastAttemptAt: 0 };
    if (state.lockedUntil > now) {
      const retryAfterSeconds = Math.ceil((state.lockedUntil - now) / 1000);
      res.status(429).json({
        verified: false,
        error: `Too many failed unlock attempts. Try again in ${retryAfterSeconds} seconds.`,
        failedAttempts: state.failedAttempts,
        retryAfterSeconds,
      });
      return;
    }

    const { pin, pinHash, pinSalt, pinMac } = req.body as {
      pin?: unknown;
      pinHash?: unknown;
      pinSalt?: unknown;
      pinMac?: unknown;
    };

    if (
      typeof pin !== 'string' ||
      !/^\d{6}$/.test(pin) ||
      typeof pinHash !== 'string' ||
      typeof pinSalt !== 'string' ||
      typeof pinMac !== 'string'
    ) {
      res.status(400).json({ verified: false, error: 'Invalid PIN verification request.' });
      return;
    }

    // Ensure the hash+salt belong to this authenticated user and were issued by the backend
    const expectedMac = computePinMac(uid, pinHash, pinSalt);
    if (!safeEqualHex(pinMac, expectedMac)) {
      res.status(403).json({
        verified: false,
        error: 'PIN integrity check failed. Please sign out and sign back in to reset your PIN.',
      });
      return;
    }

    const candidateHash = crypto.scryptSync(pin, pinSalt, 64).toString('hex');
    if (safeEqualHex(candidateHash, pinHash)) {
      pinLockoutMap.delete(uid);
      res.json({ verified: true, failedAttempts: 0, retryAfterSeconds: 0 });
      return;
    }

    // Failed attempt: apply progressive lockout protection
    state.failedAttempts += 1;
    state.lastAttemptAt = now;
    let lockoutSeconds = 0;
    if (state.failedAttempts >= 10) {
      lockoutSeconds = 900; // 15 minutes
    } else if (state.failedAttempts >= 8) {
      lockoutSeconds = 300; // 5 minutes
    } else if (state.failedAttempts >= 5) {
      lockoutSeconds = 60; // 1 minute
    }
    state.lockedUntil = lockoutSeconds > 0 ? now + lockoutSeconds * 1000 : 0;
    pinLockoutMap.set(uid, state);

    res.status(401).json({
      verified: false,
      error:
        lockoutSeconds > 0
          ? `Incorrect PIN. Account locked for ${lockoutSeconds} seconds due to repeated failed attempts.`
          : `Incorrect 6-digit PIN. ${Math.max(0, 5 - state.failedAttempts)} attempts remaining before temporary lockout.`,
      failedAttempts: state.failedAttempts,
      retryAfterSeconds: lockoutSeconds,
    });
  });

  // -------------------------------------------------------------------------
  // QR CODE SIGNING & BACKEND VERIFICATION (NO SECRETS INSIDE QR PAYLOADS)
  // -------------------------------------------------------------------------
  app.post('/api/qr/sign', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const uid = req.user!.uid;
    const { qrType, rswId, displayName } = req.body as {
      qrType?: unknown;
      rswId?: unknown;
      displayName?: unknown;
    };

    if (qrType !== 'identity' && qrType !== 'digital_id') {
      res.status(400).json({ error: 'QR signing supports identity and digital_id types.' });
      return;
    }
    if (typeof rswId !== 'string' || !/^RSW-\d{4}-\d{4,6}$/.test(rswId)) {
      res.status(400).json({ error: 'Valid RSW user ID is required.' });
      return;
    }
    if (typeof displayName !== 'string' || displayName.trim().length < 1 || displayName.length > 100) {
      res.status(400).json({ error: 'Valid display name is required.' });
      return;
    }

    // Never include passwords, private tokens, emails, or sensitive credentials inside QR codes
    const issuedAt = new Date().toISOString();
    const token = signQrPayload({
      v: 1,
      type: qrType,
      rswId,
      name: displayName.trim(),
      uidHash: crypto.createHash('sha256').update(uid).digest('hex').slice(0, 12),
      verified: true,
      issuedAt,
    });

    res.json({ token, issuedAt });
  });

  app.post('/api/qr/verify', (req: Request, res: Response) => {
    const ip = req.ip || 'unknown';
    if (!checkIpRateLimit(ip, 'qr-verify', 40, 60_000)) {
      res.status(429).json({ valid: false, error: 'Too many verification requests. Please wait.' });
      return;
    }

    const { token } = req.body as { token?: unknown };
    if (typeof token !== 'string' || !token.trim()) {
      res.status(400).json({ valid: false, error: 'QR verification code is required.' });
      return;
    }

    const result = verifyQrToken(token);
    if (!result.valid || !result.payload) {
      res.status(400).json({ valid: false, error: result.reason || 'Invalid QR code.' });
      return;
    }

    res.json({
      valid: true,
      type: result.payload.type,
      rswId: result.payload.rswId,
      displayName: result.payload.name,
      verifiedStatus: 'Verified RIKZEN SAFE WORLD Member',
      issuedAt: result.payload.issuedAt,
    });
  });

  // -------------------------------------------------------------------------
  // TRUSTED DEVICE REGISTRATION & SHORT-LIVED SINGLE-USE QR UNLOCK
  // -------------------------------------------------------------------------
  app.post(
    '/api/qr/trusted-device/register',
    requireAuth,
    (req: AuthenticatedRequest, res: Response) => {
      const uid = req.user!.uid;
      const { deviceId, deviceName } = req.body as { deviceId?: unknown; deviceName?: unknown };

      if (typeof deviceId !== 'string' || !/^[a-zA-Z0-9_-]{8,128}$/.test(deviceId)) {
        res.status(400).json({ error: 'Valid deviceId is required.' });
        return;
      }
      if (typeof deviceName !== 'string' || deviceName.trim().length < 2 || deviceName.length > 80) {
        res.status(400).json({ error: 'Valid deviceName is required.' });
        return;
      }

      const deviceSignature = computeDeviceCertificate(uid, deviceId);
      res.json({
        deviceId,
        deviceName: deviceName.trim(),
        deviceSignature,
        registeredAt: new Date().toISOString(),
      });
    }
  );

  // Creates a 90-second, single-use unlock challenge linked to the authenticated user
  app.post('/api/qr/unlock/challenge', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const uid = req.user!.uid;
    const ip = req.ip || 'unknown';
    if (!checkIpRateLimit(ip, 'qr-challenge', 20, 60_000)) {
      res.status(429).json({ error: 'Too many unlock challenges requested. Please wait.' });
      return;
    }

    const challengeId = crypto.randomBytes(16).toString('hex');
    const nonce = crypto.randomBytes(16).toString('hex');
    const createdAt = Date.now();
    const ttlMs = 90_000; // 90 seconds short-lived single-use window
    const expiresAt = createdAt + ttlMs;

    unlockChallenges.set(challengeId, {
      challengeId,
      nonce,
      uid,
      createdAt,
      expiresAt,
      status: 'pending',
    });

    res.json({
      challengeId,
      nonce,
      expiresAt,
      ttlSeconds: 90,
    });
  });

  // Locked screen polls this endpoint; consumes the approval atomically once
  app.get(
    '/api/qr/unlock/status/:challengeId',
    requireAuth,
    (req: AuthenticatedRequest, res: Response) => {
      const uid = req.user!.uid;
      const { challengeId } = req.params;
      if (!challengeId || !/^[a-f0-9]{32}$/.test(challengeId)) {
        res.status(400).json({ status: 'invalid' });
        return;
      }

      const challenge = unlockChallenges.get(challengeId);
      if (!challenge || challenge.uid !== uid) {
        res.status(404).json({ status: 'not_found' });
        return;
      }

      if (Date.now() > challenge.expiresAt && challenge.status === 'pending') {
        challenge.status = 'expired';
      }

      if (challenge.status === 'approved') {
        // Consume immediately so challenge is strictly single-use
        challenge.status = 'consumed';
        unlockChallenges.delete(challengeId);
        res.json({
          status: 'approved',
          consumed: true,
          approvedByDeviceName: challenge.approvedByDeviceName || 'Trusted Device',
        });
        return;
      }

      res.json({
        status: challenge.status,
        remainingSeconds: Math.max(0, Math.ceil((challenge.expiresAt - Date.now()) / 1000)),
      });
    }
  );

  // Trusted device scans/receives the challenge & approves it with its server-issued certificate
  app.post('/api/qr/unlock/approve', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const uid = req.user!.uid;
    const { challengeId, nonce, deviceId, deviceSignature, deviceName } = req.body as {
      challengeId?: unknown;
      nonce?: unknown;
      deviceId?: unknown;
      deviceSignature?: unknown;
      deviceName?: unknown;
    };

    if (
      typeof challengeId !== 'string' ||
      typeof nonce !== 'string' ||
      typeof deviceId !== 'string' ||
      typeof deviceSignature !== 'string'
    ) {
      res.status(400).json({ error: 'Missing required challenge approval fields.' });
      return;
    }

    // Verify trusted device certificate bound to this authenticated user
    const expectedSig = computeDeviceCertificate(uid, deviceId);
    if (!safeEqualHex(deviceSignature, expectedSig)) {
      res.status(403).json({
        error: 'This device is not registered as a verified Trusted Device for your account.',
      });
      return;
    }

    const challenge = unlockChallenges.get(challengeId);
    if (!challenge || challenge.uid !== uid) {
      res.status(404).json({ error: 'Unlock challenge not found or belongs to another session.' });
      return;
    }

    if (Date.now() > challenge.expiresAt) {
      challenge.status = 'expired';
      res.status(410).json({ error: 'This unlock QR challenge has expired. Generate a new code.' });
      return;
    }

    if (challenge.status !== 'pending') {
      res.status(409).json({ error: 'This unlock QR challenge has already been used.' });
      return;
    }

    if (!safeEqualHex(nonce, challenge.nonce)) {
      res.status(403).json({ error: 'Challenge nonce mismatch.' });
      return;
    }

    challenge.status = 'approved';
    challenge.approvedByDeviceId = deviceId;
    challenge.approvedByDeviceName =
      typeof deviceName === 'string' && deviceName.trim() ? deviceName.trim().slice(0, 80) : 'Trusted Device';

    res.json({
      approved: true,
      message: 'Unlock challenge approved via Trusted Device.',
    });
  });

  // Mount Vite middleware in development or serve static dist in production
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const PORT = Number(process.env.PORT) || 3000;
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`RIKZEN SAFE WORLD server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start RIKZEN SAFE WORLD server:', err);
  process.exit(1);
});
