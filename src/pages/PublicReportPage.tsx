import React, { useEffect, useMemo, useState } from 'react';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
} from 'firebase/firestore';
import {
  Wallet,
  TrendingUp,
  TrendingDown,
  LogIn,
  LayoutDashboard,
  Printer,
  Search,
  ReceiptText,
  ArrowDownRight,
  ArrowUpRight,
  Calendar,
  CheckCircle2,
  Clock,
  AlertCircle,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import { db } from '../lib/firebase';
import {
  APP_LOGO_URL,
  currentYearMonth,
  formatDateID,
  formatMonthYearID,
  formatRupiah,
  formatRupiahCompact,
  formatTimestampID,
  getShortMonthLabel,
  todayISO,
} from '../lib/format';
import { EmptyState, Modal, SectionCard } from '../components/UI';
import { MemberDuesMatrix } from '../components/MemberDuesMatrix';
import type {
  PublicLedgerEntry,
  PublicMemberEntry,
  PublicMemberPaymentItem,
  PublicSummary,
} from '../types';

interface PublicReportPageProps {
  isAdminSignedIn: boolean;
  onOpenAdmin: () => void;
}

export function PublicReportPage({ isAdminSignedIn, onOpenAdmin }: PublicReportPageProps) {
  const [summaryDoc, setSummaryDoc] = useState<PublicSummary | null>(null);
  const [ledger, setLedger] = useState<PublicLedgerEntry[]>([]);
  const [publicMembers, setPublicMembers] = useState<PublicMemberEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [retryTick, setRetryTick] = useState(0);

  const [selectedMonth, setSelectedMonth] = useState<string>(currentYearMonth());
  const [typeFilter, setTypeFilter] = useState<'all' | 'income' | 'expense'>('all');
  const [search, setSearch] = useState('');

  const [memberSearch, setMemberSearch] = useState('');
  const [memberPayFilter, setMemberPayFilter] = useState<'all' | 'paid' | 'unpaid'>('all');
  const [selectedMatrixYear, setSelectedMatrixYear] = useState<number | null>(null);
  const [selectedPublicMember, setSelectedPublicMember] = useState<PublicMemberEntry | null>(null);
  const [selectedMonthInfo, setSelectedMonthInfo] = useState<{
    memberName: string;
    monthLabel: string;
    year: number;
    payments: PublicMemberPaymentItem[];
  } | null>(null);

  useEffect(() => {
    let summaryReady = false;
    let ledgerReady = false;
    setLoading(true);
    setLoadError(null);
    const markDone = () => {
      if (summaryReady && ledgerReady) setLoading(false);
    };

    const unsubSummary = onSnapshot(
      doc(db, 'public_summary', 'overview'),
      (snap) => {
        if (snap.exists()) {
          setSummaryDoc(snap.data() as PublicSummary);
        } else {
          setSummaryDoc(null);
        }
        setLoadError(null);
        summaryReady = true;
        markDone();
      },
      (err) => {
        console.warn('Public summary read error:', err);
        setLoadError('Data laporan publik belum dapat dimuat. Silakan coba muat ulang.');
        summaryReady = true;
        markDone();
      }
    );

    const unsubLedger = onSnapshot(
      query(collection(db, 'public_ledger'), orderBy('date', 'desc'), limit(400)),
      (snap) => {
        setLedger(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<PublicLedgerEntry, 'id'>) }))
        );
        setLoadError(null);
        ledgerReady = true;
        markDone();
      },
      (err) => {
        console.warn('Public ledger read error:', err);
        setLoadError('Belum dapat memuat rincian transaksi publik. Silakan coba muat ulang.');
        ledgerReady = true;
        markDone();
      }
    );

    const unsubMembers = onSnapshot(
      query(collection(db, 'public_members'), orderBy('fullName', 'asc'), limit(400)),
      (snap) => {
        setPublicMembers(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<PublicMemberEntry, 'id'>) }))
        );
      },
      (err) => {
        console.warn('Public members read error:', err);
      }
    );

    return () => {
      unsubSummary();
      unsubLedger();
      unsubMembers();
    };
  }, [retryTick]);

  const filteredMembers = useMemo(() => {
    const q = memberSearch.trim().toLowerCase();
    return publicMembers.filter((m) => {
      if (memberPayFilter === 'paid' && m.totalPaid <= 0) return false;
      if (memberPayFilter === 'unpaid' && m.totalPaid > 0) return false;
      if (q) {
        return (
          m.fullName.toLowerCase().includes(q) ||
          m.memberCode.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [publicMembers, memberSearch, memberPayFilter]);

  const matrixYear = selectedMatrixYear ?? (summaryDoc?.fiscalYear || new Date().getFullYear());

  const yearOptions = useMemo(() => {
    const years = new Set<number>([
      new Date().getFullYear(),
      summaryDoc?.fiscalYear || new Date().getFullYear(),
    ]);
    publicMembers.forEach((m) => {
      m.payments.forEach((p) => {
        const matchDate = p.paymentDate?.slice(0, 4);
        if (matchDate && /^20\d{2}$/.test(matchDate)) {
          years.add(Number(matchDate));
        }
        const matchPeriod = p.period?.match(/\b(20\d{2})\b/);
        if (matchPeriod) {
          years.add(Number(matchPeriod[1]));
        }
      });
    });
    return Array.from(years).sort((a, b) => b - a);
  }, [publicMembers, summaryDoc?.fiscalYear]);

  const initialBalance = Number(summaryDoc?.initialBalance) || 0;

  // Compute live global totals from public_ledger + initialBalance (fallback to summaryDoc)
  const totals = useMemo(() => {
    let totalIncome = 0;
    let totalExpense = 0;
    ledger.forEach((tx) => {
      if (tx.type === 'income') totalIncome += Number(tx.amount) || 0;
      else totalExpense += Number(tx.amount) || 0;
    });

    if (ledger.length === 0 && summaryDoc) {
      totalIncome = Number(summaryDoc.totalIncome) || 0;
      totalExpense = Number(summaryDoc.totalExpense) || 0;
    }

    return {
      initialBalance,
      totalIncome,
      totalExpense,
      currentBalance: initialBalance + totalIncome - totalExpense,
    };
  }, [ledger, summaryDoc, initialBalance]);

  // Available months for selector (always include current month + all months in ledger)
  const monthOptions = useMemo(() => {
    const set = new Set<string>([currentYearMonth()]);
    ledger.forEach((tx) => {
      if (tx.date && tx.date.length >= 7) set.add(tx.date.slice(0, 7));
    });
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [ledger]);

  // Monthly filtered ledger & opening/closing balance for selected month
  const monthlyData = useMemo(() => {
    const isAll = selectedMonth === 'ALL';
    let openingBalance = initialBalance;

    if (!isAll) {
      ledger.forEach((tx) => {
        if (tx.date.slice(0, 7) < selectedMonth) {
          openingBalance += tx.type === 'income' ? tx.amount : -tx.amount;
        }
      });
    }

    const q = search.trim().toLowerCase();
    const inPeriod = ledger.filter((tx) => {
      if (!isAll && !tx.date.startsWith(selectedMonth)) return false;
      return true;
    });

    let periodIncome = 0;
    let periodExpense = 0;
    inPeriod.forEach((tx) => {
      if (tx.type === 'income') periodIncome += tx.amount;
      else periodExpense += tx.amount;
    });

    const filteredRows = inPeriod.filter((tx) => {
      if (typeFilter !== 'all' && tx.type !== typeFilter) return false;
      if (q) {
        return (
          tx.title.toLowerCase().includes(q) ||
          tx.categoryName.toLowerCase().includes(q) ||
          tx.transactionId.toLowerCase().includes(q) ||
          (tx.description || '').toLowerCase().includes(q)
        );
      }
      return true;
    });

    return {
      openingBalance,
      periodIncome,
      periodExpense,
      closingBalance: openingBalance + periodIncome - periodExpense,
      rows: filteredRows,
      periodCount: inPeriod.length,
    };
  }, [ledger, initialBalance, selectedMonth, typeFilter, search]);

  // 6+ month trend chart
  const trendSeries = useMemo(() => {
    const monthsSet = new Set<string>();
    const now = new Date();
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      monthsSet.add(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
    }
    ledger.forEach((tx) => {
      if (tx.date && tx.date.length >= 7) monthsSet.add(tx.date.slice(0, 7));
    });

    const sorted = Array.from(monthsSet).sort().slice(-8);
    const firstMonth = sorted[0] || '0000-00';
    let runningBalance = initialBalance;
    ledger.forEach((tx) => {
      if (tx.date.slice(0, 7) < firstMonth) {
        runningBalance += tx.type === 'income' ? tx.amount : -tx.amount;
      }
    });

    return sorted.map((ym) => {
      let pemasukan = 0;
      let pengeluaran = 0;
      ledger.forEach((tx) => {
        if (tx.date.startsWith(ym)) {
          if (tx.type === 'income') pemasukan += tx.amount;
          else pengeluaran += tx.amount;
        }
      });
      runningBalance += pemasukan - pengeluaran;
      return {
        label: getShortMonthLabel(ym),
        pemasukan,
        pengeluaran,
        saldo: runningBalance,
      };
    });
  }, [ledger, initialBalance]);

  const appName = summaryDoc?.appName || 'REMAKO DABORIBO';
  const appSubtitle = summaryDoc?.appSubtitle || 'Sistem Informasi Keuangan Online';
  const logoUrl = summaryDoc?.logoUrl || APP_LOGO_URL;
  const periodLabel =
    selectedMonth === 'ALL' ? 'Semua Periode' : formatMonthYearID(selectedMonth);

  return (
    <div className="min-h-screen bg-[#F8FAF7] flex flex-col">
      {/* Clean 3-Zone Top Bar */}
      <header className="h-16 bg-white/95 backdrop-blur border-b border-[#E5E7EB] sticky top-0 z-30 no-print">
        <div className="max-w-[1280px] mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-6">
          <div className="flex items-center gap-2.5 min-w-0 shrink-0">
            <div className="w-9 h-9 rounded-xl bg-white border border-[#E5E7EB] flex items-center justify-center overflow-hidden shrink-0">
              <img
                src={logoUrl}
                alt={`Logo ${appName}`}
                referrerPolicy="no-referrer"
                className="w-7 h-7 object-contain"
                onError={(e) => {
                  (e.currentTarget as HTMLImageElement).src = APP_LOGO_URL;
                }}
              />
            </div>
            <span className="text-base font-bold font-display tracking-tight text-[#365314] whitespace-nowrap">
              {appName}
            </span>
          </div>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-[#4B5563]">
            <a href="#ringkasan-saldo" className="hover:text-[#365314] transition-colors whitespace-nowrap shrink-0">
              Saldo Kas
            </a>
            <a href="#grafik-bulanan" className="hover:text-[#365314] transition-colors whitespace-nowrap shrink-0">
              Grafik Bulanan
            </a>
            <a href="#rincian-laporan" className="hover:text-[#365314] transition-colors whitespace-nowrap shrink-0">
              Rincian Transaksi
            </a>
            <a href="#daftar-iuran-anggota" className="hover:text-[#365314] transition-colors whitespace-nowrap shrink-0">
              Anggota &amp; Iuran
            </a>
          </nav>

          <button
            type="button"
            onClick={onOpenAdmin}
            className="inline-flex items-center gap-2 px-4 py-2 bg-[#65A30D] hover:bg-[#365314] text-white text-xs font-semibold rounded-xl transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            {isAdminSignedIn ? (
              <>
                <LayoutDashboard className="w-3.5 h-3.5" />
                Dashboard Admin
              </>
            ) : (
              <>
                <LogIn className="w-3.5 h-3.5" />
                Login Admin
              </>
            )}
          </button>
        </div>
      </header>

      {/* Print-only Header */}
      <div className="print-only max-w-[1280px] mx-auto w-full px-6 pt-6 pb-4 border-b-2 border-[#365314] mb-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <img src={logoUrl} alt="Logo" className="w-12 h-12 object-contain" />
            <div>
              <h1 className="text-lg font-bold text-[#365314]">{summaryDoc?.organizationName || appName}</h1>
              <p className="text-xs text-[#4B5563]">{appSubtitle}</p>
            </div>
          </div>
          <div className="text-right text-[11px] text-[#6B7280]">
            <p className="font-semibold text-[#1F2937]">Laporan Saldo &amp; Bulanan</p>
            <p>Periode: {periodLabel}</p>
            <p>Dicetak: {formatDateID(todayISO())}</p>
          </div>
        </div>
      </div>

      {/* Main Content */}
      <main className="flex-1 max-w-[1280px] mx-auto w-full px-4 sm:px-6 py-8 space-y-7">
        {/* Hero Title & Month Filter */}
        <section id="ringkasan-saldo" className="flex flex-col md:flex-row md:items-end justify-between gap-4 scroll-mt-24">
          <div className="max-w-2xl">
            <p className="text-xs font-medium text-[#65A30D]">
              {appSubtitle} · Transparansi Keuangan Publik
            </p>
            <h1 className="text-3xl sm:text-4xl font-bold font-display tracking-tight text-[#1F2937] mt-1 text-balance">
              Laporan Saldo &amp; Bulanan
            </h1>
            <p className="text-sm text-[#6B7280] mt-2 leading-relaxed">
              Pantau posisi saldo kas serta arus pemasukan dan pengeluaran {summaryDoc?.organizationName || appName} secara terbuka.
              {summaryDoc?.updatedAt && (
                <span> Pembaruan terakhir: {formatTimestampID(summaryDoc.updatedAt)}.</span>
              )}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 no-print shrink-0">
            <div className="relative">
              <Calendar className="w-4 h-4 text-[#65A30D] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <select
                aria-label="Pilih bulan laporan"
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(e.target.value)}
                className="pl-9 pr-4 py-2.5 text-xs font-semibold text-[#1F2937] bg-white border border-[#E5E7EB] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#A3E635] cursor-pointer"
              >
                <option value="ALL">Semua Bulan</option>
                {monthOptions.map((ym) => (
                  <option key={ym} value={ym}>
                    {formatMonthYearID(ym)}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 bg-white border border-[#E5E7EB] hover:bg-[#F9FAFB] text-[#374151] text-xs font-medium rounded-xl transition-colors cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              Cetak
            </button>
          </div>
        </section>

        {loadError && (
          <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-800 flex items-center justify-between gap-3">
            <span>{loadError}</span>
            <button
              type="button"
              onClick={() => setRetryTick((n) => n + 1)}
              className="px-3 py-1 bg-white border border-amber-300 rounded-lg font-semibold text-amber-900 hover:bg-amber-100 transition-colors cursor-pointer shrink-0"
            >
              Coba Lagi
            </button>
          </div>
        )}

        {/* Primary Balance Summary Grid */}
        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-[#365314] border border-[#365314] text-white rounded-2xl p-5 print-card">
            <div className="flex items-start justify-between gap-2">
              <p className="text-xs font-medium text-[#D9F99D]">Saldo Kas Saat Ini</p>
              <div className="w-9 h-9 rounded-xl bg-[#A3E635] text-[#365314] flex items-center justify-center shrink-0">
                <Wallet className="w-4 h-4" />
              </div>
            </div>
            {loading ? (
              <div className="h-8 w-40 bg-white/20 rounded-lg animate-pulse mt-3" />
            ) : (
              <p className="text-2xl sm:text-[26px] font-bold font-display tabular-nums mt-2.5 tracking-tight">
                {formatRupiah(totals.currentBalance)}
              </p>
            )}
            <p className="text-xs text-white/75 mt-1.5 tabular-nums">
              Saldo awal {formatRupiah(totals.initialBalance)}
            </p>
          </div>

          <div className="bg-white border border-[#E5E7EB] rounded-2xl p-5 print-card">
            <div className="flex items-start justify-between gap-2">
              <p className="text-xs font-medium text-[#6B7280]">Total Pemasukan</p>
              <div className="w-9 h-9 rounded-xl bg-[#F4FBE8] text-[#65A30D] flex items-center justify-center shrink-0">
                <TrendingUp className="w-4 h-4" />
              </div>
            </div>
            {loading ? (
              <div className="h-8 w-36 bg-[#F3F4F6] rounded-lg animate-pulse mt-3" />
            ) : (
              <p className="text-2xl font-bold font-display tabular-nums text-[#65A30D] mt-2.5">
                {formatRupiah(totals.totalIncome)}
              </p>
            )}
            <p className="text-xs text-[#6B7280] mt-1.5 tabular-nums">
              Akumulasi keseluruhan
            </p>
          </div>

          <div className="bg-white border border-[#E5E7EB] rounded-2xl p-5 print-card">
            <div className="flex items-start justify-between gap-2">
              <p className="text-xs font-medium text-[#6B7280]">Total Pengeluaran</p>
              <div className="w-9 h-9 rounded-xl bg-red-50 text-red-600 flex items-center justify-center shrink-0">
                <TrendingDown className="w-4 h-4" />
              </div>
            </div>
            {loading ? (
              <div className="h-8 w-36 bg-[#F3F4F6] rounded-lg animate-pulse mt-3" />
            ) : (
              <p className="text-2xl font-bold font-display tabular-nums text-red-600 mt-2.5">
                {formatRupiah(totals.totalExpense)}
              </p>
            )}
            <p className="text-xs text-[#6B7280] mt-1.5 tabular-nums">
              Akumulasi keseluruhan
            </p>
          </div>

          <div className="bg-white border border-[#E5E7EB] rounded-2xl p-5 print-card">
            <div className="flex items-start justify-between gap-2">
              <p className="text-xs font-medium text-[#6B7280]">Saldo Akhir ({periodLabel})</p>
              <div className="w-9 h-9 rounded-xl bg-[#F4FBE8] text-[#365314] flex items-center justify-center shrink-0">
                <ReceiptText className="w-4 h-4" />
              </div>
            </div>
            {loading ? (
              <div className="h-8 w-36 bg-[#F3F4F6] rounded-lg animate-pulse mt-3" />
            ) : (
              <p className="text-2xl font-bold font-display tabular-nums text-[#365314] mt-2.5">
                {formatRupiah(monthlyData.closingBalance)}
              </p>
            )}
            <p className="text-xs text-[#6B7280] mt-1.5 tabular-nums">
              Awal periode {formatRupiah(monthlyData.openingBalance)}
            </p>
          </div>
        </section>

        {/* Monthly Snapshot Strip */}
        <section className="bg-white border border-[#E5E7EB] rounded-2xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 print-card">
          <div>
            <h2 className="text-sm font-semibold text-[#1F2937]">
              Ringkasan Periode: {periodLabel}
            </h2>
            <p className="text-xs text-[#6B7280] mt-0.5">
              {monthlyData.periodCount} transaksi tercatat pada periode yang dipilih.
            </p>
          </div>
          <div className="grid grid-cols-3 gap-5 sm:gap-10 text-left md:text-right">
            <div>
              <p className="text-[11px] text-[#6B7280]">Pemasukan</p>
              <p className="text-sm font-bold tabular-nums text-[#65A30D]">
                {formatRupiah(monthlyData.periodIncome)}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-[#6B7280]">Pengeluaran</p>
              <p className="text-sm font-bold tabular-nums text-red-600">
                {formatRupiah(monthlyData.periodExpense)}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-[#6B7280]">Selisih Bersih</p>
              <p
                className={`text-sm font-bold tabular-nums ${
                  monthlyData.periodIncome - monthlyData.periodExpense >= 0
                    ? 'text-[#365314]'
                    : 'text-red-700'
                }`}
              >
                {monthlyData.periodIncome - monthlyData.periodExpense >= 0 ? '+' : ''}
                {formatRupiah(monthlyData.periodIncome - monthlyData.periodExpense)}
              </p>
            </div>
          </div>
        </section>

        {/* Charts */}
        <section id="grafik-bulanan" className="grid grid-cols-1 lg:grid-cols-2 gap-5 scroll-mt-24">
          <SectionCard
            title="Pemasukan & Pengeluaran Bulanan"
            subtitle="Perbandingan arus kas masuk dan keluar per bulan"
          >
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={trendSeries} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#F3F4F6" vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 12, fill: '#6B7280' }} axisLine={false} tickLine={false} />
                  <YAxis tickFormatter={formatRupiahCompact} tick={{ fontSize: 11, fill: '#6B7280' }} axisLine={false} tickLine={false} width={68} />
                  <Tooltip
                    formatter={(value: unknown) => formatRupiah(Number(value))}
                    contentStyle={{ borderRadius: '12px', border: '1px solid #E5E7EB', fontSize: '12px' }}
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
            subtitle="Akumulasi saldo dari bulan ke bulan"
          >
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={trendSeries} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                  <defs>
                    <linearGradient id="publicSaldoGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#A3E635" stopOpacity={0.45} />
                      <stop offset="95%" stopColor="#A3E635" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#F3F4F6" vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 12, fill: '#6B7280' }} axisLine={false} tickLine={false} />
                  <YAxis tickFormatter={formatRupiahCompact} tick={{ fontSize: 11, fill: '#6B7280' }} axisLine={false} tickLine={false} width={68} />
                  <Tooltip
                    formatter={(value: unknown) => formatRupiah(Number(value))}
                    contentStyle={{ borderRadius: '12px', border: '1px solid #E5E7EB', fontSize: '12px' }}
                  />
                  <Area
                    type="monotone"
                    dataKey="saldo"
                    name="Saldo Kas"
                    stroke="#365314"
                    strokeWidth={2.2}
                    fill="url(#publicSaldoGrad)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </SectionCard>
        </section>

        {/* Public Transaction Ledger */}
        <section id="rincian-laporan" className="scroll-mt-24">
          <SectionCard
            title={`Rincian Transaksi — ${periodLabel}`}
            subtitle="Data publik yang telah disanitasi tanpa menampilkan informasi pribadi anggota atau email admin"
            noPadding
            right={
              <div className="flex flex-wrap items-center gap-2 no-print">
                <div className="inline-flex items-center gap-1 p-1 bg-[#F3F4F6] rounded-xl">
                  {(
                    [
                      { id: 'all', label: 'Semua' },
                      { id: 'income', label: 'Masuk' },
                      { id: 'expense', label: 'Keluar' },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setTypeFilter(tab.id)}
                      className={`px-3 py-1 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                        typeFilter === tab.id
                          ? 'bg-white text-[#365314] shadow-sm'
                          : 'text-[#6B7280] hover:text-[#1F2937]'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-[#9CA3AF] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    placeholder="Cari transaksi..."
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    className="pl-8 pr-3 py-1.5 text-xs bg-[#F9FAFB] border border-[#E5E7EB] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#A3E635] focus:bg-white w-44 sm:w-52"
                  />
                </div>
              </div>
            }
          >
            {!loading && monthlyData.rows.length === 0 ? (
              <EmptyState
                icon={ReceiptText}
                title="Belum ada transaksi pada periode ini"
                description="Transaksi yang dicatat oleh administrator akan tampil secara otomatis pada laporan saldo dan bulanan ini."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm min-w-[680px]">
                  <thead>
                    <tr className="border-b border-[#E5E7EB] bg-[#F9FAFB] text-left text-xs font-medium text-[#6B7280]">
                      <th className="px-5 py-3">Tanggal</th>
                      <th className="px-4 py-3">Uraian Transaksi</th>
                      <th className="px-4 py-3">Kategori</th>
                      <th className="px-4 py-3">Metode</th>
                      <th className="px-4 py-3 text-right">Pemasukan</th>
                      <th className="px-5 py-3 text-right">Pengeluaran</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F3F4F6]">
                    {loading ? (
                      Array.from({ length: 4 }).map((_, i) => (
                        <tr key={i}>
                          <td colSpan={6} className="px-5 py-4">
                            <div className="h-4 bg-[#F3F4F6] rounded animate-pulse" />
                          </td>
                        </tr>
                      ))
                    ) : (
                      monthlyData.rows.map((tx) => (
                        <tr key={tx.id} className="hover:bg-[#F8FAF7] transition-colors">
                          <td className="px-5 py-3.5 text-xs text-[#6B7280] whitespace-nowrap">
                            {formatDateID(tx.date)}
                          </td>
                          <td className="px-4 py-3.5">
                            <div className="flex items-center gap-2.5">
                              <div
                                className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 no-print ${
                                  tx.type === 'income'
                                    ? 'bg-[#F0F9DE] text-[#65A30D]'
                                    : 'bg-red-50 text-red-600'
                                }`}
                              >
                                {tx.type === 'income' ? (
                                  <ArrowDownRight className="w-3.5 h-3.5" />
                                ) : (
                                  <ArrowUpRight className="w-3.5 h-3.5" />
                                )}
                              </div>
                              <div className="min-w-0">
                                <p className="text-sm font-medium text-[#1F2937] truncate max-w-[260px]">
                                  {tx.title}
                                </p>
                                {tx.description && (
                                  <p className="text-[11px] text-[#6B7280] truncate max-w-[260px]">
                                    {tx.description}
                                  </p>
                                )}
                              </div>
                            </div>
                          </td>
                          <td className="px-4 py-3.5 text-xs text-[#4B5563]">
                            {tx.categoryName}
                          </td>
                          <td className="px-4 py-3.5 text-xs text-[#6B7280]">
                            {tx.paymentMethod}
                          </td>
                          <td className="px-4 py-3.5 text-xs font-semibold text-right tabular-nums text-[#65A30D] whitespace-nowrap">
                            {tx.type === 'income' ? formatRupiah(tx.amount) : '-'}
                          </td>
                          <td className="px-5 py-3.5 text-xs font-semibold text-right tabular-nums text-red-600 whitespace-nowrap">
                            {tx.type === 'expense' ? formatRupiah(tx.amount) : '-'}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                  {!loading && monthlyData.rows.length > 0 && (
                    <tfoot>
                      <tr className="bg-[#F8FAF7] border-t border-[#E5E7EB] font-bold text-xs">
                        <td colSpan={4} className="px-5 py-3 text-right text-[#1F2937]">
                          TOTAL ({periodLabel})
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums text-[#65A30D]">
                          {formatRupiah(monthlyData.periodIncome)}
                        </td>
                        <td className="px-5 py-3 text-right tabular-nums text-red-600">
                          {formatRupiah(monthlyData.periodExpense)}
                        </td>
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>
            )}
          </SectionCard>
        </section>

        {/* Public Members & 12-Month Annual Dues Matrix Section */}
        <section id="daftar-iuran-anggota" className="scroll-mt-24">
          <SectionCard
            title="Daftar Anggota & Rincian Tanggal Bayar Iuran"
            subtitle={`Total ${publicMembers.length} anggota terdaftar · Klik kotak bulan atau tombol rincian untuk melihat tanggal pembayaran iuran`}
            noPadding
            right={
              <div className="flex flex-wrap items-center gap-2 no-print">
                <div className="relative">
                  <Calendar className="w-3.5 h-3.5 text-[#65A30D] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <select
                    aria-label="Pilih tahun iuran anggota"
                    value={matrixYear}
                    onChange={(e) => setSelectedMatrixYear(Number(e.target.value))}
                    className="pl-8 pr-3 py-1.5 text-xs font-semibold text-[#1F2937] bg-white border border-[#E5E7EB] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#A3E635] cursor-pointer"
                  >
                    {yearOptions.map((yr) => (
                      <option key={yr} value={yr}>
                        Tahun {yr}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="inline-flex items-center gap-1 p-1 bg-[#F3F4F6] rounded-xl">
                  {(
                    [
                      { id: 'all', label: 'Semua' },
                      { id: 'paid', label: 'Sudah Bayar' },
                      { id: 'unpaid', label: 'Belum Bayar' },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setMemberPayFilter(tab.id)}
                      className={`px-3 py-1 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                        memberPayFilter === tab.id
                          ? 'bg-white text-[#365314] shadow-sm'
                          : 'text-[#6B7280] hover:text-[#1F2937]'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-[#9CA3AF] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    placeholder="Cari nama anggota..."
                    value={memberSearch}
                    onChange={(e) => setMemberSearch(e.target.value)}
                    className="pl-8 pr-3 py-1.5 text-xs bg-[#F9FAFB] border border-[#E5E7EB] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#A3E635] focus:bg-white w-44 sm:w-52"
                  />
                </div>
              </div>
            }
          >
            <MemberDuesMatrix
              mode="public"
              members={filteredMembers}
              year={matrixYear}
              monthlyTargetAmount={summaryDoc?.monthlyDueAmount || 0}
              onViewMember={(id) => {
                const found = publicMembers.find((m) => m.id === id) || null;
                setSelectedPublicMember(found);
              }}
              onSelectMonthCell={(member, _mIdx, monthLabel, monthPayments) => {
                setSelectedMonthInfo({
                  memberName: member.fullName,
                  monthLabel,
                  year: matrixYear,
                  payments: monthPayments,
                });
              }}
            />
          </SectionCard>
        </section>

        {/* Member Full Payment History Modal */}
        <Modal
          open={Boolean(selectedPublicMember)}
          onClose={() => setSelectedPublicMember(null)}
          title={selectedPublicMember?.fullName || 'Rincian Iuran Anggota'}
          subtitle={
            selectedPublicMember
              ? `${selectedPublicMember.memberCode} · Status anggota: ${selectedPublicMember.status}`
              : undefined
          }
          maxWidth="max-w-2xl"
        >
          {selectedPublicMember && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 bg-[#F8FAF7] border border-[#E5E7EB] rounded-xl p-4 text-xs">
                <div>
                  <p className="text-[#6B7280]">Total Iuran Terbayar</p>
                  <p className="text-sm font-bold text-[#65A30D] tabular-nums mt-0.5">
                    {formatRupiah(selectedPublicMember.totalPaid)}
                  </p>
                </div>
                <div>
                  <p className="text-[#6B7280]">Tanggal Bayar Terakhir</p>
                  <p className="font-semibold text-[#1F2937] tabular-nums mt-0.5">
                    {selectedPublicMember.lastPaymentDate
                      ? formatDateID(selectedPublicMember.lastPaymentDate)
                      : 'Belum ada'}
                  </p>
                </div>
                <div className="col-span-2 sm:col-span-1">
                  <p className="text-[#6B7280]">Riwayat Tercatat</p>
                  <p className="font-semibold text-[#365314] tabular-nums mt-0.5">
                    {selectedPublicMember.payments.length} transaksi
                  </p>
                </div>
              </div>

              {selectedPublicMember.payments.length === 0 ? (
                <p className="py-6 text-xs text-[#6B7280] text-center border border-dashed border-[#E5E7EB] rounded-xl">
                  Belum ada catatan pembayaran iuran untuk {selectedPublicMember.fullName}.
                </p>
              ) : (
                <div className="overflow-x-auto border border-[#E5E7EB] rounded-xl">
                  <table className="w-full text-xs min-w-[500px]">
                    <thead>
                      <tr className="border-b border-[#E5E7EB] bg-[#F9FAFB] text-left font-medium text-[#6B7280]">
                        <th className="px-4 py-2.5">Tanggal Bayar</th>
                        <th className="px-4 py-2.5">Jenis Iuran</th>
                        <th className="px-4 py-2.5">Periode</th>
                        <th className="px-4 py-2.5 text-right">Tagihan</th>
                        <th className="px-4 py-2.5 text-right">Dibayar</th>
                        <th className="px-4 py-2.5">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F3F4F6]">
                      {selectedPublicMember.payments.map((pay, pIdx) => (
                        <tr key={pIdx}>
                          <td className="px-4 py-2.5 font-medium text-[#1F2937] whitespace-nowrap tabular-nums">
                            {pay.amountPaid > 0 && pay.paymentDate
                              ? formatDateID(pay.paymentDate)
                              : 'Belum dibayar'}
                          </td>
                          <td className="px-4 py-2.5 text-[#374151]">{pay.dueName}</td>
                          <td className="px-4 py-2.5 text-[#6B7280]">{pay.period}</td>
                          <td className="px-4 py-2.5 text-right tabular-nums text-[#4B5563]">
                            {formatRupiah(pay.amountDue)}
                          </td>
                          <td className="px-4 py-2.5 text-right font-semibold tabular-nums text-[#65A30D]">
                            {formatRupiah(pay.amountPaid)}
                          </td>
                          <td className="px-4 py-2.5 whitespace-nowrap">
                            <span
                              className={`inline-flex items-center gap-1 font-semibold ${
                                pay.status === 'Lunas'
                                  ? 'text-[#65A30D]'
                                  : pay.status === 'Sebagian'
                                  ? 'text-amber-600'
                                  : 'text-red-600'
                              }`}
                            >
                              {pay.status === 'Lunas' ? (
                                <CheckCircle2 className="w-3.5 h-3.5" />
                              ) : pay.status === 'Sebagian' ? (
                                <Clock className="w-3.5 h-3.5" />
                              ) : (
                                <AlertCircle className="w-3.5 h-3.5" />
                              )}
                              {pay.status}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </Modal>

        {/* Clicked Month Cell Detail Modal */}
        <Modal
          open={Boolean(selectedMonthInfo)}
          onClose={() => setSelectedMonthInfo(null)}
          title={
            selectedMonthInfo
              ? `Iuran ${selectedMonthInfo.monthLabel} ${selectedMonthInfo.year}`
              : 'Detail Iuran Bulanan'
          }
          subtitle={selectedMonthInfo?.memberName}
          maxWidth="max-w-lg"
        >
          {selectedMonthInfo && (
            <div className="space-y-3">
              {selectedMonthInfo.payments.length === 0 ? (
                <div className="p-5 rounded-xl bg-[#F8FAF7] border border-dashed border-[#E5E7EB] text-center">
                  <AlertCircle className="w-6 h-6 text-[#9CA3AF] mx-auto mb-2" />
                  <p className="text-xs font-medium text-[#374151]">
                    Belum ada catatan pembayaran untuk bulan {selectedMonthInfo.monthLabel}{' '}
                    {selectedMonthInfo.year}.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-[#F3F4F6] border border-[#E5E7EB] rounded-xl overflow-hidden">
                  {selectedMonthInfo.payments.map((pay, idx) => (
                    <div key={idx} className="p-4 flex items-center justify-between gap-3 text-xs bg-white">
                      <div>
                        <p className="font-semibold text-[#1F2937]">{pay.dueName}</p>
                        <p className="text-[#6B7280] mt-0.5 tabular-nums">
                          Periode: {pay.period} ·{' '}
                          {pay.amountPaid > 0 && pay.paymentDate
                            ? `Dibayar ${formatDateID(pay.paymentDate)}`
                            : 'Belum dibayar'}
                        </p>
                      </div>
                      <div className="text-right tabular-nums shrink-0">
                        <p className="font-bold text-[#65A30D]">{formatRupiah(pay.amountPaid)}</p>
                        <p
                          className={`font-semibold mt-0.5 ${
                            pay.status === 'Lunas'
                              ? 'text-[#65A30D]'
                              : pay.status === 'Sebagian'
                              ? 'text-amber-600'
                              : 'text-red-600'
                          }`}
                        >
                          {pay.status}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </Modal>
      </main>

      {/* Public Footer */}
      <footer className="bg-white border-t border-[#E5E7EB] py-5 px-4 sm:px-6 text-xs text-[#6B7280] no-print">
        <div className="max-w-[1280px] mx-auto flex flex-wrap items-center justify-between gap-2">
          <span>{summaryDoc?.footerText || `${appName} · ${appSubtitle}`}</span>
          <span>Tahun Buku {summaryDoc?.fiscalYear || new Date().getFullYear()} · Laporan Publik</span>
        </div>
      </footer>
    </div>
  );
}
