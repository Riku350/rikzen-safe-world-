import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Download } from 'lucide-react';

interface QrCodeImageProps {
  value: string;
  size?: number;
  className?: string;
  alt?: string;
  darkColor?: string;
  lightColor?: string;
}

export function QrCodeImage({
  value,
  size = 180,
  className = '',
  alt = 'QR Code',
  darkColor = '#0F172A',
  lightColor = '#FFFFFF',
}: QrCodeImageProps) {
  const [dataUrl, setDataUrl] = useState<string>('');

  useEffect(() => {
    let active = true;
    if (!value) {
      setDataUrl('');
      return;
    }
    QRCode.toDataURL(value, {
      width: Math.max(480, size * 3),
      margin: 2,
      errorCorrectionLevel: 'H',
      color: {
        dark: darkColor,
        light: lightColor,
      },
    })
      .then((url) => {
        if (active) setDataUrl(url);
      })
      .catch(() => {
        if (active) setDataUrl('');
      });

    return () => {
      active = false;
    };
  }, [value, size, darkColor, lightColor]);

  if (!dataUrl) {
    return (
      <div
        style={{ width: size, height: size }}
        className={`rounded-2xl bg-slate-100 animate-pulse flex items-center justify-center ${className}`}
      />
    );
  }

  return (
    <img
      src={dataUrl}
      alt={alt}
      width={size}
      height={size}
      referrerPolicy="no-referrer"
      className={`rounded-2xl bg-white p-2 border border-slate-200/80 select-none ${className}`}
    />
  );
}

export async function downloadQrPng(value: string, filename: string): Promise<void> {
  const url = await QRCode.toDataURL(value, {
    width: 840,
    margin: 3,
    errorCorrectionLevel: 'H',
    color: {
      dark: '#0F172A',
      light: '#FFFFFF',
    },
  });
  const link = document.createElement('a');
  link.href = url;
  link.download = `${filename.replace(/[^a-zA-Z0-9_-]/g, '_')}.png`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

export function QrDownloadButton({
  value,
  filename,
  label = 'Download QR',
  className = '',
}: {
  value: string;
  filename: string;
  label?: string;
  className?: string;
}) {
  const [downloading, setDownloading] = useState(false);

  const handleClick = async () => {
    setDownloading(true);
    try {
      await downloadQrPng(value, filename);
    } finally {
      setDownloading(false);
    }
  };

  return (
    <button
      type="button"
      onClick={handleClick}
      disabled={downloading || !value}
      className={`inline-flex items-center justify-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition-all disabled:opacity-50 ${className}`}
    >
      <Download className="w-3.5 h-3.5" />
      {downloading ? 'Saving...' : label}
    </button>
  );
}
