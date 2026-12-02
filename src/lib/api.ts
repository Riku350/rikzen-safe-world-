import { auth } from './firebase';
import type { EncryptedSecretPayload } from '../types';

async function getBearerHeaders(): Promise<Record<string, string>> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('You must be signed in to perform this secure operation.');
  }
  const token = await user.getIdToken();
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };
}

async function parseJsonResponse<T>(res: Response): Promise<T> {
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

export async function apiEncryptSecret(
  recordId: string,
  plaintext: string
): Promise<EncryptedSecretPayload> {
  const headers = await getBearerHeaders();
  const res = await fetch('/api/vault/encrypt', {
    method: 'POST',
    headers,
    body: JSON.stringify({ recordId, plaintext }),
  });
  const data = await parseJsonResponse<{ encryptedSecret: EncryptedSecretPayload }>(res);
  return data.encryptedSecret;
}

export async function apiDecryptSecret(
  recordId: string,
  encryptedSecret: EncryptedSecretPayload
): Promise<string> {
  const headers = await getBearerHeaders();
  const res = await fetch('/api/vault/decrypt', {
    method: 'POST',
    headers,
    body: JSON.stringify({ recordId, encryptedSecret }),
  });
  const data = await parseJsonResponse<{ plaintext: string }>(res);
  return data.plaintext;
}

export async function apiHashPin(
  pin: string
): Promise<{ pinHash: string; pinSalt: string; pinMac: string }> {
  const headers = await getBearerHeaders();
  const res = await fetch('/api/security/pin/hash', {
    method: 'POST',
    headers,
    body: JSON.stringify({ pin }),
  });
  return parseJsonResponse<{ pinHash: string; pinSalt: string; pinMac: string }>(res);
}

export async function apiVerifyPin(params: {
  pin: string;
  pinHash: string;
  pinSalt: string;
  pinMac: string;
}): Promise<{
  verified: boolean;
  failedAttempts?: number;
  retryAfterSeconds?: number;
  error?: string;
}> {
  const headers = await getBearerHeaders();
  const res = await fetch('/api/security/pin/verify', {
    method: 'POST',
    headers,
    body: JSON.stringify(params),
  });
  const data = (await res.json().catch(() => ({}))) as {
    verified?: boolean;
    failedAttempts?: number;
    retryAfterSeconds?: number;
    error?: string;
  };
  return {
    verified: Boolean(data.verified && res.ok),
    failedAttempts: data.failedAttempts,
    retryAfterSeconds: data.retryAfterSeconds,
    error: data.error,
  };
}

export async function apiGetLockoutStatus(): Promise<{
  locked: boolean;
  failedAttempts: number;
  retryAfterSeconds: number;
}> {
  const headers = await getBearerHeaders();
  const res = await fetch('/api/security/lockout-status', { headers });
  return parseJsonResponse(res);
}

export async function apiSignQr(params: {
  qrType: 'identity' | 'digital_id';
  rswId: string;
  displayName: string;
}): Promise<{ token: string; issuedAt: string }> {
  const headers = await getBearerHeaders();
  const res = await fetch('/api/qr/sign', {
    method: 'POST',
    headers,
    body: JSON.stringify(params),
  });
  return parseJsonResponse(res);
}

export async function apiVerifyQr(token: string): Promise<{
  valid: boolean;
  type?: string;
  rswId?: string;
  displayName?: string;
  verifiedStatus?: string;
  issuedAt?: string;
  error?: string;
}> {
  const res = await fetch('/api/qr/verify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token }),
  });
  const data = (await res.json().catch(() => ({}))) as {
    valid?: boolean;
    type?: string;
    rswId?: string;
    displayName?: string;
    verifiedStatus?: string;
    issuedAt?: string;
    error?: string;
  };
  return {
    valid: Boolean(data.valid && res.ok),
    type: data.type,
    rswId: data.rswId,
    displayName: data.displayName,
    verifiedStatus: data.verifiedStatus,
    issuedAt: data.issuedAt,
    error: data.error,
  };
}

export async function apiRegisterTrustedDevice(params: {
  deviceId: string;
  deviceName: string;
}): Promise<{
  deviceId: string;
  deviceName: string;
  deviceSignature: string;
  registeredAt: string;
}> {
  const headers = await getBearerHeaders();
  const res = await fetch('/api/qr/trusted-device/register', {
    method: 'POST',
    headers,
    body: JSON.stringify(params),
  });
  return parseJsonResponse(res);
}

export async function apiCreateUnlockChallenge(): Promise<{
  challengeId: string;
  nonce: string;
  expiresAt: number;
  ttlSeconds: number;
}> {
  const headers = await getBearerHeaders();
  const res = await fetch('/api/qr/unlock/challenge', {
    method: 'POST',
    headers,
    body: JSON.stringify({}),
  });
  return parseJsonResponse(res);
}

export async function apiPollUnlockChallenge(challengeId: string): Promise<{
  status: 'pending' | 'approved' | 'consumed' | 'expired' | 'not_found' | 'invalid';
  remainingSeconds?: number;
  approvedByDeviceName?: string;
}> {
  const headers = await getBearerHeaders();
  const res = await fetch(`/api/qr/unlock/status/${encodeURIComponent(challengeId)}`, {
    headers,
  });
  return (await res.json().catch(() => ({ status: 'not_found' }))) as {
    status: 'pending' | 'approved' | 'consumed' | 'expired' | 'not_found' | 'invalid';
    remainingSeconds?: number;
    approvedByDeviceName?: string;
  };
}

export async function apiApproveUnlockChallenge(params: {
  challengeId: string;
  nonce: string;
  deviceId: string;
  deviceSignature: string;
  deviceName: string;
}): Promise<{ approved: boolean; message: string }> {
  const headers = await getBearerHeaders();
  const res = await fetch('/api/qr/unlock/approve', {
    method: 'POST',
    headers,
    body: JSON.stringify(params),
  });
  return parseJsonResponse(res);
}
