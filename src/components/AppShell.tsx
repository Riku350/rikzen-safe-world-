import React, { useState } from 'react';
import {
  LayoutDashboard,
  Globe,
  PlusCircle,
  QrCode,
  CreditCard,
  Shield,
  Sparkles,
  Users,
  FileDown,
  UserCircle,
  LogOut,
  Menu,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { NavSection } from '../types';

const EMBLEM_SRC = '/src/assets/images/rsw_brand_emblem_1796187184152.jpg';

export interface NavItemDef {
  id: NavSection;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string }>;
}

export const NAV_ITEMS: NavItemDef[] = [
  { id: 'dashboard', label: 'Dashboard', shortLabel: 'Home', icon: LayoutDashboard },
  { id: 'websites', label: 'My Websites', shortLabel: 'Websites', icon: Globe },
  { id: 'add-website', label: 'Add Website', shortLabel: 'Add Site', icon: PlusCircle },
  { id: 'qr-center', label: 'QR Scanner & Codes', shortLabel: 'Scan QR', icon: QrCode },
  { id: 'digital-id', label: 'My Digital ID', shortLabel: 'Digital ID', icon: CreditCard },
  { id: 'vault', label: 'Secure Vault', shortLabel: 'Vault', icon: Shield },
  { id: 'prompts', label: 'AI Prompts', shortLabel: 'Prompts', icon: Sparkles },
  { id: 'accounts', label: 'Account Manager', shortLabel: 'Accounts', icon: Users },
  { id: 'security', label: 'Exports & History', shortLabel: 'Exports', icon: FileDown },
  { id: 'profile', label: 'My Profile', shortLabel: 'Profile', icon: UserCircle },
];

const MOBILE_PRIMARY_TABS: NavSection[] = ['dashboard', 'websites', 'qr-center', 'digital-id'];

