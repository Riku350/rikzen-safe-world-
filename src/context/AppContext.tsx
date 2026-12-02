import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import {
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
} from '../lib/firebase';
import { apiSignQr } from '../lib/api';
import {
  generateSafeDocId,
  getDeviceSummary,
  getOrCreateLocalDeviceId,
  LIMITS,
  sanitizeString,
} from '../lib/validation';
import type {
  ActivityEventType,
  ActivityLog,
  AiPromptRecord,
  AutoLockMinutes,
  DigitalIdRecord,
  NavSection,
  QrRecord,
  SecuritySettings,
  ToastMessage,
  TrustedDevice,
  UserProfile,
  VaultRecord,
  WebsiteRecord,
} from '../types';

interface AppContextValue {
  firebaseUser: User | null;
  authLoading: boolean;
  provisioning: boolean;
  profile: UserProfile | null;
  digitalId: DigitalIdRecord | null;
  securitySettings: SecuritySettings | null;
  websites: WebsiteRecord[];
  vaultRecords: VaultRecord[];
  prompts: AiPromptRecord[];
  qrRecords: QrRecord[];
  trustedDevices: TrustedDevice[];
  activityLogs: ActivityLog[];
  localDeviceId: string;
  currentTrustedDevice: TrustedDevice | null;
  activeSection: NavSection;
  setActiveSection: (section: NavSection) => void;
  editingWebsite: WebsiteRecord | null;
  setEditingWebsite: (site: WebsiteRecord | null) => void;
  prefillWebsiteUrl: string | null;
  setPrefillWebsiteUrl: (url: string | null) => void;
  signInWithGoogle: () => Promise<void>;
  logout: () => Promise<void>;
  logActivity: (eventType: ActivityEventType, description: string) => Promise<void>;
  toasts: ToastMessage[];
  pushToast: (type: ToastMessage['type'], title: string, message?: string) => void;
  dismissToast: (id: string) => void;
  pendingVerifyToken: string | null;
  setPendingVerifyToken: (token: string | null) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [provisioning, setProvisioning] = useState(false);

  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [digitalId, setDigitalId] = useState<DigitalIdRecord | null>(null);
  const [securitySettings, setSecuritySettings] = useState<SecuritySettings | null>(null);
  const [websites, setWebsites] = useState<WebsiteRecord[]>([]);
  const [vaultRecords, setVaultRecords] = useState<VaultRecord[]>([]);
  const [prompts, setPrompts] = useState<AiPromptRecord[]>([]);
  const [qrRecords, setQrRecords] = useState<QrRecord[]>([]);
  const [trustedDevices, setTrustedDevices] = useState<TrustedDevice[]>([]);
  const [activityLogs, setActivityLogs] = useState<ActivityLog[]>([]);

  const [activeSection, setActiveSection] = useState<NavSection>('dashboard');
  const [editingWebsite, setEditingWebsite] = useState<WebsiteRecord | null>(null);
  const [prefillWebsiteUrl, setPrefillWebsiteUrl] = useState<string | null>(null);

