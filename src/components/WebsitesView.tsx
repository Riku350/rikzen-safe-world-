import React, { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  Search,
  PlusCircle,
  ExternalLink,
  Copy,
  Edit3,
  Trash2,
  Eye,
  QrCode,
  X,
  Check,
  AlertTriangle,
  FileDown,
  Image as ImageIcon,
  Archive,
  FileJson,
  FileSpreadsheet,
  CheckSquare,
  Square,
  ArrowUpDown,
  Mail,
} from 'lucide-react';
import { deleteDoc, doc } from 'firebase/firestore';
import { useApp } from '../context/AppContext';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { formatTimestamp } from '../lib/validation';
import {
  exportAllQrCodesSheetPdf,
  exportQrCodesZip,
  exportSingleWebsiteCardPng,
  exportSingleWebsitePdf,
  exportWebsitesCsv,
  exportWebsitesDirectoryPdf,
  exportWebsitesJson,
  type PdfSortMode,
} from '../lib/exporters';
import { WEBSITE_CATEGORIES, type WebsiteRecord, type WebsiteStatus } from '../types';
import { QrCodeImage, QrDownloadButton } from './QrCodeImage';

type SortOption = 'az' | 'za' | 'category' | 'updated' | 'created';

export function WebsitesView() {
  const {
    firebaseUser,
    profile,
    websites,
    setActiveSection,
    setEditingWebsite,
    setPrefillWebsiteUrl,
    pushToast,
  } = useApp();

  const [searchTerm, setSearchTerm] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('All');
  const [statusFilter, setStatusFilter] = useState<'all' | WebsiteStatus>('all');
  const [sortBy, setSortBy] = useState<SortOption>('az');

  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [selectedSite, setSelectedSite] = useState<WebsiteRecord | null>(null);
  const [confirmDeleteSite, setConfirmDeleteSite] = useState<WebsiteRecord | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [exportStatus, setExportStatus] = useState<string | null>(null);
  const [exportProgress, setExportProgress] = useState<{ done: number; total: number } | null>(null);
  const [cardExportingId, setCardExportingId] = useState<string | null>(null);

  const filteredWebsites = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    const list = websites.filter((site) => {
      if (categoryFilter !== 'All' && site.category !== categoryFilter) return false;
      if (statusFilter !== 'all' && site.status !== statusFilter) return false;
      if (!q) return true;
      return (
        site.name.toLowerCase().includes(q) ||
        site.url.toLowerCase().includes(q) ||
        (site.description || '').toLowerCase().includes(q) ||
        (site.projectNotes || '').toLowerCase().includes(q) ||
        site.category.toLowerCase().includes(q) ||
        (site.googleAiStudioEmail || '').toLowerCase().includes(q) ||
        (site.chatgptEmail || '').toLowerCase().includes(q) ||
        (site.firebaseEmail || '').toLowerCase().includes(q) ||
        (site.githubEmail || '').toLowerCase().includes(q) ||
        (site.netlifyEmail || '').toLowerCase().includes(q)
      );
    });

    return list.sort((a, b) => {
      switch (sortBy) {
        case 'az':
          return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
        case 'za':
          return b.name.localeCompare(a.name, undefined, { sensitivity: 'base' });
        case 'category': {
          const c = (a.category || '').localeCompare(b.category || '', undefined, { sensitivity: 'base' });
          return c !== 0 ? c : a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
        }
        case 'created':
          return (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0);
        case 'updated':
        default:
          return (b.updatedAt?.toMillis?.() || 0) - (a.updatedAt?.toMillis?.() || 0);
      }
    });
  }, [websites, searchTerm, categoryFilter, statusFilter, sortBy]);

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAllFiltered = () => {
    if (
      filteredWebsites.length > 0 &&
      filteredWebsites.every((s) => selectedIds.has(s.id))
    ) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(filteredWebsites.map((s) => s.id)));
    }
  };

  const pdfOrderMode: PdfSortMode = sortBy === 'category' ? 'category' : 'alphabetical';

  const handleDownloadAllPdf = async () => {
    if (websites.length === 0) {
      pushToast('info', 'No Websites Saved', 'Add websites before exporting a PDF.');
      return;
    }
    setExportStatus(`Generating PDF for all ${websites.length} websites...`);
    setExportProgress({ done: 0, total: websites.length });
    try {
      await exportWebsitesDirectoryPdf(websites, {
        sortBy: pdfOrderMode,
        title: 'Complete Websites & QR Directory',
        memberName: profile?.displayName,
        rswId: profile?.rswId,
        onProgress: (done, total) => setExportProgress({ done, total }),
      });
      pushToast('success', 'ALL WEBSITES PDF Downloaded', `${websites.length} websites exported with QR codes.`);
    } catch (err) {
      pushToast('error', 'PDF Export Failed', err instanceof Error ? err.message : 'Please try again.');
    } finally {
      setExportStatus(null);
      setExportProgress(null);
    }
  };

  const handleDownloadSelectedPdf = async () => {
    const chosen = websites.filter((w) => selectedIds.has(w.id));
    if (chosen.length === 0) {
      pushToast('info', 'No Websites Selected', 'Check one or more Website ID cards first.');
      return;
    }
    setExportStatus(`Generating PDF for ${chosen.length} selected websites...`);
    setExportProgress({ done: 0, total: chosen.length });
    try {
      await exportWebsitesDirectoryPdf(chosen, {
        sortBy: pdfOrderMode,
        title: 'Selected Websites & QR Directory',
        memberName: profile?.displayName,
        rswId: profile?.rswId,
        onProgress: (done, total) => setExportProgress({ done, total }),
      });
      pushToast('success', 'Selected Websites PDF Downloaded', `${chosen.length} websites exported.`);
    } catch (err) {
      pushToast('error', 'Export Failed', err instanceof Error ? err.message : 'Try again.');
    } finally {
      setExportStatus(null);
      setExportProgress(null);
    }
  };

  const handleDownloadAllQrPdf = async () => {
    if (websites.length === 0) return;
    setExportStatus('Building All QR Codes PDF sheet...');
    setExportProgress({ done: 0, total: websites.length });
    try {
      await exportAllQrCodesSheetPdf(websites, pdfOrderMode, (done, total) =>
        setExportProgress({ done, total })
      );
      pushToast('success', 'All QR Codes PDF Ready', `Generated printable QR sheet.`);
    } catch (err) {
      pushToast('error', 'Export Failed', err instanceof Error ? err.message : 'Try again.');
    } finally {
      setExportStatus(null);
      setExportProgress(null);
    }
  };

  const handleDownloadZip = async () => {
    if (websites.length === 0) return;
    setExportStatus('Creating ZIP with individual QR PNGs...');
    setExportProgress({ done: 0, total: websites.length });
    try {
      await exportQrCodesZip(websites, (done, total) => setExportProgress({ done, total }));
      pushToast('success', 'QR ZIP Downloaded', `${websites.length} QR PNG files archived.`);
    } catch (err) {
      pushToast('error', 'ZIP Export Failed', err instanceof Error ? err.message : 'Try again.');
    } finally {
      setExportStatus(null);
      setExportProgress(null);
    }
  };

  const handleCardPdf = async (site: WebsiteRecord) => {
    setCardExportingId(`pdf-${site.id}`);
    try {
      await exportSingleWebsitePdf(site, profile?.displayName, profile?.rswId);
      pushToast('success', 'Website ID Card PDF Saved', site.name);
    } catch {
      pushToast('error', 'PDF Failed', 'Could not generate card PDF.');
    } finally {
      setCardExportingId(null);
    }
  };

  const handleCardPng = async (site: WebsiteRecord) => {
    setCardExportingId(`png-${site.id}`);
    try {
      await exportSingleWebsiteCardPng(site);
      pushToast('success', 'Website ID Card Image Saved', site.name);
    } catch {
      pushToast('error', 'Image Export Failed', 'Could not generate PNG card.');
    } finally {
      setCardExportingId(null);
    }
  };

  const copyText = async (text: string, id: string, label = 'URL') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      pushToast('success', `${label} Copied`, text.slice(0, 60));
      window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
    } catch {
      pushToast('error', 'Copy Failed', 'Clipboard permission denied.');
    }
  };

  const handleDelete = async () => {
    if (!firebaseUser || !confirmDeleteSite) return;
    setDeleting(true);
    const path = `users/${firebaseUser.uid}/websites/${confirmDeleteSite.id}`;
    try {
      await deleteDoc(doc(db, path));
      pushToast('success', 'Website Deleted', `${confirmDeleteSite.name} has been removed.`);
      if (selectedSite?.id === confirmDeleteSite.id) setSelectedSite(null);
      setSelectedIds((prev) => {
        const next = new Set(prev);
        next.delete(confirmDeleteSite.id);
        return next;
      });
      setConfirmDeleteSite(null);
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, path);
    } finally {
      setDeleting(false);
    }
  };

  const allFilteredSelected =
    filteredWebsites.length > 0 && filteredWebsites.every((s) => selectedIds.has(s.id));

  return (
    <div className="space-y-6">
      {/* Header Row with Primary DOWNLOAD ALL WEBSITES PDF & Add Website */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            My Websites & ID Cards
          </h2>
          <p className="text-sm text-slate-500 mt-0.5">
            {websites.length} saved website{websites.length === 1 ? '' : 's'} with oversized scannable QR ID cards and bulk PDF/ZIP export.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            disabled={Boolean(exportStatus) || websites.length === 0}
            onClick={() => void handleDownloadAllPdf()}
            className="min-h-[46px] px-5 py-2.5 rounded-2xl rsw-gradient-btn text-white text-xs sm:text-sm font-bold tracking-wide inline-flex items-center justify-center gap-2 whitespace-nowrap disabled:opacity-50"
          >
            <FileDown className="w-4 h-4" />
            DOWNLOAD ALL WEBSITES PDF
          </button>

          <button
            type="button"
            onClick={() => {
              setEditingWebsite(null);
              setPrefillWebsiteUrl(null);
              setActiveSection('add-website');
            }}
            className="min-h-[46px] px-4 py-2.5 rounded-2xl bg-white hover:bg-slate-50 border border-slate-200 text-slate-800 text-sm font-semibold inline-flex items-center justify-center gap-2 whitespace-nowrap shadow-sm"
          >
            <PlusCircle className="w-4 h-4 text-blue-600" />
            Add Website
          </button>
        </div>
      </div>

      {/* Live Bulk Export Progress Bar */}
      {exportStatus && (
        <div className="rounded-2xl bg-blue-50 border border-blue-200 p-4 space-y-2">
          <div className="flex items-center justify-between text-xs font-semibold text-blue-700">
            <span>{exportStatus}</span>
            {exportProgress && (
              <span className="font-mono tabular-nums">
                {exportProgress.done} / {exportProgress.total}
              </span>
            )}
          </div>
          <div className="w-full h-2 rounded-full bg-blue-200 overflow-hidden">
            <div
              className="h-full bg-blue-600 transition-all duration-150"
              style={{
                width: exportProgress
                  ? `${Math.max(8, Math.round((exportProgress.done / Math.max(1, exportProgress.total)) * 100))}%`
                  : '45%',
              }}
            />
          </div>
        </div>
      )}

      {/* Search, Category Filter, Status Filter & Alphabetical Sort */}
      <div className="rounded-2xl bg-white border border-slate-200/90 shadow-sm p-4 space-y-3.5">
        <div className="flex flex-col lg:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search websites, URLs, emails, categories, or notes..."
              className="w-full min-h-[42px] pl-10 pr-4 py-2 rounded-xl bg-slate-50 border border-slate-200 focus:border-blue-500 focus:bg-white focus:outline-none text-sm text-slate-900"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              aria-label="Filter by category"
              className="min-h-[42px] px-3.5 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-semibold text-slate-700 focus:outline-none focus:border-blue-500"
            >
              <option value="All">All Categories</option>
              {WEBSITE_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>

            <div className="inline-flex items-center gap-1.5 min-h-[42px] px-3 rounded-xl bg-slate-50 border border-slate-200">
              <ArrowUpDown className="w-3.5 h-3.5 text-blue-600 shrink-0" />
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortOption)}
                aria-label="Sort websites"
                className="bg-transparent text-xs font-semibold text-slate-700 focus:outline-none"
              >
                <option value="az">Alphabetical (A–Z)</option>
                <option value="za">Alphabetical (Z–A)</option>
                <option value="category">Group by Category</option>
                <option value="updated">Recently Updated</option>
                <option value="created">Recently Added</option>
              </select>
            </div>

            <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100">
              {(['all', 'active', 'maintenance', 'archived'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold capitalize transition-colors whitespace-nowrap ${
                    statusFilter === st
                      ? 'bg-white text-blue-600 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Selection & Multi-Format Export Action Row */}
        {websites.length > 0 && (
          <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={toggleSelectAllFiltered}
                className="min-h-[36px] px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200/70 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5"
              >
                {allFilteredSelected ? (
                  <CheckSquare className="w-3.5 h-3.5 text-blue-600" />
                ) : (
                  <Square className="w-3.5 h-3.5 text-slate-500" />
                )}
                {allFilteredSelected ? 'Deselect All' : 'Select All'}
              </button>

              {selectedIds.size > 0 && (
                <button
                  type="button"
                  disabled={Boolean(exportStatus)}
                  onClick={() => void handleDownloadSelectedPdf()}
                  className="min-h-[36px] px-3.5 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-sm"
                >
                  <FileDown className="w-3.5 h-3.5" />
                  Download Selected PDF ({selectedIds.size})
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={Boolean(exportStatus)}
                onClick={() => void handleDownloadAllQrPdf()}
                className="min-h-[36px] px-3 py-1.5 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <QrCode className="w-3.5 h-3.5" />
                All QR Codes PDF
              </button>
              <button
                type="button"
                disabled={Boolean(exportStatus)}
                onClick={() => void handleDownloadZip()}
                className="min-h-[36px] px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200/70 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <Archive className="w-3.5 h-3.5 text-blue-600" />
                ZIP QR Images
              </button>
              <button
                type="button"
                onClick={() => {
                  exportWebsitesJson(websites);
                  pushToast('success', 'JSON Exported', `${websites.length} records saved.`);
                }}
                className="min-h-[36px] px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200/70 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <FileJson className="w-3.5 h-3.5 text-blue-600" />
                JSON
              </button>
              <button
                type="button"
                onClick={() => {
                  exportWebsitesCsv(websites);
                  pushToast('success', 'CSV Exported', `${websites.length} records saved.`);
                }}
                className="min-h-[36px] px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200/70 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-blue-600" />
                CSV
              </button>
            </div>
          </div>
        )}
      </div>

      {/* LARGE PREMIUM WEBSITE ID CARDS GRID */}
      {filteredWebsites.length === 0 ? (
        <div className="rounded-3xl bg-white border border-slate-200 p-12 text-center shadow-sm">
          <QrCode className="w-11 h-11 text-blue-600 mx-auto mb-3 opacity-80" />
          <h3 className="font-display text-lg font-bold text-slate-900">
            {websites.length === 0 ? 'Your website directory is empty' : 'No matching websites'}
          </h3>
          <p className="text-sm text-slate-500 mt-1 max-w-md mx-auto">
            {websites.length === 0
              ? 'Save your websites, login emails, notes, and auto-generated oversized QR ID cards.'
              : 'Try adjusting your search, category filter, or status.'}
          </p>
          {websites.length === 0 && (
            <button
              type="button"
              onClick={() => {
                setEditingWebsite(null);
                setPrefillWebsiteUrl(null);
                setActiveSection('add-website');
              }}
              className="mt-5 px-5 py-2.5 rounded-xl rsw-gradient-btn text-white text-sm font-semibold"
            >
              Add First Website
            </button>
          )}
        </div>
      ) : (
        <div className="grid xl:grid-cols-2 gap-6">
          {filteredWebsites.map((site, idx) => {
            const isSelected = selectedIds.has(site.id);
            const linkedEmails = [
              { label: 'AI Studio', value: site.googleAiStudioEmail },
              { label: 'ChatGPT', value: site.chatgptEmail },
              { label: 'Firebase', value: site.firebaseEmail },
              { label: 'GitHub', value: site.githubEmail },
              { label: 'Netlify', value: site.netlifyEmail },
            ].filter((x) => Boolean(x.value));

            return (
              <motion.article
                key={site.id}
                initial={{ opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.28, delay: Math.min(idx * 0.04, 0.25) }}
                whileHover={{ y: -3 }}
                className={`rounded-3xl bg-white border transition-all overflow-hidden flex flex-col justify-between ${
                  isSelected
                    ? 'border-blue-500 ring-2 ring-blue-500/20 shadow-xl shadow-blue-900/[0.06]'
                    : 'border-slate-200/90 shadow-md shadow-slate-900/[0.04] hover:shadow-xl hover:shadow-blue-900/[0.06] hover:border-blue-300'
                }`}
              >
                {/* Blue top accent bar */}
                <div className="h-1.5 bg-gradient-to-r from-blue-600 via-blue-500 to-sky-400" />

                <div className="p-6 flex flex-col gap-5 flex-1">
                  {/* Card Top Bar: Checkbox + Logo + Name + Category/Status */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3.5 min-w-0">
                      <button
                        type="button"
                        onClick={() => toggleSelect(site.id)}
                        aria-label={`Select ${site.name} for bulk PDF export`}
                        className="p-1 rounded-lg hover:bg-slate-100 shrink-0"
                      >
                        {isSelected ? (
                          <CheckSquare className="w-5 h-5 text-blue-600" />
                        ) : (
                          <Square className="w-5 h-5 text-slate-300 hover:text-slate-500" />
                        )}
                      </button>

                      <div className="w-14 h-14 rounded-2xl bg-blue-50 border border-blue-100 text-blue-700 flex items-center justify-center overflow-hidden shrink-0 font-display font-bold text-xl shadow-sm">
                        {site.logoUrl ? (
                          <img
                            src={site.logoUrl}
                            alt={site.name}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          site.name.charAt(0).toUpperCase()
                        )}
                      </div>

                      <div className="min-w-0">
                        <h3 className="font-display text-xl sm:text-2xl font-bold text-slate-900 truncate">
                          {site.name}
                        </h3>
                        <p className="text-xs text-slate-500 mt-0.5">
                          {site.category} ·{' '}
                          <span className="capitalize font-semibold text-blue-600">{site.status}</span>{' '}
                          · Updated {formatTimestamp(site.updatedAt)}
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Card Main Split: Details Left + BIG Sharp QR Code Right */}
                  <div className="flex flex-col sm:flex-row gap-5 items-stretch justify-between flex-1">
                    <div className="flex-1 min-w-0 space-y-3">
                      <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/80">
                        <p className="text-[11px] font-semibold text-slate-400 mb-1">Website URL</p>
                        <a
                          href={site.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="font-mono text-xs sm:text-[13px] font-medium text-blue-600 hover:underline break-all line-clamp-2"
                        >
                          {site.url}
                        </a>
                      </div>

                      {linkedEmails.length > 0 && (
                        <div className="space-y-1.5">
                          <p className="text-[11px] font-semibold text-slate-400 flex items-center gap-1">
                            <Mail className="w-3 h-3 text-blue-500" /> Saved Platform Emails
                          </p>
                          <div className="space-y-1">
                            {linkedEmails.slice(0, 3).map((em) => (
                              <p key={em.label} className="text-xs text-slate-700 font-mono truncate">
                                <span className="text-slate-400 font-sans font-medium">{em.label}:</span>{' '}
                                {em.value}
                              </p>
                            ))}
                            {linkedEmails.length > 3 && (
                              <p className="text-[11px] text-blue-600 font-medium">
                                +{linkedEmails.length - 3} more account email(s)
                              </p>
                            )}
                          </div>
                        </div>
                      )}

                      {(site.description || site.projectNotes) && (
                        <p className="text-xs text-slate-600 line-clamp-3 leading-relaxed">
                          {site.description || site.projectNotes}
                        </p>
                      )}
                    </div>

                    {/* OVERSIZED ULTRA-SHARP QR CODE PANEL */}
                    <div className="shrink-0 flex flex-col items-center justify-center p-3.5 rounded-2xl bg-slate-50 border border-blue-100 self-center sm:self-stretch">
                      <QrCodeImage
                        value={site.qrCodeValue || site.url}
                        size={176}
                        alt={`QR Code for ${site.name}`}
                        className="shadow-sm"
                      />
                      <span className="mt-2 text-[10px] font-mono font-bold tracking-wider text-blue-600">
                        SCAN QR TO OPEN
                      </span>
                    </div>
                  </div>
                </div>

                {/* Full Interactive Footer Bar */}
                <div className="px-6 py-3.5 bg-slate-50/90 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <a
                      href={site.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-[38px] px-3.5 py-1.5 rounded-xl rsw-gradient-btn text-white text-xs font-semibold inline-flex items-center gap-1.5"
                    >
                      <ExternalLink className="w-3.5 h-3.5" /> Open
                    </a>
                    <button
                      type="button"
                      onClick={() => void copyText(site.url, site.id, 'Website URL')}
                      className="min-h-[38px] px-3 py-1.5 rounded-xl bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5"
                    >
                      {copiedId === site.id ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-600" /> Copied
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" /> Copy
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      disabled={cardExportingId === `pdf-${site.id}`}
                      onClick={() => void handleCardPdf(site)}
                      className="min-h-[38px] px-3 py-1.5 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
                    >
                      <FileDown className="w-3.5 h-3.5" />
                      {cardExportingId === `pdf-${site.id}` ? 'PDF...' : 'Card PDF'}
                    </button>
                    <button
                      type="button"
                      disabled={cardExportingId === `png-${site.id}`}
                      onClick={() => void handleCardPng(site)}
                      className="min-h-[38px] px-3 py-1.5 rounded-xl bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
                    >
                      <ImageIcon className="w-3.5 h-3.5 text-blue-600" />
                      {cardExportingId === `png-${site.id}` ? 'PNG...' : 'Card PNG'}
                    </button>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setSelectedSite(site)}
                      title="View complete details"
                      className="min-h-[38px] min-w-[38px] rounded-xl bg-white hover:bg-slate-100 border border-slate-200 inline-flex items-center justify-center text-slate-600"
                    >
                      <Eye className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingWebsite(site);
                        setActiveSection('add-website');
                      }}
                      title="Edit website"
                      className="min-h-[38px] min-w-[38px] rounded-xl bg-white hover:bg-slate-100 border border-slate-200 inline-flex items-center justify-center text-slate-600"
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteSite(site)}
                      title="Delete website"
                      className="min-h-[38px] min-w-[38px] rounded-xl bg-rose-50 hover:bg-rose-100 inline-flex items-center justify-center text-rose-600"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </motion.article>
            );
          })}
        </div>
      )}

      {/* Full Website & Project Details Modal */}
      {selectedSite && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
          onClick={() => setSelectedSite(null)}
        >
          <div
            className="max-w-3xl w-full rounded-3xl bg-white border border-slate-200 p-6 sm:p-8 shadow-2xl my-8 max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4 pb-5 border-b border-slate-100">
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="w-12 h-12 rounded-2xl bg-blue-50 text-blue-700 border border-blue-100 flex items-center justify-center overflow-hidden shrink-0 font-display font-bold text-lg">
                  {selectedSite.logoUrl ? (
                    <img
                      src={selectedSite.logoUrl}
                      alt={selectedSite.name}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    selectedSite.name.charAt(0).toUpperCase()
                  )}
                </div>
                <div className="min-w-0">
                  <h3 className="font-display text-2xl font-bold text-slate-900 truncate">
                    {selectedSite.name}
                  </h3>
                  <p className="text-xs text-slate-500">
                    {selectedSite.category} · <span className="capitalize">{selectedSite.status}</span> · Created{' '}
                    {formatTimestamp(selectedSite.createdAt)} · Updated {formatTimestamp(selectedSite.updatedAt)}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedSite(null)}
                aria-label="Close modal"
                className="p-2 rounded-xl hover:bg-slate-100 text-slate-500"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid md:grid-cols-12 gap-6 pt-6">
              <div className="md:col-span-7 space-y-5">
                {selectedSite.description && (
                  <div>
                    <p className="text-xs font-semibold text-slate-400 mb-1">Description</p>
                    <p className="text-sm text-slate-700 leading-relaxed">{selectedSite.description}</p>
                  </div>
                )}

                <div className="space-y-2.5 text-sm">
                  <div className="flex items-center justify-between gap-3 py-2 border-b border-slate-100">
                    <span className="text-xs text-slate-500 shrink-0">Website URL</span>
                    <div className="flex items-center gap-2 min-w-0">
                      <a
                        href={selectedSite.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-mono text-xs text-blue-600 truncate hover:underline"
                      >
                        {selectedSite.url}
                      </a>
                      <button
                        type="button"
                        onClick={() => void copyText(selectedSite.url, 'modal-url', 'Website URL')}
                        className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500"
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {selectedSite.adminPanelUrl && (
                    <div className="flex items-center justify-between gap-3 py-2 border-b border-slate-100">
                      <span className="text-xs text-slate-500 shrink-0">Admin Panel URL</span>
                      <a
                        href={selectedSite.adminPanelUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-mono text-xs text-blue-600 truncate hover:underline"
                      >
                        {selectedSite.adminPanelUrl}
                      </a>
                    </div>
                  )}
                </div>

                <div>
                  <p className="text-xs font-semibold text-slate-400 mb-2">
                    Linked Development & Login Emails
                  </p>
                  <div className="grid sm:grid-cols-2 gap-2.5 text-xs">
                    {[
                      { label: 'Google AI Studio', val: selectedSite.googleAiStudioEmail },
                      { label: 'ChatGPT', val: selectedSite.chatgptEmail },
                      { label: 'Netlify', val: selectedSite.netlifyEmail },
                      { label: 'Firebase', val: selectedSite.firebaseEmail },
                      { label: 'GitHub', val: selectedSite.githubEmail },
                    ].map((item) => (
                      <div
                        key={item.label}
                        className="p-3 rounded-xl bg-slate-50 border border-slate-200/70 flex flex-col gap-0.5"
                      >
                        <span className="text-[11px] text-slate-400">{item.label}</span>
                        <span className="font-mono text-slate-800 truncate">
                          {item.val || 'Not assigned'}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                {selectedSite.chatgptPrompt && (
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <p className="text-xs font-semibold text-slate-400">Development Prompt</p>
                      <button
                        type="button"
                        onClick={() =>
                          void copyText(selectedSite.chatgptPrompt || '', 'modal-prompt', 'Prompt')
                        }
                        className="text-xs text-blue-600 font-semibold inline-flex items-center gap-1 hover:underline"
                      >
                        <Copy className="w-3 h-3" /> Copy Prompt
                      </button>
                    </div>
                    <pre className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs whitespace-pre-wrap font-mono text-slate-800 max-h-44 overflow-y-auto">
                      {selectedSite.chatgptPrompt}
                    </pre>
                  </div>
                )}

                {selectedSite.projectNotes && (
                  <div>
                    <p className="text-xs font-semibold text-slate-400 mb-1.5">Project Notes</p>
                    <p className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/70 text-xs text-slate-700 whitespace-pre-wrap leading-relaxed">
                      {selectedSite.projectNotes}
                    </p>
                  </div>
                )}
              </div>

              {/* Right Oversized QR Column */}
              <div className="md:col-span-5 flex flex-col items-center justify-start gap-4 p-5 rounded-2xl bg-slate-50 border border-slate-200">
                <p className="text-xs font-bold text-slate-800 text-center">
                  High-Resolution Website QR
                </p>
                <QrCodeImage
                  value={selectedSite.qrCodeValue || selectedSite.url}
                  size={210}
                  alt={`QR Code for ${selectedSite.name}`}
                  className="shadow-md"
                />
                <div className="w-full space-y-2">
                  <button
                    type="button"
                    onClick={() => void handleCardPdf(selectedSite)}
                    className="w-full min-h-[40px] rounded-xl rsw-gradient-btn text-white text-xs font-semibold inline-flex items-center justify-center gap-2"
                  >
                    <FileDown className="w-3.5 h-3.5" /> Download Website ID PDF
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleCardPng(selectedSite)}
                    className="w-full min-h-[40px] rounded-xl bg-white hover:bg-slate-100 border border-slate-200 text-slate-800 text-xs font-semibold inline-flex items-center justify-center gap-2"
                  >
                    <ImageIcon className="w-3.5 h-3.5 text-blue-600" /> Download ID Card PNG
                  </button>
                  <QrDownloadButton
                    value={selectedSite.qrCodeValue || selectedSite.url}
                    filename={`RSW_QR_${selectedSite.name}`}
                    label="Download QR Only (PNG)"
                    className="w-full min-h-[40px] bg-blue-50 hover:bg-blue-100 text-blue-700"
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {confirmDeleteSite && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => !deleting && setConfirmDeleteSite(null)}
        >
          <div
            className="max-w-md w-full rounded-3xl bg-white border border-slate-200 p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-3 mb-3">
              <div className="w-10 h-10 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <h3 className="font-display text-lg font-bold text-slate-900">Delete Website?</h3>
            </div>
            <p className="text-sm text-slate-600 leading-relaxed">
              Permanently delete <span className="font-semibold text-slate-900">{confirmDeleteSite.name}</span> and its linked project details? This cannot be undone.
            </p>
            <div className="mt-6 flex items-center justify-end gap-3">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setConfirmDeleteSite(null)}
                className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-sm font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => void handleDelete()}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold disabled:opacity-50"
              >
                {deleting ? 'Deleting...' : 'Delete Permanently'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
