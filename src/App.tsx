import React, { useEffect } from 'react';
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
import { LockScreen } from './components/LockScreen';
import { ToastContainer } from './components/ToastContainer';

const EMBLEM_SRC = '/src/assets/images/rsw_brand_emblem_1796187184152.jpg';

function WorkspaceRouter() {
  const {
    firebaseUser,
    authLoading,
    provisioning,
    activeSection,
    setActiveSection,
    isLocked,
    pendingVerifyToken,
    pendingUnlockParams,
  } = useApp();

  // If an already signed-in user opens an unlockChallenge QR link on a trusted device, jump straight to QR Center
  useEffect(() => {
    if (firebaseUser && !provisioning && pendingUnlockParams) {
      setActiveSection('qr-center');
    }
  }, [firebaseUser, provisioning, pendingUnlockParams, setActiveSection]);

  // If a signed-in user opens a ?verify= link, jump straight to QR Center scanner
  useEffect(() => {
    if (firebaseUser && !provisioning && pendingVerifyToken) {
      setActiveSection('qr-center');
    }
  }, [firebaseUser, provisioning, pendingVerifyToken, setActiveSection]);

  if (authLoading || provisioning) {
    return (
      <div className="min-h-screen bg-[#100D25] text-white flex flex-col items-center justify-center p-6 gap-4">
        <img
          src={EMBLEM_SRC}
          alt="RIKZEN SAFE WORLD"
          referrerPolicy="no-referrer"
          className="w-16 h-16 rounded-2xl object-cover ring-2 ring-[#7C3AED]/60 animate-pulse"
        />
        <div className="text-center space-y-1">
          <p className="font-display text-lg font-bold tracking-tight">RIKZEN SAFE WORLD</p>
          <p className="text-xs text-slate-400">
            {provisioning
              ? 'Generating your unique Digital ID and encrypted workspace...'
              : 'Verifying secure session...'}
          </p>
        </div>
      </div>
    );
  }

  if (!firebaseUser) {
    return <AuthScreen />;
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
    <>
      <AppShell>{renderSection()}</AppShell>
      {isLocked && <LockScreen />}
    </>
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
