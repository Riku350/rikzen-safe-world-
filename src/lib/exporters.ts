import QRCode from 'qrcode';
import { jsPDF } from 'jspdf';
import JSZip from 'jszip';
import type { WebsiteRecord } from '../types';
import { formatTimestamp } from './validation';

export type PdfSortMode = 'alphabetical' | 'category';

export interface ExportOptions {
  sortBy?: PdfSortMode;
  title?: string;
  subtitle?: string;
  memberName?: string;
  rswId?: string;
  onProgress?: (completed: number, total: number) => void;
}

function safeFileSlug(name: string): string {
  return name.replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 60) || 'website';
}

function todayStamp(): string {
  return new Date().toISOString().slice(0, 10);
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function sortWebsites(websites: WebsiteRecord[], sortBy: PdfSortMode): WebsiteRecord[] {
  const copy = [...websites];
  if (sortBy === 'category') {
    return copy.sort((a, b) => {
      const catCmp = (a.category || '').localeCompare(b.category || '', undefined, {
        sensitivity: 'base',
      });
      if (catCmp !== 0) return catCmp;
      return (a.name || '').localeCompare(b.name || '', undefined, { sensitivity: 'base' });
    });
  }
  return copy.sort((a, b) =>
    (a.name || '').localeCompare(b.name || '', undefined, { sensitivity: 'base' })
  );
}

function getLinkedEmailsList(site: WebsiteRecord): Array<{ label: string; value: string }> {
  const items: Array<{ label: string; value: string }> = [];
  if (site.googleAiStudioEmail) items.push({ label: 'AI Studio', value: site.googleAiStudioEmail });
  if (site.chatgptEmail) items.push({ label: 'ChatGPT', value: site.chatgptEmail });
  if (site.firebaseEmail) items.push({ label: 'Firebase', value: site.firebaseEmail });
  if (site.githubEmail) items.push({ label: 'GitHub', value: site.githubEmail });
  if (site.netlifyEmail) items.push({ label: 'Netlify', value: site.netlifyEmail });
  return items;
}

async function makeSharpQrDataUrl(value: string, px = 480): Promise<string> {
  return QRCode.toDataURL(value || 'https://rikzen.app', {
    width: px,
    margin: 2,
    errorCorrectionLevel: 'H',
    color: {
      dark: '#0F172A',
      light: '#FFFFFF',
    },
  });
}

/**
 * Generates a single multi-page, print-ready executive PDF containing all (or selected) websites,
 * complete with a Cover Page, Category summary, large scannable QR codes, URLs, emails, notes,
 * and automatic page numbers. Scales cleanly from 1 to 100+ websites.
 */
export async function exportWebsitesDirectoryPdf(
  websites: WebsiteRecord[],
  options: ExportOptions = {}
): Promise<void> {
  if (websites.length === 0) {
    throw new Error('No websites available to export.');
  }

  const sortBy = options.sortBy || 'alphabetical';
  const ordered = sortWebsites(websites, sortBy);
  const total = ordered.length;

  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  const pageWidth = 210;
  const pageHeight = 297;
  const marginX = 14;
  const cardWidth = pageWidth - marginX * 2; // 182mm

  // -------------------------------------------------------------------------
  // PAGE 1: EXECUTIVE COVER PAGE
  // -------------------------------------------------------------------------
  pdf.setFillColor(255, 255, 255);
  pdf.rect(0, 0, pageWidth, pageHeight, 'F');

  // Top cobalt blue architectural header band
  pdf.setFillColor(37, 99, 235);
  pdf.rect(0, 0, pageWidth, 8, 'F');
  pdf.setFillColor(2, 132, 199);
  pdf.rect(pageWidth * 0.65, 0, pageWidth * 0.35, 8, 'F');

  // Soft grey hero panel on cover
  pdf.setFillColor(248, 250, 252);
  pdf.roundedRect(marginX, 24, cardWidth, 96, 6, 6, 'F');
  pdf.setDrawColor(226, 232, 240);
  pdf.setLineWidth(0.4);
  pdf.roundedRect(marginX, 24, cardWidth, 96, 6, 6, 'S');

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(11);
  pdf.setTextColor(37, 99, 235);
  pdf.text('RIKZEN SAFE WORLD', marginX + 12, 42);

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(26);
  pdf.setTextColor(15, 23, 42);
  pdf.text(options.title || 'Complete Websites & QR Directory', marginX + 12, 58, {
    maxWidth: cardWidth - 24,
  });

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(11);
  pdf.setTextColor(71, 85, 105);
  pdf.text(
    options.subtitle ||
      'Your Digital World. One Secure Place. Complete print-ready directory with scannable QR codes, URLs, account emails, and project notes.',
    marginX + 12,
    72,
    { maxWidth: cardWidth - 24 }
  );

  // Member & Date metadata strip
  pdf.setDrawColor(226, 232, 240);
  pdf.line(marginX + 12, 92, marginX + cardWidth - 12, 92);

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(9.5);
  pdf.setTextColor(15, 23, 42);
  pdf.text(`Owner: ${options.memberName || 'RIKZEN Member'}`, marginX + 12, 103);
  if (options.rswId) {
    pdf.setTextColor(37, 99, 235);
    pdf.text(`ID: ${options.rswId}`, marginX + 12, 110);
  }

  pdf.setFont('helvetica', 'normal');
  pdf.setTextColor(71, 85, 105);
  const generatedLabel = new Intl.DateTimeFormat('en-US', {
    dateStyle: 'long',
    timeStyle: 'short',
  }).format(new Date());
  pdf.text(`Generated: ${generatedLabel}`, marginX + cardWidth - 12, 103, { align: 'right' });
  pdf.text(
    `Organization: ${sortBy === 'category' ? 'Grouped by Category' : 'Alphabetical (A–Z)'}`,
    marginX + cardWidth - 12,
    110,
    { align: 'right' }
  );

  // Summary Metrics Cards (3 columns)
  const activeCount = ordered.filter((w) => w.status === 'active').length;
  const categoryMap = new Map<string, number>();
  for (const w of ordered) {
    const c = w.category || 'Other';
    categoryMap.set(c, (categoryMap.get(c) || 0) + 1);
  }

  const statItems = [
    { label: 'TOTAL WEBSITES', value: String(total), sub: 'Included with QR codes' },
    { label: 'ACTIVE PROJECTS', value: String(activeCount), sub: 'Live status records' },
    { label: 'CATEGORIES', value: String(categoryMap.size), sub: 'Organized sections' },
  ];

  const boxW = (cardWidth - 10) / 3;
  statItems.forEach((item, idx) => {
    const bx = marginX + idx * (boxW + 5);
    const by = 132;
    pdf.setFillColor(255, 255, 255);
    pdf.roundedRect(bx, by, boxW, 34, 4, 4, 'F');
    pdf.setDrawColor(226, 232, 240);
    pdf.roundedRect(bx, by, boxW, 34, 4, 4, 'S');

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(8);
    pdf.setTextColor(100, 116, 139);
    pdf.text(item.label, bx + 7, by + 10);

    pdf.setFontSize(20);
    pdf.setTextColor(37, 99, 235);
    pdf.text(item.value, bx + 7, by + 22);

    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(8);
    pdf.setTextColor(100, 116, 139);
    pdf.text(item.sub, bx + 7, by + 29);
  });

  // Category Breakdown List on Cover Page
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(12);
  pdf.setTextColor(15, 23, 42);
  pdf.text('Directory Overview by Category', marginX, 184);

  const sortedCategories = Array.from(categoryMap.entries()).sort((a, b) =>
    a[0].localeCompare(b[0])
  );
  let cy = 194;
  sortedCategories.slice(0, 10).forEach(([catName, count]) => {
    pdf.setFillColor(248, 250, 252);
    pdf.roundedRect(marginX, cy - 5, cardWidth, 8.5, 2, 2, 'F');
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(9.5);
    pdf.setTextColor(30, 41, 59);
    pdf.text(catName, marginX + 5, cy + 0.8);
    pdf.setFont('helvetica', 'bold');
    pdf.setTextColor(37, 99, 235);
    pdf.text(`${count} website${count === 1 ? '' : 's'}`, marginX + cardWidth - 5, cy + 0.8, {
      align: 'right',
    });
    cy += 9.5;
  });

  // Cover footer
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(8.5);
  pdf.setTextColor(148, 163, 184);
  pdf.text(
    'All QR codes are encoded at High (H) error correction for reliable scanning on paper and mobile screens.',
    pageWidth / 2,
    pageHeight - 14,
    { align: 'center' }
  );

  // -------------------------------------------------------------------------
  // CONTENT PAGES (2 SPACIOUS WEBSITE ID CARDS PER A4 PAGE)
  // -------------------------------------------------------------------------
  const cardsPerPage = 2;
  const cardHeight = 117;
  const cardTopStart = 24;
  const cardGap = 11;

  for (let i = 0; i < ordered.length; i++) {
    const site = ordered[i];
    const slotOnPage = i % cardsPerPage;

    if (slotOnPage === 0) {
      pdf.addPage();
      // Crisp white background
      pdf.setFillColor(255, 255, 255);
      pdf.rect(0, 0, pageWidth, pageHeight, 'F');

      // Running top header
      pdf.setFillColor(37, 99, 235);
      pdf.rect(0, 0, pageWidth, 3, 'F');
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(9);
      pdf.setTextColor(37, 99, 235);
      pdf.text('RIKZEN SAFE WORLD', marginX, 13);
      pdf.setFont('helvetica', 'normal');
      pdf.setTextColor(100, 116, 139);
      pdf.text(
        options.title || 'Complete Websites & QR Directory',
        pageWidth - marginX,
        13,
        { align: 'right' }
      );
      pdf.setDrawColor(226, 232, 240);
      pdf.setLineWidth(0.3);
      pdf.line(marginX, 16.5, pageWidth - marginX, 16.5);
    }

    const cardY = cardTopStart + slotOnPage * (cardHeight + cardGap);

    // Card outer container
    pdf.setFillColor(255, 255, 255);
    pdf.roundedRect(marginX, cardY, cardWidth, cardHeight, 5, 5, 'F');
    pdf.setDrawColor(203, 213, 225);
    pdf.setLineWidth(0.4);
    pdf.roundedRect(marginX, cardY, cardWidth, cardHeight, 5, 5, 'S');

    // Top subtle blue header strip inside card
    pdf.setFillColor(239, 246, 255);
    pdf.roundedRect(marginX + 0.4, cardY + 0.4, cardWidth - 0.8, 17, 4.5, 4.5, 'F');
    pdf.rect(marginX + 0.4, cardY + 11, cardWidth - 0.8, 6.5, 'F');
    pdf.setDrawColor(219, 234, 254);
    pdf.line(marginX, cardY + 17.5, marginX + cardWidth, cardY + 17.5);

    // Index number + Website Name
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(13);
    pdf.setTextColor(15, 23, 42);
    const titleText = `${String(i + 1).padStart(2, '0')}. ${site.name}`;
    const trimmedTitle = titleText.length > 52 ? `${titleText.slice(0, 50)}...` : titleText;
    pdf.text(trimmedTitle, marginX + 7, cardY + 11.2);

    // Category + Status right-aligned in card header
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(8.5);
    pdf.setTextColor(37, 99, 235);
    const metaRight = `${site.category || 'General'}  |  ${(site.status || 'active').toUpperCase()}`;
    pdf.text(metaRight, marginX + cardWidth - 7, cardY + 11.2, { align: 'right' });

    // Right column: Large high-contrast scannable QR code (46mm x 46mm)
    const qrBoxSize = 52;
    const qrX = marginX + cardWidth - qrBoxSize - 7;
    const qrY = cardY + 23;

    pdf.setFillColor(248, 250, 252);
    pdf.roundedRect(qrX, qrY, qrBoxSize, qrBoxSize + 10, 4, 4, 'F');
    pdf.setDrawColor(226, 232, 240);
    pdf.roundedRect(qrX, qrY, qrBoxSize, qrBoxSize + 10, 4, 4, 'S');

    const qrDataUrl = await makeSharpQrDataUrl(site.qrCodeValue || site.url, 440);
    pdf.addImage(qrDataUrl, 'PNG', qrX + 3, qrY + 3, qrBoxSize - 6, qrBoxSize - 6);

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(7.5);
    pdf.setTextColor(37, 99, 235);
    pdf.text('SCAN QR TO OPEN', qrX + qrBoxSize / 2, qrY + qrBoxSize + 5.5, { align: 'center' });

    // Left column: URL, Admin URL, Account Emails, Description & Notes
    const leftX = marginX + 7;
    const leftWidth = cardWidth - qrBoxSize - 20; // ~110mm
    let cursorY = cardY + 25;

    // Website URL
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(8);
    pdf.setTextColor(100, 116, 139);
    pdf.text('WEBSITE URL', leftX, cursorY);
    cursorY += 4.3;

    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(9);
    pdf.setTextColor(37, 99, 235);
    const urlLines = pdf.splitTextToSize(site.url, leftWidth) as string[];
    const displayUrlLines = urlLines.slice(0, 2);
    pdf.text(displayUrlLines, leftX, cursorY);
    pdf.link(leftX, cursorY - 3.5, leftWidth, displayUrlLines.length * 4.5, { url: site.url });
    cursorY += displayUrlLines.length * 4.2 + 2.5;

    // Admin Panel URL if present
    if (site.adminPanelUrl) {
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(7.8);
      pdf.setTextColor(100, 116, 139);
      pdf.text('ADMIN PANEL', leftX, cursorY);
      cursorY += 4;
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(8.5);
      pdf.setTextColor(30, 41, 59);
      const adminLine = (pdf.splitTextToSize(site.adminPanelUrl, leftWidth) as string[])[0] || '';
      pdf.text(adminLine, leftX, cursorY);
      cursorY += 5.5;
    }

    // Linked Emails / Accounts
    const emails = getLinkedEmailsList(site);
    if (emails.length > 0) {
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(7.8);
      pdf.setTextColor(100, 116, 139);
      pdf.text('SAVED ACCOUNTS / EMAILS', leftX, cursorY);
      cursorY += 4;

      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(8.2);
      pdf.setTextColor(30, 41, 59);
      for (const em of emails.slice(0, 4)) {
        const line = `${em.label}: ${em.value}`;
        const wrapped = (pdf.splitTextToSize(line, leftWidth) as string[])[0] || line;
        pdf.text(wrapped, leftX, cursorY);
        cursorY += 3.9;
      }
      cursorY += 2;
    }

    // Description / Project Notes (fit strictly inside remaining card height)
    const maxCardTextY = cardY + cardHeight - 12;
    const combinedNotes = [site.description?.trim(), site.projectNotes?.trim()]
      .filter(Boolean)
      .join(' — ');

    if (combinedNotes && cursorY < maxCardTextY - 6) {
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(7.8);
      pdf.setTextColor(100, 116, 139);
      pdf.text('NOTES & DETAILS', leftX, cursorY);
      cursorY += 4;

      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(8.2);
      pdf.setTextColor(51, 65, 85);
      const availableLines = Math.max(1, Math.floor((maxCardTextY - cursorY) / 3.9));
      const noteLines = pdf.splitTextToSize(combinedNotes, leftWidth) as string[];
      const clipped = noteLines.slice(0, availableLines);
      if (noteLines.length > availableLines && clipped.length > 0) {
        clipped[clipped.length - 1] = `${clipped[clipped.length - 1].slice(0, -3)}...`;
      }
      pdf.text(clipped, leftX, cursorY);
    }

    // Bottom subtle metadata bar inside card
    pdf.setDrawColor(241, 245, 249);
    pdf.line(marginX + 6, cardY + cardHeight - 8.5, marginX + cardWidth - 6, cardY + cardHeight - 8.5);
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(7.5);
    pdf.setTextColor(148, 163, 184);
    pdf.text(
      `Created: ${formatTimestamp(site.createdAt)}   |   Last Updated: ${formatTimestamp(site.updatedAt)}`,
      marginX + 7,
      cardY + cardHeight - 3.5
    );
    pdf.text('RIKZEN SAFE WORLD', marginX + cardWidth - 7, cardY + cardHeight - 3.5, {
      align: 'right',
    });

    options.onProgress?.(i + 1, total);

    // Yield periodically so 50–100+ website exports stay smooth
    if ((i + 1) % 8 === 0) {
      await new Promise((resolve) => window.setTimeout(resolve, 0));
    }
  }

  // Stamp automatic page numbers across all pages
  const totalPages = pdf.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    pdf.setPage(p);
    if (p > 1) {
      pdf.setDrawColor(226, 232, 240);
      pdf.setLineWidth(0.3);
      pdf.line(marginX, pageHeight - 13, pageWidth - marginX, pageHeight - 13);
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(8.5);
      pdf.setTextColor(100, 116, 139);
      pdf.text(
        `RIKZEN SAFE WORLD  ·  ${total} Website${total === 1 ? '' : 's'}`,
        marginX,
        pageHeight - 8
      );
      pdf.setFont('helvetica', 'bold');
      pdf.setTextColor(37, 99, 235);
      pdf.text(`Page ${p} of ${totalPages}`, pageWidth - marginX, pageHeight - 8, {
        align: 'right',
      });
    }
  }

  const filePrefix = options.title?.toLowerCase().includes('selected')
    ? 'RIKZEN_Selected_Websites'
    : 'RIKZEN_All_Websites_Directory';
  pdf.save(`${filePrefix}_${todayStamp()}.pdf`);
}

