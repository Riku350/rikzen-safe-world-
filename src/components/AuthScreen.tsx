import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import {
  Globe,
  QrCode,
  FileDown,
  ShieldCheck,
  CheckCircle2,
  XCircle,
  ArrowRight,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiVerifyQr } from '../lib/api';

const EMBLEM_SRC = '/src/assets/images/rsw_brand_emblem_1796187184152.jpg';

export function AuthScreen() {
  const {
    signInWithGoogle,
    pendingVerifyToken,
    setPendingVerifyToken,
  } = useApp();

  const [signingIn, setSigningIn] = useState(false);
  const [verifyLoading, setVerifyLoading] = useState(false);
  const [verifyResult, setVerifyResult] = useState<{
    valid: boolean;
    rswId?: string;
    displayName?: string;
    verifiedStatus?: string;
    issuedAt?: string;
    error?: string;
  } | null>(null);

  useEffect(() => {
    if (!pendingVerifyToken) return;
    let active = true;
    setVerifyLoading(true);
    apiVerifyQr(pendingVerifyToken)
      .then((res) => {
        if (active) setVerifyResult(res);
      })
      .catch((err) => {
        if (active) {
          setVerifyResult({
            valid: false,
            error: err instanceof Error ? err.message : 'Verification failed.',
          });
        }
      })
      .finally(() => {
        if (active) setVerifyLoading(false);
      });

    return () => {
      active = false;
    };
  }, [pendingVerifyToken]);

  const handleGoogleSignIn = async () => {
    setSigningIn(true);
    try {
      await signInWithGoogle();
    } finally {
      setSigningIn(false);
    }
  };

  const closeVerification = () => {
    setPendingVerifyToken(null);
    setVerifyResult(null);
    const url = new URL(window.location.href);
    url.searchParams.delete('verify');
    window.history.replaceState({}, '', url.pathname + url.search);
  };

  return (
    <div className="min-h-screen bg-white text-slate-900 flex flex-col">
      {/* Crisp White 3-Zone Top Bar */}
      <header className="max-w-7xl w-full mx-auto px-6 py-5 flex items-center justify-between gap-8 border-b border-slate-100">
        <div className="flex items-center gap-3 shrink-0">
          <img
            src={EMBLEM_SRC}
            alt="RIKZEN SAFE WORLD"
            referrerPolicy="no-referrer"
            className="w-9 h-9 rounded-xl object-cover shadow-sm ring-1 ring-slate-200"
          />
          <span className="font-display font-bold tracking-tight text-lg text-slate-900 whitespace-nowrap">
            RIKZEN SAFE WORLD
          </span>
        </div>

        <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-500">
          <span className="whitespace-nowrap">Website ID Cards</span>
          <span className="whitespace-nowrap">Instant QR Scanner</span>
          <span className="whitespace-nowrap">All-Websites PDF</span>
          <span className="whitespace-nowrap">Encrypted Vault</span>
        </nav>

        <button
          type="button"
          onClick={handleGoogleSignIn}
          disabled={signingIn}
          className="min-h-[40px] px-4 py-2 rounded-xl rsw-gradient-btn text-white text-xs font-semibold whitespace-nowrap shrink-0 transition-transform active:scale-[0.98]"
        >
          {signingIn ? 'Opening...' : 'Open Dashboard'}
        </button>
      </header>

      {/* Clean White & Light-Grey Hero Split */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-6 py-12 lg:py-20 grid lg:grid-cols-12 gap-12 items-center">
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
          className="lg:col-span-7 space-y-6"
        >
          <p className="text-sm font-semibold text-blue-600">
            RIKZEN SAFE WORLD · Direct Dashboard Access
          </p>

          <h1 className="font-display text-4xl sm:text-5xl lg:text-[56px] font-bold tracking-tight leading-[1.07] text-slate-900 max-w-2xl">
            Your Digital World.{' '}
            <span className="rsw-gradient-text">One Clean Place.</span>
          </h1>

          <p className="text-base sm:text-lg text-slate-600 max-w-xl leading-relaxed">
            Manage every saved website, view large high-contrast QR ID cards, scan QR codes
            instantly from camera or image upload, and download your entire directory in one
            multi-page PDF.
          </p>

          <div className="grid sm:grid-cols-2 gap-6 pt-5 border-t border-slate-200/80 max-w-2xl">
            <div className="flex items-start gap-3.5">
              <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
                <Globe className="w-5 h-5" />
              </div>
              <div>
                <h2 className="font-display font-semibold text-sm text-slate-900">
                  Large Website ID Cards
                </h2>
                <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                  Oversized, print-sharp QR codes, full URLs, linked Gmail accounts, and one-click PNG or PDF card download.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3.5">
              <div className="w-10 h-10 rounded-xl bg-sky-50 text-sky-600 flex items-center justify-center shrink-0">
                <FileDown className="w-5 h-5" />
              </div>
              <div>
                <h2 className="font-display font-semibold text-sm text-slate-900">
                  All-Websites PDF & ZIP Export
                </h2>
                <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                  Download every saved website with cover page, page numbers, QR sheets, ZIP archives, JSON, and CSV.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3.5">
              <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
                <QrCode className="w-5 h-5" />
              </div>
              <div>
                <h2 className="font-display font-semibold text-sm text-slate-900">
                  Instant Advanced QR Scanner
                </h2>
                <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                  Auto-activating front/rear camera, flashlight toggle, image-file scanning, and immediate website match preview.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3.5">
              <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <div>
                <h2 className="font-display font-semibold text-sm text-slate-900">
                  Zero PIN Friction · Firebase Synced
                </h2>
                <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                  Open straight into your live Firebase workspace with no PIN screens or lock interruptions.
                </p>
              </div>
            </div>
          </div>
        </motion.div>

        {/* Right Clean White Card */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, delay: 0.08, ease: [0.16, 1, 0.3, 1] }}
          className="lg:col-span-5"
        >
          <div className="rounded-3xl bg-slate-50/90 border border-slate-200/90 p-7 sm:p-9 shadow-xl shadow-slate-900/[0.04]">
            <div className="flex items-center gap-4 mb-6">
              <img
                src={EMBLEM_SRC}
                alt="RIKZEN SAFE WORLD"
                referrerPolicy="no-referrer"
                className="w-14 h-14 rounded-2xl object-cover shadow-md ring-1 ring-slate-200"
              />
              <div>
                <h2 className="font-display text-2xl font-bold tracking-tight text-slate-900">
                  Open Your Workspace
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  One-tap Google sync to load your saved Firebase records
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={handleGoogleSignIn}
              disabled={signingIn}
              className="w-full min-h-[54px] px-5 py-3.5 rounded-2xl rsw-gradient-btn text-white font-semibold text-sm flex items-center justify-center gap-3 transition-transform active:scale-[0.98] disabled:opacity-60"
            >
              <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="currentColor"
                  d="M21.35 11.1h-9.18v2.98h5.27c-.23 1.48-1.73 4.35-5.27 4.35-3.17 0-5.76-2.63-5.76-5.88s2.59-5.88 5.76-5.88c1.81 0 3.02.77 3.71 1.43l2.53-2.44C16.79 4.15 14.69 3.2 12.17 3.2 7.11 3.2 3 7.31 3 12.55s4.11 9.35 9.17 9.35c5.29 0 8.8-3.72 8.8-8.95 0-.6-.06-1.06-.14-1.85z"
                />
              </svg>
              <span>{signingIn ? 'Opening Dashboard...' : 'Continue with Google'}</span>
              <ArrowRight className="w-4 h-4 shrink-0" />
            </button>

            <p className="text-xs text-slate-500 leading-relaxed text-center mt-4">
              No passwords, no PIN popups, and no auto-lock screens. All existing websites, QR codes, and vault records remain preserved.
            </p>
          </div>
        </motion.div>
      </main>

      {/* Public Digital ID Verification Modal */}
      {pendingVerifyToken && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="max-w-md w-full rounded-3xl bg-white border border-slate-200 p-6 sm:p-7 shadow-2xl">
            <div className="flex items-center justify-between mb-5">
              <h3 className="font-display text-lg font-bold text-slate-900">
                Digital ID Verification
              </h3>
              <button
                type="button"
                onClick={closeVerification}
                aria-label="Close"
                className="p-2 rounded-xl hover:bg-slate-100 text-slate-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {verifyLoading ? (
              <div className="py-8 text-center text-sm text-slate-500">
                Verifying cryptographic QR signature...
              </div>
            ) : verifyResult?.valid ? (
              <div className="space-y-4">
                <div className="flex items-center gap-3 p-4 rounded-2xl bg-emerald-50 border border-emerald-200">
                  <CheckCircle2 className="w-6 h-6 text-emerald-600 shrink-0" />
                  <div>
                    <p className="font-semibold text-sm text-slate-900">
                      {verifyResult.verifiedStatus}
                    </p>
                    <p className="text-xs text-slate-600 mt-0.5">
                      Verified via RIKZEN SAFE WORLD backend
                    </p>
                  </div>
                </div>
                <div className="space-y-2.5 text-sm">
                  <div className="flex justify-between py-2 border-b border-slate-100">
                    <span className="text-slate-500">Member Name</span>
                    <span className="font-semibold text-slate-900">{verifyResult.displayName}</span>
                  </div>
                  <div className="flex justify-between py-2 border-b border-slate-100">
                    <span className="text-slate-500">Unique Member ID</span>
                    <span className="font-mono font-semibold text-blue-600">
                      {verifyResult.rswId}
                    </span>
                  </div>
                </div>
              </div>
            ) : (
              <div className="flex items-start gap-3 p-4 rounded-2xl bg-rose-50 border border-rose-200">
                <XCircle className="w-6 h-6 text-rose-600 shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold text-sm text-slate-900">Verification Failed</p>
                  <p className="text-xs text-slate-600 mt-1">
                    {verifyResult?.error || 'This QR code is invalid.'}
                  </p>
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={closeVerification}
              className="mt-6 w-full py-2.5 rounded-xl rsw-gradient-btn text-white text-sm font-semibold"
            >
              Done
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
