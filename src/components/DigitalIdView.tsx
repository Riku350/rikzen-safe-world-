import React, { useRef, useState } from 'react';
import { toPng } from 'html-to-image';
import { jsPDF } from 'jspdf';
import {
  RotateCw,
  Download,
  FileDown,
  Printer,
  ShieldCheck,
  RefreshCw,
  CheckCircle2,
  QrCode,
} from 'lucide-react';
import { doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { useApp } from '../context/AppContext';
import { apiSignQr } from '../lib/api';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { formatTimestamp } from '../lib/validation';
import { QrCodeImage } from './QrCodeImage';

const EMBLEM_SRC = '/src/assets/images/rsw_brand_emblem_1796187184152.jpg';

export function DigitalIdView() {
  const { firebaseUser, profile, digitalId, pushToast } = useApp();
  const [flipped, setFlipped] = useState(false);
  const [exporting, setExporting] = useState<'png' | 'pdf' | null>(null);
  const [rotatingToken, setRotatingToken] = useState(false);

  const frontCardRef = useRef<HTMLDivElement>(null);
  const backCardRef = useRef<HTMLDivElement>(null);

  const verifyUrl = digitalId?.verificationToken
    ? `${window.location.origin}/?verify=${encodeURIComponent(digitalId.verificationToken)}`
    : '';

  const handleDownloadPng = async () => {
    const targetRef = flipped ? backCardRef.current : frontCardRef.current;
    if (!targetRef) return;
    setExporting('png');
    try {
      const dataUrl = await toPng(targetRef, {
        pixelRatio: 3,
        cacheBust: true,
        backgroundColor: '#100D25',
      });
      const link = document.createElement('a');
      link.href = dataUrl;
      link.download = `${profile?.rswId || 'RSW_ID'}_${flipped ? 'BACK' : 'FRONT'}.png`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      pushToast('success', 'PNG Downloaded', `Saved ${flipped ? 'Back' : 'Front'} Digital ID card.`);
    } catch {
      pushToast('error', 'Export Failed', 'Unable to capture PNG image.');
    } finally {
      setExporting(null);
    }
  };

  const handleDownloadPdf = async () => {
    if (!frontCardRef.current || !backCardRef.current) return;
    setExporting('pdf');
    try {
      const [frontPng, backPng] = await Promise.all([
        toPng(frontCardRef.current, { pixelRatio: 3, cacheBust: true, backgroundColor: '#100D25' }),
        toPng(backCardRef.current, { pixelRatio: 3, cacheBust: true, backgroundColor: '#100D25' }),
      ]);

      const pdf = new jsPDF({
        orientation: 'portrait',
        unit: 'mm',
        format: 'a4',
      });

      pdf.setFillColor(16, 13, 37);
      pdf.rect(0, 0, 210, 297, 'F');
      pdf.setTextColor(255, 255, 255);
      pdf.setFontSize(18);
      pdf.text('RIKZEN SAFE WORLD — OFFICIAL DIGITAL IDENTITY CARD', 105, 22, { align: 'center' });
      pdf.setFontSize(10);
      pdf.setTextColor(180, 190, 210);
      pdf.text(`Member ID: ${profile?.rswId || ''}  |  Verified Google Identity`, 105, 30, {
        align: 'center',
      });

      pdf.setFontSize(11);
      pdf.setTextColor(6, 182, 212);
      pdf.text('FRONT SIDE', 25, 44);
      pdf.addImage(frontPng, 'PNG', 25, 48, 160, 100);

      pdf.text('BACK SIDE', 25, 164);
      pdf.addImage(backPng, 'PNG', 25, 168, 160, 100);

      pdf.save(`${profile?.rswId || 'RSW_DIGITAL_ID'}.pdf`);
      pushToast('success', 'PDF Downloaded', 'Both front and back sides exported to PDF.');
    } catch {
      pushToast('error', 'PDF Export Failed', 'Could not generate PDF document.');
    } finally {
      setExporting(null);
    }
  };

  const handlePrint = () => {
    window.print();
  };

  const handleRotateQrToken = async () => {
    if (!firebaseUser || !profile) return;
    setRotatingToken(true);
    const path = `users/${firebaseUser.uid}/digitalIds/primary`;
    try {
      const { token } = await apiSignQr({
        qrType: 'digital_id',
        rswId: profile.rswId,
        displayName: profile.displayName,
      });
      await updateDoc(doc(db, path), {
        displayName: profile.displayName,
        photoURL: profile.photoURL || '',
        verificationToken: token,
        updatedAt: serverTimestamp(),
      });
      pushToast('success', 'Verification QR Refreshed', 'Issued a fresh signed backend QR token.');
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    } finally {
      setRotatingToken(false);
    }
  };

  const memberName = digitalId?.displayName || profile?.displayName || 'Verified Member';
  const memberRswId = digitalId?.rswId || profile?.rswId || 'RSW-2026-0001';
  const memberEmail = digitalId?.email || profile?.email || '';
  const memberPhoto = profile?.photoURL || digitalId?.photoURL || '';
  const registeredDate = formatTimestamp(digitalId?.issuedAt || profile?.createdAt);

  // Reusable Front & Back Card Artwork (also rendered cleanly in hidden export container for dual-side PDF)
  const renderFrontCard = (refProp?: React.RefObject<HTMLDivElement | null>) => (
    <div
      ref={refProp}
      className="relative w-full aspect-[1.6/1] rounded-[24px] overflow-hidden p-5 sm:p-7 text-white shadow-2xl border border-white/20 flex flex-col justify-between select-none"
      style={{
        background:
          'radial-gradient(circle at 12% 15%, rgba(124, 58, 237, 0.92) 0%, rgba(16, 13, 37, 0.98) 46%, rgba(16, 13, 37, 1) 100%)',
      }}
    >
      {/* Colorful holographic ribbon overlays */}
      <div
        className="pointer-events-none absolute -top-24 -right-24 w-72 h-72 rounded-full opacity-50 blur-3xl"
        style={{ background: 'linear-gradient(135deg, #EC4899 0%, #06B6D4 100%)' }}
      />
      <div
        className="pointer-events-none absolute -bottom-24 left-12 w-64 h-64 rounded-full opacity-35 blur-3xl"
        style={{ background: 'linear-gradient(135deg, #06B6D4 0%, #7C3AED 100%)' }}
      />

      {/* Top Row: Brand Logo + Verified Member */}
      <div className="relative z-10 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <img
            src={EMBLEM_SRC}
            alt="RIKZEN SAFE WORLD"
            referrerPolicy="no-referrer"
            className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl object-cover ring-1 ring-white/30"
          />
          <div>
            <p className="font-display font-bold text-xs sm:text-sm tracking-wide leading-none">
              RIKZEN SAFE WORLD
            </p>
            <p className="text-[10px] text-cyan-300/90 mt-0.5">Official Digital Identity</p>
          </div>
        </div>

        <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#06B6D4]">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>Verified Member</span>
        </div>
      </div>

      {/* Middle Row: Photo + Member Info + QR Code */}
      <div className="relative z-10 flex items-center justify-between gap-4 my-auto">
        <div className="flex items-center gap-3.5 sm:gap-4 min-w-0">
          <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl overflow-hidden ring-2 ring-[#EC4899]/70 shadow-lg bg-white/10 flex items-center justify-center shrink-0">
            {memberPhoto ? (
              <img
                src={memberPhoto}
                alt={memberName}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            ) : (
              <span className="font-display text-2xl font-bold">
                {memberName.charAt(0).toUpperCase()}
              </span>
            )}
          </div>

          <div className="min-w-0 space-y-1">
            <p className="font-display text-lg sm:text-2xl font-bold tracking-tight truncate">
              {memberName}
            </p>
            <p className="font-mono text-xs sm:text-sm font-semibold text-[#06B6D4] tracking-wider">
              {memberRswId}
            </p>
            <p className="text-[11px] sm:text-xs text-slate-300 truncate">{memberEmail}</p>
          </div>
        </div>

        <div className="shrink-0 hidden xs:block sm:block">
          {verifyUrl && (
            <QrCodeImage
              value={verifyUrl}
              size={84}
              alt="Digital ID Verification QR"
              className="shadow-lg ring-2 ring-white/25"
            />
          )}
        </div>
      </div>

      {/* Bottom Security Strip */}
      <div className="relative z-10 pt-3 border-t border-white/15 flex items-center justify-between text-[10px] sm:text-[11px] text-slate-300">
        <span>Your Digital World. One Secure Place.</span>
        <span className="font-mono text-pink-300">HMAC-SHA256 VERIFIED</span>
      </div>
    </div>
  );

  const renderBackCard = (refProp?: React.RefObject<HTMLDivElement | null>) => (
    <div
      ref={refProp}
      className="relative w-full aspect-[1.6/1] rounded-[24px] overflow-hidden p-5 sm:p-7 text-white shadow-2xl border border-white/20 flex flex-col justify-between select-none"
      style={{
        background:
          'linear-gradient(145deg, #100D25 0%, #1C1440 48%, #261238 100%)',
      }}
    >
      {/* Top Magnetic-Style Holographic Accent Bar */}
      <div
        className="absolute top-0 left-0 right-0 h-2"
        style={{ background: 'linear-gradient(90deg, #7C3AED 0%, #EC4899 50%, #06B6D4 100%)' }}
      />

      <div className="relative z-10 flex items-center justify-between pt-1">
        <div>
          <p className="font-display font-bold text-xs sm:text-sm tracking-wide">
            RIKZEN SAFE WORLD
          </p>
          <p className="text-[10px] text-slate-400">Identity Verification & Security Backplate</p>
        </div>
        <span className="font-mono text-xs sm:text-sm font-semibold text-[#06B6D4]">
          {memberRswId}
        </span>
      </div>

      {/* Back Verification Grid */}
      <div className="relative z-10 grid grid-cols-12 gap-4 items-center my-auto py-2">
        <div className="col-span-8 space-y-2 text-[11px] sm:text-xs">
          <div className="flex justify-between gap-2 border-b border-white/10 pb-1.5">
            <span className="text-slate-400">Registration Date</span>
            <span className="font-mono">{registeredDate}</span>
          </div>
          <div className="flex justify-between gap-2 border-b border-white/10 pb-1.5">
            <span className="text-slate-400">Verification Authority</span>
            <span className="text-cyan-300 font-medium">Google Auth + RSW Backend</span>
          </div>
          <div className="flex justify-between gap-2 border-b border-white/10 pb-1.5">
            <span className="text-slate-400">Vault Protection</span>
            <span className="font-mono">AES-256-GCM · Owner Isolated</span>
          </div>
          <p className="text-[10px] sm:text-[11px] text-slate-300 leading-relaxed pt-1">
            QR Verification: Scan the QR code with any mobile camera or in the RIKZEN QR Code Center to verify member authenticity. Zero passwords or private tokens are stored inside this QR code.
          </p>
        </div>

        <div className="col-span-4 flex flex-col items-center justify-center gap-1.5">
          {verifyUrl && (
            <QrCodeImage
              value={verifyUrl}
              size={84}
              alt="Backplate verification QR"
              className="ring-1 ring-white/25"
            />
          )}
          <span className="text-[9px] font-mono text-slate-400">SCAN TO VERIFY</span>
        </div>
      </div>

      <div className="relative z-10 pt-2.5 border-t border-white/15 flex items-center justify-between text-[10px] text-slate-400">
        <span>RIKZEN SAFE WORLD · Personal Security Platform</span>
        <span className="font-mono text-cyan-300">VERIFIED IDENTITY</span>
      </div>
    </div>
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold tracking-tight">My Digital ID Card</h2>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Click the card or tap Flip Card to view both sides. Export high-resolution PNG, dual-side PDF, or print.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setFlipped((f) => !f)}
          className="min-h-[42px] px-4 py-2 rounded-xl rsw-gradient-btn text-white text-sm font-semibold inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
        >
          <RotateCw className="w-4 h-4" />
          Flip to {flipped ? 'Front Side' : 'Back Side'}
        </button>
      </div>

      {/* Main 3D Interactive Card Showcase */}
      <div className="grid lg:grid-cols-12 gap-8 items-start">
        <div className="lg:col-span-7 flex flex-col items-center gap-5">
          <div
            id="rsw-printable-id"
            className="w-full max-w-[560px] perspective-1200 cursor-pointer"
            onClick={() => setFlipped((f) => !f)}
            role="button"
            tabIndex={0}
            aria-label="Flip Digital ID Card"
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                setFlipped((f) => !f);
              }
            }}
          >
            <div
              className={`relative w-full aspect-[1.6/1] transform-style-3d transition-transform duration-700 ease-[cubic-bezier(0.16,1,0.3,1)] ${
                flipped ? 'rotate-y-180' : ''
              }`}
            >
              <div className="absolute inset-0 backface-hidden">{renderFrontCard()}</div>
              <div className="absolute inset-0 backface-hidden rotate-y-180">
                {renderBackCard()}
              </div>
            </div>
          </div>

          <p className="text-xs text-slate-500 dark:text-slate-400">
            Showing <span className="font-semibold text-[#7C3AED] dark:text-[#06B6D4]">{flipped ? 'Back Side' : 'Front Side'}</span> · Tap card to flip
          </p>

          {/* Off-screen flat captures for crisp PNG & dual-side PDF export (unaffected by 3D rotateY) */}
          <div className="fixed -left-[9999px] top-0 w-[640px] pointer-events-none space-y-4" aria-hidden="true">
            {renderFrontCard(frontCardRef)}
            {renderBackCard(backCardRef)}
          </div>
        </div>

        {/* Right Actions & Security Verification Details */}
        <div className="lg:col-span-5 space-y-4">
          <div className="rounded-2xl rsw-surface p-5 sm:p-6 space-y-3">
            <h3 className="font-display font-semibold text-base">Export & Print</h3>
            <div className="grid sm:grid-cols-2 gap-3">
              <button
                type="button"
                disabled={exporting !== null}
                onClick={() => void handleDownloadPng()}
                className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#7C3AED]/12 text-[#7C3AED] dark:text-[#C4B5FD] hover:bg-[#7C3AED]/20 text-xs font-semibold inline-flex items-center justify-center gap-2"
              >
                <Download className="w-4 h-4" />
                {exporting === 'png' ? 'Generating PNG...' : `Download PNG (${flipped ? 'Back' : 'Front'})`}
              </button>

              <button
                type="button"
                disabled={exporting !== null}
                onClick={() => void handleDownloadPdf()}
                className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#EC4899]/12 text-[#EC4899] hover:bg-[#EC4899]/20 text-xs font-semibold inline-flex items-center justify-center gap-2"
              >
                <FileDown className="w-4 h-4" />
                {exporting === 'pdf' ? 'Building PDF...' : 'Download Full PDF'}
              </button>
            </div>

            <button
              type="button"
              onClick={handlePrint}
              className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-slate-100 dark:bg-white/8 hover:bg-slate-200/70 dark:hover:bg-white/12 text-xs font-semibold inline-flex items-center justify-center gap-2"
            >
              <Printer className="w-4 h-4 text-[#06B6D4]" />
              Print Digital ID Card
            </button>
          </div>

          <div className="rounded-2xl rsw-surface p-5 sm:p-6 space-y-4">
            <div className="flex items-center gap-2.5">
              <ShieldCheck className="w-5 h-5 text-[#06B6D4]" />
              <h3 className="font-display font-semibold text-base">Cryptographic Identity Proof</h3>
            </div>

            <div className="space-y-2 text-xs">
              <div className="flex justify-between py-1.5 border-b border-slate-200/70 dark:border-white/8">
                <span className="text-slate-500 dark:text-slate-400">Member ID</span>
                <span className="font-mono font-semibold">{memberRswId}</span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-slate-200/70 dark:border-white/8">
                <span className="text-slate-500 dark:text-slate-400">Issued Date</span>
                <span className="font-mono">{registeredDate}</span>
              </div>
              <div className="flex justify-between py-1.5">
                <span className="text-slate-500 dark:text-slate-400">QR Secret Policy</span>
                <span className="text-emerald-600 dark:text-[#06B6D4] font-medium">Zero Secrets in QR</span>
              </div>
            </div>

            <button
              type="button"
              disabled={rotatingToken}
              onClick={() => void handleRotateQrToken()}
              className="w-full min-h-[42px] px-4 py-2 rounded-xl border border-slate-200 dark:border-white/12 hover:border-[#06B6D4]/60 text-xs font-medium inline-flex items-center justify-center gap-2 transition-colors"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${rotatingToken ? 'animate-spin' : ''}`} />
              {rotatingToken ? 'Refreshing Signature...' : 'Rotate Signed Verification QR'}
            </button>

            <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed flex items-start gap-2">
              <QrCode className="w-4 h-4 shrink-0 mt-0.5 text-[#7C3AED]" />
              <span>
                Scanning your ID card QR verifies your member ID via our secure backend endpoint without exposing passwords or private credentials.
              </span>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