  const localDeviceId = useMemo(() => getOrCreateLocalDeviceId(), []);

  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [pendingVerifyToken, setPendingVerifyToken] = useState<string | null>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('verify');
  });

  // Always enforce clean pure-white theme on root document
  useEffect(() => {
    document.documentElement.classList.remove('dark');
  }, []);

  const pushToast = useCallback(
    (type: ToastMessage['type'], title: string, message?: string) => {
      const id = generateSafeDocId('toast');
      setToasts((prev) => [...prev.slice(-3), { id, type, title, message }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4000);
    },
    []
  );

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const logActivity = useCallback(
    async (eventType: ActivityEventType, description: string) => {
      const user = auth.currentUser;
      if (!user) return;
      const logId = generateSafeDocId('log');
      const path = `users/${user.uid}/activityLogs/${logId}`;
      try {
        await setDoc(doc(db, path), {
          ownerId: user.uid,
          eventType,
          description: sanitizeString(description, 300),
          deviceLabel: getDeviceSummary(),
          createdAt: serverTimestamp(),
        });
      } catch (error) {
        console.error('Activity log write skipped:', error);
      }
    },
    []
  );

  // Preserve existing users & records; provision new users seamlessly without any PIN/lock screen
  const ensureUserProvisioned = useCallback(async (user: User) => {
    setProvisioning(true);
    const userRef = doc(db, 'users', user.uid);
    try {
      const existingSnap = await getDoc(userRef);
      if (existingSnap.exists()) {
        const existingData = existingSnap.data() as UserProfile;
        const digitalIdRef = doc(db, `users/${user.uid}/digitalIds`, 'primary');
        const didSnap = await getDoc(digitalIdRef);

        if (!didSnap.exists()) {
          const { token } = await apiSignQr({
            qrType: 'digital_id',
            rswId: existingData.rswId,
            displayName: existingData.displayName,
          });
          await setDoc(digitalIdRef, {
            ownerId: user.uid,
            rswId: existingData.rswId,
            displayName: existingData.displayName,
            email: existingData.email,
            photoURL: existingData.photoURL || '',
            verifiedStatus: 'Verified Member',
            verificationToken: token,
            issuedAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        return;
      }

      // Generate unique sequential RSW ID (e.g. RSW-2026-0001)
      const counterRef = doc(db, 'counters', 'userSequence');
      const nextNum = await runTransaction(db, async (tx) => {
        const cSnap = await tx.get(counterRef);
        if (!cSnap.exists()) {
          tx.set(counterRef, { current: 1 });
          return 1;
        }
        const curr = Number(cSnap.data().current) || 0;
        const next = curr + 1;
        tx.update(counterRef, { current: next });
        return next;
      });

      const year = new Date().getFullYear();
      const rswId = `RSW-${year}-${String(nextNum).padStart(4, '0')}`;
      const displayName = sanitizeString(
        user.displayName || user.email?.split('@')[0] || 'Member',
        LIMITS.DISPLAY_NAME
      );
      const email = sanitizeString(user.email || '', LIMITS.EMAIL);
      const photoURL = sanitizeString(user.photoURL || '', LIMITS.PHOTO_URL);

      await setDoc(userRef, {
        uid: user.uid,
        rswId,
        displayName,
        email,
        photoURL,
        verifiedMember: true,
        bio: '',
        recoveryEmail: '',
        themePreference: 'light',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      const { token } = await apiSignQr({
        qrType: 'digital_id',
        rswId,
        displayName,
      });

      await setDoc(doc(db, `users/${user.uid}/digitalIds`, 'primary'), {
        ownerId: user.uid,
        rswId,
        displayName,
        email,
        photoURL,
        verifiedStatus: 'Verified Member',
        verificationToken: token,
        issuedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      await setDoc(doc(db, `users/${user.uid}/securitySettings`, 'config'), {
        ownerId: user.uid,
        autoLockEnabled: false,
        autoLockMinutes: 15 as AutoLockMinutes,
        pinEnabled: false,
        qrUnlockEnabled: false,
        updatedAt: serverTimestamp(),
      });

      const qrId = generateSafeDocId('qr');
      await setDoc(doc(db, `users/${user.uid}/qrRecords`, qrId), {
        ownerId: user.uid,
        label: `${displayName} — Digital ID Verification`,
        qrType: 'digital_id',
        payload: `${window.location.origin}/?verify=${encodeURIComponent(token)}`,
        linkedEntityId: 'primary',
        createdAt: serverTimestamp(),
      });

      await logActivity('login', `Registered workspace and issued Digital ID ${rswId}`);
      pushToast('success', 'Welcome to RIKZEN SAFE WORLD', `Your unique ID ${rswId} is ready.`);
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `users/${user.uid}`);
    } finally {
      setProvisioning(false);
    }
  }, [logActivity, pushToast]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (user) {
        try {
          await ensureUserProvisioned(user);
        } catch (err) {
          console.error('Provisioning error:', err);
          pushToast('error', 'Account Setup Issue', 'Could not initialize your workspace profile.');
        }
      } else {
        setProfile(null);
        setDigitalId(null);
        setSecuritySettings(null);
        setWebsites([]);
        setVaultRecords([]);
        setPrompts([]);
        setQrRecords([]);
        setTrustedDevices([]);
        setActivityLogs([]);
      }
      setAuthLoading(false);
    });
    return () => unsub();
  }, [ensureUserProvisioned, pushToast]);

  // Real-time Firestore listeners (preserving every existing collection and saved record)
  useEffect(() => {
    if (!firebaseUser || provisioning) return;
    const uid = firebaseUser.uid;
    const unsubscribers: Array<() => void> = [];

    unsubscribers.push(
      onSnapshot(
        doc(db, 'users', uid),
        (snap) => {
          if (snap.exists()) {
            setProfile(snap.data() as UserProfile);
          }
        },
        (error) => handleFirestoreError(error, OperationType.GET, `users/${uid}`)
      )
    );

    unsubscribers.push(
      onSnapshot(
        doc(db, `users/${uid}/digitalIds`, 'primary'),
        (snap) => {
          setDigitalId(snap.exists() ? (snap.data() as DigitalIdRecord) : null);
        },
        (error) => handleFirestoreError(error, OperationType.GET, `users/${uid}/digitalIds/primary`)
      )
    );

    unsubscribers.push(
      onSnapshot(
        doc(db, `users/${uid}/securitySettings`, 'config'),
        (snap) => {
          setSecuritySettings(snap.exists() ? (snap.data() as SecuritySettings) : null);
        },
        (error) =>
          handleFirestoreError(error, OperationType.GET, `users/${uid}/securitySettings/config`)
      )
    );

    unsubscribers.push(
      onSnapshot(
        query(
          collection(db, `users/${uid}/websites`),
          where('ownerId', '==', uid),
          orderBy('updatedAt', 'desc')
        ),
        (snap) => {
          setWebsites(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<WebsiteRecord, 'id'>) })));
        },
        (error) => handleFirestoreError(error, OperationType.LIST, `users/${uid}/websites`)
      )
    );

    unsubscribers.push(
      onSnapshot(
        query(
          collection(db, `users/${uid}/vaultRecords`),
          where('ownerId', '==', uid),
          orderBy('updatedAt', 'desc')
        ),
        (snap) => {
          setVaultRecords(
            snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<VaultRecord, 'id'>) }))
          );
        },
        (error) => handleFirestoreError(error, OperationType.LIST, `users/${uid}/vaultRecords`)
      )
    );

    unsubscribers.push(
      onSnapshot(
        query(
          collection(db, `users/${uid}/prompts`),
          where('ownerId', '==', uid),
          orderBy('updatedAt', 'desc')
        ),
        (snap) => {
          setPrompts(
            snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AiPromptRecord, 'id'>) }))
          );
        },
        (error) => handleFirestoreError(error, OperationType.LIST, `users/${uid}/prompts`)
      )
    );

    unsubscribers.push(
      onSnapshot(
        query(
          collection(db, `users/${uid}/qrRecords`),
          where('ownerId', '==', uid),
          orderBy('createdAt', 'desc')
        ),
        (snap) => {
          setQrRecords(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<QrRecord, 'id'>) })));
        },
        (error) => handleFirestoreError(error, OperationType.LIST, `users/${uid}/qrRecords`)
      )
    );

    unsubscribers.push(
      onSnapshot(
        query(
          collection(db, `users/${uid}/trustedDevices`),
          where('ownerId', '==', uid),
          orderBy('createdAt', 'desc')
        ),
        (snap) => {
          setTrustedDevices(
            snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<TrustedDevice, 'id'>) }))
          );
        },
        (error) => handleFirestoreError(error, OperationType.LIST, `users/${uid}/trustedDevices`)
      )
    );

    unsubscribers.push(
      onSnapshot(
        query(
          collection(db, `users/${uid}/activityLogs`),
          where('ownerId', '==', uid),
          orderBy('createdAt', 'desc'),
          limit(50)
        ),
        (snap) => {
          setActivityLogs(
            snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ActivityLog, 'id'>) }))
          );
        },
        (error) => handleFirestoreError(error, OperationType.LIST, `users/${uid}/activityLogs`)
      )
    );

    return () => {
      unsubscribers.forEach((fn) => fn());
    };
  }, [firebaseUser, provisioning]);

  const currentTrustedDevice = useMemo(
    () => trustedDevices.find((d) => d.deviceId === localDeviceId) || null,
    [trustedDevices, localDeviceId]
  );

  const signInWithGoogle = useCallback(async () => {
    try {
      const result = await signInWithPopup(auth, googleProvider);
      if (result.user) {
        const userRef = doc(db, 'users', result.user.uid);
        const snap = await getDoc(userRef);
        if (snap.exists()) {
          await logActivity('login', `Opened dashboard via Google (${result.user.email})`);
          pushToast('success', 'Dashboard Ready', `Welcome back, ${result.user.displayName || 'Member'}.`);
        }
      }
    } catch (error) {
      const err = error as { code?: string; message?: string };
      if (err.code === 'auth/popup-closed-by-user') {
        pushToast('info', 'Sign-In Cancelled', 'Google sign-in popup was closed.');
      } else {
        pushToast('error', 'Authentication Failed', err.message || 'Unable to sign in with Google.');
      }
    }
  }, [logActivity, pushToast]);

  const logout = useCallback(async () => {
    try {
      await logActivity('logout', 'Signed out');
      setActiveSection('dashboard');
      await signOut(auth);
      pushToast('info', 'Signed Out', 'You have signed out cleanly.');
    } catch (error) {
      pushToast('error', 'Sign-Out Failed', error instanceof Error ? error.message : 'Try again.');
    }
  }, [logActivity, pushToast]);

  const value: AppContextValue = {
    firebaseUser,
    authLoading,
    provisioning,
    profile,
    digitalId,
    securitySettings,
    websites,
    vaultRecords,
    prompts,
    qrRecords,
    trustedDevices,
    activityLogs,
    localDeviceId,
    currentTrustedDevice,
    activeSection,
    setActiveSection,
    editingWebsite,
    setEditingWebsite,
    prefillWebsiteUrl,
    setPrefillWebsiteUrl,
    signInWithGoogle,
    logout,
    logActivity,
    toasts,
    pushToast,
    dismissToast,
    pendingVerifyToken,
    setPendingVerifyToken,
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) {
    throw new Error('useApp must be used inside AppProvider');
  }
  return ctx;
}
