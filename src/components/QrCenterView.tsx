import React, { useEffect, useRef, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import {
  QrCode,
  Camera,
  CameraOff,
  CheckCircle2,
  XCircle,
  ShieldCheck,
  Smartphone,
  Plus,
  Trash2,
  Copy,
} from 'lucide-react';
import { deleteDoc, doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { useApp } from '../context/AppContext';
import { apiApproveUnlockChallenge, apiSignQr, apiVerifyQr } from '../lib/api';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { formatTimestamp, generateSafeDocId } from '../lib/validation';
import { QrCodeImage, QrDownloadButton } from './QrCodeImage';

type CenterTab = 'library' | 'scanner' | 'trusted-unlock';

export function QrCenterView() {
  const {
    firebaseUser,
    profile,
    digitalId,
    websites,
    qrRecords,
    currentTrustedDevice,
    pendingVerifyToken,
    setPendingVerifyToken,
    pendingUnlockParams,
    clearPendingUnlockParams,
    setActiveSection,
    pushToast,
  } = useApp();

  const [activeTab, setActiveTab] = useState<CenterTab>(
    pendingUnlockParams ? 'trusted-unlock' : pendingVerifyToken ? 'scanner' : 'library'
  );
  const [creatingIdentityQr, setCreatingIdentityQr] = useState(false);

  // Camera Scanner & Backend Verification State
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const [manualInput, setManualInput] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [verifyOutcome, setVerifyOutcome] = useState<{
    kind: 'identity' | 'unlock_approved' | 'url' | 'error';
    title: string;
    detail: string;
    rswId?: string;
    displayName?: string;
    issuedAt?: string;
  } | null>(null);

  // Trusted Device Unlock Approval Input
  const [unlockChallengeInput, setUnlockChallengeInput] = useState(
    pendingUnlockParams ? `${pendingUnlockParams.challengeId}:${pendingUnlockParams.nonce}` : ''
  );
  const [approvingUnlock, setApprovingUnlock] = useState(false);

  useEffect(() => {
    if (pendingUnlockParams) {
      setActiveTab('trusted-unlock');
      setUnlockChallengeInput(`${pendingUnlockParams.challengeId}:${pendingUnlockParams.nonce}`);
    }
  }, [pendingUnlockParams]);

  useEffect(() => {
    if (!pendingVerifyToken) return;
    setActiveTab('scanner');
    setManualInput(pendingVerifyToken);
    void processScannedOrEnteredPayload(pendingVerifyToken);
    setPendingVerifyToken(null);
    const url = new URL(window.location.href);
    url.searchParams.delete('verify');
    window.history.replaceState({}, '', url.pathname + url.search);
  }, [pendingVerifyToken, setPendingVerifyToken]);

  // Clean up camera when leaving scanner tab or unmounting
  const stopCamera = async () => {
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
    setCameraActive(false);
  };

  useEffect(() => {
    return () => {
      void stopCamera();
    };
  }, []);

  const parseUnlockChallenge = (raw: string): { challengeId: string; nonce: string } | null => {
    const trimmed = raw.trim();
    if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
      try {
        const u = new URL(trimmed);
        const challengeId = u.searchParams.get('unlockChallenge');
        const nonce = u.searchParams.get('nonce');
        if (challengeId && nonce) return { challengeId, nonce };
      } catch {
        return null;
      }
    }
    if (trimmed.includes(':')) {
      const [challengeId, nonce] = trimmed.split(':').map((s) => s.trim());
      if (challengeId && nonce && challengeId.length === 32 && nonce.length === 32) {
        return { challengeId, nonce };
      }
    }
    return null;
  };

  const processScannedOrEnteredPayload = async (raw: string) => {
    const trimmed = raw.trim();
    if (!trimmed) return;
    setVerifying(true);
    setVerifyOutcome(null);

    try {
      // 1. Check if it is a single-use Trusted-Device Unlock Challenge QR
      const unlockData = parseUnlockChallenge(trimmed);
      if (unlockData) {
        if (!currentTrustedDevice) {
          setVerifyOutcome({
            kind: 'error',
            title: 'Unregistered Device',
            detail:
              'This browser/device is not registered as a Trusted Device. Register it in Security Settings first to approve QR unlocks.',
          });
          return;
        }
        const res = await apiApproveUnlockChallenge({
          challengeId: unlockData.challengeId,
          nonce: unlockData.nonce,
          deviceId: currentTrustedDevice.deviceId,
          deviceSignature: currentTrustedDevice.deviceSignature,
          deviceName: currentTrustedDevice.deviceName,
        });
        setVerifyOutcome({
          kind: 'unlock_approved',
          title: 'Trusted-Device Unlock Approved',
          detail: res.message,
        });
        clearPendingUnlockParams();
        pushToast('success', 'Session Approved', 'Locked screen will unlock momentarily.');
        return;
      }

      // 2. Check if it is a RIKZEN SAFE WORLD signed identity / digital ID QR
      if (trimmed.includes('RSW1.') || trimmed.includes('verify=')) {
        const res = await apiVerifyQr(trimmed);
        if (res.valid) {
          setVerifyOutcome({
            kind: 'identity',
            title: res.verifiedStatus || 'Verified Member',
            detail: 'Cryptographic signature confirmed by RIKZEN SAFE WORLD backend.',
            rswId: res.rswId,
            displayName: res.displayName,
            issuedAt: res.issuedAt,
          });
          return;
        }
        setVerifyOutcome({
          kind: 'error',
          title: 'Verification Rejected',
          detail: res.error || 'Signature check failed.',
        });
        return;
      }

      // 3. Otherwise check if it's a valid web URL
      if (/^https?:\/\//i.test(trimmed)) {
        setVerifyOutcome({
          kind: 'url',
          title: 'Website QR Detected',
          detail: trimmed,
        });
        return;
      }

      setVerifyOutcome({
        kind: 'error',
        title: 'Unrecognized QR Code',
        detail: 'This QR code is not a valid RIKZEN SAFE WORLD verification token or web URL.',
      });
    } catch (error) {
      setVerifyOutcome({
        kind: 'error',
        title: 'Verification Error',
        detail: error instanceof Error ? error.message : 'Unable to verify QR payload.',
      });
    } finally {
      setVerifying(false);
    }
  };

  const startCamera = async () => {
    setCameraError(null);
    await stopCamera();
    try {
      const scanner = new Html5Qrcode('rsw-qr-reader');
      scannerRef.current = scanner;
      setCameraActive(true);
      await scanner.start(
        { facingMode: 'environment' },
        { fps: 10, qrbox: { width: 220, height: 220 } },
        (decodedText) => {
          setManualInput(decodedText);
          void stopCamera();
          void processScannedOrEnteredPayload(decodedText);
        },
        () => {
          // ignore per-frame scan misses
        }
      );
    } catch (err) {
      setCameraActive(false);
      setCameraError(
        err instanceof Error
          ? err.message
          : 'Camera permission was denied or no camera is available on this device.'
      );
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
      pushToast('success', 'Identity QR Created', 'Signed by backend with zero secrets inside.');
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
      pushToast('success', 'QR Removed', 'Deleted from QR Code Center.');
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, path);
    }
  };

  const handleApproveManualChallenge = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentTrustedDevice) {
      pushToast('error', 'Device Not Trusted', 'Register this device in Security Settings first.');
      return;
    }
    const parsed = parseUnlockChallenge(unlockChallengeInput);
    if (!parsed) {
      pushToast('error', 'Invalid Challenge', 'Paste a valid Unlock Challenge URL or challengeId:nonce.');
      return;
    }
    setApprovingUnlock(true);
    try {
      await apiApproveUnlockChallenge({
        challengeId: parsed.challengeId,
        nonce: parsed.nonce,
        deviceId: currentTrustedDevice.deviceId,
        deviceSignature: currentTrustedDevice.deviceSignature,
        deviceName: currentTrustedDevice.deviceName,
      });
      setUnlockChallengeInput('');
      clearPendingUnlockParams();
      pushToast('success', 'Unlock Approved', 'Single-use challenge consumed for your locked screen.');
    } catch (err) {
      pushToast('error', 'Approval Failed', err instanceof Error ? err.message : 'Challenge rejected.');
    } finally {
      setApprovingUnlock(false);
    }
  };

  const digitalIdVerifyUrl = digitalId?.verificationToken
    ? `${window.location.origin}/?verify=${encodeURIComponent(digitalId.verificationToken)}`
    : '';

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold tracking-tight">QR Code Center</h2>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Generate, scan, and verify website URLs, Digital ID proofs, and single-use trusted-device unlock challenges.
          </p>
        </div>

        <button
          type="button"
          disabled={creatingIdentityQr}
          onClick={() => void handleGenerateIdentityQr()}
          className="min-h-[42px] px-4 py-2 rounded-xl rsw-gradient-btn text-white text-xs font-semibold inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          {creatingIdentityQr ? 'Signing...' : 'New Identity Verification QR'}
        </button>
      </div>

      {/* Segmented Navigation Tabs */}
      <div className="flex items-center gap-1.5 p-1.5 rounded-2xl rsw-surface w-fit max-w-full overflow-x-auto">
        {[
          { id: 'library', label: 'My QR Codes' },
          { id: 'scanner', label: 'Camera Scanner & Verify' },
          { id: 'trusted-unlock', label: 'Trusted-Device Unlock Approver' },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => {
              if (tab.id !== 'scanner') void stopCamera();
              setActiveTab(tab.id as CenterTab);
            }}
            className={`min-h-[38px] px-4 py-2 rounded-xl text-xs font-semibold whitespace-nowrap transition-colors ${
              activeTab === tab.id
                ? 'rsw-gradient-btn text-white'
                : 'text-slate-600 dark:text-slate-300 hover:text-[#100D25] dark:hover:text-white'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* TAB 1: QR CODE LIBRARY */}
      {activeTab === 'library' && (
        <div className="space-y-6">
          {/* Primary Digital ID QR + Saved Identity QRs */}
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {digitalIdVerifyUrl && (
              <div className="rounded-2xl rsw-surface p-5 flex flex-col items-center text-center gap-3.5 border-[#06B6D4]/30">
                <div className="w-full flex items-center justify-between text-xs">
                  <span className="font-semibold text-[#06B6D4]">Digital ID Proof</span>
                  <span className="font-mono text-slate-500 dark:text-slate-400">{profile?.rswId}</span>
                </div>
                <QrCodeImage value={digitalIdVerifyUrl} size={172} alt="Digital ID Verification QR" />
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Backend-signed identity verification QR. Contains zero passwords or private keys.
                </p>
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
                    className="min-h-[34px] px-3 rounded-xl bg-slate-100 dark:bg-white/8 text-xs font-medium inline-flex items-center gap-1"
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}

            {/* Website QRs */}
            {websites.map((site) => (
              <div
                key={`site-${site.id}`}
                className="rounded-2xl rsw-surface p-5 flex flex-col items-center text-center gap-3.5"
              >
                <div className="w-full flex items-center justify-between text-xs gap-2">
                  <span className="font-semibold truncate">{site.name}</span>
                  <span className="text-slate-500 dark:text-slate-400 shrink-0">Website QR</span>
                </div>
                <QrCodeImage
                  value={site.qrCodeValue || site.url}
                  size={172}
                  alt={`QR for ${site.name}`}
                />
                <p className="text-[11px] font-mono text-[#7C3AED] dark:text-[#06B6D4] truncate w-full">
                  {site.url}
                </p>
                <QrDownloadButton
                  value={site.qrCodeValue || site.url}
                  filename={`RSW_Website_${site.name}`}
                  className="w-full bg-slate-100 dark:bg-white/8 hover:bg-slate-200/70 dark:hover:bg-white/14 text-[#100D25] dark:text-white"
                />
              </div>
            ))}

            {/* Additional Custom Identity QRs */}
            {qrRecords
              .filter((q) => q.qrType === 'identity')
              .map((qr) => (
                <div
                  key={qr.id}
                  className="rounded-2xl rsw-surface p-5 flex flex-col items-center text-center gap-3.5"
                >
                  <div className="w-full flex items-center justify-between text-xs gap-2">
                    <span className="font-semibold truncate">{qr.label}</span>
                    <button
                      type="button"
                      onClick={() => void handleDeleteQr(qr.id)}
                      aria-label="Delete QR record"
                      className="p-1.5 rounded-lg text-[#EC4899] hover:bg-[#EC4899]/10"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <QrCodeImage value={qr.payload} size={172} alt={qr.label} />
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Issued {formatTimestamp(qr.createdAt)} · Signed Identity QR
                  </p>
                  <QrDownloadButton
                    value={qr.payload}
                    filename={`RSW_Identity_${qr.id}`}
                    className="w-full bg-slate-100 dark:bg-white/8 text-[#100D25] dark:text-white"
                  />
                </div>
              ))}
          </div>
        </div>
      )}

      {/* TAB 2: CAMERA SCANNER & BACKEND VERIFICATION */}
      {activeTab === 'scanner' && (
        <div className="grid lg:grid-cols-12 gap-6">
          <div className="lg:col-span-6 rounded-2xl rsw-surface p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display font-semibold text-base">Mobile & Webcam QR Scanner</h3>
              {cameraActive ? (
                <button
                  type="button"
                  onClick={() => void stopCamera()}
                  className="px-3.5 py-2 rounded-xl bg-[#EC4899]/15 text-[#EC4899] text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <CameraOff className="w-3.5 h-3.5" /> Stop Camera
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void startCamera()}
                  className="px-3.5 py-2 rounded-xl rsw-gradient-btn text-white text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <Camera className="w-3.5 h-3.5" /> Start Camera
                </button>
              )}
            </div>

            <div className="rounded-2xl overflow-hidden bg-[#100D25] min-h-[260px] flex items-center justify-center border border-white/10 relative">
              <div id="rsw-qr-reader" className="w-full" />
              {!cameraActive && (
                <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center text-slate-400">
                  <QrCode className="w-10 h-10 mb-2 text-[#06B6D4] opacity-70" />
                  <p className="text-xs max-w-xs">
                    Tap <span className="text-white font-medium">Start Camera</span> to scan any RIKZEN Digital ID, Website QR, or Locked Screen QR challenge.
                  </p>
                </div>
              )}
            </div>

            {cameraError && (
              <p className="text-xs text-[#EC4899] bg-[#EC4899]/10 rounded-xl p-3">{cameraError}</p>
            )}
          </div>

          <div className="lg:col-span-6 rounded-2xl rsw-surface p-6 space-y-5">
            <h3 className="font-display font-semibold text-base">Verify QR Token via Backend</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              Paste a scanned RIKZEN verification URL or <span className="font-mono">RSW1...</span> token to verify authenticity against the secure backend endpoint.
            </p>

            <div className="space-y-3">
              <textarea
                rows={3}
                value={manualInput}
                onChange={(e) => setManualInput(e.target.value)}
                placeholder="Paste scanned QR content, verification URL, or unlock challenge..."
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-100/80 dark:bg-white/5 border border-slate-200/70 dark:border-white/10 text-xs font-mono focus:outline-none focus:border-[#7C3AED]"
              />
              <button
                type="button"
                disabled={verifying || !manualInput.trim()}
                onClick={() => void processScannedOrEnteredPayload(manualInput)}
                className="w-full min-h-[44px] rounded-xl rsw-gradient-btn text-white text-sm font-semibold disabled:opacity-50"
              >
                {verifying ? 'Verifying with Backend...' : 'Verify QR Payload'}
              </button>
            </div>

            {verifyOutcome && (
              <div
                className={`p-4 rounded-2xl border ${
                  verifyOutcome.kind === 'error'
                    ? 'bg-[#EC4899]/10 border-[#EC4899]/30'
                    : 'bg-[#06B6D4]/10 border-[#06B6D4]/30'
                }`}
              >
                <div className="flex items-start gap-3">
                  {verifyOutcome.kind === 'error' ? (
                    <XCircle className="w-5 h-5 text-[#EC4899] shrink-0 mt-0.5" />
                  ) : (
                    <CheckCircle2 className="w-5 h-5 text-[#06B6D4] shrink-0 mt-0.5" />
                  )}
                  <div className="min-w-0 space-y-1">
                    <p className="font-semibold text-sm">{verifyOutcome.title}</p>
                    <p className="text-xs text-slate-600 dark:text-slate-300 break-all">
                      {verifyOutcome.detail}
                    </p>
                    {verifyOutcome.rswId && (
                      <p className="text-xs font-mono pt-1">
                        Member: <span className="font-semibold">{verifyOutcome.displayName}</span> ·{' '}
                        <span className="text-[#7C3AED] dark:text-[#06B6D4]">
                          {verifyOutcome.rswId}
                        </span>
                      </p>
                    )}
                    {verifyOutcome.kind === 'url' && (
                      <a
                        href={verifyOutcome.detail}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-block mt-2 text-xs font-semibold text-[#7C3AED] dark:text-[#06B6D4] underline"
                      >
                        Open Scanned Website
                      </a>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: TRUSTED DEVICE UNLOCK APPROVER */}
      {activeTab === 'trusted-unlock' && (
        <div className="rounded-2xl rsw-surface p-6 max-w-2xl space-y-5">
          <div className="flex items-start gap-3.5">
            <div className="w-11 h-11 rounded-2xl bg-[#06B6D4]/15 text-[#06B6D4] flex items-center justify-center shrink-0">
              <Smartphone className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-display font-semibold text-lg">
                Trusted-Device QR Unlock Approver
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                Approve a short-lived, single-use unlock challenge displayed on another locked session of your account. Static QR codes are never accepted.
              </p>
            </div>
          </div>

          {currentTrustedDevice ? (
            <div className="p-4 rounded-2xl bg-[#06B6D4]/10 border border-[#06B6D4]/25 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <ShieldCheck className="w-5 h-5 text-[#06B6D4] shrink-0" />
                <div className="text-xs">
                  <p className="font-semibold">This Device Is Trusted</p>
                  <p className="text-slate-600 dark:text-slate-300">
                    {currentTrustedDevice.deviceName} · Certificate verified
                  </p>
                </div>
              </div>
            </div>
          ) : (
            <div className="p-4 rounded-2xl bg-[#EC4899]/10 border border-[#EC4899]/25 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <p className="text-xs text-slate-700 dark:text-slate-200">
                This device is not yet registered as a Trusted Device. Register it first to approve QR unlocks.
              </p>
              <button
                type="button"
                onClick={() => setActiveSection('security')}
                className="px-3.5 py-2 rounded-xl rsw-gradient-btn text-white text-xs font-semibold whitespace-nowrap shrink-0"
              >
                Register Device
              </button>
            </div>
          )}

          <form onSubmit={handleApproveManualChallenge} className="space-y-3">
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                Single-Use Unlock Challenge Code or Scanned URL
              </span>
              <input
                type="text"
                value={unlockChallengeInput}
                onChange={(e) => setUnlockChallengeInput(e.target.value)}
                placeholder="challengeId:nonce or https://.../?unlockChallenge=..."
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-slate-100/80 dark:bg-white/5 border border-slate-200/70 dark:border-white/10 text-xs font-mono focus:outline-none focus:border-[#7C3AED]"
              />
            </label>
            <button
              type="submit"
              disabled={approvingUnlock || !currentTrustedDevice || !unlockChallengeInput.trim()}
              className="min-h-[44px] px-5 py-2.5 rounded-xl rsw-gradient-btn text-white text-sm font-semibold disabled:opacity-50"
            >
              {approvingUnlock ? 'Approving Challenge...' : 'Approve Unlock on Locked Session'}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
