import React, { useEffect, useState } from 'react';
import {
  Camera,
  Save,
  ShieldCheck,
  Mail,
  LogOut,
  CheckCircle2,
  LifeBuoy,
  Sparkles,
} from 'lucide-react';
import { motion } from 'motion/react';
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
        <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
          My Profile
        </h2>
        <p className="text-sm text-slate-500 mt-1">
          Manage your verified RIKZEN SAFE WORLD identity, profile photo, and backup recovery email.
        </p>
      </div>

      <div className="grid lg:grid-cols-12 gap-6">
        {/* Left Identity Summary */}
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25 }}
          className="lg:col-span-4 space-y-5"
        >
          <div className="rounded-3xl bg-white border border-slate-200/90 shadow-sm p-6 text-center space-y-4">
            <div className="relative w-28 h-28 mx-auto">
              <div className="w-28 h-28 rounded-3xl overflow-hidden ring-4 ring-blue-100 bg-blue-50 flex items-center justify-center font-display text-4xl font-bold text-blue-600">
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
                className="absolute -bottom-1.5 -right-1.5 w-10 h-10 rounded-xl rsw-gradient-btn text-white flex items-center justify-center shadow-md cursor-pointer hover:scale-105 transition-transform"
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
              <h3 className="font-display text-xl font-bold text-slate-900 truncate">
                {profile?.displayName || 'Member'}
              </h3>
              <p className="font-mono text-sm font-semibold text-blue-600 mt-0.5">
                {profile?.rswId}
              </p>
              <p className="text-xs text-slate-500 mt-1 truncate">
                {profile?.email}
              </p>
            </div>

            <div className="pt-4 border-t border-slate-100 space-y-2.5 text-xs text-left">
              <div className="flex items-center justify-between">
                <span className="text-slate-500">Status</span>
                <span className="inline-flex items-center gap-1 text-emerald-600 font-semibold">
                  <CheckCircle2 className="w-3.5 h-3.5" /> Verified Member
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500">Joined</span>
                <span className="font-mono text-slate-700">{formatTimestamp(profile?.createdAt)}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500">Auth Provider</span>
                <span className="font-medium text-slate-700">Google Gmail</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500">Direct Access</span>
                <span className="inline-flex items-center gap-1 text-blue-600 font-semibold">
                  <Sparkles className="w-3.5 h-3.5" /> Instant Open
                </span>
              </div>
            </div>
          </div>

          <div className="rounded-2xl bg-slate-50 border border-slate-200/80 p-5 space-y-3">
            <p className="text-xs font-semibold text-slate-700">Session Controls</p>
            <p className="text-xs text-slate-500 leading-relaxed">
              Your workspace opens directly with your Google session—no extra PIN or lock popups required.
            </p>
            <button
              type="button"
              onClick={() => void logout()}
              className="w-full min-h-[44px] rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200/80 text-rose-600 text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors"
            >
              <LogOut className="w-4 h-4" />
              Sign Out of Workspace
            </button>
          </div>
        </motion.div>

        {/* Right Profile Form & Account Ownership */}
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25, delay: 0.05 }}
          className="lg:col-span-8 space-y-6"
        >
          <form
            onSubmit={handleSaveProfile}
            className="rounded-3xl bg-white border border-slate-200/90 shadow-sm p-6 sm:p-7 space-y-5"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-4">
              <div>
                <h3 className="font-display font-bold text-lg text-slate-900">Account Details</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Changes sync automatically to your Digital ID Card.
                </p>
              </div>
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              <label className="block space-y-1.5">
                <span className="text-xs font-semibold text-slate-700">
                  Full Display Name *
                </span>
                <input
                  type="text"
                  required
                  maxLength={LIMITS.DISPLAY_NAME}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-50 border border-slate-200 text-slate-900 text-sm focus:bg-white focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/15 transition-all"
                />
              </label>

              <label className="block space-y-1.5">
                <span className="text-xs font-semibold text-slate-700">
                  Registered Google Gmail (Immutable)
                </span>
                <div className="min-h-[44px] px-3.5 py-2.5 rounded-xl bg-slate-100/80 border border-slate-200 text-sm font-mono text-slate-500 flex items-center gap-2">
                  <Mail className="w-4 h-4 text-blue-600 shrink-0" />
                  <span className="truncate">{profile?.email}</span>
                </div>
              </label>
            </div>

            <label className="block space-y-1.5">
              <span className="text-xs font-semibold text-slate-700">
                Backup / Recovery Email
              </span>
              <input
                type="email"
                maxLength={LIMITS.EMAIL}
                value={recoveryEmail}
                onChange={(e) => setRecoveryEmail(e.target.value)}
                placeholder="backup-recovery@gmail.com"
                className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-50 border border-slate-200 text-slate-900 text-sm font-mono focus:bg-white focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/15 transition-all"
              />
            </label>

            <label className="block space-y-1.5">
              <span className="text-xs font-semibold text-slate-700">
                Short Bio / Workspace Role
              </span>
              <textarea
                rows={3}
                maxLength={LIMITS.BIO}
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                placeholder="Founder, full-stack builder, cloud architect..."
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-slate-900 text-sm focus:bg-white focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/15 transition-all"
              />
            </label>

            <div className="flex items-center justify-end pt-2">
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
          <section className="rounded-3xl bg-slate-50 border border-slate-200/80 p-6 space-y-3">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-blue-100 text-blue-600 flex items-center justify-center">
                <LifeBuoy className="w-5 h-5" />
              </div>
              <h3 className="font-display font-bold text-base text-slate-900">
                Account Ownership & Private Cloud Sync
              </h3>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Your workspace is tied strictly to your verified Google Gmail ({profile?.email}). All saved websites, QR codes, prompts, and vault entries sync automatically across your devices with owner-only database isolation. Keep Google 2-Step Verification enabled on your Google Account for best protection.
            </p>
            <div className="flex items-center gap-2 text-xs text-emerald-700 font-semibold pt-1">
              <ShieldCheck className="w-4 h-4 shrink-0 text-emerald-600" />
              <span>Private owner isolation active for UID {profile?.uid?.slice(0, 12)}…</span>
            </div>
          </section>
        </motion.div>
      </div>
    </div>
  );
}
