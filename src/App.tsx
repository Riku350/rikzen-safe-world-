import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { AppProvider, useApp } from './context/AppContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthScreen } from './components/AuthScreen';
import { AppShell } from './components/AppShell';
import { DashboardView } from './components/DashboardView';
import { WebsitesView } from './components/WebsitesView';
import { AddWebsiteView } from './components/AddWebsiteView';
import { QrCenterView } from './components/QrCenterView';
import { DigitalIdView } from './components/DigitalIdView';
import { SecureVaultView } from './components/SecureVaultView';
import { PromptsView } from './components/PromptsView';
import { AccountManagerView } from './components/AccountManagerView';
import { SecuritySettingsView } from './components/SecuritySettingsView';
import { ProfileView } from './components/ProfileView';
import { ToastContainer } from './components/ToastContainer';
import { QrLockScreen } from './components/QrLockScreen';

const EMBLEM_SRC = '/src/assets/images/rsw_brand_emblem_1796187184152.jpg';

const LAST_ACTIVE_KEY = 'rsw_last_active_timestamp_v1';

function WorkspaceRouter() {
  const {
    firebaseUser,
    authLoading,
    provisioning,
    securitySettings,
    activeSection,
    setActiveSection,
    pendingVerifyToken,
  } = useApp();

  const [isLocked, setIsLocked] = useState(false);

  // Check inactivity app lock on mount, visibility change, and pagehide
  useEffect(() => {
    if (!firebaseUser || !securitySettings || !securitySettings.appLockEnabled) {
      setIsLocked(false);
      return;
    }

    const checkLock = () => {
      const lastActiveStr = localStorage.getItem(LAST_ACTIVE_KEY);
      const now = Date.now();
      if (!lastActiveStr) {
        localStorage.setItem(LAST_ACTIVE_KEY, String(now));
        return;
      }

      const lastActive = Number(lastActiveStr) || now;
      const durationSetting = securitySettings.lockDuration ?? 10;
      let thresholdMs = 10 * 60 * 1000; // default 10 min

      if (durationSetting === 'immediately') {
        thresholdMs = 0;
      } else if (typeof durationSetting === 'number') {
        thresholdMs = durationSetting * 60 * 1000;
      }

      if (now - lastActive > thresholdMs) {
        setIsLocked(true);
      }
    };

    checkLock();

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        checkLock();
      } else {
        localStorage.setItem(LAST_ACTIVE_KEY, String(Date.now()));
      }
    };

    const handlePageHide = () => {
      localStorage.setItem(LAST_ACTIVE_KEY, String(Date.now()));
    };

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('pagehide', handlePageHide);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('pagehide', handlePageHide);
    };
  }, [firebaseUser, securitySettings]);

  // Continuously update last active timestamp while app is open & unlocked
  useEffect(() => {
    if (!firebaseUser || isLocked) return;
    const interval = window.setInterval(() => {
      localStorage.setItem(LAST_ACTIVE_KEY, String(Date.now()));
    }, 15_000);
    return () => window.clearInterval(interval);
  }, [firebaseUser, isLocked]);

  // If a signed-in user opens a ?verify= link, jump straight to QR Scanner
  useEffect(() => {
    if (firebaseUser && !provisioning && pendingVerifyToken) {
      setActiveSection('qr-center');
    }
  }, [firebaseUser, provisioning, pendingVerifyToken, setActiveSection]);

  if (authLoading || provisioning) {
    return (
      <div className="min-h-screen bg-white text-slate-900 flex flex-col items-center justify-center p-6 gap-5">
        <motion.div
          initial={{ scale: 0.92, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ duration: 0.35 }}
          className="relative"
        >
          <div className="w-16 h-16 rounded-2xl overflow-hidden shadow-lg ring-4 ring-blue-50">
            <img
              src={EMBLEM_SRC}
              alt="RIKZEN SAFE WORLD"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          </div>
          <div className="absolute -inset-2 rounded-3xl border-2 border-blue-500/20 animate-ping" />
        </motion.div>
        <div className="text-center space-y-1">
          <p className="font-display text-lg font-bold tracking-tight text-slate-900">
            RIKZEN SAFE WORLD
          </p>
          <p className="text-xs text-slate-500">
            {provisioning
              ? 'Preparing your Digital ID and live Firebase workspace...'
              : 'Loading your websites & QR codes...'}
          </p>
        </div>
      </div>
    );
  }

  if (!firebaseUser) {
    return <AuthScreen />;
  }

  if (isLocked && securitySettings?.appLockEnabled) {
    return (
      <QrLockScreen
        onUnlocked={() => {
          setIsLocked(false);
          localStorage.setItem(LAST_ACTIVE_KEY, String(Date.now()));
        }}
      />
    );
  }

  const renderSection = () => {
    switch (activeSection) {
      case 'dashboard':
        return <DashboardView />;
      case 'websites':
        return <WebsitesView />;
      case 'add-website':
        return <AddWebsiteView />;
      case 'qr-center':
        return <QrCenterView />;
      case 'digital-id':
        return <DigitalIdView />;
      case 'vault':
        return <SecureVaultView />;
      case 'prompts':
        return <PromptsView />;
      case 'accounts':
        return <AccountManagerView />;
      case 'security':
        return <SecuritySettingsView />;
      case 'profile':
        return <ProfileView />;
      default:
        return <DashboardView />;
    }
  };

  return (
    <AppShell>
      <AnimatePresence mode="wait">
        <motion.div
          key={activeSection}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
        >
          {renderSection()}
        </motion.div>
      </AnimatePresence>
    </AppShell>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppProvider>
        <WorkspaceRouter />
        <ToastContainer />
      </AppProvider>
    </ErrorBoundary>
  );
}
