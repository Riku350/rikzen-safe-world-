import React, { useMemo, useState } from 'react';
import { Copy, Mail, Globe, Shield, PlusCircle, Search, Check } from 'lucide-react';
import { motion } from 'motion/react';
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
          <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            Account Manager
          </h2>
          <p className="text-sm text-slate-500 mt-1">
            Unified map of every Google Gmail and developer account linked across your websites and Secure Vault.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setActiveSection('vault')}
          className="min-h-[44px] px-4 py-2.5 rounded-xl rsw-gradient-btn text-white text-xs font-semibold inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
        >
          <PlusCircle className="w-4 h-4" />
          Add Account in Vault
        </button>
      </div>

      {/* Service Summary Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        {CORE_SERVICES.map((svc, idx) => {
          const count = accountRows.filter((r) => r.services.includes(svc)).length;
          const active = serviceFilter === svc;
          return (
            <motion.button
              key={svc}
              type="button"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.2, delay: idx * 0.03 }}
              onClick={() => setServiceFilter(active ? 'All' : svc)}
              className={`rounded-2xl p-4 text-left transition-all border ${
                active
                  ? 'rsw-gradient-btn text-white border-transparent shadow-md'
                  : 'bg-white border-slate-200/90 hover:border-blue-300 shadow-xs'
              }`}
            >
              <p className={`text-xs font-semibold ${active ? 'text-white/90' : 'text-slate-500'}`}>
                {svc}
              </p>
              <p
                className={`font-display text-2xl font-bold tabular-nums mt-1 ${
                  active ? 'text-white' : 'text-slate-900'
                }`}
              >
                {count}
              </p>
              <p className={`text-[11px] mt-0.5 ${active ? 'text-white/80' : 'text-slate-400'}`}>
                unique account{count === 1 ? '' : 's'}
              </p>
            </motion.button>
          );
        })}
      </div>

      {/* Search Bar */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search by Gmail address, service, or website name..."
            className="w-full min-h-[44px] pl-11 pr-4 py-2 rounded-2xl bg-white border border-slate-200/90 shadow-xs text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/15"
          />
        </div>
        {serviceFilter !== 'All' && (
          <button
            type="button"
            onClick={() => setServiceFilter('All')}
            className="min-h-[44px] px-4 rounded-2xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold whitespace-nowrap transition-colors"
          >
            Clear Filter ({serviceFilter})
          </button>
        )}
      </div>

      {/* Accounts List */}
      <div className="rounded-3xl bg-white border border-slate-200/90 shadow-sm overflow-hidden divide-y divide-slate-100">
        {filtered.length === 0 ? (
          <div className="p-12 text-center text-sm text-slate-500">
            No matching developer accounts found.
          </div>
        ) : (
          filtered.map((row) => (
            <div
              key={row.email}
              className="p-5 sm:p-6 flex flex-col md:flex-row md:items-center justify-between gap-4 hover:bg-slate-50/80 transition-colors"
            >
              <div className="space-y-1.5 min-w-0">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
                    <Mail className="w-4 h-4" />
                  </div>
                  <p className="font-mono text-sm font-bold text-slate-900 truncate">{row.email}</p>
                </div>

                <p className="text-xs text-slate-600">
                  Services: <span className="font-semibold text-slate-800">{row.services.join(' · ')}</span>
                </p>

                <div className="flex flex-wrap items-center gap-4 text-xs text-slate-500">
                  {row.websites.length > 0 && (
                    <span className="inline-flex items-center gap-1.5">
                      <Globe className="w-3.5 h-3.5 text-blue-600" />
                      Websites: {row.websites.join(', ')}
                    </span>
                  )}
                  {row.vaultTitles.length > 0 && (
                    <span className="inline-flex items-center gap-1.5">
                      <Shield className="w-3.5 h-3.5 text-emerald-600" />
                      Vault: {row.vaultTitles.join(', ')}
                    </span>
                  )}
                </div>
              </div>

              <button
                type="button"
                onClick={() => void copyEmail(row.email)}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
              >
                {copiedEmail === row.email ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-600" /> Copied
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