/**
 * Generates a dedicated executive single-page PDF ID Card for one individual website.
 */
export async function exportSingleWebsitePdf(
  site: WebsiteRecord,
  memberName?: string,
  rswId?: string
): Promise<void> {
  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  const pageWidth = 210;
  const marginX = 16;
  const contentW = pageWidth - marginX * 2;

  pdf.setFillColor(255, 255, 255);
  pdf.rect(0, 0, pageWidth, 297, 'F');
  pdf.setFillColor(37, 99, 235);
  pdf.rect(0, 0, pageWidth, 7, 'F');

  // Header
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(10);
  pdf.setTextColor(37, 99, 235);
  pdf.text('RIKZEN SAFE WORLD — WEBSITE ID CARD', marginX, 20);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(9);
  pdf.setTextColor(100, 116, 139);
  pdf.text(`${memberName || 'Member'}${rswId ? ` · ${rswId}` : ''}`, pageWidth - marginX, 20, {
    align: 'right',
  });

  // Main Card Container
  pdf.setFillColor(248, 250, 252);
  pdf.roundedRect(marginX, 28, contentW, 112, 6, 6, 'F');
  pdf.setDrawColor(203, 213, 225);
  pdf.roundedRect(marginX, 28, contentW, 112, 6, 6, 'S');

  // Large 70mm x 70mm QR on right
  const qrDataUrl = await makeSharpQrDataUrl(site.qrCodeValue || site.url, 600);
  const qrBox = 76;
  const qrX = marginX + contentW - qrBox - 8;
  const qrY = 38;
  pdf.setFillColor(255, 255, 255);
  pdf.roundedRect(qrX, qrY, qrBox, qrBox + 12, 5, 5, 'F');
  pdf.setDrawColor(219, 234, 254);
  pdf.roundedRect(qrX, qrY, qrBox, qrBox + 12, 5, 5, 'S');
  pdf.addImage(qrDataUrl, 'PNG', qrX + 4, qrY + 4, qrBox - 8, qrBox - 8);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(8.5);
  pdf.setTextColor(37, 99, 235);
  pdf.text('SCAN TO LAUNCH WEBSITE', qrX + qrBox / 2, qrY + qrBox + 7, { align: 'center' });

  // Left Details
  const lx = marginX + 10;
  const lw = contentW - qrBox - 24;
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(20);
  pdf.setTextColor(15, 23, 42);
  const nameLines = pdf.splitTextToSize(site.name, lw) as string[];
  pdf.text(nameLines.slice(0, 2), lx, 44);

  let y = 44 + nameLines.slice(0, 2).length * 8 + 2;
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(9.5);
  pdf.setTextColor(37, 99, 235);
  pdf.text(`${site.category}  ·  ${site.status.toUpperCase()}`, lx, y);
  y += 9;

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(8);
  pdf.setTextColor(100, 116, 139);
  pdf.text('WEBSITE URL', lx, y);
  y += 4.5;
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(9.5);
  pdf.setTextColor(37, 99, 235);
  const uLines = pdf.splitTextToSize(site.url, lw) as string[];
  pdf.text(uLines.slice(0, 3), lx, y);
  pdf.link(lx, y - 3.5, lw, uLines.slice(0, 3).length * 4.5, { url: site.url });
  y += uLines.slice(0, 3).length * 4.5 + 5;

  if (site.adminPanelUrl) {
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(8);
    pdf.setTextColor(100, 116, 139);
    pdf.text('ADMIN PANEL URL', lx, y);
    y += 4.5;
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(9);
    pdf.setTextColor(15, 23, 42);
    const aLines = pdf.splitTextToSize(site.adminPanelUrl, lw) as string[];
    pdf.text(aLines.slice(0, 2), lx, y);
  }

  // Lower Detail Sections
  let bodyY = 152;
  const emails = getLinkedEmailsList(site);
  if (emails.length > 0) {
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(11);
    pdf.setTextColor(15, 23, 42);
    pdf.text('Saved Platform & Account Emails', marginX, bodyY);
    bodyY += 7;
    emails.forEach((em) => {
      pdf.setFillColor(248, 250, 252);
      pdf.roundedRect(marginX, bodyY - 4.5, contentW, 8.5, 2, 2, 'F');
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(9);
      pdf.setTextColor(71, 85, 105);
      pdf.text(em.label, marginX + 4, bodyY + 1);
      pdf.setFont('helvetica', 'normal');
      pdf.setTextColor(15, 23, 42);
      pdf.text(em.value, marginX + 42, bodyY + 1);
      bodyY += 10;
    });
    bodyY += 4;
  }

  if (site.description) {
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(11);
    pdf.setTextColor(15, 23, 42);
    pdf.text('Description', marginX, bodyY);
    bodyY += 6;
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(9.5);
    pdf.setTextColor(51, 65, 85);
    const dLines = pdf.splitTextToSize(site.description, contentW) as string[];
    pdf.text(dLines.slice(0, 6), marginX, bodyY);
    bodyY += dLines.slice(0, 6).length * 4.8 + 6;
  }

  if (site.projectNotes && bodyY < 268) {
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(11);
    pdf.setTextColor(15, 23, 42);
    pdf.text('Project Notes', marginX, bodyY);
    bodyY += 6;
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(9.5);
    pdf.setTextColor(51, 65, 85);
    const nLines = pdf.splitTextToSize(site.projectNotes, contentW) as string[];
    const maxLines = Math.max(2, Math.floor((276 - bodyY) / 4.8));
    pdf.text(nLines.slice(0, maxLines), marginX, bodyY);
  }

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(8.5);
  pdf.setTextColor(148, 163, 184);
  pdf.text(
    `Created: ${formatTimestamp(site.createdAt)} · Updated: ${formatTimestamp(site.updatedAt)} · RIKZEN SAFE WORLD`,
    pageWidth / 2,
    288,
    { align: 'center' }
  );

  pdf.save(`RSW_Card_${safeFileSlug(site.name)}.pdf`);
}

