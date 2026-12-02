import { Timestamp } from 'firebase/firestore';

// Blueprint-synchronized string length limits
export const LIMITS = {
  DISPLAY_NAME: 100,
  BIO: 500,
  EMAIL: 254,
  PHOTO_URL: 120000,
  WEBSITE_NAME: 120,
  URL: 1000,
  DESCRIPTION: 1500,
  CATEGORY: 60,
  PROMPT_TEXT: 20000,
  WEBSITE_PROMPT: 12000,
  NOTES: 8000,
  VAULT_NOTES: 6000,
  TITLE: 140,
  USERNAME: 160,
  PROJECT_NAME: 120,
  DEVICE_NAME: 80,
} as const;

export function sanitizeString(value: string | undefined | null, maxLen: number): string {
  if (!value) return '';
  return value.trim().slice(0, maxLen);
}

/**
 * Validates and normalizes an external web URL. Blocks javascript:, data:, vbscript:, file: schemes.
 */
export function sanitizeHttpUrl(raw: string | undefined | null): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  let candidate = trimmed;
  if (!/^https?:\/\//i.test(candidate)) {
    if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(candidate)) {
      // Disallowed protocol such as javascript:, data:, etc.
      return '';
    }
    candidate = `https://${candidate}`;
  }
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return '';
    }
    return parsed.toString().slice(0, LIMITS.URL);
  } catch {
    return '';
  }
}

export function isValidEmailOptional(raw: string | undefined | null): boolean {
  const trimmed = (raw || '').trim();
  if (!trimmed) return true;
  return trimmed.length <= LIMITS.EMAIL && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed);
}

export function generateSafeDocId(prefix: string): string {
  const rand = new Uint8Array(9);
  crypto.getRandomValues(rand);
  const hex = Array.from(rand)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return `${prefix}_${hex}`.replace(/[^a-zA-Z0-9_-]/g, '');
}

const LOCAL_DEVICE_ID_KEY = 'rsw_local_device_id_v1';

export function getOrCreateLocalDeviceId(): string {
  try {
    const existing = localStorage.getItem(LOCAL_DEVICE_ID_KEY);
    if (existing && /^[a-zA-Z0-9_-]{8,128}$/.test(existing)) {
      return existing;
    }
    const created = generateSafeDocId('dev');
    localStorage.setItem(LOCAL_DEVICE_ID_KEY, created);
    return created;
  } catch {
    return generateSafeDocId('dev');
  }
}

export function getDeviceSummary(): string {
  const ua = navigator.userAgent || 'Browser';
  let os = 'Desktop';
  if (/iPhone|iPad|iPod/i.test(ua)) os = 'iOS';
  else if (/Android/i.test(ua)) os = 'Android';
  else if (/Mac OS X/i.test(ua)) os = 'macOS';
  else if (/Windows/i.test(ua)) os = 'Windows';
  else if (/Linux/i.test(ua)) os = 'Linux';

  let browser = 'Browser';
  if (/Edg\//i.test(ua)) browser = 'Edge';
  else if (/Chrome\//i.test(ua)) browser = 'Chrome';
  else if (/Safari\//i.test(ua) && !/Chrome\//i.test(ua)) browser = 'Safari';
  else if (/Firefox\//i.test(ua)) browser = 'Firefox';

  return `${browser} on ${os}`.slice(0, 120);
}

export function formatTimestamp(ts?: Timestamp | null, includeTime = false): string {
  if (!ts || typeof ts.toDate !== 'function') return 'Just now';
  const date = ts.toDate();
  if (includeTime) {
    return new Intl.DateTimeFormat('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(date);
  }
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(date);
}

/**
 * Resizes and compresses an uploaded image file to a compact square JPEG data URL (< 35KB)
 * used as fallback if Firebase Storage upload is unavailable or restricted.
 */
export async function compressImageToDataUrl(file: File, maxDim = 220): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) {
      reject(new Error('Please select a valid image file (PNG, JPG, or WebP).'));
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Unable to decode selected image.'));
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas context unavailable.'));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.78);
        if (dataUrl.length > LIMITS.PHOTO_URL) {
          resolve(canvas.toDataURL('image/jpeg', 0.5));
        } else {
          resolve(dataUrl);
        }
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

/**
 * Strips undefined values from an object before writing to Firestore.
 */
export function omitEmptyOptionalStrings<T extends Record<string, unknown>>(obj: T): Partial<T> {
  const result: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) {
      result[k] = v;
    }
  }
  return result as Partial<T>;
}
