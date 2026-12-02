import React, { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  Globe,
  FolderKanban,
  Shield,
  QrCode,
  PlusCircle,
  CreditCard,
  Sparkles,
  FileDown,
  FileSpreadsheet,
  FileJson,
  Archive,
  ExternalLink,
  Copy,
  ArrowRight,
  Clock,
  Image as ImageIcon,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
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
import { QrCodeImage } from './QrCodeImage';

export function DashboardView() {
  const {
    profile,
    websites,
    vaultRecords,
    prompts,
    qrRecords,
    activityLogs,
    setActiveSection,
    setEditingWebsite,
    setPrefillWebsiteUrl,
    pushToast,
  } = useApp();

  const [pdfSortBy, setPdfSortBy] = useState<PdfSortMode>('alphabetical');
  const [exportStatus, setExportStatus] = useState<string | null>(null);
  const [exportProgress, setExportProgress] = useState<{ done: number; total: number } | null>(null);

  const stats = useMemo(() => {
    const activeProjects = websites.filter((w) => w.status === 'active').length;
    const savedAccounts = vaultRecords.length;
    const nonWebsiteQrCount = qrRecords.filter((q) => q.qrType !== 'website').length;
    const totalQrCodes = websites.length + nonWebsiteQrCount;

    return {
      totalWebsites: websites.length,
      activeProjects,
      savedAccounts,
      totalQrCodes,
      encryptedSecretsCount: vaultRecords.filter((v) => v.hasEncryptedSecret).length,
    };
  }, [websites, vaultRecords, qrRecords]);

  const featuredWebsites = useMemo(() => {
    return [...websites]
      .sort((a, b) => (b.updatedAt?.toMillis?.() || 0) - (a.updatedAt?.toMillis?.() || 0))
      .slice(0, 4);
  }, [websites]);

  const handleDownloadAllPdf = async () => {
    if (websites.length === 0) {
      pushToast('info', 'No Websites Yet', 'Add at least one website to generate your PDF directory.');
      return;
    }
    setExportStatus('Building All Websites PDF...');
    setExportProgress({ done: 0, total: websites.length });
    try {
      await exportWebsitesDirectoryPdf(websites, {
        sortBy: pdfSortBy,
        title: 'Complete Websites & QR Directory',
        memberName: profile?.displayName,
        rswId: profile?.rswId,
        onProgress: (done, total) => setExportProgress({ done, total }),
      });
      pushToast(
        'success',
        'All Websites PDF Downloaded',
        `Exported ${websites.length} website${websites.length === 1 ? '' : 's'} with scannable QR codes.`
      );
    } catch (err) {
      pushToast('error', 'PDF Export Failed', err instanceof Error ? err.message : 'Please try again.');
    } finally {
      setExportStatus(null);
      setExportProgress(null);
    }
  };

  const handleDownloadQrSheet = async () => {
    if (websites.length === 0) {
      pushToast('info', 'No Websites Yet', 'Add websites before exporting QR sheets.');
      return;
    }
    setExportStatus('Generating All QR Codes Sheet...');
    setExportProgress({ done: 0, total: websites.length });
    try {
      await exportAllQrCodesSheetPdf(websites, pdfSortBy, (done, total) =>
        setExportProgress({ done, total })
      );
      pushToast('success', 'All QR Codes PDF Ready', `Generated grid sheet for ${websites.length} QR codes.`);
    } catch (err) {
      pushToast('error', 'Export Failed', err instanceof Error ? err.message : 'Try again.');
    } finally {
      setExportStatus(null);
      setExportProgress(null);
    }
  };

  const handleDownloadZip = async () => {
    if (websites.length === 0) {
      pushToast('info', 'No Websites Yet', 'Add websites first to build a QR ZIP archive.');
      return;
    }
    setExportStatus('Packaging QR PNGs into ZIP...');
    setExportProgress({ done: 0, total: websites.length });
    try {
      await exportQrCodesZip(websites, (done, total) => setExportProgress({ done, total }));
      pushToast('success', 'QR ZIP Downloaded', `Packaged ${websites.length} high-res QR PNG images.`);
    } catch (err) {
      pushToast('error', 'ZIP Export Failed', err instanceof Error ? err.message : 'Try again.');
    } finally {
      setExportStatus(null);
      setExportProgress(null);
    }
  };

  const copyLink = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      pushToast('success', 'Link Copied', url);
    } catch {
      pushToast('error', 'Copy Failed');
    }
  };

  const kpiCards = [
    {
      label: 'Total Websites',
      value: stats.totalWebsites,
      sub: 'Saved with sharp QR codes',
      icon: Globe,
      iconClass: 'bg-blue-50 text-blue-600',
      section: 'websites' as const,
    },
    {
      label: 'Active Projects',
      value: stats.activeProjects,
      sub: 'Live production links',
      icon: FolderKanban,
      iconClass: 'bg-sky-50 text-sky-600',
      section: 'websites' as const,
    },
    {
      label: 'Saved Accounts',
      value: stats.savedAccounts,
      sub: `${stats.encryptedSecretsCount} AES-256 encrypted`,
      icon: Shield,
      iconClass: 'bg-indigo-50 text-indigo-600',
      section: 'vault' as const,
    },
    {
      label: 'Total QR Codes',
      value: stats.totalQrCodes,
      sub: 'Websites & Digital ID',
      icon: QrCode,
      iconClass: 'bg-emerald-50 text-emerald-600',
      section: 'qr-center' as const,
    },
  ];

  return (
    <div className="space-y-8">
      {/* Executive White Hero Banner + Prominent DOWNLOAD ALL WEBSITES PDF CTA */}
      <motion.section
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
        className="rounded-3xl bg-white border border-slate-200/90 shadow-lg shadow-slate-900/[0.04] p-6 sm:p-8"
      >
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-2 min-w-0">
            <p className="text-xs font-mono font-semibold text-blue-600">
              {profile?.rswId || 'RIKZEN MEMBER'} · Live Firebase Workspace
            </p>
            <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
              Welcome back, {profile?.displayName?.split(' ')[0] || 'Member'}
            </h2>
            <p className="text-sm text-slate-500 max-w-2xl">
              Manage all saved websites, inspect oversized print-sharp Website ID Cards, scan QR codes instantly, and download your entire directory in one multi-page PDF.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              disabled={Boolean(exportStatus)}
              onClick={() => void handleDownloadAllPdf()}
              className="min-h-[48px] px-6 py-3 rounded-2xl rsw-gradient-btn text-white text-sm font-bold tracking-wide inline-flex items-center justify-center gap-2.5 transition-transform active:scale-[0.98] disabled:opacity-60 whitespace-nowrap"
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
              className="min-h-[48px] px-4 py-3 rounded-2xl bg-slate-100 hover:bg-slate-200/80 text-slate-800 text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
            >
              <PlusCircle className="w-4 h-4 text-blue-600" />
              Add Website
            </button>

            <button
              type="button"
              onClick={() => setActiveSection('qr-center')}
              className="min-h-[48px] px-4 py-3 rounded-2xl bg-blue-50 hover:bg-blue-100 text-blue-700 text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
            >
              <QrCode className="w-4 h-4" />
              QR Scanner
            </button>
          </div>
        </div>

        {/* Live Export Progress Indicator */}
        {exportStatus && (
          <div className="mt-5 p-4 rounded-2xl bg-blue-50/80 border border-blue-200/80 space-y-2">
            <div className="flex items-center justify-between text-xs font-semibold text-blue-700">
              <span>{exportStatus}</span>
              {exportProgress && (
                <span className="font-mono tabular-nums">
                  {exportProgress.done} / {exportProgress.total}
                </span>
              )}
            </div>
            <div className="w-full h-2 rounded-full bg-blue-200/70 overflow-hidden">
              <div
                className="h-full bg-blue-600 transition-all duration-150"
                style={{
                  width: exportProgress
                    ? `${Math.max(8, Math.round((exportProgress.done / Math.max(1, exportProgress.total)) * 100))}%`
                    : '50%',
                }}
              />
            </div>
          </div>
        )}

        {/* Secondary Bulk Export Controls Strip */}
        <div className="mt-6 pt-5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <span className="font-medium text-slate-700">PDF Order:</span>
            <div className="inline-flex p-0.5 rounded-xl bg-slate-100">
              <button
                type="button"
                onClick={() => setPdfSortBy('alphabetical')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                  pdfSortBy === 'alphabetical'
                    ? 'bg-white text-blue-600 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Alphabetical (A–Z)
              </button>
              <button
                type="button"
                onClick={() => setPdfSortBy('category')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                  pdfSortBy === 'category'
                    ? 'bg-white text-blue-600 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                By Category
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={Boolean(exportStatus) || websites.length === 0}
              onClick={() => void handleDownloadQrSheet()}
              className="min-h-[36px] px-3.5 py-1.5 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              <QrCode className="w-3.5 h-3.5 text-blue-600" />
              All QR Codes PDF
            </button>
            <button
              type="button"
              disabled={Boolean(exportStatus) || websites.length === 0}
              onClick={() => void handleDownloadZip()}
              className="min-h-[36px] px-3.5 py-1.5 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              <Archive className="w-3.5 h-3.5 text-blue-600" />
              QR Images (ZIP)
            </button>
            <button
              type="button"
              disabled={websites.length === 0}
              onClick={() => {
                exportWebsitesJson(websites);
                pushToast('success', 'JSON Exported', `Saved ${websites.length} website records.`);
              }}
              className="min-h-[36px] px-3.5 py-1.5 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              <FileJson className="w-3.5 h-3.5 text-blue-600" />
              JSON
            </button>
            <button
              type="button"
              disabled={websites.length === 0}
              onClick={() => {
                exportWebsitesCsv(websites);
                pushToast('success', 'CSV Exported', `Saved ${websites.length} rows.`);
              }}
              className="min-h-[36px] px-3.5 py-1.5 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-blue-600" />
              CSV
            </button>
          </div>
        </div>
      </motion.section>

      {/* Live KPI Grid */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {kpiCards.map((kpi, idx) => {
          const Icon = kpi.icon;
          return (
            <motion.button
              key={kpi.label}
              type="button"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.3, delay: idx * 0.05 }}
              whileHover={{ y: -2 }}
              onClick={() => setActiveSection(kpi.section)}
              className="text-left rounded-2xl bg-white border border-slate-200/90 shadow-sm hover:shadow-md hover:border-blue-300 p-5 transition-all"
            >
              <div className="flex items-center justify-between mb-3">
                <span className="text-xs font-semibold text-slate-500">{kpi.label}</span>
                <div className={`w-9 h-9 rounded-xl flex items-center justify-center ${kpi.iconClass}`}>
                  <Icon className="w-4 h-4" />
                </div>
              </div>
              <p className="font-display text-3xl font-bold text-slate-900 tabular-nums">
                {kpi.value}
              </p>
              <p className="text-xs text-slate-500 mt-1">{kpi.sub}</p>
            </motion.button>
          );
        })}
      </section>

      {/* Large Featured Website ID Cards */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="font-display font-bold text-lg text-slate-900">
              Recent Website ID Cards
            </h3>
            <p className="text-xs text-slate-500">
              Oversized, easy-to-scan cards with sharp QR codes and instant PDF/PNG download.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setActiveSection('websites')}
            className="text-xs font-semibold text-blue-600 hover:text-blue-700 inline-flex items-center gap-1"
          >
            View all {websites.length} websites <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {featuredWebsites.length === 0 ? (
          <div className="rounded-3xl bg-white border border-dashed border-slate-300 p-12 text-center">
            <Globe className="w-10 h-10 text-blue-600 mx-auto mb-3 opacity-80" />
            <h4 className="font-display text-lg font-bold text-slate-900">
              No saved websites yet
            </h4>
            <p className="text-sm text-slate-500 mt-1 max-w-md mx-auto">
              Add your first website to generate a large scannable Website ID Card and include it in your master PDF directory.
            </p>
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
          </div>
        ) : (
          <div className="grid xl:grid-cols-2 gap-6">
            {featuredWebsites.map((site, idx) => (
              <motion.article
                key={site.id}
                initial={{ opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.32, delay: idx * 0.06 }}
                whileHover={{ y: -3 }}
                className="rounded-3xl bg-white border border-slate-200/90 shadow-md shadow-slate-900/[0.04] hover:shadow-xl hover:shadow-blue-900/[0.06] hover:border-blue-300 overflow-hidden transition-all"
              >
                <div className="h-1.5 bg-gradient-to-r from-blue-600 via-blue-500 to-sky-400" />
                <div className="p-6 flex flex-col sm:flex-row gap-6 items-start sm:items-center justify-between">
                  <div className="space-y-3 min-w-0 flex-1">
                    <div className="flex items-center gap-3.5">
                      <div className="w-12 h-12 rounded-2xl bg-blue-50 text-blue-700 border border-blue-100 flex items-center justify-center overflow-hidden shrink-0 font-display font-bold text-lg">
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
                        <h4 className="font-display text-xl font-bold text-slate-900 truncate">
                          {site.name}
                        </h4>
                        <p className="text-xs text-slate-500">
                          {site.category} · <span className="capitalize font-medium text-blue-600">{site.status}</span> · Updated {formatTimestamp(site.updatedAt)}
                        </p>
                      </div>
                    </div>

                    <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/70">
                      <p className="text-[11px] font-semibold text-slate-400 mb-0.5">Website URL</p>
                      <p className="font-mono text-xs text-blue-600 break-all line-clamp-2">
                        {site.url}
                      </p>
                    </div>

                    {site.description && (
                      <p className="text-xs text-slate-600 line-clamp-2 leading-relaxed">
                        {site.description}
                      </p>
                    )}

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <a
                        href={site.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="min-h-[36px] px-3.5 py-1.5 rounded-xl rsw-gradient-btn text-white text-xs font-semibold inline-flex items-center gap-1.5"
                      >
                        <ExternalLink className="w-3.5 h-3.5" /> Open
                      </a>
                      <button
                        type="button"
                        onClick={() => void copyLink(site.url)}
                        className="min-h-[36px] px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200/80 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5"
                      >
                        <Copy className="w-3.5 h-3.5" /> Copy
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void exportSingleWebsitePdf(site, profile?.displayName, profile?.rswId).then(() =>
                            pushToast('success', 'Card PDF Downloaded', site.name)
                          )
                        }
                        className="min-h-[36px] px-3 py-1.5 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-semibold inline-flex items-center gap-1.5"
                      >
                        <FileDown className="w-3.5 h-3.5" /> PDF
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void exportSingleWebsiteCardPng(site).then(() =>
                            pushToast('success', 'Card Image Downloaded', site.name)
                          )
                        }
                        className="min-h-[36px] px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200/80 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5"
                      >
                        <ImageIcon className="w-3.5 h-3.5" /> PNG
                      </button>
                    </div>
                  </div>

                  {/* Large Sharp QR Code on Right */}
                  <div className="shrink-0 self-center sm:self-auto flex flex-col items-center gap-1.5 p-3 rounded-2xl bg-slate-50 border border-slate-200/80">
                    <QrCodeImage
                      value={site.qrCodeValue || site.url}
                      size={156}
                      alt={`QR Code for ${site.name}`}
                      className="shadow-sm"
                    />
                    <span className="text-[10px] font-mono font-semibold text-blue-600">
                      SCAN TO OPEN
                    </span>
                  </div>
                </div>
              </motion.article>
            ))}
          </div>
        )}
      </section>

      {/* Bottom Two-Column: Quick Modules + Activity */}
      <div className="grid lg:grid-cols-12 gap-6">
        <section className="lg:col-span-7 rounded-2xl bg-white border border-slate-200/90 shadow-sm p-6 space-y-4">
          <h3 className="font-display font-bold text-base text-slate-900">Workspace Modules</h3>
          <div className="grid sm:grid-cols-3 gap-3">
            {[
              {
                label: 'My Digital ID',
                desc: 'Large 3D member card',
                icon: CreditCard,
                section: 'digital-id' as const,
              },
              {
                label: 'Secure Vault',
                desc: `${vaultRecords.length} encrypted records`,
                icon: Shield,
                section: 'vault' as const,
              },
              {
                label: 'AI Prompts',
                desc: `${prompts.length} saved prompts`,
                icon: Sparkles,
                section: 'prompts' as const,
              },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.label}
                  type="button"
                  onClick={() => setActiveSection(item.section)}
                  className="p-4 rounded-2xl bg-slate-50 hover:bg-blue-50/70 border border-slate-200/70 hover:border-blue-200 text-left transition-all"
                >
                  <Icon className="w-5 h-5 text-blue-600 mb-2.5" />
                  <p className="font-semibold text-sm text-slate-900">{item.label}</p>
                  <p className="text-xs text-slate-500 mt-0.5">{item.desc}</p>
                </button>
              );
            })}
          </div>
        </section>

        <section className="lg:col-span-5 rounded-2xl bg-white border border-slate-200/90 shadow-sm p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-display font-bold text-base text-slate-900">Recent Activity</h3>
            <Clock className="w-4 h-4 text-slate-400" />
          </div>
          {activityLogs.length === 0 ? (
            <p className="text-xs text-slate-500">Activity events will appear here.</p>
          ) : (
            <div className="space-y-3">
              {activityLogs.slice(0, 4).map((log) => (
                <div key={log.id} className="text-xs">
                  <p className="font-medium text-slate-800 leading-snug">{log.description}</p>
                  <p className="text-slate-400 mt-0.5">
                    {log.deviceLabel || 'Web'} · {formatTimestamp(log.createdAt, true)}
                  </p>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