/**
 * Renders a razor-sharp 1280x760 PNG Website ID Card using HTML5 Canvas (zero CORS flaws).
 */
export async function exportSingleWebsiteCardPng(site: WebsiteRecord): Promise<void> {
  const width = 1280;
  const height = 760;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');

  // Outer pure white canvas with light grey framing
  ctx.fillStyle = '#F8FAFC';
  ctx.fillRect(0, 0, width, height);

  // Inner white luxury card
  const pad = 36;
  const cw = width - pad * 2;
  const ch = height - pad * 2;

  ctx.save();
  ctx.shadowColor = 'rgba(15, 23, 42, 0.08)';
  ctx.shadowBlur = 32;
  ctx.shadowOffsetY = 12;
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.roundRect(pad, pad, cw, ch, 32);
  ctx.fill();
  ctx.restore();

  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(pad, pad, cw, ch, 32);
  ctx.stroke();

  // Top cobalt blue gradient bar
  const grad = ctx.createLinearGradient(pad, pad, pad + cw, pad);
  grad.addColorStop(0, '#2563EB');
  grad.addColorStop(1, '#0284C7');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.roundRect(pad, pad, cw, 16, [32, 32, 0, 0]);
  ctx.fill();

  // Brand Eyebrow
  ctx.fillStyle = '#2563EB';
  ctx.font = '700 20px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText('RIKZEN SAFE WORLD  ·  WEBSITE ID CARD', pad + 48, pad + 72);

  // Website Name
  ctx.fillStyle = '#0F172A';
  ctx.font = '700 46px "Outfit", system-ui, sans-serif';
  const title = site.name.length > 28 ? `${site.name.slice(0, 26)}...` : site.name;
  ctx.fillText(title, pad + 48, pad + 142);

  // Category & Status
  ctx.fillStyle = '#475569';
  ctx.font = '600 22px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(`${site.category}  ·  ${site.status.toUpperCase()}`, pad + 48, pad + 184);

  // Website URL block
  ctx.fillStyle = '#F1F5F9';
  ctx.beginPath();
  ctx.roundRect(pad + 48, pad + 216, 640, 84, 16);
  ctx.fill();

  ctx.fillStyle = '#64748B';
  ctx.font = '700 16px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText('WEBSITE URL', pad + 68, pad + 246);

  ctx.fillStyle = '#2563EB';
  ctx.font = '500 22px "JetBrains Mono", monospace';
  const displayUrl = site.url.length > 46 ? `${site.url.slice(0, 44)}...` : site.url;
  ctx.fillText(displayUrl, pad + 68, pad + 280);

  // Linked Emails & Notes
  let infoY = pad + 344;
  const emails = getLinkedEmailsList(site);
  if (emails.length > 0) {
    ctx.fillStyle = '#64748B';
    ctx.font = '700 16px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText('LINKED ACCOUNTS', pad + 48, infoY);
    infoY += 32;
    ctx.fillStyle = '#1E293B';
    ctx.font = '500 20px "JetBrains Mono", monospace';
    emails.slice(0, 3).forEach((em) => {
      const txt = `${em.label}: ${em.value}`;
      ctx.fillText(txt.length > 48 ? `${txt.slice(0, 46)}...` : txt, pad + 48, infoY);
      infoY += 32;
    });
    infoY += 16;
  }

  const noteSnippet = (site.description || site.projectNotes || '').trim();
  if (noteSnippet && infoY < pad + ch - 80) {
    ctx.fillStyle = '#64748B';
    ctx.font = '700 16px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText('NOTES', pad + 48, infoY);
    infoY += 30;
    ctx.fillStyle = '#334155';
    ctx.font = '400 20px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(
      noteSnippet.length > 62 ? `${noteSnippet.slice(0, 60)}...` : noteSnippet,
      pad + 48,
      infoY
    );
  }

  // Footer inside card
  ctx.fillStyle = '#94A3B8';
  ctx.font = '500 18px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(
    `Updated ${formatTimestamp(site.updatedAt)}  ·  Your Digital World. One Secure Place.`,
    pad + 48,
    pad + ch - 38
  );

  // Huge, razor-sharp QR Code panel on right side
  const qrBoxSize = 440;
  const qrX = pad + cw - qrBoxSize - 48;
  const qrY = pad + 110;

  ctx.fillStyle = '#F8FAFC';
  ctx.beginPath();
  ctx.roundRect(qrX - 18, qrY - 18, qrBoxSize + 36, qrBoxSize + 86, 24);
  ctx.fill();
  ctx.strokeStyle = '#DBEAFE';
  ctx.lineWidth = 2;
  ctx.stroke();

  const qrUrl = await makeSharpQrDataUrl(site.qrCodeValue || site.url, 640);
  const qrImg = await new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to load QR image'));
    img.src = qrUrl;
  });

  ctx.drawImage(qrImg, qrX, qrY, qrBoxSize, qrBoxSize);

  ctx.fillStyle = '#2563EB';
  ctx.font = '700 20px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('SCAN TO OPEN WEBSITE', qrX + qrBoxSize / 2, qrY + qrBoxSize + 44);

  const pngUrl = canvas.toDataURL('image/png');
  const link = document.createElement('a');
  link.href = pngUrl;
  link.download = `RSW_IDCard_${safeFileSlug(site.name)}.png`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

