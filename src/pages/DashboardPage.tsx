import React, { useMemo, useState } from 'react';
import {
  Wallet,
  TrendingUp,
  TrendingDown,
  HandCoins,
  ReceiptText,
  Users,
  Plus,
  FileBarChart2,
  ArrowUpRight,
  ArrowDownRight,
  ShieldCheck,
  Upload,
  Loader2,
} from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import { useApp } from '../context/AppContext';
import { useToast } from '../components/Toast';
import { SectionCard, EmptyState } from '../components/UI';
import { fetchAttachedCsvText, importBukuKasCsvToFirestore } from '../lib/csvImport';
import { parseFirestoreErrorMessage } from '../lib/firebase';
import {
  formatDateID,
  formatMonthYearID,
  formatRupiah,
  formatRupiahCompact,
  formatTimestampID,
  getAuditActionLabel,
  getShortMonthLabel,
  todayISO,
} from '../lib/format';
import { getCategoryName } from '../lib/defaults';
import type { NavRoute } from '../types';

const PIE_COLORS = ['#365314', '#65A30D', '#A3E635', '#84CC16', '#4D7C0F', '#D9F99D'];

interface DashboardPageProps {
  onNavigate: (route: NavRoute) => void;
  onQuickAction: (action: 'income' | 'expense' | 'dues' | 'member') => void;
}

