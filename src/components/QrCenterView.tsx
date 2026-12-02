import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import { motion, AnimatePresence } from 'motion/react';
import {
  QrCode,
  Camera,
  CameraOff,
  SwitchCamera,
  Flashlight,
  FlashlightOff,
  Upload,
  CheckCircle2,
  XCircle,
  ExternalLink,
  Copy,
  Plus,
  Trash2,
  FileDown,
  Archive,
  PlusCircle,
  Globe,
  Mail,
} from 'lucide-react';
import { deleteDoc, doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { useApp } from '../context/AppContext';
import { apiSignQr, apiVerifyQr } from '../lib/api';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { formatTimestamp, generateSafeDocId, sanitizeHttpUrl } from '../lib/validation';
import {
  exportAllQrCodesSheetPdf,
  exportQrCodesZip,
  exportSingleWebsitePdf,
} from '../lib/exporters';
import type { WebsiteRecord } from '../types';
import { QrCodeImage, QrDownloadButton } from './QrCodeImage';

type CenterTab = 'scanner' | 'library';

interface ScanOutcome {
  kind: 'matched_website' | 'external_url' | 'identity' | 'error';
  title: string;
  detail: string;
  matchedSite?: WebsiteRecord;
  url?: string;
  rswId?: string;
  displayName?: string;
  issuedAt?: string;
  scannedAt: number;
}

function normalizeUrlForMatch(raw: string): string {
  try {
    const u = new URL(raw.trim());
    return `${u.hostname.replace(/^www\./i, '').toLowerCase()}${u.pathname.replace(/\/+$/, '').toLowerCase()}${u.search}`;
  } catch {
    return raw.trim().toLowerCase().replace(/\/+$/, '');
  }
}

export function QrCenterView() {
  const {
    firebaseUser,
    profile,
    digitalId,
    websites,
    qrRecords,
    pendingVerifyToken,
    setPendingVerifyToken,
    setActiveSection,
    setEditingWebsite,
    setPrefillWebsiteUrl,
    pushToast,
  } = useApp();

  const [activeTab, setActiveTab] = useState<CenterTab>('scanner');
  const [creatingIdentityQr, setCreatingIdentityQr] = useState(false);

  // Advanced Camera Scanner State
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraStarting, setCameraStarting] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [scanFlash, setScanFlash] = useState<'idle' | 'success' | 'error'>('idle');

  const scannerRef = useRef<Html5Qrcode | null>(null);
  const lastScanRef = useRef<{ value: string; time: number }>({ value: '', time: 0 });
  const mountedRef = useRef(true);

  const [manualInput, setManualInput] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [scanOutcome, setScanOutcome] = useState<ScanOutcome | null>(null);
  const [scanHistory, setScanHistory] = useState<ScanOutcome[]>([]);
  const [bulkExporting, setBulkExporting] = useState<string | null>(null);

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
        navigator.vibrate([65, 35, 65]);
      } catch {
        // vibration unavailable
      }
    }
    window.setTimeout(() => {
      if (mountedRef.current) setScanFlash('idle');
    }, 900);
  }, []);

  const processDecodedPayload = useCallback(
    async (raw: string, fromCamera = false) => {
      const trimmed = raw.trim();
      if (!trimmed) return;

      // Prevent duplicate rapid-fire scans of the exact same QR within 3.5 seconds
      const now = Date.now();
      if (
        fromCamera &&
        lastScanRef.current.value === trimmed &&
        now - lastScanRef.current.time < 3500
      ) {
        return;
      }
      lastScanRef.current = { value: trimmed, time: now };

      setVerifying(true);
      try {
        // 1. Check if it is a RIKZEN SAFE WORLD signed Digital ID / Identity verification QR
        if (trimmed.includes('RSW1.') || trimmed.includes('verify=')) {
          const res = await apiVerifyQr(trimmed);
          if (res.valid) {
            const outcome: ScanOutcome = {
              kind: 'identity',
              title: res.verifiedStatus || 'Verified Member',
              detail: 'Cryptographic signature verified via RIKZEN SAFE WORLD.',
              rswId: res.rswId,
              displayName: res.displayName,
              issuedAt: res.issuedAt,
              scannedAt: now,
            };
            setScanOutcome(outcome);
            setScanHistory((prev) => [outcome, ...prev.slice(0, 7)]);
            triggerFeedback('success');
            pushToast('success', 'Verified Digital ID', `${res.displayName} (${res.rswId})`);
            return;
          }
          const errOutcome: ScanOutcome = {
            kind: 'error',
            title: 'Invalid Verification Token',
            detail: res.error || 'Signature verification failed.',
            scannedAt: now,
          };
          setScanOutcome(errOutcome);
          triggerFeedback('error');
          return;
        }

        // 2. Match directly against saved websites in Firestore!
        const normalizedScan = normalizeUrlForMatch(trimmed);
        const matchedSite = websites.find(
          (w) =>
            normalizeUrlForMatch(w.url) === normalizedScan ||
            normalizeUrlForMatch(w.qrCodeValue || '') === normalizedScan ||
            w.url.trim() === trimmed
        );

        if (matchedSite) {
          const outcome: ScanOutcome = {
            kind: 'matched_website',
            title: matchedSite.name,
            detail: matchedSite.url,
            matchedSite,
            url: matchedSite.url,
            scannedAt: now,
          };
          setScanOutcome(outcome);
          setScanHistory((prev) => [outcome, ...prev.slice(0, 7)]);
          triggerFeedback('success');
          pushToast('success', 'Saved Website Found', matchedSite.name);
          return;
        }

        // 3. Check if it is a valid external website URL
        const safeUrl = sanitizeHttpUrl(trimmed);
        if (safeUrl) {
          const outcome: ScanOutcome = {
            kind: 'external_url',
            title: 'Website QR Detected',
            detail: safeUrl,
            url: safeUrl,
            scannedAt: now,
          };
          setScanOutcome(outcome);
          setScanHistory((prev) => [outcome, ...prev.slice(0, 7)]);
          triggerFeedback('success');
          pushToast('success', 'QR Code Scanned', safeUrl);
          return;
        }

        const errOutcome: ScanOutcome = {
          kind: 'error',
          title: 'Unrecognized QR Payload',
          detail: trimmed.slice(0, 180),
          scannedAt: now,
        };
        setScanOutcome(errOutcome);
        triggerFeedback('error');
      } catch (err) {
        const errOutcome: ScanOutcome = {
          kind: 'error',
          title: 'Scan Error',
          detail: err instanceof Error ? err.message : 'Unable to read QR code.',
          scannedAt: now,
        };
        setScanOutcome(errOutcome);
        triggerFeedback('error');
      } finally {
        if (mountedRef.current) setVerifying(false);
      }
    },
    [websites, pushToast, triggerFeedback]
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
        // ignore cleanup race
      }
      scannerRef.current = null;
    }
    if (mountedRef.current) {
      setCameraActive(false);
      setCameraStarting(false);
    }
  }, []);

  const applyCameraEnhancements = useCallback((scanner: Html5Qrcode) => {
    try {
      const capabilities = scanner.getRunningTrackCapabilities() as MediaTrackCapabilities & {
        torch?: boolean;
        focusMode?: string[];
      };
      if (capabilities?.torch) {
        setTorchSupported(true);
      }
      // Request continuous autofocus when supported by the camera lens
      if (Array.isArray(capabilities?.focusMode) && capabilities.focusMode.includes('continuous')) {
        void scanner.applyVideoConstraints({
          advanced: [{ focusMode: 'continuous' } as MediaTrackConstraintSet],
        });
      }
    } catch {
      // capabilities unavailable on some desktop webcams
    }
  }, []);

  const startCamera = useCallback(
    async (requestedFacing: 'environment' | 'user' = facingMode) => {
      setCameraError(null);
      await stopCamera();
      if (!mountedRef.current) return;

      const readerEl = document.getElementById('rsw-qr-reader');
      if (!readerEl) return;

      setCameraStarting(true);
      try {
        const scanner = new Html5Qrcode('rsw-qr-reader', {
          verbose: false,
          experimentalFeatures: { useBarCodeDetectorIfSupported: true },
        });
        scannerRef.current = scanner;

        await scanner.start(
          { facingMode: requestedFacing },
          {
            fps: 18,
            qrbox: (viewfinderWidth, viewfinderHeight) => {
              const minEdge = Math.min(viewfinderWidth, viewfinderHeight);
              const size = Math.max(180, Math.min(270, Math.floor(minEdge * 0.72)));
              return { width: size, height: size };
            },
            aspectRatio: 1.0,
            disableFlip: false,
          },
          (decodedText) => {
            setManualInput(decodedText);
            void processDecodedPayload(decodedText, true);
          },
          () => {
            // silent per-frame scan miss
          }
        );

        if (mountedRef.current) {
          setCameraActive(true);
          setCameraStarting(false);
          applyCameraEnhancements(scanner);
        }
      } catch (err) {
        if (mountedRef.current) {
          setCameraActive(false);
          setCameraStarting(false);
          setCameraError(
            err instanceof Error
              ? err.message
              : 'Camera access was blocked or no camera was detected. You can still upload a QR image below.'
          );
        }
      }
    },
    [facingMode, stopCamera, processDecodedPayload, applyCameraEnhancements]
  );

  // Automatic camera activation immediately when opening the Scanner tab
  useEffect(() => {
    if (activeTab !== 'scanner') {
      void stopCamera();
      return;
    }
    const timer = window.setTimeout(() => {
      void startCamera(facingMode);
    }, 180);
    return () => {
      window.clearTimeout(timer);
      void stopCamera();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab]);

  // Auto-verify incoming ?verify= Digital ID tokens
  useEffect(() => {
    if (!pendingVerifyToken) return;
    setActiveTab('scanner');
    setManualInput(pendingVerifyToken);
    void processDecodedPayload(pendingVerifyToken, false);
    setPendingVerifyToken(null);
    const url = new URL(window.location.href);
    url.searchParams.delete('verify');
    window.history.replaceState({}, '', url.pathname + url.search);
  }, [pendingVerifyToken, setPendingVerifyToken, processDecodedPayload]);

  const handleSwitchCamera = async () => {
    const next = facingMode === 'environment' ? 'user' : 'environment';
    setFacingMode(next);
    await startCamera(next);
  };

  const handleToggleTorch = async () => {
    if (!scannerRef.current || !torchSupported) {
      pushToast('info', 'Flashlight Unavailable', 'This camera does not support torch control.');
      return;
    }
    const next = !torchOn;
    try {
      await scannerRef.current.applyVideoConstraints({
        advanced: [{ torch: next } as MediaTrackConstraintSet],
      });
      setTorchOn(next);
    } catch {
      pushToast('error', 'Flashlight Error', 'Could not toggle flashlight on this device.');
    }
  };

  const handleScanImageFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';

    // Temporarily pause live stream so file scanner has clean container control
    const wasRunning = cameraActive;
    if (wasRunning) await stopCamera();

    setVerifying(true);
    try {
      const fileScanner = new Html5Qrcode('rsw-qr-file-temp', { verbose: false });
      const decoded = await fileScanner.scanFile(file, false);
      fileScanner.clear();
      setManualInput(decoded);
      await processDecodedPayload(decoded, false);
    } catch {
      triggerFeedback('error');
      setScanOutcome({
        kind: 'error',
        title: 'No QR Code Found in Image',
        detail: 'Upload a sharper or better-lit image containing a clear QR code.',
        scannedAt: Date.now(),
      });
      pushToast('error', 'No QR Detected', 'Try another image or use live camera scan.');
    } finally {
      setVerifying(false);
    }
  };

  const handleGenerateIdentityQr = async () => {
    if (!firebaseUser || !profile) return;
    setCreatingIdentityQr(true);
    const qrId = generateSafeDocId('qr');
    const path = `users/${firebaseUser.uid}/qrRecords/${qrId}`;
    try {
      const { token } = await apiSignQr({
        qrType: 'identity',
        rswId: profile.rswId,
        displayName: profile.displayName,
      });
      const verifyLink = `${window.location.origin}/?verify=${encodeURIComponent(token)}`;
      await setDoc(doc(db, path), {
        ownerId: firebaseUser.uid,
        label: `Identity Proof — ${new Date().toLocaleDateString()}`,
        qrType: 'identity',
        payload: verifyLink,
        linkedEntityId: profile.uid,
        createdAt: serverTimestamp(),
      });
      pushToast('success', 'Identity QR Created', 'Added to your QR library.');
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    } finally {
      setCreatingIdentityQr(false);
    }
  };

  const handleDeleteQr = async (qrId: string) => {
    if (!firebaseUser) return;
    const path = `users/${firebaseUser.uid}/qrRecords/${qrId}`;
    try {
      await deleteDoc(doc(db, path));
      pushToast('success', 'QR Removed');
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, path);
    }
  };

  const digitalIdVerifyUrl = digitalId?.verificationToken
    ? `${window.location.origin}/?verify=${encodeURIComponent(digitalId.verificationToken)}`
    : '';

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            Advanced QR Scanner & Code Center
          </h2>
          <p className="text-sm text-slate-500 mt-0.5">
            Instant auto-activating camera scanner, front/rear lens switching, flashlight control, image-file scanning, and full QR library.
          </p>
        </div>

        <div className="flex items-center gap-1.5 p-1 rounded-2xl bg-white border border-slate-200 shadow-sm w-fit shrink-0">
          <button
            type="button"
            onClick={() => setActiveTab('scanner')}
            className={`min-h-[38px] px-4 py-1.5 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap ${
              activeTab === 'scanner'
                ? 'rsw-gradient-btn text-white'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Instant Scanner
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('library')}
            className={`min-h-[38px] px-4 py-1.5 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap ${
              activeTab === 'library'
                ? 'rsw-gradient-btn text-white'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            All QR Codes ({websites.length + (digitalIdVerifyUrl ? 1 : 0)})
          </button>
        </div>
      </div>

      {/* Hidden container for file-based QR scanning */}
      <div id="rsw-qr-file-temp" className="hidden" />

      {/* TAB 1: ADVANCED INSTANT QR SCANNER */}
      {activeTab === 'scanner' && (
        <div className="grid lg:grid-cols-12 gap-6 items-start">
          {/* Left 7 cols: Live Camera Viewport + Controls + Image Upload */}
          <div className="lg:col-span-7 space-y-4">
            <div
              className={`rounded-3xl bg-white border p-5 sm:p-6 shadow-lg shadow-slate-900/[0.04] transition-all ${
                scanFlash === 'success'
                  ? 'border-emerald-400 ring-4 ring-emerald-500/20'
                  : scanFlash === 'error'
                    ? 'border-rose-400 ring-4 ring-rose-500/20'
                    : 'border-slate-200'
              }`}
            >
              {/* Camera Control Header */}
              <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                <div className="flex items-center gap-2">
                  <span
                    className={`w-2.5 h-2.5 rounded-full ${
                      cameraActive ? 'bg-emerald-500 animate-pulse' : 'bg-slate-300'
                    }`}
                  />
                  <span className="text-xs font-bold text-slate-800">
                    {cameraStarting
                      ? 'Activating Camera...'
                      : cameraActive
                        ? `Live Scanner Active (${facingMode === 'environment' ? 'Rear' : 'Front'})`
                        : 'Camera Paused'}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleSwitchCamera()}
                    className="min-h-[36px] px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200/80 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5"
                    title="Switch Front / Rear Camera"
                  >
                    <SwitchCamera className="w-3.5 h-3.5 text-blue-600" />
                    Flip Camera
                  </button>

                  <button
                    type="button"
                    onClick={() => void handleToggleTorch()}
                    className={`min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                      torchOn
                        ? 'bg-amber-100 text-amber-800 border border-amber-300'
                        : 'bg-slate-100 hover:bg-slate-200/80 text-slate-700'
                    }`}
                    title="Toggle Flashlight"
                  >
                    {torchOn ? (
                      <>
                        <FlashlightOff className="w-3.5 h-3.5" /> Torch On
                      </>
                    ) : (
                      <>
                        <Flashlight className="w-3.5 h-3.5 text-blue-600" /> Flash
                      </>
                    )}
                  </button>

                  {cameraActive ? (
                    <button
                      type="button"
                      onClick={() => void stopCamera()}
                      className="min-h-[36px] px-3 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-600 text-xs font-semibold inline-flex items-center gap-1.5"
                    >
                      <CameraOff className="w-3.5 h-3.5" /> Stop
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void startCamera(facingMode)}
                      className="min-h-[36px] px-3.5 py-1.5 rounded-xl rsw-gradient-btn text-white text-xs font-semibold inline-flex items-center gap-1.5"
                    >
                      <Camera className="w-3.5 h-3.5" /> Start Camera
                    </button>
                  )}
                </div>
              </div>

              {/* Camera Viewport with AI-Inspired Animated Laser Scanline */}
              <div className="relative rounded-2xl overflow-hidden bg-slate-950 min-h-[300px] sm:min-h-[340px] flex items-center justify-center border border-slate-200">
                <div id="rsw-qr-reader" className="w-full" />

                {cameraActive && (
                  <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                    <div className="relative w-56 h-56 rounded-2xl border-2 border-blue-400/80 shadow-[0_0_0_9999px_rgba(15,23,42,0.32)]">
                      {/* Animated Laser Line */}
                      <div className="absolute left-2 right-2 top-2 h-0.5 rounded-full bg-gradient-to-r from-transparent via-sky-400 to-transparent shadow-[0_0_14px_#38bdf8] animate-rsw-scanline" />
                      {/* Crisp Corner Brackets */}
                      <div className="absolute -top-0.5 -left-0.5 w-6 h-6 border-t-4 border-l-4 border-blue-500 rounded-tl-xl" />
                      <div className="absolute -top-0.5 -right-0.5 w-6 h-6 border-t-4 border-r-4 border-blue-500 rounded-tr-xl" />
                      <div className="absolute -bottom-0.5 -left-0.5 w-6 h-6 border-b-4 border-l-4 border-blue-500 rounded-bl-xl" />
                      <div className="absolute -bottom-0.5 -right-0.5 w-6 h-6 border-b-4 border-r-4 border-blue-500 rounded-br-xl" />
                    </div>
                  </div>
                )}

                {!cameraActive && !cameraStarting && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center bg-slate-50">
                    <div className="w-14 h-14 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center mb-3">
                      <QrCode className="w-7 h-7" />
                    </div>
                    <p className="text-sm font-bold text-slate-900">Ready to Scan QR Codes</p>
                    <p className="text-xs text-slate-500 mt-1 max-w-xs">
                      Tap Start Camera or upload any QR screenshot or photo below for instant recognition.
                    </p>
                  </div>
                )}
              </div>

              {cameraError && (
                <p className="mt-3 text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-xl p-3">
                  {cameraError}
                </p>
              )}

              {/* Image Upload QR Scanner + Manual Fallback */}
              <div className="mt-4 pt-4 border-t border-slate-100 grid sm:grid-cols-2 gap-3">
                <label className="min-h-[46px] px-4 py-2.5 rounded-2xl bg-blue-50 hover:bg-blue-100 border border-blue-200/80 text-blue-700 text-xs font-bold flex items-center justify-center gap-2 cursor-pointer transition-colors">
                  <Upload className="w-4 h-4" />
                  <span>Scan QR from Uploaded Image</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleScanImageFile}
                    className="hidden"
                  />
                </label>

                <div className="flex gap-2">
                  <input
                    type="text"
                    value={manualInput}
                    onChange={(e) => setManualInput(e.target.value)}
                    placeholder="Or paste URL / QR text..."
                    className="flex-1 min-h-[46px] px-3.5 rounded-2xl bg-slate-50 border border-slate-200 text-xs font-mono focus:outline-none focus:border-blue-500"
                  />
                  <button
                    type="button"
                    disabled={verifying || !manualInput.trim()}
                    onClick={() => void processDecodedPayload(manualInput, false)}
                    className="min-h-[46px] px-4 rounded-2xl rsw-gradient-btn text-white text-xs font-semibold disabled:opacity-50 shrink-0"
                  >
                    Check
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Right 5 cols: Immediate Scanned Website / ID Details Card */}
          <div className="lg:col-span-5 space-y-4">
            <div className="rounded-3xl bg-white border border-slate-200 shadow-lg shadow-slate-900/[0.04] p-6 space-y-4">
              <h3 className="font-display font-bold text-base text-slate-900">
                Instant Scan Result
              </h3>

              <AnimatePresence mode="wait">
                {!scanOutcome ? (
                  <motion.div
                    key="empty"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    className="py-10 text-center rounded-2xl bg-slate-50 border border-dashed border-slate-200 p-5"
                  >
                    <QrCode className="w-9 h-9 text-blue-500 mx-auto mb-2.5 opacity-60" />
                    <p className="text-sm font-semibold text-slate-700">
                      Point camera at any QR code
                    </p>
                    <p className="text-xs text-slate-500 mt-1">
                      Saved website details, login emails, notes, and direct launch links appear here immediately.
                    </p>
                  </motion.div>
                ) : scanOutcome.kind === 'matched_website' && scanOutcome.matchedSite ? (
                  <motion.div
                    key={`match-${scanOutcome.scannedAt}`}
                    initial={{ opacity: 0, scale: 0.96, y: 8 }}
                    animate={{ opacity: 1, scale: 1, y: 0 }}
                    exit={{ opacity: 0 }}
                    className="space-y-4"
                  >
                    <div className="flex items-center gap-3 p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200">
                      <CheckCircle2 className="w-6 h-6 text-emerald-600 shrink-0" />
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-emerald-700">
                          Matched Saved Website
                        </p>
                        <p className="font-display font-bold text-base text-slate-900 truncate">
                          {scanOutcome.matchedSite.name}
                        </p>
                      </div>
                    </div>

                    <div className="space-y-2.5 text-xs">
                      <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80">
                        <p className="text-[11px] font-semibold text-slate-400">Website URL</p>
                        <p className="font-mono text-blue-600 break-all mt-0.5">
                          {scanOutcome.matchedSite.url}
                        </p>
                      </div>

                      <div className="flex items-center justify-between py-1.5 border-b border-slate-100">
                        <span className="text-slate-500">Category</span>
                        <span className="font-semibold text-slate-900">
                          {scanOutcome.matchedSite.category}
                        </span>
                      </div>

                      {[
                        { label: 'AI Studio', val: scanOutcome.matchedSite.googleAiStudioEmail },
                        { label: 'ChatGPT', val: scanOutcome.matchedSite.chatgptEmail },
                        { label: 'Firebase', val: scanOutcome.matchedSite.firebaseEmail },
                        { label: 'GitHub', val: scanOutcome.matchedSite.githubEmail },
                        { label: 'Netlify', val: scanOutcome.matchedSite.netlifyEmail },
                      ]
                        .filter((e) => Boolean(e.val))
                        .map((em) => (
                          <div
                            key={em.label}
                            className="flex items-center justify-between gap-2 py-1.5 border-b border-slate-100"
                          >
                            <span className="text-slate-500 inline-flex items-center gap-1">
                              <Mail className="w-3 h-3 text-blue-500" /> {em.label}
                            </span>
                            <span className="font-mono text-slate-800 truncate">{em.val}</span>
                          </div>
                        ))}

                      {(scanOutcome.matchedSite.description || scanOutcome.matchedSite.projectNotes) && (
                        <p className="p-3 rounded-xl bg-slate-50 text-slate-600 leading-relaxed">
                          {scanOutcome.matchedSite.description || scanOutcome.matchedSite.projectNotes}
                        </p>
                      )}
                    </div>

                    <div className="grid grid-cols-2 gap-2.5">
                      <a
                        href={scanOutcome.matchedSite.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="min-h-[42px] rounded-xl rsw-gradient-btn text-white text-xs font-bold inline-flex items-center justify-center gap-1.5"
                      >
                        <ExternalLink className="w-3.5 h-3.5" /> Open Website
                      </a>
                      <button
                        type="button"
                        onClick={async () => {
                          await navigator.clipboard.writeText(scanOutcome.matchedSite!.url);
                          pushToast('success', 'URL Copied');
                        }}
                        className="min-h-[42px] rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                      >
                        <Copy className="w-3.5 h-3.5" /> Copy URL
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void exportSingleWebsitePdf(
                            scanOutcome.matchedSite!,
                            profile?.displayName,
                            profile?.rswId
                          ).then(() => pushToast('success', 'Card PDF Downloaded'))
                        }
                        className="col-span-2 min-h-[40px] rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                      >
                        <FileDown className="w-3.5 h-3.5" /> Download Website ID PDF
                      </button>
                    </div>
                  </motion.div>
                ) : scanOutcome.kind === 'external_url' && scanOutcome.url ? (
                  <motion.div
                    key={`ext-${scanOutcome.scannedAt}`}
                    initial={{ opacity: 0, scale: 0.96, y: 8 }}
                    animate={{ opacity: 1, scale: 1, y: 0 }}
                    className="space-y-4"
                  >
                    <div className="flex items-center gap-3 p-3.5 rounded-2xl bg-blue-50 border border-blue-200">
                      <Globe className="w-6 h-6 text-blue-600 shrink-0" />
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-blue-700">Website URL Scanned</p>
                        <p className="font-mono text-xs text-slate-800 break-all mt-0.5">
                          {scanOutcome.url}
                        </p>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2.5">
                      <a
                        href={scanOutcome.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="min-h-[42px] rounded-xl rsw-gradient-btn text-white text-xs font-bold inline-flex items-center justify-center gap-1.5"
                      >
                        <ExternalLink className="w-3.5 h-3.5" /> Open Link
                      </a>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingWebsite(null);
                          setPrefillWebsiteUrl(scanOutcome.url || null);
                          setActiveSection('add-website');
                        }}
                        className="min-h-[42px] rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-bold inline-flex items-center justify-center gap-1.5"
                      >
                        <PlusCircle className="w-3.5 h-3.5" /> Save Website
                      </button>
                    </div>
                  </motion.div>
                ) : scanOutcome.kind === 'identity' ? (
                  <motion.div
                    key={`id-${scanOutcome.scannedAt}`}
                    initial={{ opacity: 0, scale: 0.96, y: 8 }}
                    animate={{ opacity: 1, scale: 1, y: 0 }}
                    className="space-y-3"
                  >
                    <div className="flex items-center gap-3 p-4 rounded-2xl bg-emerald-50 border border-emerald-200">
                      <CheckCircle2 className="w-6 h-6 text-emerald-600 shrink-0" />
                      <div>
                        <p className="font-bold text-sm text-slate-900">{scanOutcome.title}</p>
                        <p className="text-xs text-slate-600">{scanOutcome.detail}</p>
                      </div>
                    </div>
                    <div className="p-3.5 rounded-xl bg-slate-50 space-y-1.5 text-xs">
                      <p>
                        <span className="text-slate-500">Member:</span>{' '}
                        <span className="font-bold text-slate-900">{scanOutcome.displayName}</span>
                      </p>
                      <p>
                        <span className="text-slate-500">ID:</span>{' '}
                        <span className="font-mono font-bold text-blue-600">{scanOutcome.rswId}</span>
                      </p>
                    </div>
                  </motion.div>
                ) : (
                  <motion.div
                    key={`err-${scanOutcome.scannedAt}`}
                    initial={{ opacity: 0, x: -6 }}
                    animate={{ opacity: 1, x: [0, -6, 6, -4, 0] }}
                    transition={{ duration: 0.3 }}
                    className="flex items-start gap-3 p-4 rounded-2xl bg-rose-50 border border-rose-200"
                  >
                    <XCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <p className="font-bold text-sm text-slate-900">{scanOutcome.title}</p>
                      <p className="text-xs text-slate-600 break-all mt-1">{scanOutcome.detail}</p>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {scanHistory.length > 0 && (
              <div className="rounded-2xl bg-white border border-slate-200 p-5 space-y-3">
                <p className="text-xs font-bold text-slate-700">Recent Scans (Session)</p>
                <div className="divide-y divide-slate-100">
                  {scanHistory.slice(0, 4).map((item) => (
                    <button
                      key={item.scannedAt}
                      type="button"
                      onClick={() => setScanOutcome(item)}
                      className="w-full py-2.5 text-left flex items-center justify-between gap-2 hover:text-blue-600"
                    >
                      <span className="text-xs font-semibold truncate">{item.title}</span>
                      <span className="text-[11px] font-mono text-slate-400 shrink-0">
                        {new Date(item.scannedAt).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: ALL QR CODES LIBRARY */}
      {activeTab === 'library' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={Boolean(bulkExporting) || websites.length === 0}
                onClick={async () => {
                  setBulkExporting('pdf');
                  try {
                    await exportAllQrCodesSheetPdf(websites, 'alphabetical');
                    pushToast('success', 'All QR Codes PDF Downloaded');
                  } finally {
                    setBulkExporting(null);
                  }
                }}
                className="min-h-[40px] px-4 py-2 rounded-xl rsw-gradient-btn text-white text-xs font-bold inline-flex items-center gap-2 disabled:opacity-50"
              >
                <FileDown className="w-4 h-4" />
                {bulkExporting === 'pdf' ? 'Building PDF...' : 'Download All QR Codes PDF'}
              </button>

              <button
                type="button"
                disabled={Boolean(bulkExporting) || websites.length === 0}
                onClick={async () => {
                  setBulkExporting('zip');
                  try {
                    await exportQrCodesZip(websites);
                    pushToast('success', 'QR ZIP Downloaded');
                  } finally {
                    setBulkExporting(null);
                  }
                }}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 text-slate-800 text-xs font-semibold inline-flex items-center gap-2 disabled:opacity-50"
              >
                <Archive className="w-4 h-4 text-blue-600" />
                {bulkExporting === 'zip' ? 'Zipping...' : 'Download QR ZIP'}
              </button>
            </div>

            <button
              type="button"
              disabled={creatingIdentityQr}
              onClick={() => void handleGenerateIdentityQr()}
              className="min-h-[40px] px-4 py-2 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4" />
              {creatingIdentityQr ? 'Generating...' : 'New Identity QR'}
            </button>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {digitalIdVerifyUrl && (
              <div className="rounded-3xl bg-white border border-blue-200 shadow-sm p-6 flex flex-col items-center text-center gap-3.5">
                <div className="w-full flex items-center justify-between text-xs">
                  <span className="font-bold text-blue-600">Digital ID Verification</span>
                  <span className="font-mono text-slate-500">{profile?.rswId}</span>
                </div>
                <QrCodeImage value={digitalIdVerifyUrl} size={196} alt="Digital ID Verification QR" />
                <div className="flex items-center gap-2 w-full">
                  <QrDownloadButton
                    value={digitalIdVerifyUrl}
                    filename={`RSW_DigitalID_${profile?.rswId || 'QR'}`}
                    className="flex-1 rsw-gradient-btn text-white"
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      await navigator.clipboard.writeText(digitalIdVerifyUrl);
                      pushToast('success', 'Verification Link Copied');
                    }}
                    className="min-h-[36px] px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700"
                    title="Copy link"
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}

            {websites.map((site) => (
              <div
                key={`site-${site.id}`}
                className="rounded-3xl bg-white border border-slate-200 shadow-sm hover:shadow-md hover:border-blue-300 transition-all p-6 flex flex-col items-center text-center gap-3.5"
              >
                <div className="w-full flex items-center justify-between text-xs gap-2">
                  <span className="font-bold text-slate-900 truncate">{site.name}</span>
                  <span className="text-blue-600 font-semibold shrink-0">{site.category}</span>
                </div>
                <QrCodeImage
                  value={site.qrCodeValue || site.url}
                  size={196}
                  alt={`QR for ${site.name}`}
                />
                <p className="text-[11px] font-mono text-blue-600 truncate w-full">{site.url}</p>
                <QrDownloadButton
                  value={site.qrCodeValue || site.url}
                  filename={`RSW_Website_${site.name}`}
                  className="w-full bg-blue-50 hover:bg-blue-100 text-blue-700"
                />
              </div>
            ))}

            {qrRecords
              .filter((q) => q.qrType === 'identity')
              .map((qr) => (
                <div
                  key={qr.id}
                  className="rounded-3xl bg-white border border-slate-200 shadow-sm p-6 flex flex-col items-center text-center gap-3.5"
                >
                  <div className="w-full flex items-center justify-between text-xs gap-2">
                    <span className="font-bold text-slate-900 truncate">{qr.label}</span>
                    <button
                      type="button"
                      onClick={() => void handleDeleteQr(qr.id)}
                      aria-label="Delete QR record"
                      className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <QrCodeImage value={qr.payload} size={196} alt={qr.label} />
                  <p className="text-[11px] text-slate-400">
                    Issued {formatTimestamp(qr.createdAt)}
                  </p>
                  <QrDownloadButton
                    value={qr.payload}
                    filename={`RSW_Identity_${qr.id}`}
                    className="w-full bg-slate-100 hover:bg-slate-200 text-slate-800"
                  />
                </div>
              ))}
          </div>
        </div>
      )}
    </div>
  );
}