/**
 * Generates a printable multi-page QR Code Grid PDF containing ALL saved websites' QR codes together.
 */
export async function exportAllQrCodesSheetPdf(
  websites: WebsiteRecord[],
  sortBy: PdfSortMode = 'alphabetical',
  onProgress?: (completed: number, total: number) => void
): Promise<void> {
  if (websites.length === 0) throw new Error('No websites available.');
  const ordered = sortWebsites(websites, sortBy);

  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  const cols = 2;
  const rows = 3;
  const perPage = cols * rows;
  const marginX = 14;
  const cellW = 87;
  const cellH = 82;
  const gapX = 8;
  const gapY = 6;
  const topY = 22;

  for (let i = 0; i < ordered.length; i++) {
    const site = ordered[i];
    const slot = i % perPage;
    if (i > 0 && slot === 0) {
      pdf.addPage();
    }
    if (slot === 0) {
      pdf.setFillColor(255, 255, 255);
      pdf.rect(0, 0, 210, 297, 'F');
      pdf.setFillColor(37, 99, 235);
      pdf.rect(0, 0, 210, 3.5, 'F');
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(10);
      pdf.setTextColor(15, 23, 42);
      pdf.text('RIKZEN SAFE WORLD — ALL WEBSITE QR CODES SHEET', marginX, 14);
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(8.5);
      pdf.setTextColor(100, 116, 139);
      pdf.text(`${ordered.length} QR Codes`, 210 - marginX, 14, { align: 'right' });
    }

    const col = slot % cols;
    const row = Math.floor(slot / cols);
    const x = marginX + col * (cellW + gapX);
    const y = topY + row * (cellH + gapY);

    pdf.setFillColor(248, 250, 252);
    pdf.roundedRect(x, y, cellW, cellH, 4, 4, 'F');
    pdf.setDrawColor(203, 213, 225);
    pdf.roundedRect(x, y, cellW, cellH, 4, 4, 'S');

    const qrUrl = await makeSharpQrDataUrl(site.qrCodeValue || site.url, 420);
    const qrDim = 50;
    pdf.addImage(qrUrl, 'PNG', x + (cellW - qrDim) / 2, y + 6, qrDim, qrDim);

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(10);
    pdf.setTextColor(15, 23, 42);
    const label = site.name.length > 28 ? `${site.name.slice(0, 26)}...` : site.name;
    pdf.text(label, x + cellW / 2, y + 63, { align: 'center' });

    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(7.5);
    pdf.setTextColor(37, 99, 235);
    const shortUrl = site.url.length > 40 ? `${site.url.slice(0, 38)}...` : site.url;
    pdf.text(shortUrl, x + cellW / 2, y + 69, { align: 'center' });

    pdf.setTextColor(100, 116, 139);
    pdf.text(site.category || 'General', x + cellW / 2, y + 75, { align: 'center' });

    onProgress?.(i + 1, ordered.length);
    if ((i + 1) % 10 === 0) {
      await new Promise((r) => window.setTimeout(r, 0));
    }
  }

  const totalPages = pdf.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    pdf.setPage(p);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(8.5);
    pdf.setTextColor(37, 99, 235);
    pdf.text(`Page ${p} of ${totalPages}`, 210 - marginX, 290, { align: 'right' });
  }

  pdf.save(`RIKZEN_All_QR_Codes_Sheet_${todayStamp()}.pdf`);
}