export function DashboardPage({ onNavigate, onQuickAction }: DashboardPageProps) {
  const { settings, summary, transactions, categories, auditLogs, dataLoading, canWrite, user, adminProfile } = useApp();
  const { showToast } = useToast();
  const [importingCsv, setImportingCsv] = useState(false);
  const currentMonth = todayISO().slice(0, 7);
  const hasCsvImported = useMemo(
    () => transactions.some((t) => t.id.startsWith('csv_')),
    [transactions]
  );

  const handleQuickCsvImport = async () => {
    if (!user?.email) return;
    setImportingCsv(true);
    try {
      const csvText = await fetchAttachedCsvText();
      const result = await importBukuKasCsvToFirestore({
        csvText,
        adminEmail: user.email,
        adminName: adminProfile?.name || user.displayName || user.email,
      });
      showToast(
        `Berhasil impor ${result.createdMembers} anggota, ${result.createdTransactions} transaksi, dan ${result.createdPayments} iuran bulanan.`
      );
    } catch (err) {
      showToast(parseFirestoreErrorMessage(err), 'error');
    } finally {
      setImportingCsv(false);
    }
  };

  // Build monthly time-series from real Firestore transactions
  const monthlySeries = useMemo(() => {
    const map = new Map<string, { month: string; pemasukan: number; pengeluaran: number; jumlah: number }>();

    // Show last 6 months range if transactions exist, centered on actual dates
    const monthsSet = new Set<string>();
    const now = new Date();
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      monthsSet.add(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
    }
    transactions.forEach((tx) => {
      if (tx.date && tx.date.length >= 7) monthsSet.add(tx.date.slice(0, 7));
    });

    Array.from(monthsSet)
      .sort()
      .slice(-8)
      .forEach((ym) => {
        map.set(ym, { month: ym, pemasukan: 0, pengeluaran: 0, jumlah: 0 });
      });

    transactions.forEach((tx) => {
      const ym = tx.date.slice(0, 7);
      const bucket = map.get(ym);
      if (!bucket) return;
      bucket.jumlah += 1;
      if (tx.type === 'income') bucket.pemasukan += tx.amount;
      else bucket.pengeluaran += tx.amount;
    });

    // Running balance calculated accurately from initialBalance + prior transactions
    const sortedEntries = Array.from(map.values()).sort((a, b) => a.month.localeCompare(b.month));
    const firstMonth = sortedEntries[0]?.month || '0000-00';
    let runningBalance = summary.initialBalance;
    transactions.forEach((tx) => {
      if (tx.date.slice(0, 7) < firstMonth) {
        runningBalance += tx.type === 'income' ? tx.amount : -tx.amount;
      }
    });

    return sortedEntries.map((item) => {
      runningBalance += item.pemasukan - item.pengeluaran;
      return {
        label: getShortMonthLabel(item.month),
        pemasukan: item.pemasukan,
        pengeluaran: item.pengeluaran,
        saldo: runningBalance,
        transaksi: item.jumlah,
      };
    });
  }, [transactions, summary.initialBalance]);

  // Expense category breakdown
  const expenseByCategory = useMemo(() => {
    const map = new Map<string, number>();
    transactions
      .filter((t) => t.type === 'expense')
      .forEach((t) => {
        const name = getCategoryName(categories, t.categoryId);
        map.set(name, (map.get(name) || 0) + t.amount);
      });
    return Array.from(map.entries())
      .map(([name, value]) => ({ name, value }))
      .sort((a, b) => b.value - a.value);
  }, [transactions, categories]);

  const recentTransactions = useMemo(() => transactions.slice(0, 6), [transactions]);
  const recentLogs = useMemo(() => auditLogs.slice(0, 6), [auditLogs]);

  const statCards = [
    {
      label: 'Total Saldo Kas',
      value: formatRupiah(summary.currentBalance),
      hint: `Saldo awal ${formatRupiah(summary.initialBalance)}`,
      icon: Wallet,
      featured: true,
    },
    {
      label: 'Total Pemasukan',
      value: formatRupiah(summary.totalIncome),
      hint: `Bulan ini ${formatRupiah(summary.monthlyIncome)}`,
      icon: TrendingUp,
      valueClass: 'text-[#65A30D]',
    },
    {
      label: 'Total Pengeluaran',
      value: formatRupiah(summary.totalExpense),
      hint: `Bulan ini ${formatRupiah(summary.monthlyExpense)}`,
      icon: TrendingDown,
      valueClass: 'text-red-600',
    },
    {
      label: 'Total Iuran Masuk',
      value: formatRupiah(summary.totalDuesIncome),
      hint: 'Tercatat di kas pemasukan',
      icon: HandCoins,
      valueClass: 'text-[#365314]',
    },
    {
      label: 'Jumlah Transaksi',
      value: summary.transactionCount.toLocaleString('id-ID'),
      hint: 'Total entri buku kas',
      icon: ReceiptText,
    },
    ...(settings.enableMembers
      ? [
          {
            label: 'Jumlah Anggota',
            value: summary.activeMemberCount.toLocaleString('id-ID'),
            hint: `Aktif dari ${summary.totalMemberCount} terdaftar`,
            icon: Users,
          },
        ]
      : []),
  ];

  const monthlyNet = summary.monthlyIncome - summary.monthlyExpense;

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Greeting & Quick Actions row */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-[#65A30D]">
            {settings.organizationName || 'REMAKO DABORIBO'} · Periode {formatMonthYearID(currentMonth)}
          </p>
          <h2 className="text-2xl font-bold text-[#1F2937] tracking-tight mt-0.5">
            Ringkasan Keuangan
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canWrite && (
            <>
              <button
                type="button"
                onClick={() => onQuickAction('income')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#65A30D] hover:bg-[#365314] text-white text-xs font-semibold rounded-xl transition-colors cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                Tambah Pemasukan
              </button>
              <button
                type="button"
                onClick={() => onQuickAction('expense')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white border border-[#E5E7EB] hover:bg-[#F9FAFB] text-[#1F2937] text-xs font-medium rounded-xl transition-colors cursor-pointer whitespace-nowrap"
              >
                <TrendingDown className="w-3.5 h-3.5 text-red-600" />
                Tambah Pengeluaran
              </button>
              <button
                type="button"
                onClick={() => onQuickAction('dues')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white border border-[#E5E7EB] hover:bg-[#F9FAFB] text-[#1F2937] text-xs font-medium rounded-xl transition-colors cursor-pointer whitespace-nowrap"
              >
                <HandCoins className="w-3.5 h-3.5 text-[#65A30D]" />
                Tambah Iuran
              </button>
              {settings.enableMembers && (
                <button
                  type="button"
                  onClick={() => onQuickAction('member')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white border border-[#E5E7EB] hover:bg-[#F9FAFB] text-[#1F2937] text-xs font-medium rounded-xl transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Users className="w-3.5 h-3.5 text-[#4B5563]" />
                  Tambah Anggota
                </button>
              )}
            </>
          )}
          <button
            type="button"
            onClick={() => onNavigate('reports')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#F0F9DE] hover:bg-[#E4F4C5] text-[#365314] text-xs font-semibold rounded-xl transition-colors cursor-pointer whitespace-nowrap"
          >
            <FileBarChart2 className="w-3.5 h-3.5" />
            Lihat Laporan
          </button>
        </div>
      </div>

      {/* One-time CSV Import Banner (shown only to write admins before import) */}
      {canWrite && !dataLoading && !hasCsvImported && (
        <div className="bg-[#FAFDF7] border border-[#BEF264] rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#ECF7D9] text-[#365314] flex items-center justify-center shrink-0">
              <Upload className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-[#365314]">
                Data Buku Kas Remako Daboribo 2026 Siap Diimpor
              </h3>
              <p className="text-xs text-[#4B5563] mt-0.5 leading-relaxed">
                Masukkan seluruh <strong>37 anggota</strong>, <strong>70 transaksi</strong>, dan rekap alokasi iuran 12 bulan dari file CSV ke database Firestore tanpa duplikasi.
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={importingCsv}
            onClick={handleQuickCsvImport}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-[#65A30D] hover:bg-[#365314] text-white text-xs font-semibold rounded-xl transition-colors cursor-pointer disabled:opacity-60 shrink-0 whitespace-nowrap"
          >
            {importingCsv ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                Mengimpor...
              </>
            ) : (
              <>
                <Upload className="w-3.5 h-3.5" />
                Impor Semua Data
              </>
            )}
          </button>
        </div>
      )}

      {/* KPI Stat Cards */}
      <div
        className={`grid grid-cols-1 sm:grid-cols-2 ${
          settings.enableMembers ? 'xl:grid-cols-3' : 'xl:grid-cols-5'
        } gap-4`}
      >
        {statCards.map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.label}
              className={`rounded-2xl p-5 border transition-colors ${
                card.featured
                  ? 'bg-[#365314] border-[#365314] text-white'
                  : 'bg-white border-[#E5E7EB] text-[#1F2937]'
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <p
                  className={`text-xs font-medium ${
                    card.featured ? 'text-[#D9F99D]' : 'text-[#6B7280]'
                  }`}
                >
                  {card.label}
                </p>
                <div
                  className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                    card.featured ? 'bg-[#A3E635] text-[#365314]' : 'bg-[#F4FBE8] text-[#65A30D]'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                </div>
              </div>
              {dataLoading ? (
                <div
                  className={`h-7 w-36 rounded-lg animate-pulse mt-3 ${
                    card.featured ? 'bg-white/20' : 'bg-[#F3F4F6]'
                  }`}
                />
              ) : (
                <p
                  className={`text-2xl font-bold font-display tabular-nums mt-2.5 tracking-tight truncate ${
                    card.featured ? 'text-white' : card.valueClass || 'text-[#1F2937]'
                  }`}
                >
                  {card.value}
                </p>
              )}
              <p
                className={`text-xs mt-1.5 tabular-nums ${
                  card.featured ? 'text-white/75' : 'text-[#6B7280]'
                }`}
              >
                {card.hint}
              </p>
            </div>
          );
        })}
      </div>

      {/* Ringkasan Bulan Berjalan Strip */}
      <div className="bg-white border border-[#E5E7EB] rounded-2xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h3 className="text-sm font-semibold text-[#1F2937]">
            Ringkasan Bulan Berjalan ({formatMonthYearID(currentMonth)})
          </h3>
          <p className="text-xs text-[#6B7280] mt-0.5">
            Rumus saldo: Saldo Akhir = Saldo Awal + Total Pemasukan − Total Pengeluaran
          </p>
        </div>
        <div className="grid grid-cols-3 gap-4 sm:gap-8 text-left md:text-right">
          <div>
            <p className="text-[11px] text-[#6B7280]">Masuk Bulan Ini</p>
            <p className="text-sm font-bold text-[#65A30D] tabular-nums">
              {formatRupiah(summary.monthlyIncome)}
            </p>
          </div>
          <div>
            <p className="text-[11px] text-[#6B7280]">Keluar Bulan Ini</p>
            <p className="text-sm font-bold text-red-600 tabular-nums">
              {formatRupiah(summary.monthlyExpense)}
            </p>
          </div>
          <div>
            <p className="text-[11px] text-[#6B7280]">Selisih Bersih</p>
            <p
              className={`text-sm font-bold tabular-nums ${
                monthlyNet >= 0 ? 'text-[#365314]' : 'text-red-700'
              }`}
            >
              {monthlyNet >= 0 ? '+' : ''}
              {formatRupiah(monthlyNet)}
            </p>
          </div>
        </div>
      </div>

      {/* Primary Charts Grid */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        <SectionCard
          title="Pemasukan dan Pengeluaran"
          subtitle="Perbandingan arus kas bulanan dari data Firestore aktual"
        >
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={monthlySeries} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#F3F4F6" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 12, fill: '#6B7280' }} axisLine={false} tickLine={false} />
                <YAxis
                  tickFormatter={formatRupiahCompact}
                  tick={{ fontSize: 11, fill: '#6B7280' }}
                  axisLine={false}
                  tickLine={false}
                  width={68}
                />
                <Tooltip
                  formatter={(value: unknown) => formatRupiah(Number(value))}
                  contentStyle={{
                    borderRadius: '12px',
                    border: '1px solid #E5E7EB',
                    fontSize: '12px',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Bar dataKey="pemasukan" name="Pemasukan" fill="#65A30D" radius={[6, 6, 0, 0]} maxBarSize={36} />
                <Bar dataKey="pengeluaran" name="Pengeluaran" fill="#DC2626" radius={[6, 6, 0, 0]} maxBarSize={36} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </SectionCard>

        <SectionCard
          title="Perkembangan Saldo Kas"
          subtitle="Akumulasi saldo dari saldo awal dan arus transaksi per bulan"
        >
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={monthlySeries} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="saldoFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#A3E635" stopOpacity={0.45} />
                    <stop offset="95%" stopColor="#A3E635" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#F3F4F6" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 12, fill: '#6B7280' }} axisLine={false} tickLine={false} />
                <YAxis
                  tickFormatter={formatRupiahCompact}
                  tick={{ fontSize: 11, fill: '#6B7280' }}
                  axisLine={false}
                  tickLine={false}
                  width={68}
                />
                <Tooltip
                  formatter={(value: unknown) => formatRupiah(Number(value))}
                  contentStyle={{
                    borderRadius: '12px',
                    border: '1px solid #E5E7EB',
                    fontSize: '12px',
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="saldo"
                  name="Saldo Kas"
                  stroke="#365314"
                  strokeWidth={2.2}
                  fill="url(#saldoFill)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </SectionCard>
      </div>

      {/* Secondary Charts Grid */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        <SectionCard
          title="Volume Transaksi Bulanan"
          subtitle="Jumlah pencatatan transaksi per bulan"
        >
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={monthlySeries} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#F3F4F6" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 12, fill: '#6B7280' }} axisLine={false} tickLine={false} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#6B7280' }} axisLine={false} tickLine={false} width={36} />
                <Tooltip
                  contentStyle={{
                    borderRadius: '12px',
                    border: '1px solid #E5E7EB',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="transaksi" name="Jumlah Transaksi" fill="#A3E635" radius={[6, 6, 0, 0]} maxBarSize={40} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </SectionCard>

        <SectionCard
          title="Komposisi Kategori Pengeluaran"
          subtitle="Distribusi dana keluar berdasarkan kategori"
        >
          {expenseByCategory.length === 0 ? (
            <EmptyState
              icon={TrendingDown}
              title="Belum ada data pengeluaran"
              description="Grafik komposisi kategori akan tampil otomatis setelah pengeluaran pertama dicatat."
              actionLabel={canWrite ? 'Tambah Pengeluaran' : undefined}
              onAction={canWrite ? () => onQuickAction('expense') : undefined}
            />
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={expenseByCategory}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={52}
                      outerRadius={82}
                      paddingAngle={2}
                    >
                      {expenseByCategory.map((_, index) => (
                        <Cell key={index} fill={PIE_COLORS[index % PIE_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip
                      formatter={(value: unknown) => formatRupiah(Number(value))}
                      contentStyle={{
                        borderRadius: '12px',
                        border: '1px solid #E5E7EB',
                        fontSize: '12px',
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="space-y-2.5 max-h-56 overflow-y-auto pr-1">
                {expenseByCategory.map((item, idx) => {
                  const pct =
                    summary.totalExpense > 0
                      ? ((item.value / summary.totalExpense) * 100).toFixed(1)
                      : '0';
                  return (
                    <div key={item.name} className="flex items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="w-2.5 h-2.5 rounded-sm shrink-0"
                          style={{ backgroundColor: PIE_COLORS[idx % PIE_COLORS.length] }}
                        />
                        <span className="text-[#374151] truncate">{item.name}</span>
                      </div>
                      <div className="text-right tabular-nums shrink-0">
                        <span className="font-semibold text-[#1F2937]">{formatRupiah(item.value)}</span>
                        <span className="text-[#6B7280] ml-1.5">({pct}%)</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </SectionCard>
      </div>

      {/* Bottom split: Recent Transactions & Admin Activity */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
        <SectionCard
          title="Transaksi Terbaru"
          subtitle="Entri buku kas paling akhir"
          className="xl:col-span-2"
          noPadding
          right={
            <button
              type="button"
              onClick={() => onNavigate('transactions-all')}
              className="text-xs font-semibold text-[#65A30D] hover:text-[#365314] cursor-pointer whitespace-nowrap"
            >
              Lihat Semua
            </button>
          }
        >
          {recentTransactions.length === 0 ? (
            <EmptyState
              icon={ReceiptText}
              title="Belum ada transaksi tercatat"
              description="Catat pemasukan atau pengeluaran pertama untuk mulai memantau arus kas REMAKO DABORIBO secara real-time."
              actionLabel={canWrite ? 'Catat Pemasukan Pertama' : undefined}
              onAction={canWrite ? () => onQuickAction('income') : undefined}
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm min-w-[600px]">
                <thead>
                  <tr className="border-b border-[#F3F4F6] text-left text-xs font-medium text-[#6B7280]">
                    <th className="px-5 py-3">Transaksi</th>
                    <th className="px-4 py-3">Kategori</th>
                    <th className="px-4 py-3">Tanggal</th>
                    <th className="px-4 py-3">Metode</th>
                    <th className="px-5 py-3 text-right">Nominal</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F3F4F6]">
                  {recentTransactions.map((tx) => (
                    <tr key={tx.id} className="hover:bg-[#F9FAFB] transition-colors">
                      <td className="px-5 py-3.5">
                        <div className="flex items-center gap-2.5">
                          <div
                            className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                              tx.type === 'income'
                                ? 'bg-[#F0F9DE] text-[#65A30D]'
                                : 'bg-red-50 text-red-600'
                            }`}
                          >
                            {tx.type === 'income' ? (
                              <ArrowDownRight className="w-4 h-4" />
                            ) : (
                              <ArrowUpRight className="w-4 h-4" />
                            )}
                          </div>
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-[#1F2937] truncate max-w-[200px]">
                              {tx.title}
                            </p>
                            <p className="text-[11px] text-[#6B7280] font-mono">
                              {tx.transactionId}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3.5 text-xs text-[#4B5563]">
                        {getCategoryName(categories, tx.categoryId)}
                      </td>
                      <td className="px-4 py-3.5 text-xs text-[#6B7280] whitespace-nowrap">
                        {formatDateID(tx.date)}
                      </td>
                      <td className="px-4 py-3.5 text-xs text-[#6B7280]">{tx.paymentMethod}</td>
                      <td
                        className={`px-5 py-3.5 text-sm font-semibold text-right tabular-nums whitespace-nowrap ${
                          tx.type === 'income' ? 'text-[#65A30D]' : 'text-red-600'
                        }`}
                      >
                        {tx.type === 'income' ? '+' : '-'}
                        {formatRupiah(tx.amount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </SectionCard>

        <SectionCard
          title="Aktivitas Administrator"
          subtitle="Riwayat perubahan data terbaru"
          noPadding
          right={
            <button
              type="button"
              onClick={() => onNavigate('audit-logs')}
              className="text-xs font-semibold text-[#65A30D] hover:text-[#365314] cursor-pointer whitespace-nowrap"
            >
              Semua Log
            </button>
          }
        >
          {recentLogs.length === 0 ? (
            <EmptyState
              icon={ShieldCheck}
              title="Belum ada log aktivitas"
              description="Setiap perubahan data oleh administrator akan tercatat secara otomatis di sini."
            />
          ) : (
            <div className="divide-y divide-[#F3F4F6]">
              {recentLogs.map((log) => (
                <div key={log.id} className="px-5 py-3.5 hover:bg-[#F9FAFB]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#365314]">
                      {getAuditActionLabel(log.action)}
                    </span>
                    <span className="text-[11px] text-[#9CA3AF] whitespace-nowrap">
                      {log.adminName.split(' ')[0]}
                    </span>
                  </div>
                  <p className="text-xs text-[#4B5563] mt-0.5 line-clamp-2">{log.summary}</p>
                  <p className="text-[11px] text-[#9CA3AF] mt-1">
                    {formatTimestampID(log.createdAt)}
                  </p>
                </div>
              ))}
            </div>
          )}
        </SectionCard>
      </div>
    </div>
  );
}
