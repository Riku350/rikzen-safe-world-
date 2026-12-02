import React, { useEffect, useState } from 'react';
import {
  Camera,
  Save,
  ShieldCheck,
  Mail,
  Sun,
  Moon,
  LogOut,
  CheckCircle2,
  LifeBuoy,
} from 'lucide-react';
import { doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import { useApp } from '../context/AppContext';
import { db, handleFirestoreError, OperationType, storage } from '../lib/firebase';
import {
  compressImageToDataUrl,
  formatTimestamp,
  isValidEmailOptional,
  LIMITS,
  sanitizeString,
} from '../lib/validation';

export function ProfileView() {
  const {
    firebaseUser,
    profile,
    digitalId,
    theme,
    toggleTheme,
    logout,
    logActivity,
    pushToast,
  } = useApp();

  const [displayName, setDisplayName] = useState('');
  const [bio, setBio] = useState('');
  const [recoveryEmail, setRecoveryEmail] = useState('');
  const [photoURL, setPhotoURL] = useState('');
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (profile) {
      setDisplayName(profile.displayName || '');
      setBio(profile.bio || '');
      setRecoveryEmail(profile.recoveryEmail || '');
      setPhotoURL(profile.photoURL || '');
    }
  }, [profile]);

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !firebaseUser) return;
    setUploadingPhoto(true);
    try {
      const storageRef = ref(
        storage,
        `users/${firebaseUser.uid}/avatar_${Date.now()}_${file.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`
      );
      await uploadBytes(storageRef, file);
      const url = await getDownloadURL(storageRef);
      setPhotoURL(url);
      pushToast('success', 'Photo Uploaded', 'Saved to Firebase Storage. Click Save Profile to apply.');
    } catch {
      try {
        const compressed = await compressImageToDataUrl(file, 220);
        setPhotoURL(compressed);
        pushToast('success', 'Photo Ready', 'Optimized and ready. Click Save Profile to apply.');
      } catch (err) {
        pushToast('error', 'Upload Failed', err instanceof Error ? err.message : 'Invalid image.');
      }
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !profile) return;

    const cleanName = sanitizeString(displayName, LIMITS.DISPLAY_NAME);
    if (!cleanName) {
      pushToast('error', 'Name Required', 'Display name cannot be empty.');
      return;
    }
    if (!isValidEmailOptional(recoveryEmail)) {
      pushToast('error', 'Invalid Email', 'Enter a valid recovery email address.');
      return;
    }

    setSaving(true);
    const userPath = `users/${firebaseUser.uid}`;
    const didPath = `users/${firebaseUser.uid}/digitalIds/primary`;
    try {
      const cleanPhoto = sanitizeString(photoURL, LIMITS.PHOTO_URL);
      await updateDoc(doc(db, userPath), {
        displayName: cleanName,
        photoURL: cleanPhoto,
        bio: sanitizeString(bio, LIMITS.BIO),
        recoveryEmail: sanitizeString(recoveryEmail, LIMITS.EMAIL),
        updatedAt: serverTimestamp(),
      });

      // Keep Digital ID card synchronized with updated name & profile photo
      if (digitalId) {
        await updateDoc(doc(db, didPath), {
          displayName: cleanName,
          photoURL: cleanPhoto,
          updatedAt: serverTimestamp(),
        });
      }

      await logActivity('profile_updated', 'Updated profile details and synced Digital ID');
      pushToast('success', 'Profile Saved', 'Your profile and Digital ID card are up to date.');
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, userPath);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-2xl font-bold tracking-tight">My Profile</h2>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          Manage your verified RIKZEN SAFE WORLD identity, profile photo, recovery email, and workspace theme.
        </p>
      </div>

      <div className="grid lg:grid-cols-12 gap-6">
        {/* Left Identity Summary */}
        <div className="lg:col-span-4 space-y-5">
          <div className="rounded-3xl rsw-surface p-6 text-center space-y-4">
            <div className="relative w-24 h-24 mx-auto">
              <div className="w-24 h-24 rounded-3xl overflow-hidden ring-2 ring-[#7C3AED]/60 bg-[#7C3AED]/15 flex items-center justify-center font-display text-3xl font-bold text-[#7C3AED] dark:text-white">
                {photoURL ? (
                  <img
                    src={photoURL}
                    alt={displayName || 'Profile'}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  (displayName || 'R').charAt(0).toUpperCase()
                )}
              </div>
              <label
                title="Upload profile photo"
                className="absolute -bottom-1.5 -right-1.5 w-9 h-9 rounded-xl rsw-gradient-btn text-white flex items-center justify-center shadow-lg cursor-pointer hover:scale-105 transition-transform"
              >
                <Camera className="w-4 h-4" />
                <input
                  type="file"
                  accept="image/*"
                  onChange={handlePhotoUpload}
                  disabled={uploadingPhoto}
                  className="hidden"
                />
              </label>
            </div>

            <div>
              <h3 className="font-display text-xl font-bold truncate">
                {profile?.displayName || 'Member'}
              </h3>
              <p className="font-mono text-sm font-semibold text-[#7C3AED] dark:text-[#06B6D4] mt-0.5">
                {profile?.rswId}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 truncate">
                {profile?.email}
              </p>
            </div>

            <div className="pt-4 border-t border-slate-200/70 dark:border-white/8 space-y-2 text-xs text-left">
              <div className="flex items-center justify-between">
                <span className="text-slate-500 dark:text-slate-400">Status</span>
                <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-[#06B6D4] font-semibold">
                  <CheckCircle2 className="w-3.5 h-3.5" /> Verified Member
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500 dark:text-slate-400">Joined</span>
                <span className="font-mono">{formatTimestamp(profile?.createdAt)}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500 dark:text-slate-400">Auth Provider</span>
                <span className="font-medium">Google Gmail</span>
              </div>
            </div>
          </div>

          <div className="rounded-2xl rsw-surface p-5 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold">Appearance Theme</span>
              <button
                type="button"
                onClick={() => void toggleTheme()}
                className="min-h-[36px] px-3.5 rounded-xl bg-slate-100 dark:bg-white/8 text-xs font-semibold inline-flex items-center gap-2"
              >
                {theme === 'dark' ? (
                  <>
                    <Sun className="w-3.5 h-3.5 text-[#06B6D4]" /> Switch to Light
                  </>
                ) : (
                  <>
                    <Moon className="w-3.5 h-3.5 text-[#7C3AED]" /> Switch to Dark
                  </>
                )}
              </button>
            </div>

            <button
              type="button"
              onClick={() => void logout()}
              className="w-full min-h-[42px] rounded-xl bg-[#EC4899]/12 hover:bg-[#EC4899]/20 text-[#EC4899] text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors"
            >
              <LogOut className="w-4 h-4" />
              Sign Out of All Active Controls
            </button>
          </div>
        </div>

        {/* Right Profile Form & Account Recovery */}
        <div className="lg:col-span-8 space-y-6">
          <form onSubmit={handleSaveProfile} className="rounded-2xl rsw-surface p-6 space-y-5">
            <h3 className="font-display font-semibold text-base">Account Details</h3>

            <div className="grid sm:grid-cols-2 gap-4">
              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                  Full Display Name *
                </span>
                <input
                  type="text"
                  required
                  maxLength={LIMITS.DISPLAY_NAME}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-100/80 dark:bg-white/5 border border-slate-200/70 dark:border-white/10 text-sm focus:outline-none focus:border-[#7C3AED]"
                />
              </label>

              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                  Registered Google Gmail (Immutable)
                </span>
                <div className="min-h-[44px] px-3.5 py-2.5 rounded-xl bg-slate-100/50 dark:bg-white/[0.03] border border-slate-200/60 dark:border-white/8 text-sm font-mono text-slate-500 dark:text-slate-400 flex items-center gap-2">
                  <Mail className="w-4 h-4 shrink-0" />
                  <span className="truncate">{profile?.email}</span>
                </div>
              </label>
            </div>

            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                Backup / Recovery Email
              </span>
              <input
                type="email"
                maxLength={LIMITS.EMAIL}
                value={recoveryEmail}
                onChange={(e) => setRecoveryEmail(e.target.value)}
                placeholder="backup-recovery@gmail.com"
                className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-100/80 dark:bg-white/5 border border-slate-200/70 dark:border-white/10 text-sm font-mono focus:outline-none focus:border-[#7C3AED]"
              />
            </label>

            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                Short Bio / Workspace Role
              </span>
              <textarea
                rows={3}
                maxLength={LIMITS.BIO}
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                placeholder="Founder, full-stack builder, cloud architect..."
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-100/80 dark:bg-white/5 border border-slate-200/70 dark:border-white/10 text-sm focus:outline-none focus:border-[#7C3AED]"
              />
            </label>

            <div className="flex items-center justify-end">
              <button
                type="submit"
                disabled={saving || uploadingPhoto}
                className="min-h-[44px] px-6 py-2.5 rounded-xl rsw-gradient-btn text-white text-sm font-semibold inline-flex items-center gap-2 disabled:opacity-50"
              >
                <Save className="w-4 h-4" />
                {saving ? 'Saving Profile...' : 'Save Profile & Sync Digital ID'}
              </button>
            </div>
          </form>

          {/* Account Recovery Guidance */}
          <section className="rounded-2xl rsw-surface p-6 space-y-3">
            <div className="flex items-center gap-2.5">
              <LifeBuoy className="w-5 h-5 text-[#06B6D4]" />
              <h3 className="font-display font-semibold text-base">Account Recovery & Ownership</h3>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              Your account is bound cryptographically to your verified Google Gmail ({profile?.email}). If you ever forget your 6-digit Auto-Lock PIN, sign out securely from the Lock Screen and re-authenticate with Google to set a new PIN in Security Settings. Keep your Google Account 2-Step Verification enabled for maximum protection.
            </p>
            <div className="flex items-center gap-2 text-xs text-emerald-600 dark:text-[#06B6D4] font-medium pt-1">
              <ShieldCheck className="w-4 h-4 shrink-0" />
              <span>Firestore Rules strictly isolate all records to UID {profile?.uid?.slice(0, 10)}...</span>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
