import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  CameraOff,
  SwitchCamera,
  Flashlight,
  FlashlightOff,
  Upload,
  CheckCircle2,
  Shield,
  QrCode,
  AlertTriangle,
} from 'lucide-react';
import { Html5Qrcode } from 'html5-qrcode';
import { motion, AnimatePresence } from 'motion/react';
import { useApp } from '../context/AppContext';
import { apiVerifyQr } from '../lib/api';

const EMBLEM_SRC = '/src/assets/images/rsw_brand_emblem_1796187184152.jpg';

export function QrLockScreen({ onUnlocked }: { onUnlocked: () => void }) {
  const { digitalId, pushToast } = useApp();

  const [cameraActive, setCameraActive] = useState(false);
  const [cameraStarting, setCameraStarting] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [scanFlash, setScanFlash] = useState<'idle' | 'success' | 'error'>('idle');

  const [verifying, setVerifying] = useState(false);
  const [manualToken, setManualToken] = useState('');
  const [verifiedUser, setVerifiedUser] = useState<{ name: string; rswId: string; photoUrl?: string } | null>(null);

  const scannerRef = useRef<Html5Qrcode | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const triggerFeedback = useCallback((kind: 'success' | 'error') => {
    setScanFlash(kind);
    if (kind === 'success' && typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      try {
        navigator.vibrate([70, 40, 70]);
      } catch {
        // vibration unavailable
      }
    }
    window.setTimeout(() => {
      if (mountedRef.current) setScanFlash('idle');
    }, 1200);
  }, []);

  const playHindiGreeting = useCallback((name: string) => {
    try {
      if ('speechSynthesis' in window) {
        window.speechSynthesis.cancel();
        const firstName = name.split(' ')[0] || 'Member';
        const text = `${firstName}, aapki ID confirm ho gayi hai. Welcome to RIKZEN SAFE!`;
        const utterance = new SpeechSynthesisUtterance(text);
        utterance.lang = 'hi-IN';
        utterance.rate = 1.0;
        utterance.pitch = 1.0;
        window.speechSynthesis.speak(utterance);
      }
    } catch {
      // speech synthesis unavailable
    }
  }, []);

  const processUnlockToken = useCallback(
    async (raw: string) => {
      const trimmed = raw.trim();
      if (!trimmed || verifying) return;

      setVerifying(true);
      try {
        let tokenToVerify = trimmed;
        if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
          try {
            const parsed = new URL(trimmed);
            const q = parsed.searchParams.get('verify');
            if (q) tokenToVerify = q;
          } catch {
            // keep raw
          }
        }

        const res = await apiVerifyQr(tokenToVerify);
        if (res.valid && res.rswId && res.displayName) {
          // Verify that the scanned QR matches the logged-in user's active digital ID or valid RSW identity
          const expectedRswId = digitalId?.rswId;
          if (expectedRswId && res.rswId !== expectedRswId) {
            triggerFeedback('error');
            pushToast('error', 'Wrong Account QR', 'This ID card belongs to another account. Never unlock the wrong account.');
            setVerifying(false);
            return;
          }

          setVerifiedUser({
            name: res.displayName,
            rswId: res.rswId,
            photoUrl: digitalId?.photoURL || '',
          });
          triggerFeedback('success');
          playHindiGreeting(res.displayName);

          // After verification animation (2.4s), unlock app
          window.setTimeout(() => {
            if (mountedRef.current) {
              onUnlocked();
            }
          }, 2400);
          return;
        }

        triggerFeedback('error');
        pushToast('error', 'Verification Failed', res.error || 'Invalid RIKZEN SAFE ID Card.');
      } catch (err) {
        triggerFeedback('error');
        pushToast('error', 'Scan Error', err instanceof Error ? err.message : 'Could not verify QR.');
      } finally {
        if (mountedRef.current && !verifiedUser) {
          setVerifying(false);
        }
      }
    },
    [digitalId?.rswId, digitalId?.photoURL, verifying, triggerFeedback, playHindiGreeting, onUnlocked, pushToast, verifiedUser]
  );

  const stopCamera = useCallback(async () => {
    setTorchOn(false);
    setTorchSupported(false);
    if (scannerRef.current) {
      try {
        if (scannerRef.current.isScanning) {
          await scannerRef.current.stop();
        }
        scannerRef.current.clear();
      } catch {
        // ignore
      }
      scannerRef.current = null;
    }
    if (mountedRef.current) {
      setCameraActive(false);
      setCameraStarting(false);
    }
  }, []);

  const startCamera = useCallback(
    async (requestedFacing: 'environment' | 'user' = facingMode) => {
      setCameraError(null);
      await stopCamera();
      if (!mountedRef.current) return;

      const el = document.getElementById('rsw-lock-reader');
      if (!el) return;

      setCameraStarting(true);
      try {
        const scanner = new Html5Qrcode('rsw-lock-reader', {
          verbose: false,
          experimentalFeatures: { useBarCodeDetectorIfSupported: true },
        });
        scannerRef.current = scanner;

        await scanner.start(
          { facingMode: requestedFacing },
          {
            fps: 18,
            qrbox: (vw, vh) => {
              const min = Math.min(vw, vh);
              const sz = Math.max(180, Math.min(260, Math.floor(min * 0.72)));
              return { width: sz, height: sz };
            },
            aspectRatio: 1.0,
            disableFlip: false,
          },
          (decoded) => {
            setManualToken(decoded);
            void processUnlockToken(decoded);
          },
          () => {}
        );

        if (mountedRef.current) {
          setCameraActive(true);
          setCameraStarting(false);
          try {
            const caps = scanner.getRunningTrackCapabilities() as MediaTrackCapabilities & { torch?: boolean };
            if (caps?.torch) setTorchSupported(true);
          } catch {
            // ignore
          }
        }
      } catch (err) {
        if (mountedRef.current) {
          setCameraActive(false);
          setCameraStarting(false);
          setCameraError(
            err instanceof Error ? err.message : 'Camera access blocked. You can upload your ID card QR image below.'
          );
        }
      }
    },
    [facingMode, stopCamera, processUnlockToken]
  );

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void startCamera('environment');
    }, 250);
    return () => {
      window.clearTimeout(timer);
      void stopCamera();
    };
  }, [startCamera, stopCamera]);

  const handleScanImageFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';

    await stopCamera();
    setVerifying(true);
    try {
      const fileScanner = new Html5Qrcode('rsw-lock-file-temp', { verbose: false });
      const decoded = await fileScanner.scanFile(file, false);
      fileScanner.clear();
      setManualToken(decoded);
      await processUnlockToken(decoded);
    } catch {
      triggerFeedback('error');
      pushToast('error', 'No QR Found', 'Upload a clear image of your RIKZEN SAFE Digital ID QR.');
      setVerifying(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950 text-slate-900 flex flex-col items-center justify-center p-4 sm:p-6 overflow-y-auto">
      {/* Hidden file scanner container */}
      <div id="rsw-lock-file-temp" className="hidden" />

      {/* Background radial glow */}
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(37,99,235,0.18)_0%,transparent_70%)]" />

      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
        className={`relative w-full max-w-lg rounded-[32px] bg-white border shadow-2xl p-6 sm:p-8 space-y-6 transition-all ${
          scanFlash === 'success'
            ? 'border-emerald-500 ring-8 ring-emerald-500/20'
            : scanFlash === 'error'
              ? 'border-rose-500 ring-8 ring-rose-500/20'
              : 'border-slate-200'
        }`}
      >
        {/* Top Header */}
        <div className="text-center space-y-2">
          <div className="w-14 h-14 rounded-2xl mx-auto overflow-hidden shadow-md ring-2 ring-blue-100 bg-blue-50 flex items-center justify-center">
            <img
              src={EMBLEM_SRC}
              alt="RIKZEN SAFE WORLD"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          </div>
          <div>
            <h1 className="font-display font-bold text-xl sm:text-2xl text-slate-900 tracking-tight">
              RIKZEN SAFE WORLD
            </h1>
            <p className="text-xs font-semibold text-blue-600 uppercase tracking-widest mt-0.5">
              Your Digital Life Is Protected
            </p>
          </div>
        </div>

        {verifiedUser ? (
          /* SUCCESS VERIFICATION ANIMATION SCREEN */
          <motion.div
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            className="py-8 text-center space-y-4"
          >
            <div className="w-20 h-20 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto shadow-inner ring-4 ring-emerald-50">
              <CheckCircle2 className="w-10 h-10" />
            </div>
            <div className="space-y-1">
              <h2 className="font-display text-2xl font-bold text-slate-900 uppercase">
                {verifiedUser.name}
              </h2>
              <p className="font-mono text-sm font-bold text-blue-600">{verifiedUser.rswId}</p>
            </div>
            <div className="p-3 rounded-2xl bg-emerald-50 border border-emerald-200 inline-block text-emerald-800 text-xs font-bold">
              YOUR IDENTITY IS VERIFIED · OPENING DASHBOARD...
            </div>
          </motion.div>
        ) : (
          /* LOCK SCREEN SCANNER VIEW */
          <div className="space-y-5">
            <div className="text-center space-y-1">
              <p className="text-xs font-bold text-slate-700">Your account is locked.</p>
              <p className="text-xs text-slate-500">
                Scan your registered ID card QR code or upload your Digital ID pass to unlock.
              </p>
            </div>

            {/* Camera Viewport */}
            <div className="relative rounded-2xl overflow-hidden bg-slate-950 h-64 sm:h-72 flex items-center justify-center border border-slate-200">
              <div id="rsw-lock-reader" className="w-full" />

              {cameraActive && (
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                  <div className="relative w-48 h-48 rounded-2xl border-2 border-blue-400 shadow-[0_0_0_9999px_rgba(15,23,42,0.38)]">
                    <div className="absolute left-2 right-2 top-2 h-0.5 rounded-full bg-gradient-to-r from-transparent via-sky-400 to-transparent shadow-[0_0_12px_#38bdf8] animate-rsw-scanline" />
                  </div>
                </div>
              )}

              {!cameraActive && !cameraStarting && (
                <div className="absolute inset-0 flex flex-col items-center justify-center p-5 text-center bg-slate-50">
                  <Shield className="w-10 h-10 text-blue-600 mb-2" />
                  <p className="text-xs font-semibold text-slate-800">Camera ready</p>
                </div>
              )}
            </div>

            {cameraError && (
              <p className="text-xs text-rose-600 bg-rose-50 border border-rose-200 p-2.5 rounded-xl">
                {cameraError}
              </p>
            )}

            {/* Controls */}
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={async () => {
                  const next = facingMode === 'environment' ? 'user' : 'environment';
                  setFacingMode(next);
                  await startCamera(next);
                }}
                className="min-h-[42px] px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold inline-flex items-center justify-center gap-2"
              >
                <SwitchCamera className="w-4 h-4 text-blue-600" /> Flip Camera
              </button>

              <button
                type="button"
                onClick={async () => {
                  if (!scannerRef.current || !torchSupported) return;
                  const next = !torchOn;
                  try {
                    await scannerRef.current.applyVideoConstraints({
                      advanced: [{ torch: next } as MediaTrackConstraintSet],
                    });
                    setTorchOn(next);
                  } catch {
                    // ignore
                  }
                }}
                className={`min-h-[42px] px-4 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-2 ${
                  torchOn ? 'bg-amber-100 text-amber-800' : 'bg-slate-100 text-slate-700'
                }`}
              >
                {torchOn ? <FlashlightOff className="w-4 h-4" /> : <Flashlight className="w-4 h-4 text-blue-600" />}
                {torchOn ? 'Torch On' : 'Flashlight'}
              </button>
            </div>

            {/* Upload Pass QR */}
            <label className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-blue-50 hover:bg-blue-100 border border-blue-200 text-blue-700 text-xs font-bold flex items-center justify-center gap-2 cursor-pointer transition-colors">
              <Upload className="w-4 h-4" />
              <span>Upload ID Card QR Image to Unlock</span>
              <input type="file" accept="image/*" onChange={handleScanImageFile} className="hidden" />
            </label>

            {verifying && (
              <div className="text-center text-xs text-blue-600 font-semibold animate-pulse">
                Verifying cryptographic credential against secure backend...
              </div>
            )}
          </div>
        )}

        <div className="pt-4 border-t border-slate-100 flex items-center justify-center gap-2 text-[11px] text-slate-400">
          <Shield className="w-3.5 h-3.5 text-blue-600" />
          <span>RIKZEN SAFE WORLD · Secure Session Protection</span>
        </div>
      </motion.div>
    </div>
  );
}
