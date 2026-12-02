import type { Timestamp } from 'firebase/firestore';

export type NavSection =
  | 'dashboard'
  | 'websites'
  | 'add-website'
  | 'qr-center'
  | 'digital-id'
  | 'vault'
  | 'prompts'
  | 'accounts'
  | 'security'
  | 'profile';

export type WebsiteStatus = 'active' | 'maintenance' | 'archived';

export type VaultCategory =
  | 'Google AI Studio'
  | 'ChatGPT'
  | 'Netlify'
  | 'Firebase'
  | 'GitHub'
  | 'Website Credentials'
  | 'API Keys'
  | 'Important Notes'
  | 'Recovery Information';

export const VAULT_CATEGORIES: VaultCategory[] = [
  'Google AI Studio',
  'ChatGPT',
  'Netlify',
  'Firebase',
  'GitHub',
  'Website Credentials',
  'API Keys',
  'Important Notes',
  'Recovery Information',
];

export const WEBSITE_CATEGORIES = [
  'SaaS & Web App',
  'AI Project',
  'Portfolio & Agency',
  'E-Commerce',
  'Developer Tool',
  'Client Portal',
  'Internal Admin',
  'Personal Blog',
  'Other',
];

export const PROMPT_CATEGORIES = [
  'Full-Stack Build',
  'UI & Design System',
  'Security & Auth',
  'Database & API',
  'Debugging',
  'Copywriting & Marketing',
  'Automation',
  'General',
];

export type PromptPlatform = 'ChatGPT' | 'Google AI Studio' | 'Both';
export type AutoLockMinutes = 1 | 5 | 10 | 15;
export type AutoLockDuration = 'immediately' | number;
export type QrRecordType = 'website' | 'identity' | 'digital_id' | 'trusted_device';

export type ActivityEventType =
  | 'login'
  | 'logout'
  | 'lock'
  | 'unlock_pin'
  | 'unlock_qr'
  | 'failed_unlock'
  | 'vault_access'
  | 'website_added'
  | 'device_trusted'
  | 'profile_updated'
  | 'pin_updated';

export interface UserProfile {
  uid: string;
  rswId: string;
  displayName: string;
  email: string;
  photoURL?: string;
  verifiedMember: boolean;
  bio?: string;
  recoveryEmail?: string;
  themePreference: 'dark' | 'light';
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface WebsiteRecord {
  id: string;
  ownerId: string;
  name: string;
  url: string;
  logoUrl?: string;
  description?: string;
  category: string;
  adminPanelUrl?: string;
  googleAiStudioEmail?: string;
  chatgptEmail?: string;
  netlifyEmail?: string;
  firebaseEmail?: string;
  githubEmail?: string;
  chatgptPrompt?: string;
  projectNotes?: string;
  status: WebsiteStatus;
  qrCodeValue: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface EncryptedSecretPayload {
  ciphertext: string;
  iv: string;
  authTag: string;
  algorithm: 'AES-256-GCM';
  keyVersion: number;
}

export interface VaultRecord {
  id: string;
  ownerId: string;
  category: VaultCategory;
  title: string;
  accountEmail?: string;
  accountUrl?: string;
  username?: string;
  projectNotes?: string;
  hasEncryptedSecret: boolean;
  encryptedSecret?: EncryptedSecretPayload;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface AiPromptRecord {
  id: string;
  ownerId: string;
  title: string;
  projectName: string;
  platform: PromptPlatform;
  category: string;
  promptText: string;
  isFavorite: boolean;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface DigitalIdRecord {
  ownerId: string;
  rswId: string;
  displayName: string;
  email: string;
  photoURL?: string;
  verifiedStatus: string;
  verificationToken: string;
  issuedAt: Timestamp;
  updatedAt: Timestamp;
}

export interface QrRecord {
  id: string;
  ownerId: string;
  label: string;
  qrType: QrRecordType;
  payload: string;
  linkedEntityId?: string;
  createdAt: Timestamp;
}

export interface SecuritySettings {
  ownerId: string;
  autoLockEnabled: boolean;
  autoLockMinutes: AutoLockMinutes;
  appLockEnabled?: boolean;
  lockDuration?: AutoLockDuration;
  pinEnabled: boolean;
  pinHash?: string;
  pinSalt?: string;
  pinMac?: string;
  qrUnlockEnabled: boolean;
  updatedAt: Timestamp;
}

export interface TrustedDevice {
  id: string;
  ownerId: string;
  deviceId: string;
  deviceName: string;
  deviceSignature: string;
  userAgentSummary: string;
  lastVerifiedAt: Timestamp;
  createdAt: Timestamp;
}

export interface ActivityLog {
  id: string;
  ownerId: string;
  eventType: ActivityEventType;
  description: string;
  deviceLabel?: string;
  createdAt: Timestamp;
}

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info';
  title: string;
  message?: string;
}
