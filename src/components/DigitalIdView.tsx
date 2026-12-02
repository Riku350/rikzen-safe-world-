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
        backgroundColor: '#FFFFFF',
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
        toPng(frontCardRef.current, { pixelRatio: 3, cacheBust: true, backgroundColor: '#FFFFFF' }),
        toPng(backCardRef.current, { pixelRatio: 3, cacheBust: true, backgroundColor: '#FFFFFF' }),
      ]);

      const pdf = new jsPDF({
        orientation: 'portrait',
        unit: 'mm',
        format: 'a4',
      });

      pdf.setFillColor(255, 255, 255);
      pdf.rect(0, 0, 210, 297, 'F');
      pdf.setFillColor(37, 99, 235);
      pdf.rect(0, 0, 210, 7, 'F');

      pdf.setTextColor(15, 23, 42);
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(17);
      pdf.text('RIKZEN SAFE WORLD — OFFICIAL DIGITAL ID CARD', 105, 23, { align: 'center' });
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(10);
      pdf.setTextColor(71, 85, 105);
      pdf.text(`Member ID: ${profile?.rswId || ''}  |  Verified Google Identity`, 105, 30, {
        align: 'center',
      });

      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(10);
      pdf.setTextColor(37, 99, 235);
      pdf.text('FRONT SIDE', 20, 44);
      pdf.addImage(frontPng, 'PNG', 20, 47, 170, 106);

      pdf.text('BACK SIDE', 20, 166);
      pdf.addImage(backPng, 'PNG', 20, 169, 170, 106);

      pdf.save(`${profile?.rswId || 'RSW_DIGITAL_ID'}.pdf`);
      pushToast('success', 'PDF Downloaded', 'Both front and back sides exported to PDF.');
    } catch {
      pushToast('error', 'PDF Export Failed', 'Could not generate PDF document.');
    } finally {
      setExporting(null);
    }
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
      pushToast('success', 'Verification QR Refreshed');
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

  const renderFrontCard = (refProp?: React.RefObject<HTMLDivElement | null>) => (
    <div
      ref={refProp}
      className="relative w-full aspect-[1.6/1] rounded-[28px] overflow-hidden p-6 sm:p-9 bg-white text-slate-900 shadow-2xl shadow-blue-900/10 border border-slate-200 flex flex-col justify-between select-none"
    >
      {/* Top Cobalt Blue Executive Header Ribbon */}
      <div className="absolute top-0 left-0 right-0 h-2.5 bg-gradient-to-r from-blue-700 via-blue-600 to-sky-400" />
      {/* Subtle Light-Blue Geometric Accent */}
      <div className="pointer-events-none absolute -top-24 -right-24 w-72 h-72 rounded-full bg-blue-50 opacity-80 blur-2xl" />

      {/* Top Row */}
      <div className="relative z-10 flex items-center justify-between gap-3 pt-1">
        <div className="flex items-center gap-3">
          <img
            src={EMBLEM_SRC}
            alt="RIKZEN SAFE WORLD"
            referrerPolicy="no-referrer"
            className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl object-cover shadow-sm ring-1 ring-slate-200"
          />
          <div>
            <p className="font-display font-bold text-sm sm:text-base tracking-tight text-slate-900 leading-none">
              RIKZEN SAFE WORLD
            </p>
            <p className="text-[11px] font-semibold text-blue-600 mt-0.5">
              Official Digital Identity Pass
            </p>
          </div>
        </div>

        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-xs font-bold text-emerald-700">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>Verified Member</span>
        </div>
      </div>

      {/* Center Row: Oversized Photo + Member Info + BIG Sharp QR */}
      <div className="relative z-10 flex items-center justify-between gap-5 my-auto">
        <div className="flex items-center gap-4 sm:gap-5 min-w-0">
          <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-2xl overflow-hidden ring-4 ring-blue-50 border border-blue-200 shadow-md bg-blue-50 flex items-center justify-center shrink-0">
            {memberPhoto ? (
              <img
                src={memberPhoto}
                alt={memberName}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            ) : (
              <span className="font-display text-3xl font-bold text-blue-700">
                {memberName.charAt(0).toUpperCase()}
              </span>
            )}
          </div>

          <div className="min-w-0 space-y-1.5">
            <p className="font-display text-xl sm:text-3xl font-bold tracking-tight text-slate-900 truncate">
              {memberName}
            </p>
            <p className="font-mono text-sm sm:text-base font-bold text-blue-600 tracking-wider">
              {memberRswId}
            </p>
            <p className="text-xs sm:text-sm text-slate-500 truncate">{memberEmail}</p>
          </div>
        </div>

        <div className="shrink-0 hidden sm:flex flex-col items-center p-2 rounded-2xl bg-slate-50 border border-slate-200">
          {verifyUrl && (
            <QrCodeImage
              value={verifyUrl}
              size={128}
              alt="Digital ID Verification QR"
              className="border-0 p-1 shadow-none"
            />
          )}
        </div>
      </div>

      {/* Bottom Strip */}
      <div className="relative z-10 pt-3.5 border-t border-slate-100 flex items-center justify-between text-[11px] sm:text-xs text-slate-500">
        <span className="font-medium">Your Digital World. One Clean Place.</span>
        <span className="font-mono font-bold text-blue-600">HMAC-SHA256 VERIFIED</span>
      </div>
    </div>
  );

  const renderBackCard = (refProp?: React.RefObject<HTMLDivElement | null>) => (
    <div
      ref={refProp}
      className="relative w-full aspect-[1.6/1] rounded-[28px] overflow-hidden p-6 sm:p-9 bg-slate-50 text-slate-900 shadow-2xl shadow-blue-900/10 border border-slate-200 flex flex-col justify-between select-none"
    >
      <div className="absolute top-0 left-0 right-0 h-2.5 bg-gradient-to-r from-sky-500 via-blue-600 to-blue-800" />

      <div className="relative z-10 flex items-center justify-between pt-1">
        <div>
          <p className="font-display font-bold text-sm sm:text-base text-slate-900">
            RIKZEN SAFE WORLD
          </p>
          <p className="text-xs text-slate-500">Identity Verification Backplate</p>
        </div>
        <span className="font-mono text-sm sm:text-base font-bold text-blue-600">
          {memberRswId}
        </span>
      </div>

      <div className="relative z-10 grid grid-cols-12 gap-5 items-center my-auto py-2">
        <div className="col-span-8 space-y-2.5 text-xs sm:text-sm">
          <div className="flex justify-between gap-2 border-b border-slate-200/80 pb-2">
            <span className="text-slate-500">Registration Date</span>
            <span className="font-mono font-semibold text-slate-900">{registeredDate}</span>
          </div>
          <div className="flex justify-between gap-2 border-b border-slate-200/80 pb-2">
            <span className="text-slate-500">Authority</span>
            <span className="text-blue-600 font-semibold">Google Auth + RSW Backend</span>
          </div>
          <div className="flex justify-between gap-2 border-b border-slate-200/80 pb-2">
            <span className="text-slate-500">Vault Encryption</span>
            <span className="font-mono text-slate-800">AES-256-GCM · Owner Isolated</span>
          </div>
          <p className="text-[11px] sm:text-xs text-slate-600 leading-relaxed pt-1">
            Scan the QR code in the RIKZEN QR Scanner or any mobile camera to confirm member authenticity. Zero private credentials are encoded in this QR.
          </p>
        </div>

        <div className="col-span-4 flex flex-col items-center justify-center gap-1.5">
          {verifyUrl && (
            <QrCodeImage value={verifyUrl} size={124} alt="Backplate verification QR" />
          )}
          <span className="text-[10px] font-mono font-bold text-blue-600">SCAN TO VERIFY</span>
        </div>
      </div>

      <div className="relative z-10 pt-3 border-t border-slate-200/80 flex items-center justify-between text-[11px] text-slate-500">
        <span>RIKZEN SAFE WORLD · Personal Digital Manager</span>
        <span className="font-mono font-bold text-emerald-600">VERIFIED IDENTITY</span>
      </div>
    </div>
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            My Digital ID Card
          </h2>
          <p className="text-sm text-slate-500">
            Enlarged high-readability executive pass with interactive 3D flip, large QR code, PNG/PDF export, and print support.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setFlipped((f) => !f)}
          className="min-h-[44px] px-5 py-2.5 rounded-2xl rsw-gradient-btn text-white text-sm font-semibold inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
        >
          <RotateCw className="w-4 h-4" />
          Flip to {flipped ? 'Front Side' : 'Back Side'}
        </button>
      </div>

      <div className="grid xl:grid-cols-12 gap-8 items-start">
        {/* Enlarged 3D Interactive Member Card (max-w-[740px]) */}
        <div className="xl:col-span-8 flex flex-col items-center gap-4">
          <div
            id="rsw-printable-id"
            className="w-full max-w-[740px] perspective-1200 cursor-pointer"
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

          <p className="text-xs text-slate-500">
            Showing <span className="font-bold text-blue-600">{flipped ? 'Back Side' : 'Front Side'}</span> · Click card to flip
          </p>

          {/* Off-screen flat capture containers for crisp dual-side PDF & PNG */}
          <div className="fixed -left-[9999px] top-0 w-[760px] pointer-events-none space-y-4" aria-hidden="true">
            {renderFrontCard(frontCardRef)}
            {renderBackCard(backCardRef)}
          </div>
        </div>

        {/* Right Actions Panel */}
        <div className="xl:col-span-4 space-y-4">
          <div className="rounded-2xl bg-white border border-slate-200 shadow-sm p-6 space-y-3">
            <h3 className="font-display font-bold text-base text-slate-900">Export & Print</h3>
            <button
              type="button"
              disabled={exporting !== null}
              onClick={() => void handleDownloadPdf()}
              className="w-full min-h-[44px] px-4 py-2.5 rounded-xl rsw-gradient-btn text-white text-xs font-bold inline-flex items-center justify-center gap-2"
            >
              <FileDown className="w-4 h-4" />
              {exporting === 'pdf' ? 'Building PDF...' : 'Download Full PDF (Front & Back)'}
            </button>

            <button
              type="button"
              disabled={exporting !== null}
              onClick={() => void handleDownloadPng()}
              className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-bold inline-flex items-center justify-center gap-2"
            >
              <Download className="w-4 h-4" />
              {exporting === 'png' ? 'Generating PNG...' : `Download PNG (${flipped ? 'Back' : 'Front'})`}
            </button>

            <button
              type="button"
              onClick={() => window.print()}
              className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200/80 text-slate-800 text-xs font-semibold inline-flex items-center justify-center gap-2"
            >
              <Printer className="w-4 h-4 text-blue-600" />
              Print Digital ID Card
            </button>
          </div>

          <div className="rounded-2xl bg-white border border-slate-200 shadow-sm p-6 space-y-4">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-blue-600" />
              <h3 className="font-display font-bold text-base text-slate-900">Identity Proof</h3>
            </div>

            <div className="space-y-2 text-xs">
              <div className="flex justify-between py-1.5 border-b border-slate-100">
                <span className="text-slate-500">Member ID</span>
                <span className="font-mono font-bold text-slate-900">{memberRswId}</span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-slate-100">
                <span className="text-slate-500">Issued Date</span>
                <span className="font-mono text-slate-700">{registeredDate}</span>
              </div>
              <div className="flex justify-between py-1.5">
                <span className="text-slate-500">QR Policy</span>
                <span className="text-emerald-600 font-semibold">Zero Secrets in QR</span>
              </div>
            </div>

            <button
              type="button"
              disabled={rotatingToken}
              onClick={() => void handleRotateQrToken()}
              className="w-full min-h-[42px] px-4 py-2 rounded-xl border border-slate-200 hover:border-blue-400 text-slate-700 text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-blue-600 ${rotatingToken ? 'animate-spin' : ''}`} />
              {rotatingToken ? 'Refreshing Signature...' : 'Rotate Verification QR'}
            </button>

            <p className="text-[11px] text-slate-500 leading-relaxed flex items-start gap-2">
              <QrCode className="w-4 h-4 shrink-0 mt-0.5 text-blue-600" />
              <span>
                Scanning this card verifies your member ID cleanly without exposing passwords or private keys.
              </span>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
