/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
import React, { useState } from 'react';
import { Loader2 } from 'lucide-react';
import { AppProvider, useApp } from './context/AppContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ToastProvider } from './components/Toast';
import { LoginScreen } from './components/LoginScreen';
import { Layout } from './components/Layout';
import { TransactionModal } from './components/TransactionModal';
import { PublicReportPage } from './pages/PublicReportPage';
import { DashboardPage } from './pages/DashboardPage';
import { TransactionsPage } from './pages/TransactionsPage';
import { DuesPage } from './pages/DuesPage';
import { MembersPage } from './pages/MembersPage';
import { ReportsPage } from './pages/ReportsPage';
import { AuditLogsPage } from './pages/AuditLogsPage';
import { SettingsPage } from './pages/SettingsPage';
import { APP_LOGO_URL } from './lib/format';
import type { NavRoute, TransactionType } from './types';

function AppShell() {
  const { authStatus } = useApp();
  // Default main page is the public balance & monthly report for everyone
  const [viewMode, setViewMode] = useState<'public' | 'admin'>('public');
  const [route, setRoute] = useState<NavRoute>('dashboard');
  const [quickTxOpen, setQuickTxOpen] = useState(false);
  const [quickTxType, setQuickTxType] = useState<TransactionType>('income');

  // Show Public Balance & Monthly Report immediately to all visitors
  if (viewMode === 'public') {
    return (
      <PublicReportPage
        isAdminSignedIn={authStatus === 'authorized'}
        onOpenAdmin={() => setViewMode('admin')}
      />
    );
  }

  // Admin mode requested: verify Google auth & admin allowlist
  if (authStatus === 'loading') {
    return (
      <div className="min-h-screen bg-[#F8FAF7] flex flex-col items-center justify-center p-6">
        <div className="w-14 h-14 rounded-2xl bg-white border border-[#E5E7EB] flex items-center justify-center mb-4 overflow-hidden">
          <img
            src={APP_LOGO_URL}
            alt="REMAKO DABORIBO"
            className="w-10 h-10 object-contain"
          />
        </div>
        <div className="flex items-center gap-2 text-sm font-medium text-[#365314]">
          <Loader2 className="w-4 h-4 animate-spin text-[#65A30D]" />
          Memverifikasi akses administrator...
        </div>
      </div>
    );
  }

  if (authStatus === 'signed_out' || authStatus === 'unauthorized') {
    return <LoginScreen onBackToPublic={() => setViewMode('public')} />;
  }

  const handleQuickAction = (action: 'income' | 'expense' | 'dues' | 'member') => {
    if (action === 'income' || action === 'expense') {
      setQuickTxType(action);
      setQuickTxOpen(true);
    } else if (action === 'dues') {
      setRoute('dues-payments');
    } else if (action === 'member') {
      setRoute('members');
    }
  };

  const renderPage = () => {
    switch (route) {
      case 'dashboard':
        return <DashboardPage onNavigate={setRoute} onQuickAction={handleQuickAction} />;
      case 'transactions-all':
        return (
          <TransactionsPage
            mode="all"
            onModeChange={(m) =>
              setRoute(
                m === 'income'
                  ? 'transactions-income'
                  : m === 'expense'
                  ? 'transactions-expense'
                  : 'transactions-all'
              )
            }
          />
        );
      case 'transactions-income':
        return (
          <TransactionsPage
            mode="income"
            onModeChange={(m) =>
              setRoute(
                m === 'income'
                  ? 'transactions-income'
                  : m === 'expense'
                  ? 'transactions-expense'
                  : 'transactions-all'
              )
            }
          />
        );
      case 'transactions-expense':
        return (
          <TransactionsPage
            mode="expense"
            onModeChange={(m) =>
              setRoute(
                m === 'income'
                  ? 'transactions-income'
                  : m === 'expense'
                  ? 'transactions-expense'
                  : 'transactions-all'
              )
            }
          />
        );
      case 'dues-list':
        return (
          <DuesPage
            tab="list"
            onTabChange={(t) =>
              setRoute(t === 'payments' ? 'dues-payments' : t === 'recap' ? 'dues-recap' : 'dues-list')
            }
          />
        );
      case 'dues-payments':
        return (
          <DuesPage
            tab="payments"
            onTabChange={(t) =>
              setRoute(t === 'payments' ? 'dues-payments' : t === 'recap' ? 'dues-recap' : 'dues-list')
            }
          />
        );
      case 'dues-recap':
        return (
          <DuesPage
            tab="recap"
            onTabChange={(t) =>
              setRoute(t === 'payments' ? 'dues-payments' : t === 'recap' ? 'dues-recap' : 'dues-list')
            }
          />
        );
      case 'members':
        return <MembersPage />;
      case 'reports':
        return <ReportsPage />;
      case 'audit-logs':
        return <AuditLogsPage />;
      case 'settings':
        return <SettingsPage />;
      default:
        return <DashboardPage onNavigate={setRoute} onQuickAction={handleQuickAction} />;
    }
  };

  return (
    <Layout
      activeRoute={route}
      onNavigate={setRoute}
      onQuickAddIncome={() => {
        setQuickTxType('income');
        setQuickTxOpen(true);
      }}
      onViewPublic={() => setViewMode('public')}
    >
      {renderPage()}
      <TransactionModal
        open={quickTxOpen}
        onClose={() => setQuickTxOpen(false)}
        defaultType={quickTxType}
      />
    </Layout>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ToastProvider>
        <AppProvider>
          <AppShell />
        </AppProvider>
      </ToastProvider>
    </ErrorBoundary>
  );
}