export function AppShell({ children }: { children: React.ReactNode }) {
  const {
    profile,
    activeSection,
    setActiveSection,
    setEditingWebsite,
    setPrefillWebsiteUrl,
    logout,
  } = useApp();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const navigate = (section: NavSection) => {
    if (section !== 'add-website') {
      setEditingWebsite(null);
      setPrefillWebsiteUrl(null);
    }
    setActiveSection(section);
    setMobileMenuOpen(false);
  };

  const activeTitle =
    NAV_ITEMS.find((item) => item.id === activeSection)?.label || 'Dashboard';

  return (
    <div className="min-h-screen flex bg-slate-50/75 text-slate-900">
      {/* Desktop Persistent White Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 z-30 bg-white border-r border-slate-200/80">
        {/* Brand Header */}
        <div className="px-5 py-5 flex items-center gap-3 border-b border-slate-100">
          <img
            src={EMBLEM_SRC}
            alt="RIKZEN SAFE WORLD"
            referrerPolicy="no-referrer"
            className="w-9 h-9 rounded-xl object-cover shadow-sm ring-1 ring-slate-200 shrink-0"
          />
          <div className="min-w-0">
            <p className="font-display font-bold text-sm tracking-tight text-slate-900 truncate">
              RIKZEN SAFE WORLD
            </p>
            <p className="font-mono text-[11px] text-blue-600 font-medium truncate">
              {profile?.rswId || 'RSW-MEMBER'}
            </p>
          </div>
        </div>

        {/* Navigation Sections */}
        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigate(item.id)}
                className={`w-full min-h-[42px] px-3.5 py-2.5 rounded-xl flex items-center gap-3 text-sm font-medium transition-all whitespace-nowrap ${
                  active
                    ? 'rsw-gradient-btn text-white'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-white' : 'text-slate-500'}`} />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Clean Sign Out Footer */}
        <div className="p-3 border-t border-slate-100">
          <button
            type="button"
            onClick={() => void logout()}
            className="w-full min-h-[42px] px-3.5 py-2.5 rounded-xl flex items-center gap-3 text-sm font-medium text-slate-500 hover:bg-rose-50 hover:text-rose-600 transition-colors"
          >
            <LogOut className="w-4 h-4 shrink-0" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Main Content Shell */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        {/* Compact White Sticky Top Bar */}
        <header className="sticky top-0 z-20 h-14 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4 bg-white/90 backdrop-blur-md border-b border-slate-200/80">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src={EMBLEM_SRC}
              alt="RIKZEN SAFE WORLD"
              referrerPolicy="no-referrer"
              className="lg:hidden w-8 h-8 rounded-lg object-cover shrink-0 ring-1 ring-slate-200"
            />
            <h1 className="font-display font-semibold text-base sm:text-lg text-slate-900 truncate">
              {activeTitle}
            </h1>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => navigate('qr-center')}
              className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
            >
              <QrCode className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Scan QR</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setEditingWebsite(null);
                setPrefillWebsiteUrl(null);
                setActiveSection('add-website');
              }}
              className="min-h-[38px] px-3.5 py-1.5 rounded-xl rsw-gradient-btn text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-transform active:scale-[0.98] whitespace-nowrap shrink-0"
            >
              <PlusCircle className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Add Website</span>
            </button>

            <button
              type="button"
              onClick={() => navigate('profile')}
              aria-label="Open My Profile"
              className="w-9 h-9 rounded-xl overflow-hidden ring-2 ring-blue-100 shrink-0 bg-blue-50 flex items-center justify-center text-xs font-bold text-blue-700"
            >
              {profile?.photoURL ? (
                <img
                  src={profile.photoURL}
                  alt={profile.displayName}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              ) : (
                <span>{(profile?.displayName || 'R').charAt(0).toUpperCase()}</span>
              )}
            </button>
          </div>
        </header>

        {/* Scrollable Workspace Viewport */}
        <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 pb-24 lg:pb-12">
          {children}
        </main>
      </div>

      {/* Mobile Fixed Bottom Navigation Bar */}
      <nav
        aria-label="Mobile Navigation"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-30 bg-white/95 backdrop-blur-md border-t border-slate-200 pb-safe"
      >
        <div className="grid grid-cols-5 h-15 items-center px-1">
          {MOBILE_PRIMARY_TABS.map((id) => {
            const item = NAV_ITEMS.find((n) => n.id === id)!;
            const Icon = item.icon;
            const active = activeSection === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => navigate(id)}
                className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 transition-colors ${
                  active ? 'text-blue-600' : 'text-slate-500'
                }`}
              >
                <Icon className="w-5 h-5" />
                <span className="text-[10px] font-semibold leading-none">{item.shortLabel}</span>
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 transition-colors ${
              mobileMenuOpen || !MOBILE_PRIMARY_TABS.includes(activeSection)
                ? 'text-blue-600'
                : 'text-slate-500'
            }`}
          >
            <Menu className="w-5 h-5" />
            <span className="text-[10px] font-semibold leading-none">Menu</span>
          </button>
        </div>
      </nav>

      {/* Mobile Slide-Up Navigation Drawer */}
      {mobileMenuOpen && (
        <div
          className="lg:hidden fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-sm flex items-end"
          onClick={() => setMobileMenuOpen(false)}
        >
          <div
            className="w-full rounded-t-3xl bg-white border-t border-slate-200 p-5 pb-safe max-h-[82vh] overflow-y-auto shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-10 h-1 bg-slate-300 rounded-full mx-auto mb-4" />
            <div className="flex items-center justify-between mb-4">
              <div>
                <p className="font-display font-bold text-base text-slate-900">RIKZEN SAFE WORLD</p>
                <p className="font-mono text-xs text-blue-600">{profile?.rswId}</p>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close navigation menu"
                className="min-h-[44px] min-w-[44px] rounded-xl flex items-center justify-center hover:bg-slate-100 text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeSection === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigate(item.id)}
                    className={`min-h-[48px] px-3.5 py-3 rounded-2xl flex items-center gap-2.5 text-sm font-medium text-left transition-colors ${
                      active
                        ? 'rsw-gradient-btn text-white'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200/70'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                void logout();
              }}
              className="mt-4 w-full min-h-[48px] rounded-2xl bg-rose-50 text-rose-600 font-semibold text-sm flex items-center justify-center gap-2"
            >
              <LogOut className="w-4 h-4" />
              Sign Out
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