/**
 * Builds a ZIP archive containing individual 720x720 high-res PNG QR images for every website.
 */
export async function exportQrCodesZip(
  websites: WebsiteRecord[],
  onProgress?: (completed: number, total: number) => void
): Promise<void> {
  if (websites.length === 0) throw new Error('No websites available.');
  const ordered = sortWebsites(websites, 'alphabetical');
  const zip = new JSZip();
  const folder = zip.folder('RIKZEN_Website_QR_Codes');
  if (!folder) throw new Error('Unable to initialize ZIP archive.');

  const manifestLines: string[] = [
    'RIKZEN SAFE WORLD — WEBSITE QR ARCHIVE',
    `Generated: ${new Date().toISOString()}`,
    `Total Websites: ${ordered.length}`,
    '------------------------------------------------------------',
  ];

  for (let i = 0; i < ordered.length; i++) {
    const site = ordered[i];
    const dataUrl = await makeSharpQrDataUrl(site.qrCodeValue || site.url, 720);
    const base64 = dataUrl.split(',')[1];
    const filename = `${String(i + 1).padStart(2, '0')}_${safeFileSlug(site.name)}.png`;
    folder.file(filename, base64, { base64: true });
    manifestLines.push(`${String(i + 1).padStart(2, '0')}. ${site.name} (${site.category}) — ${site.url}`);

    onProgress?.(i + 1, ordered.length);
    if ((i + 1) % 8 === 0) {
      await new Promise((r) => window.setTimeout(r, 0));
    }
  }

  folder.file('INDEX.txt', manifestLines.join('\n'));
  const blob = await zip.generateAsync({ type: 'blob' });
  triggerBlobDownload(blob, `RIKZEN_QR_Codes_ZIP_${todayStamp()}.zip`);
}

