import React, { useState } from 'react';
import {
  Lock,
  KeyRound,
  Smartphone,
  ShieldCheck,
  Clock,
  Trash2,
  Plus,
  LogOut,
  History,
} from 'lucide-react';
import { deleteDoc, doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { useApp } from '../context/AppContext';
import { apiHashPin, apiRegisterTrustedDevice } from '../lib/api';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { formatTimestamp, getDeviceSummary, LIMITS, sanitizeString } from '../lib/validation';
import type { AutoLockMinutes } from '../types';

const LOCK_INTERVALS: AutoLockMinutes[] = [1, 5, 10, 15];

export function SecuritySettingsView() {
  const {
    firebaseUser,
    securitySettings,
    trustedDevices,
    activityLogs,
    localDeviceId,
    currentTrustedDevice,
    lockNow,
    logActivity,
    logout,
    pushToast,
  } = useApp();

  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [savingPin, setSavingPin] = useState(false);
  const [pinError, setPinError] = useState<string | null>(null);

  const [updatingPolicy, setUpdatingPolicy] = useState(false);

  const [deviceName, setDeviceName] = useState(() => getDeviceSummary());
  const [registeringDevice, setRegisteringDevice] = useState(false);
  const [revokingId, setRevokingId] = useState<string | null>(null);

  const handleSetPin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser) return;
    setPinError(null);

    if (!/^\d{6}$/.test(newPin)) {
      setPinError('Security PIN must be exactly 6 numeric digits.');
      return;
    }
    if (newPin !== confirmPin) {
      setPinError('PIN confirmation does not match.');
      return;
    }

    setSavingPin(true);
    const path = `users/${firebaseUser.uid}/securitySettings/config`;
    try {
      const { pinHash, pinSalt, pinMac } = await apiHashPin(newPin);
      await updateDoc(doc(db, path), {
        pinEnabled: true,
        pinHash,
        pinSalt,
        pinMac,
        autoLockEnabled: true,
        updatedAt: serverTimestamp(),
      });
      await logActivity('pin_updated', 'Configured 6-digit scrypt-hashed Security PIN');
      setNewPin('');
      setConfirmPin('');
      pushToast(
        'success',
        '6-Digit Security PIN Saved',
        'Auto-lock protection is now active for your workspace.'
      );
    } catch (error) {
      if (error instanceof Error && error.message.includes('Firestore')) {
        handleFirestoreError(error, OperationType.UPDATE, path);
      }
      setPinError(error instanceof Error ? error.message : 'Unable to update Security PIN.');
    } finally {
      setSavingPin(false);
    }
  };

  const handleUpdateAutoLock = async (changes: {
    autoLockEnabled?: boolean;
    autoLockMinutes?: AutoLockMinutes;
    qrUnlockEnabled?: boolean;
  }) => {
    if (!firebaseUser || !securitySettings) return;
    if (changes.autoLockEnabled && !securitySettings.pinEnabled) {
      pushToast('info', 'Set a 6-Digit PIN First', 'Create your 6-digit PIN below before enabling Auto-Lock.');
      return;
    }
    setUpdatingPolicy(true);
    const path = `users/${firebaseUser.uid}/securitySettings/config`;
    try {
      await updateDoc(doc(db, path), {
        autoLockEnabled: changes.autoLockEnabled ?? securitySettings.autoLockEnabled,
        autoLockMinutes: changes.autoLockMinutes ?? securitySettings.autoLockMinutes,
        qrUnlockEnabled: changes.qrUnlockEnabled ?? securitySettings.qrUnlockEnabled,
        updatedAt: serverTimestamp(),
      });
      pushToast('success', 'Security Policy Updated');
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    } finally {
      setUpdatingPolicy(false);
    }
  };

  const handleRegisterCurrentDevice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser) return;
    const cleanName = sanitizeString(deviceName, LIMITS.DEVICE_NAME);
    if (cleanName.length < 2) {
      pushToast('error', 'Device Name Required', 'Enter a recognizable label for this device.');
      return;
    }

    setRegisteringDevice(true);
    const path = `users/${firebaseUser.uid}/trustedDevices/${localDeviceId}`;
    try {
      const reg = await apiRegisterTrustedDevice({
        deviceId: localDeviceId,
        deviceName: cleanName,
      });

      await setDoc(doc(db, path), {
        ownerId: firebaseUser.uid,
        deviceId: reg.deviceId,
        deviceName: reg.deviceName,
        deviceSignature: reg.deviceSignature,
        userAgentSummary: getDeviceSummary(),
        lastVerifiedAt: serverTimestamp(),
        createdAt: serverTimestamp(),
      });

      await logActivity('device_trusted', `Registered Trusted Device "${reg.deviceName}"`);
      pushToast(
        'success',
        'Trusted Device Registered',
        'This device can now approve single-use QR unlock challenges.'
      );
    } catch (error) {
      if (error instanceof Error && error.message.includes('Firestore')) {
        handleFirestoreError(error, OperationType.CREATE, path);
      }
      pushToast(
        'error',
        'Registration Failed',
        error instanceof Error ? error.message : 'Unable to register device.'
      );
    } finally {
      setRegisteringDevice(false);
    }
  };

  const handleRevokeDevice = async (deviceId: string, label: string) => {
    if (!firebaseUser) return;
    setRevokingId(deviceId);
    const path = `users/${firebaseUser.uid}/trustedDevices/${deviceId}`;
    try {
      await deleteDoc(doc(db, path));
      pushToast('success', 'Device Revoked', `${label} removed from Trusted Devices.`);
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, path);
    } finally {
      setRevokingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold tracking-tight">Security Settings</h2>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Configure inactivity auto-lock timers, your 6-digit scrypt-hashed PIN, trusted devices for single-use QR unlock, and audit history.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void lockNow('Manual lock from Security Settings')}
          className="min-h-[42px] px-4 py-2 rounded-xl rsw-gradient-btn text-white text-xs font-semibold inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
        >
          <Lock className="w-4 h-4" />
          Test Lock Screen Now
        </button>
      </div>

      <div className="grid lg:grid-cols-12 gap-6">
        {/* Left Column: Auto-Lock Timer + 6-Digit PIN */}
        <div className="lg:col-span-6 space-y-6">
          {/* Auto-Lock Timer Card */}
          <section className="rounded-2xl rsw-surface p-6 space-y-5">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <Clock className="w-5 h-5 text-[#06B6D4]" />
                <h3 className="font-display font-semibold text-base">Inactivity Auto-Lock</h3>
              </div>

              <button
                type="button"
                disabled={updatingPolicy}
                onClick={() =>
                  void handleUpdateAutoLock({
                    autoLockEnabled: !securitySettings?.autoLockEnabled,
                  })
                }
                className={`min-h-[34px] px-3.5 rounded-xl text-xs font-semibold transition-colors ${
                  securitySettings?.autoLockEnabled
                    ? 'bg-[#06B6D4] text-[#100D25]'
                    : 'bg-slate-200 dark:bg-white/10 text-slate-700 dark:text-slate-300'
                }`}
              >
                {securitySettings?.autoLockEnabled ? 'Enabled' : 'Disabled'}
              </button>
            </div>

            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              Automatically lock RIKZEN SAFE WORLD when no keyboard, mouse, or touch activity is detected.
            </p>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {LOCK_INTERVALS.map((mins) => {
                const selected = securitySettings?.autoLockMinutes === mins;
                return (
                  <button
                    key={mins}
                    type="button"
                    disabled={updatingPolicy}
                    onClick={() => void handleUpdateAutoLock({ autoLockMinutes: mins })}
                    className={`min-h-[44px] px-3 py-2 rounded-xl text-xs font-semibold transition-all ${
                      selected
                        ? 'rsw-gradient-btn text-white shadow-md shadow-[#7C3AED]/20'
                        : 'bg-slate-100/80 dark:bg-white/5 text-slate-700 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-white/10'
                    }`}
                  >
                    {mins} {mins === 1 ? 'Minute' : 'Minutes'}
                  </button>
                );
              })}
            </div>

            <div className="pt-3 border-t border-slate-200/70 dark:border-white/8 flex items-center justify-between gap-3">
              <div>
                <p className="text-xs font-semibold">Trusted-Device QR Unlock</p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Allow short-lived (90s), single-use QR challenges from registered trusted devices.
                </p>
              </div>
              <button
                type="button"
                disabled={updatingPolicy}
                onClick={() =>
                  void handleUpdateAutoLock({
                    qrUnlockEnabled: !securitySettings?.qrUnlockEnabled,
                  })
                }
                className={`min-h-[34px] px-3.5 rounded-xl text-xs font-semibold shrink-0 transition-colors ${
                  securitySettings?.qrUnlockEnabled
                    ? 'bg-[#7C3AED] text-white'
                    : 'bg-slate-200 dark:bg-white/10 text-slate-700 dark:text-slate-300'
                }`}
              >
                {securitySettings?.qrUnlockEnabled ? 'Allowed' : 'Off'}
              </button>
            </div>
          </section>

          {/* 6-Digit PIN Card */}
          <section className="rounded-2xl rsw-surface p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <KeyRound className="w-5 h-5 text-[#EC4899]" />
                <h3 className="font-display font-semibold text-base">6-Digit Security PIN</h3>
              </div>
              <span className="text-xs font-medium text-[#06B6D4]">
                {securitySettings?.pinEnabled ? 'PIN Active (scrypt)' : 'Not Configured'}
              </span>
            </div>

            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              Your PIN is salted and hashed on our backend with <span className="font-mono">scrypt</span> and protected with progressive failed-attempt rate limiting. Plaintext PINs are never saved.
            </p>

            {pinError && (
              <div className="rounded-xl bg-[#EC4899]/12 border border-[#EC4899]/30 px-3.5 py-2.5 text-xs text-[#EC4899]">
                {pinError}
              </div>
            )}

            <form onSubmit={handleSetPin} className="space-y-3.5">
              <div className="grid sm:grid-cols-2 gap-3">
                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                    {securitySettings?.pinEnabled ? 'New 6-Digit PIN' : 'Create 6-Digit PIN'}
                  </span>
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={6}
                    pattern="\d{6}"
                    required
                    value={newPin}
                    onChange={(e) => setNewPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="••••••"
                    className="w-full min-h-[44px] px-4 py-2 rounded-xl bg-slate-100/80 dark:bg-white/5 border border-slate-200/70 dark:border-white/10 text-base font-mono tracking-[0.4em] text-center focus:outline-none focus:border-[#7C3AED]"
                  />
                </label>

                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                    Confirm 6-Digit PIN
                  </span>
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={6}
                    pattern="\d{6}"
                    required
                    value={confirmPin}
                    onChange={(e) => setConfirmPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="••••••"
                    className="w-full min-h-[44px] px-4 py-2 rounded-xl bg-slate-100/80 dark:bg-white/5 border border-slate-200/70 dark:border-white/10 text-base font-mono tracking-[0.4em] text-center focus:outline-none focus:border-[#7C3AED]"
                  />
                </label>
              </div>

              <button
                type="submit"
                disabled={savingPin}
                className="w-full min-h-[44px] rounded-xl rsw-gradient-btn text-white text-sm font-semibold disabled:opacity-50"
              >
                {savingPin
                  ? 'Hashing & Saving PIN...'
                  : securitySettings?.pinEnabled
                    ? 'Update 6-Digit Security PIN'
                    : 'Save PIN & Enable Auto-Lock'}
              </button>
            </form>
          </section>
        </div>

        {/* Right Column: Trusted Devices + Activity Log */}
        <div className="lg:col-span-6 space-y-6">
          <section className="rounded-2xl rsw-surface p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <Smartphone className="w-5 h-5 text-[#7C3AED]" />
                <h3 className="font-display font-semibold text-base">Trusted Devices</h3>
              </div>
              <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                {trustedDevices.length} active
              </span>
            </div>

            {!currentTrustedDevice ? (
              <form
                onSubmit={handleRegisterCurrentDevice}
                className="p-4 rounded-2xl bg-[#7C3AED]/8 border border-[#7C3AED]/20 space-y-3"
              >
                <p className="text-xs font-medium">
                  Register this device to approve single-use QR unlock challenges
                </p>
                <div className="flex flex-col sm:flex-row gap-2.5">
                  <input
                    type="text"
                    required
                    maxLength={LIMITS.DEVICE_NAME}
                    value={deviceName}
                    onChange={(e) => setDeviceName(e.target.value)}
                    placeholder="e.g. Pixel 9 Pro / Work MacBook"
                    className="flex-1 min-h-[40px] px-3.5 py-2 rounded-xl bg-white dark:bg-[#100D25] border border-slate-200 dark:border-white/10 text-xs focus:outline-none focus:border-[#7C3AED]"
                  />
                  <button
                    type="submit"
                    disabled={registeringDevice}
                    className="min-h-[40px] px-4 py-2 rounded-xl rsw-gradient-btn text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    {registeringDevice ? 'Registering...' : 'Trust This Device'}
                  </button>
                </div>
              </form>
            ) : (
              <div className="p-3.5 rounded-2xl bg-[#06B6D4]/10 border border-[#06B6D4]/25 flex items-center gap-2.5 text-xs">
                <ShieldCheck className="w-4 h-4 text-[#06B6D4] shrink-0" />
                <span>
                  Current device is trusted as{' '}
                  <span className="font-semibold">{currentTrustedDevice.deviceName}</span>.
                </span>
              </div>
            )}

            {trustedDevices.length > 0 && (
              <div className="divide-y divide-slate-200/70 dark:divide-white/8">
                {trustedDevices.map((dev) => (
                  <div key={dev.id} className="py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-medium truncate">
                        {dev.deviceName}
                        {dev.deviceId === localDeviceId && (
                          <span className="ml-2 text-xs text-[#06B6D4] font-normal">(Current)</span>
                        )}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                        {dev.userAgentSummary} · Added {formatTimestamp(dev.createdAt)}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={revokingId === dev.id}
                      onClick={() => void handleRevokeDevice(dev.id, dev.deviceName)}
                      className="p-2 rounded-xl text-[#EC4899] hover:bg-[#EC4899]/12 shrink-0"
                      title="Revoke trusted device"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Login & Security Activity History */}
          <section className="rounded-2xl rsw-surface p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <History className="w-5 h-5 text-[#06B6D4]" />
                <h3 className="font-display font-semibold text-base">Login & Security History</h3>
              </div>
              <button
                type="button"
                onClick={() => void logout()}
                className="text-xs font-medium text-[#EC4899] inline-flex items-center gap-1 hover:underline"
              >
                <LogOut className="w-3.5 h-3.5" /> End Session
              </button>
            </div>

            <div className="max-h-72 overflow-y-auto divide-y divide-slate-200/70 dark:divide-white/8 pr-1">
              {activityLogs.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400 py-4">
                  No security events recorded yet.
                </p>
              ) : (
                activityLogs.map((log) => (
                  <div key={log.id} className="py-2.5 flex items-start justify-between gap-3 text-xs">
                    <div className="min-w-0">
                      <p className="font-medium leading-snug">{log.description}</p>
                      <p className="text-slate-500 dark:text-slate-400 mt-0.5">
                        {log.deviceLabel || 'Web Session'} · {formatTimestamp(log.createdAt, true)}
                      </p>
                    </div>
                    <span className="font-mono text-[10px] text-slate-400 shrink-0">
                      {log.eventType}
                    </span>
                  </div>
                ))
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
