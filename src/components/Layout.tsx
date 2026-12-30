import React, { useMemo, useState } from 'react';
import {
  LayoutDashboard,
  ArrowLeftRight,
  WalletCards,
  Users,
  FileBarChart2,
  ShieldCheck,
  Settings,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Menu,
  X,
  Bell,
  LogOut,
  Plus,
  Globe,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { APP_LOGO_URL, formatDateID, formatRupiah, getRoleLabel } from '../lib/format';
import type { NavRoute } from '../types';

interface LayoutProps {
  activeRoute: NavRoute;
  onNavigate: (route: NavRoute) => void;
  onQuickAddIncome: () => void;
  onViewPublic: () => void;
  children: React.ReactNode;
}

const ROUTE_TITLES: Record<NavRoute, { group?: string; label: string }> = {
  dashboard: { label: 'Dashboard' },
  'transactions-all': { group: 'Transaksi', label: 'Semua Transaksi' },
  'transactions-income': { group: 'Transaksi', label: 'Pemasukan' },
  'transactions-expense': { group: 'Transaksi', label: 'Pengeluaran' },
  'dues-list': { group: 'Iuran', label: 'Data Iuran' },
  'dues-payments': { group: 'Iuran', label: 'Pembayaran' },
  'dues-recap': { group: 'Iuran', label: 'Rekap Iuran' },
  members: { label: 'Anggota' },
  reports: { label: 'Laporan Keuangan' },
  'audit-logs': { label: 'Aktivitas Admin' },
  settings: { label: 'Pengaturan' },
};

export function Layout({ activeRoute, onNavigate, onQuickAddIncome, onViewPublic, children }: LayoutProps) {
  const { user, adminProfile, settings, transactions, logout, canWrite } = useApp();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [txExpanded, setTxExpanded] = useState(true);
  const [duesExpanded, setDuesExpanded] = useState(true);
  const [notifOpen, setNotifOpen] = useState(false);

  const recentNotifications = useMemo(() => transactions.slice(0, 5), [transactions]);
  const routeInfo = ROUTE_TITLES[activeRoute];

  const handleNav = (route: NavRoute) => {
    onNavigate(route);
    setMobileOpen(false);
  };

  const isTxGroupActive = activeRoute.startsWith('transactions-');
  const isDuesGroupActive = activeRoute.startsWith('dues-');

  const navItemClass = (active: boolean) =>
    `w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
      active
        ? 'bg-[#F0F9DE] text-[#365314]'
        : 'text-[#4B5563] hover:bg-[#F3F4F6] hover:text-[#1F2937]'
    }`;

  const subNavItemClass = (active: boolean) =>
    `w-full flex items-center gap-2 pl-10 pr-3 py-2 rounded-lg text-[13px] transition-colors cursor-pointer whitespace-nowrap ${
      active
        ? 'font-semibold text-[#365314] bg-[#F4FBE8]'
        : 'font-medium text-[#6B7280] hover:text-[#1F2937] hover:bg-[#F9FAFB]'
    }`;

  const renderSidebarContent = (isMobile = false) => (
    <div className="flex flex-col h-full bg-white border-r border-[#E5E7EB]">
      {/* Brand header */}
      <div className="h-16 px-4 flex items-center justify-between gap-2 border-b border-[#F3F4F6] shrink-0">
        <button
          type="button"
          onClick={() => handleNav('dashboard')}
          className="flex items-center gap-2.5 min-w-0 cursor-pointer text-left"
        >
          <div className="w-9 h-9 rounded-xl bg-white border border-[#E5E7EB] flex items-center justify-center overflow-hidden shrink-0">
            <img
              src={settings.logoUrl || APP_LOGO_URL}
              alt="Logo"
              referrerPolicy="no-referrer"
              className="w-7 h-7 object-contain"
              onError={(e) => {
                (e.currentTarget as HTMLImageElement).src = APP_LOGO_URL;
              }}
            />
          </div>
          {(!collapsed || isMobile) && (
            <div className="min-w-0">
              <p className="text-sm font-bold text-[#365314] font-display tracking-tight truncate">
                {settings.appName || 'REMAKO DABORIBO'}
              </p>
              <p className="text-[11px] text-[#6B7280] truncate">
                Keuangan Online
              </p>
            </div>
          )}
        </button>

        {isMobile ? (
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            aria-label="Tutup menu"
            className="w-8 h-8 rounded-lg flex items-center justify-center text-[#6B7280] hover:bg-[#F3F4F6] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            aria-label={collapsed ? 'Perluas sidebar' : 'Ciutkan sidebar'}
            className="hidden lg:flex w-7 h-7 rounded-lg items-center justify-center text-[#6B7280] hover:bg-[#F3F4F6] hover:text-[#1F2937] cursor-pointer shrink-0"
          >
            {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          </button>
        )}
      </div>

      {/* Navigation items */}
      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
        <button
          type="button"
          onClick={() => handleNav('dashboard')}
          className={navItemClass(activeRoute === 'dashboard')}
          title="Dashboard"
        >
          <LayoutDashboard className="w-[18px] h-[18px] shrink-0 text-[#65A30D]" />
          {(!collapsed || isMobile) && <span>Dashboard</span>}
        </button>

        {/* Transaksi Group */}
        <div>
          <button
            type="button"
            onClick={() => {
              if (collapsed && !isMobile) {
                handleNav('transactions-all');
              } else {
                setTxExpanded((v) => !v);
              }
            }}
            className={navItemClass(isTxGroupActive && collapsed && !isMobile)}
            title="Transaksi"
          >
            <ArrowLeftRight
              className={`w-[18px] h-[18px] shrink-0 ${
                isTxGroupActive ? 'text-[#65A30D]' : 'text-[#6B7280]'
              }`}
            />
            {(!collapsed || isMobile) && (
              <>
                <span className="flex-1 text-left">Transaksi</span>
                <ChevronDown
                  className={`w-4 h-4 text-[#9CA3AF] transition-transform ${
                    txExpanded ? 'rotate-180' : ''
                  }`}
                />
              </>
            )}
          </button>
          {(!collapsed || isMobile) && txExpanded && (
            <div className="mt-0.5 space-y-0.5">
              <button
                type="button"
                onClick={() => handleNav('transactions-all')}
                className={subNavItemClass(activeRoute === 'transactions-all')}
              >
                Semua Transaksi
              </button>
              <button
                type="button"
                onClick={() => handleNav('transactions-income')}
                className={subNavItemClass(activeRoute === 'transactions-income')}
              >
                Pemasukan
              </button>
              <button
                type="button"
                onClick={() => handleNav('transactions-expense')}
                className={subNavItemClass(activeRoute === 'transactions-expense')}
              >
                Pengeluaran
              </button>
            </div>
          )}
        </div>

        {/* Iuran Group */}
        <div>
          <button
            type="button"
            onClick={() => {
              if (collapsed && !isMobile) {
                handleNav('dues-list');
              } else {
                setDuesExpanded((v) => !v);
              }
            }}
            className={navItemClass(isDuesGroupActive && collapsed && !isMobile)}
            title="Iuran"
          >
            <WalletCards
              className={`w-[18px] h-[18px] shrink-0 ${
                isDuesGroupActive ? 'text-[#65A30D]' : 'text-[#6B7280]'
              }`}
            />
            {(!collapsed || isMobile) && (
              <>
                <span className="flex-1 text-left">Iuran</span>
                <ChevronDown
                  className={`w-4 h-4 text-[#9CA3AF] transition-transform ${
                    duesExpanded ? 'rotate-180' : ''
                  }`}
                />
              </>
            )}
          </button>
          {(!collapsed || isMobile) && duesExpanded && (
            <div className="mt-0.5 space-y-0.5">
              <button
                type="button"
                onClick={() => handleNav('dues-list')}
                className={subNavItemClass(activeRoute === 'dues-list')}
              >
                Data Iuran
              </button>
              <button
                type="button"
                onClick={() => handleNav('dues-payments')}
                className={subNavItemClass(activeRoute === 'dues-payments')}
              >
                Pembayaran
              </button>
              <button
                type="button"
                onClick={() => handleNav('dues-recap')}
                className={subNavItemClass(activeRoute === 'dues-recap')}
              >
                Rekap Iuran
              </button>
            </div>
          )}
        </div>

        {settings.enableMembers && (
          <button
            type="button"
            onClick={() => handleNav('members')}
            className={navItemClass(activeRoute === 'members')}
            title="Anggota"
          >
            <Users
              className={`w-[18px] h-[18px] shrink-0 ${
                activeRoute === 'members' ? 'text-[#65A30D]' : 'text-[#6B7280]'
              }`}
            />
            {(!collapsed || isMobile) && <span>Anggota</span>}
          </button>
        )}

        <button
          type="button"
          onClick={() => handleNav('reports')}
          className={navItemClass(activeRoute === 'reports')}
          title="Laporan Keuangan"
        >
          <FileBarChart2
            className={`w-[18px] h-[18px] shrink-0 ${
              activeRoute === 'reports' ? 'text-[#65A30D]' : 'text-[#6B7280]'
            }`}
          />
          {(!collapsed || isMobile) && <span>Laporan Keuangan</span>}
        </button>

        <button
          type="button"
          onClick={() => handleNav('audit-logs')}
          className={navItemClass(activeRoute === 'audit-logs')}
          title="Aktivitas Admin"
        >
          <ShieldCheck
            className={`w-[18px] h-[18px] shrink-0 ${
              activeRoute === 'audit-logs' ? 'text-[#65A30D]' : 'text-[#6B7280]'
            }`}
          />
          {(!collapsed || isMobile) && <span>Aktivitas Admin</span>}
        </button>

        <button
          type="button"
          onClick={() => handleNav('settings')}
          className={navItemClass(activeRoute === 'settings')}
          title="Pengaturan"
        >
          <Settings
            className={`w-[18px] h-[18px] shrink-0 ${
              activeRoute === 'settings' ? 'text-[#65A30D]' : 'text-[#6B7280]'
            }`}
          />
          {(!collapsed || isMobile) && <span>Pengaturan</span>}
        </button>
      </nav>

      {/* Bottom public link & logout */}
      <div className="p-3 border-t border-[#F3F4F6] space-y-1 shrink-0">
        <button
          type="button"
          onClick={() => {
            setMobileOpen(false);
            onViewPublic();
          }}
          className="w-full flex items-center gap-3 px-3 py-2 rounded-xl text-sm font-medium text-[#4B5563] hover:bg-[#F0F9DE] hover:text-[#365314] transition-colors cursor-pointer whitespace-nowrap"
          title="Lihat Laporan Publik"
        >
          <Globe className="w-[18px] h-[18px] shrink-0 text-[#65A30D]" />
          {(!collapsed || isMobile) && <span>Lihat Halaman Publik</span>}
        </button>
        <button
          type="button"
          onClick={logout}
          className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium text-[#6B7280] hover:bg-red-50 hover:text-red-700 transition-colors cursor-pointer whitespace-nowrap"
          title="Logout"
        >
          <LogOut className="w-[18px] h-[18px] shrink-0" />
          {(!collapsed || isMobile) && <span>Keluar</span>}
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#F8FAF7] flex">
      {/* Desktop Sidebar */}
      <aside
        className={`hidden lg:block shrink-0 sticky top-0 h-screen transition-[width] duration-200 ${
          collapsed ? 'w-[72px]' : 'w-[252px]'
        }`}
      >
        {renderSidebarContent(false)}
      </aside>

      {/* Mobile Drawer Overlay */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden flex bg-[#1F2937]/40 backdrop-blur-[1px] no-print"
          onClick={(e) => {
            if (e.target === e.currentTarget) setMobileOpen(false);
          }}
        >
          <aside className="w-[272px] max-w-[85vw] h-full animate-fade-in">
            {renderSidebarContent(true)}
          </aside>
        </div>
      )}

      {/* Main content area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Header */}
        <header className="h-16 bg-white/95 backdrop-blur border-b border-[#E5E7EB] sticky top-0 z-30 px-4 sm:px-6 flex items-center justify-between gap-4 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Buka navigasi"
              className="lg:hidden w-9 h-9 rounded-xl border border-[#E5E7EB] flex items-center justify-center text-[#374151] hover:bg-[#F9FAFB] cursor-pointer shrink-0"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              {routeInfo.group && (
                <>
                  <span className="hidden sm:inline text-[#6B7280] whitespace-nowrap">
                    {routeInfo.group}
                  </span>
                  <span className="hidden sm:inline text-[#D1D5DB]">/</span>
                </>
              )}
              <h1 className="font-semibold text-[#1F2937] truncate">{routeInfo.label}</h1>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            {canWrite && (
              <button
                type="button"
                onClick={onQuickAddIncome}
                className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#65A30D] hover:bg-[#365314] text-white text-xs font-semibold rounded-xl transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                Catat Transaksi
              </button>
            )}

            {/* Notifications Popover */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setNotifOpen((v) => !v)}
                aria-label="Notifikasi transaksi terbaru"
                className="w-9 h-9 rounded-xl border border-[#E5E7EB] flex items-center justify-center text-[#4B5563] hover:bg-[#F9FAFB] transition-colors cursor-pointer"
              >
                <Bell className="w-4 h-4" />
              </button>
              {notifOpen && (
                <>
                  <div
                    className="fixed inset-0 z-40"
                    onClick={() => setNotifOpen(false)}
                  />
                  <div
                    className="absolute right-0 mt-2 w-80 max-w-[calc(100vw-2rem)] bg-white border border-[#E5E7EB] rounded-2xl z-50 overflow-hidden animate-fade-in"
                    style={{ boxShadow: '0 16px 40px -10px rgba(15,23,42,0.14)' }}
                  >
                    <div className="px-4 py-3 border-b border-[#F3F4F6] flex items-center justify-between">
                      <span className="text-xs font-semibold text-[#1F2937]">
                        Notifikasi Transaksi Terbaru
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setNotifOpen(false);
                          handleNav('transactions-all');
                        }}
                        className="text-xs font-medium text-[#65A30D] hover:text-[#365314] cursor-pointer"
                      >
                        Lihat semua
                      </button>
                    </div>
                    <div className="divide-y divide-[#F3F4F6] max-h-72 overflow-y-auto">
                      {recentNotifications.length === 0 ? (
                        <p className="p-5 text-xs text-[#6B7280] text-center">
                          Belum ada transaksi tercatat.
                        </p>
                      ) : (
                        recentNotifications.map((tx) => (
                          <div key={tx.id} className="px-4 py-3 hover:bg-[#F9FAFB]">
                            <div className="flex items-start justify-between gap-2">
                              <p className="text-xs font-medium text-[#1F2937] truncate">
                                {tx.title}
                              </p>
                              <span
                                className={`text-xs font-semibold tabular-nums shrink-0 ${
                                  tx.type === 'income' ? 'text-[#65A30D]' : 'text-red-600'
                                }`}
                              >
                                {tx.type === 'income' ? '+' : '-'}
                                {formatRupiah(tx.amount)}
                              </span>
                            </div>
                            <p className="text-[11px] text-[#6B7280] mt-0.5">
                              {formatDateID(tx.date)} · {tx.paymentMethod}
                            </p>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                </>
              )}
            </div>

            {/* Admin Profile */}
            <div className="flex items-center gap-2.5 pl-2 border-l border-[#E5E7EB]">
              {user?.photoURL ? (
                <img
                  src={user.photoURL}
                  alt={user.displayName || 'Admin'}
                  referrerPolicy="no-referrer"
                  className="w-8 h-8 rounded-full object-cover border border-[#E5E7EB] shrink-0"
                />
              ) : (
                <div className="w-8 h-8 rounded-full bg-[#F0F9DE] text-[#365314] flex items-center justify-center text-xs font-bold shrink-0">
                  {(adminProfile?.name || user?.email || 'A')[0].toUpperCase()}
                </div>
              )}
              <div className="hidden md:block text-left leading-tight max-w-[140px]">
                <p className="text-xs font-semibold text-[#1F2937] truncate">
                  {adminProfile?.name || user?.displayName || 'Admin'}
                </p>
                <p className="text-[11px] text-[#6B7280] truncate">
                  {getRoleLabel(adminProfile?.role || 'super_admin')}
                </p>
              </div>
            </div>
          </div>
        </header>

        {/* Viewport Content */}
        <main className="flex-1 p-4 sm:p-6 max-w-[1400px] w-full mx-auto">
          {children}
        </main>

        {/* Clean minimal footer */}
        <footer className="px-6 py-4 text-xs text-[#6B7280] border-t border-[#E5E7EB] bg-white/60 flex flex-wrap items-center justify-between gap-2 no-print">
          <span>{settings.footerText || 'REMAKO DABORIBO · Sistem Informasi Keuangan Online'}</span>
          <span>Tahun Buku {settings.fiscalYear} · Mata Uang IDR</span>
        </footer>
      </div>
    </div>
  );
}