/**
 * Exports all website records as clean structured JSON.
 */
export function exportWebsitesJson(websites: WebsiteRecord[]): void {
  const payload = {
    exportedAt: new Date().toISOString(),
    source: 'RIKZEN SAFE WORLD',
    totalWebsites: websites.length,
    websites: websites.map((w) => ({
      id: w.id,
      name: w.name,
      url: w.url,
      category: w.category,
      status: w.status,
      description: w.description || '',
      adminPanelUrl: w.adminPanelUrl || '',
      googleAiStudioEmail: w.googleAiStudioEmail || '',
      chatgptEmail: w.chatgptEmail || '',
      netlifyEmail: w.netlifyEmail || '',
      firebaseEmail: w.firebaseEmail || '',
      githubEmail: w.githubEmail || '',
      chatgptPrompt: w.chatgptPrompt || '',
      projectNotes: w.projectNotes || '',
      qrCodeValue: w.qrCodeValue || w.url,
      createdAt: w.createdAt?.toDate?.()?.toISOString?.() || '',
      updatedAt: w.updatedAt?.toDate?.()?.toISOString?.() || '',
    })),
  };

  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  triggerBlobDownload(blob, `RIKZEN_Websites_Backup_${todayStamp()}.json`);
}

/**
 * Escapes CSV fields per RFC-4180 and neutralizes spreadsheet formula injection.
 */
