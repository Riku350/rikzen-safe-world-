import React, { useMemo, useState } from 'react';
import { Copy, Mail, Globe, Shield, PlusCircle, Search, Check } from 'lucide-react';
import { useApp } from '../context/AppContext';

interface AccountSummaryRow {
  email: string;
  services: string[];
  websites: string[];
  vaultTitles: string[];
}

const CORE_SERVICES = ['Google AI Studio', 'ChatGPT', 'Netlify', 'Firebase', 'GitHub'] as const;

export function AccountManagerView() {
  const { profile, websites, vaultRecords, setActiveSection, pushToast } = useApp();
  const [searchTerm, setSearchTerm] = useState('');
  const [serviceFilter, setServiceFilter] = useState<string>('All');
  const [copiedEmail, setCopiedEmail] = useState<string | null>(null);

  const accountRows = useMemo<AccountSummaryRow[]>(() => {
    const map = new Map<
      string,
      { email: string; services: Set<string>; websites: Set<string>; vaultTitles: Set<string> }
    >();

    const register = (rawEmail: string | undefined, service: string, source: 'site' | 'vault', name: string) => {
      const email = (rawEmail || '').trim().toLowerCase();
      if (!email) return;
      if (!map.has(email)) {
        map.set(email, { email, services: new Set(), websites: new Set(), vaultTitles: new Set() });
      }
      const entry = map.get(email)!;
      entry.services.add(service);
      if (source === 'site') entry.websites.add(name);
      else entry.vaultTitles.add(name);
    };

    if (profile?.email) {
      register(profile.email, 'RIKZEN SAFE WORLD Primary', 'vault', 'Primary Member Account');
    }

    for (const site of websites) {
      register(site.googleAiStudioEmail, 'Google AI Studio', 'site', site.name);
      register(site.chatgptEmail, 'ChatGPT', 'site', site.name);
      register(site.netlifyEmail, 'Netlify', 'site', site.name);
      register(site.firebaseEmail, 'Firebase', 'site', site.name);
      register(site.githubEmail, 'GitHub', 'site', site.name);
    }

    for (const rec of vaultRecords) {
      register(rec.accountEmail, rec.category, 'vault', rec.title);
    }

    return Array.from(map.values())
      .map((entry) => ({
        email: entry.email,
        services: Array.from(entry.services),
        websites: Array.from(entry.websites),
        vaultTitles: Array.from(entry.vaultTitles),
      }))
      .sort((a, b) => b.services.length - a.services.length);
  }, [profile?.email, websites, vaultRecords]);

  const filtered = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return accountRows.filter((row) => {
      if (serviceFilter !== 'All' && !row.services.includes(serviceFilter)) return false;
      if (!q) return true;
      return (
        row.email.includes(q) ||
        row.services.some((s) => s.toLowerCase().includes(q)) ||
        row.websites.some((w) => w.toLowerCase().includes(q)) ||
        row.vaultTitles.some((v) => v.toLowerCase().includes(q))
      );
    });
  }, [accountRows, searchTerm, serviceFilter]);

  const copyEmail = async (email: string) => {
    try {
      await navigator.clipboard.writeText(email);
      setCopiedEmail(email);
      pushToast('success', 'Email Copied', email);
      window.setTimeout(() => setCopiedEmail((p) => (p === email ? null : p)), 1800);
    } catch {
      pushToast('error', 'Copy Failed');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold tracking-tight">Account Manager</h2>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Unified map of every Google Gmail and developer account linked across your websites and Secure Vault.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setActiveSection('vault')}
          className="min-h-[42px] px-4 py-2 rounded-xl rsw-gradient-btn text-white text-xs font-semibold inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
        >
          <PlusCircle className="w-4 h-4" />
          Add Account in Vault
        </button>
      </div>

      {/* Service Summary Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        {CORE_SERVICES.map((svc) => {
          const count = accountRows.filter((r) => r.services.includes(svc)).length;
          const active = serviceFilter === svc;
          return (
            <button
              key={svc}
              type="button"
              onClick={() => setServiceFilter(active ? 'All' : svc)}
              className={`rounded-2xl p-4 text-left transition-all border ${
                active
                  ? 'rsw-gradient-btn text-white border-transparent'
                  : 'rsw-surface hover:border-[#7C3AED]/50'
              }`}
            >
              <p className={`text-xs font-medium ${active ? 'text-white/85' : 'text-slate-500 dark:text-slate-400'}`}>
                {svc}
              </p>
              <p className="font-display text-2xl font-bold tabular-nums mt-1">{count}</p>
              <p className={`text-[11px] mt-0.5 ${active ? 'text-white/80' : 'text-slate-500 dark:text-slate-400'}`}>
                unique account{count === 1 ? '' : 's'}
              </p>
            </button>
          );
        })}
      </div>

      {/* Search Bar */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search by Gmail address, service, or website name..."
            className="w-full min-h-[42px] pl-10 pr-4 py-2 rounded-xl rsw-surface text-sm focus:outline-none focus:border-[#7C3AED]"
          />
        </div>
        {serviceFilter !== 'All' && (
          <button
            type="button"
            onClick={() => setServiceFilter('All')}
            className="min-h-[42px] px-4 rounded-xl bg-slate-100 dark:bg-white/8 text-xs font-semibold whitespace-nowrap"
          >
            Clear Filter ({serviceFilter})
          </button>
        )}
      </div>

      {/* Accounts List */}
      <div className="rounded-2xl rsw-surface overflow-hidden divide-y divide-slate-200/70 dark:divide-white/8">
        {filtered.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500 dark:text-slate-400">
            No matching developer accounts found.
          </div>
        ) : (
          filtered.map((row) => (
            <div
              key={row.email}
              className="p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 hover:bg-slate-50/70 dark:hover:bg-white/[0.02] transition-colors"
            >
              <div className="space-y-1.5 min-w-0">
                <div className="flex items-center gap-2.5">
                  <Mail className="w-4 h-4 text-[#06B6D4] shrink-0" />
                  <p className="font-mono text-sm font-semibold truncate">{row.email}</p>
                </div>

                <p className="text-xs text-slate-600 dark:text-slate-300">
                  Services: <span className="font-medium">{row.services.join(' · ')}</span>
                </p>

                <div className="flex flex-wrap items-center gap-4 text-xs text-slate-500 dark:text-slate-400">
                  {row.websites.length > 0 && (
                    <span className="inline-flex items-center gap-1.5">
                      <Globe className="w-3.5 h-3.5 text-[#7C3AED]" />
                      Websites: {row.websites.join(', ')}
                    </span>
                  )}
                  {row.vaultTitles.length > 0 && (
                    <span className="inline-flex items-center gap-1.5">
                      <Shield className="w-3.5 h-3.5 text-[#EC4899]" />
                      Vault: {row.vaultTitles.join(', ')}
                    </span>
                  )}
                </div>
              </div>

              <button
                type="button"
                onClick={() => void copyEmail(row.email)}
                className="min-h-[38px] px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-white/8 hover:bg-slate-200/70 dark:hover:bg-white/14 text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
              >
                {copiedEmail === row.email ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-[#06B6D4]" /> Copied
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" /> Copy Email
                  </>
                )}
              </button>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
