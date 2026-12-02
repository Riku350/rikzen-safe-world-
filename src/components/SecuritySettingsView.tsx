import React, { useState } from 'react';
import {
  Shield,
  Lock,
  Unlock,
  QrCode,
  RefreshCw,
  Clock,
  FileDown,
  Archive,
  FileJson,
  FileSpreadsheet,
  History,
  Database,
  CheckCircle2,
  LogOut,
  AlertTriangle,
} from 'lucide-react';
import { doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { useApp } from '../context/AppContext';
import { apiSignQr } from '../lib/api';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { formatTimestamp } from '../lib/validation';
import {
  exportAllQrCodesSheetPdf,
  exportQrCodesZip,
  exportWebsitesCsv,
  exportWebsitesDirectoryPdf,
  exportWebsitesJson,
  type PdfSortMode,
} from '../lib/exporters';
import type { AutoLockDuration } from '../types';

export function SecuritySettingsView() {
  const {
    firebaseUser,
    profile,
    securitySettings,
    websites,
    vaultRecords,
    prompts,
    activityLogs,
    setActiveSection,
    logout,
    pushToast,
  } = useApp();

  const [sortBy, setSortBy] = useState<PdfSortMode>('alphabetical');
  const [exportStatus, setExportStatus] = useState<string | null>(null);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [rotatingQr, setRotatingQr] = useState(false);
  const [savingSettings, setSavingSettings] = useState(false);

  const durationOptions: { label: string; value: AutoLockDuration }[] = [
    { label: 'Immediately (0 min)', value: 'immediately' },
    { label: '1 minute', value: 1 },
    { label: '5 minutes', value: 5 },
    { label: '10 minutes (Recommended)', value: 10 },
    { label: '15 minutes', value: 15 },
    { label: '30 minutes', value: 30 },
    { label: '1 hour', value: 60 },
  ];

  const handleUpdateLockSettings = async (enabled: boolean, duration: AutoLockDuration) => {
    if (!firebaseUser) return;
    setSavingSettings(true);
    const path = `users/${firebaseUser.uid}/securitySettings/config`;
    try {
      await updateDoc(doc(db, path), {
        appLockEnabled: enabled,
        lockDuration: duration,
        updatedAt: serverTimestamp(),
      });
      pushToast('success', 'Security Settings Saved', enabled ? `App Lock active (${duration})` : 'App Lock disabled');
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    } finally {
      setSavingSettings(false);
    }
  };

  const handleRotateUnlockQr = async () => {
    if (!firebaseUser || !profile) return;
    setRotatingQr(true);
    const didPath = `users/${firebaseUser.uid}/digitalIds/primary`;
    try {
      const { token } = await apiSignQr({
        qrType: 'digital_id',
        rswId: profile.rswId,
        displayName: profile.displayName,
      });
      await updateDoc(doc(db, didPath), {
        verificationToken: token,
        updatedAt: serverTimestamp(),
      });
      pushToast('success', 'Unlock QR Regenerated', 'Old QR credentials have been revoked successfully.');
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, didPath);
    } finally {
      setRotatingQr(false);
    }
  };

  const runExport = async (label: string, fn: () => Promise<void>, doneMsg: string) => {
    if (websites.length === 0) {
      pushToast('info', 'No Websites Saved', 'Add at least one website first.');
      return;
    }
    setExportStatus(label);
    setProgress({ done: 0, total: websites.length });
    try {
      await fn();
      pushToast('success', 'Export Complete', doneMsg);
    } catch (err) {
      pushToast('error', 'Export Failed', err instanceof Error ? err.message : 'Please try again.');
    } finally {
      setExportStatus(null);
      setProgress(null);
    }
  };

  const isLocked = securitySettings?.appLockEnabled ?? false;
  const currentDuration = securitySettings?.lockDuration ?? 10;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            App Lock & Security
          </h2>
          <p className="text-sm text-slate-500 mt-0.5">
            Configure inactivity app lock, regenerate unlock QR credentials, and manage secure data exports.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void logout()}
          className="min-h-[42px] px-4 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-600 text-xs font-semibold inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
        >
          <LogOut className="w-4 h-4" />
          Sign Out
        </button>
      </div>

      {/* App Lock & Security Configuration Card */}
      <section className="rounded-3xl bg-white border border-slate-200 shadow-sm p-6 sm:p-7 space-y-6">
        <div className="flex items-center justify-between border-b border-slate-100 pb-4">
          <div className="flex items-center gap-3">
            <div className={`w-10 h-10 rounded-2xl flex items-center justify-center ${isLocked ? 'bg-emerald-50 text-emerald-600' : 'bg-slate-100 text-slate-500'}`}>
              {isLocked ? <Lock className="w-5 h-5" /> : <Unlock className="w-5 h-5" />}
            </div>
            <div>
              <h3 className="font-display font-bold text-lg text-slate-900">
                APP LOCK & SECURITY
              </h3>
              <p className="text-xs text-slate-500">
                {isLocked ? `Active — Locks after ${currentDuration}` : 'App lock is currently disabled'}
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={savingSettings}
            onClick={() => void handleUpdateLockSettings(!isLocked, currentDuration)}
            className={`min-h-[40px] px-5 py-2 rounded-xl text-xs font-bold transition-all ${
              isLocked
                ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            {isLocked ? 'App Lock Enabled' : 'Enable App Lock'}
          </button>
        </div>

        <div className="grid md:grid-cols-2 gap-6 items-center">
          <div className="space-y-3">
            <label className="block text-xs font-semibold text-slate-700">
              Lock After Inactivity / Leaving App
            </label>
            <select
              value={currentDuration}
              onChange={(e) => {
                const val = e.target.value;
                const parsed: AutoLockDuration = val === 'immediately' ? 'immediately' : (Number(val) as AutoLockDuration);
                void handleUpdateLockSettings(isLocked, parsed);
              }}
              className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-50 border border-slate-200 text-slate-900 text-sm font-semibold focus:bg-white focus:outline-none focus:border-blue-500"
            >
              {durationOptions.map((opt) => (
                <option key={String(opt.value)} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
            <p className="text-[11px] text-slate-500 leading-relaxed">
              When you leave or close the application, elapsed time is checked against this duration. If expired, the secure QR Lock Screen appears automatically.
            </p>
          </div>

          <div className="p-5 rounded-2xl bg-blue-50/70 border border-blue-200/80 space-y-3">
            <div className="flex items-center gap-2">
              <QrCode className="w-5 h-5 text-blue-600" />
              <h4 className="font-display font-bold text-sm text-slate-900">
                Unlock QR Credentials
              </h4>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Your Digital ID card contains your secure unlock credential. If compromised, you can instantly regenerate and revoke old QR codes.
            </p>
            <div className="flex flex-wrap gap-2 pt-1">
              <button
                type="button"
                disabled={rotatingQr}
                onClick={() => void handleRotateUnlockQr()}
                className="min-h-[38px] px-4 py-2 rounded-xl rsw-gradient-btn text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${rotatingQr ? 'animate-spin' : ''}`} />
                {rotatingQr ? 'Regenerating...' : 'Regenerate & Revoke Old QR'}
              </button>
              <button
                type="button"
                onClick={() => setActiveSection('digital-id')}
                className="min-h-[38px] px-4 py-2 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 text-xs font-semibold"
              >
                View Digital ID Card
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Bulk Export Center */}
      <section className="rounded-3xl bg-white border border-slate-200 shadow-sm p-6 sm:p-7 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h3 className="font-display font-bold text-lg text-slate-900">
              DOWNLOAD ALL WEBSITES PDF & Exports
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Generate a master multi-page PDF containing all saved websites, QR codes, and credentials.
            </p>
          </div>

          <div className="inline-flex p-1 rounded-xl bg-slate-100 w-fit">
            <button
              type="button"
              onClick={() => setSortBy('alphabetical')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                sortBy === 'alphabetical'
                  ? 'bg-white text-blue-600 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Alphabetical (A–Z)
            </button>
            <button
              type="button"
              onClick={() => setSortBy('category')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                sortBy === 'category'
                  ? 'bg-white text-blue-600 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Group by Category
            </button>
          </div>
        </div>

        {exportStatus && (
          <div className="p-4 rounded-2xl bg-blue-50 border border-blue-200 space-y-2">
            <div className="flex justify-between text-xs font-semibold text-blue-700">
              <span>{exportStatus}</span>
              {progress && (
                <span className="font-mono tabular-nums">
                  {progress.done} / {progress.total}
                </span>
              )}
            </div>
            <div className="w-full h-2 rounded-full bg-blue-200 overflow-hidden">
              <div
                className="h-full bg-blue-600 transition-all"
                style={{
                  width: progress
                    ? `${Math.max(8, Math.round((progress.done / Math.max(1, progress.total)) * 100))}%`
                    : '50%',
                }}
              />
            </div>
          </div>
        )}

        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <button
            type="button"
            disabled={Boolean(exportStatus) || websites.length === 0}
            onClick={() =>
              void runExport(
                'Building Complete All-Websites PDF...',
                () =>
                  exportWebsitesDirectoryPdf(websites, {
                    sortBy,
                    title: 'Complete Websites & QR Directory',
                    memberName: profile?.displayName,
                    rswId: profile?.rswId,
                    onProgress: (done, total) => setProgress({ done, total }),
                  }),
                `Downloaded PDF with all ${websites.length} websites.`
              )
            }
            className="sm:col-span-2 lg:col-span-3 p-5 rounded-2xl rsw-gradient-btn text-white text-left flex items-center justify-between gap-4 disabled:opacity-50"
          >
            <div>
              <p className="font-display font-bold text-base tracking-wide">
                DOWNLOAD ALL WEBSITES PDF
              </p>
              <p className="text-xs text-blue-100 mt-0.5">
                Executive cover page, large scannable QR codes, URLs, account emails, notes, and automatic page numbers ({websites.length} websites).
              </p>
            </div>
            <FileDown className="w-6 h-6 shrink-0" />
          </button>

          <button
            type="button"
            disabled={Boolean(exportStatus) || websites.length === 0}
            onClick={() =>
              void runExport(
                'Generating All QR Codes Sheet PDF...',
                () =>
                  exportAllQrCodesSheetPdf(websites, sortBy, (done, total) =>
                    setProgress({ done, total })
                  ),
                `Downloaded printable QR grid PDF.`
              )
            }
            className="p-4 rounded-2xl bg-slate-50 hover:bg-blue-50 border border-slate-200 hover:border-blue-200 text-left space-y-2 transition-colors disabled:opacity-50"
          >
            <QrCode className="w-5 h-5 text-blue-600" />
            <p className="font-bold text-sm text-slate-900">All QR Codes Sheet (PDF)</p>
            <p className="text-xs text-slate-500">Compact multi-page printable grid of all website QRs.</p>
          </button>

          <button
            type="button"
            disabled={Boolean(exportStatus) || websites.length === 0}
            onClick={() =>
              void runExport(
                'Creating ZIP Archive of QR PNGs...',
                () => exportQrCodesZip(websites, (done, total) => setProgress({ done, total })),
                `Downloaded ZIP with ${websites.length} PNG QR images.`
              )
            }
            className="p-4 rounded-2xl bg-slate-50 hover:bg-blue-50 border border-slate-200 hover:border-blue-200 text-left space-y-2 transition-colors disabled:opacity-50"
          >
            <Archive className="w-5 h-5 text-blue-600" />
            <p className="font-bold text-sm text-slate-900">Individual QR Images (ZIP)</p>
            <p className="text-xs text-slate-500">High-resolution 720px PNG QR file for each website.</p>
          </button>

          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              disabled={websites.length === 0}
              onClick={() => {
                exportWebsitesJson(websites);
                pushToast('success', 'JSON Backup Saved');
              }}
              className="p-4 rounded-2xl bg-slate-50 hover:bg-blue-50 border border-slate-200 hover:border-blue-200 text-left space-y-2 transition-colors disabled:opacity-50"
            >
              <FileJson className="w-5 h-5 text-blue-600" />
              <p className="font-bold text-sm text-slate-900">JSON</p>
              <p className="text-[11px] text-slate-500">Full backup</p>
            </button>

            <button
              type="button"
              disabled={websites.length === 0}
              onClick={() => {
                exportWebsitesCsv(websites);
                pushToast('success', 'CSV Export Saved');
              }}
              className="p-4 rounded-2xl bg-slate-50 hover:bg-blue-50 border border-slate-200 hover:border-blue-200 text-left space-y-2 transition-colors disabled:opacity-50"
            >
              <FileSpreadsheet className="w-5 h-5 text-blue-600" />
              <p className="font-bold text-sm text-slate-900">CSV</p>
              <p className="text-[11px] text-slate-500">Spreadsheet</p>
            </button>
          </div>
        </div>
      </section>

      <div className="grid lg:grid-cols-12 gap-6">
        {/* Cloud Sync Status */}
        <section className="lg:col-span-5 rounded-2xl bg-white border border-slate-200 shadow-sm p-6 space-y-4">
          <div className="flex items-center gap-2.5">
            <Database className="w-5 h-5 text-blue-600" />
            <h3 className="font-display font-bold text-base text-slate-900">
              Firebase Database Sync
            </h3>
          </div>

          <div className="space-y-2.5 text-xs">
            <div className="flex justify-between py-2 border-b border-slate-100">
              <span className="text-slate-500">Cloud Status</span>
              <span className="inline-flex items-center gap-1 font-semibold text-emerald-600">
                <CheckCircle2 className="w-3.5 h-3.5" /> Live & Connected
              </span>
            </div>
            <div className="flex justify-between py-2 border-b border-slate-100">
              <span className="text-slate-500">Saved Websites</span>
              <span className="font-mono font-bold text-slate-900 tabular-nums">{websites.length}</span>
            </div>
            <div className="flex justify-between py-2 border-b border-slate-100">
              <span className="text-slate-500">Encrypted Vault Records</span>
              <span className="font-mono font-bold text-slate-900 tabular-nums">{vaultRecords.length}</span>
            </div>
            <div className="flex justify-between py-2">
              <span className="text-slate-500">Saved AI Prompts</span>
              <span className="font-mono font-bold text-slate-900 tabular-nums">{prompts.length}</span>
            </div>
          </div>
        </section>

        {/* Activity Log */}
        <section className="lg:col-span-7 rounded-2xl bg-white border border-slate-200 shadow-sm p-6 space-y-4">
          <div className="flex items-center gap-2.5">
            <History className="w-5 h-5 text-blue-600" />
            <h3 className="font-display font-bold text-base text-slate-900">Workspace Activity</h3>
          </div>

          <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 pr-1">
            {activityLogs.length === 0 ? (
              <p className="text-xs text-slate-500 py-4">No activity recorded yet.</p>
            ) : (
              activityLogs.map((log) => (
                <div key={log.id} className="py-2.5 flex items-start justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <p className="font-medium text-slate-800 leading-snug">{log.description}</p>
                    <p className="text-slate-400 mt-0.5">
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
  );
}