function csvEscape(raw: string | undefined | null): string {
  let val = (raw || '').replace(/\r?\n/g, ' ').trim();
  if (/^[=+\-@\t\r]/.test(val)) {
    val = `'${val}`;
  }
  if (/[",]/.test(val)) {
    return `"${val.replace(/"/g, '""')}"`;
  }
  return val;
}

/**
 * Exports all website records as RFC-4180 CSV.
 */
export function exportWebsitesCsv(websites: WebsiteRecord[]): void {
  const headers = [
    'Website Name',
    'Website URL',
    'Category',
    'Status',
    'Admin Panel URL',
    'Google AI Studio Email',
    'ChatGPT Email',
    'Netlify Email',
    'Firebase Email',
    'GitHub Email',
    'Description',
    'Project Notes',
    'Created Date',
    'Last Updated',
  ];

  const rows = sortWebsites(websites, 'alphabetical').map((w) => [
    csvEscape(w.name),
    csvEscape(w.url),
    csvEscape(w.category),
    csvEscape(w.status),
    csvEscape(w.adminPanelUrl),
    csvEscape(w.googleAiStudioEmail),
    csvEscape(w.chatgptEmail),
    csvEscape(w.netlifyEmail),
    csvEscape(w.firebaseEmail),
    csvEscape(w.githubEmail),
    csvEscape(w.description),
    csvEscape(w.projectNotes),
    csvEscape(formatTimestamp(w.createdAt)),
    csvEscape(formatTimestamp(w.updatedAt)),
  ]);

  const csvContent = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  triggerBlobDownload(blob, `RIKZEN_Websites_Export_${todayStamp()}.csv`);
}
