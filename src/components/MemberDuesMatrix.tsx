import React, { useMemo } from 'react';
import { Check, ChevronRight, Clock, CheckCircle2, Pencil, Trash2, Users } from 'lucide-react';
import { formatDateID, formatRupiah } from '../lib/format';
import { EmptyState } from './UI';
import type { MemberStatus, PublicMemberPaymentItem } from '../types';

export interface MatrixMemberRow {
  id: string;
  memberCode: string;
  fullName: string;
  status: MemberStatus;
  payments: PublicMemberPaymentItem[];
}

interface MemberDuesMatrixProps {
  members: MatrixMemberRow[];
  year: number;
  monthlyTargetAmount: number;
  mode: 'public' | 'admin';
  onViewMember: (memberId: string) => void;
  onEditMember?: (memberId: string) => void;
  onDeleteMember?: (memberId: string) => void;
  onSelectMonthCell?: (
    member: MatrixMemberRow,
    monthIndex: number,
    monthLabel: string,
    monthPayments: PublicMemberPaymentItem[]
  ) => void;
  emptyActionLabel?: string;
  onEmptyAction?: () => void;
}

export const MATRIX_MONTHS = [
  { short: 'JAN', full: 'Januari' },
  { short: 'FEB', full: 'Februari' },
  { short: 'MAR', full: 'Maret' },
  { short: 'APR', full: 'April' },
  { short: 'MEI', full: 'Mei' },
  { short: 'JUN', full: 'Juni' },
  { short: 'JUL', full: 'Juli' },
  { short: 'AGU', full: 'Agustus' },
  { short: 'SEP', full: 'September' },
  { short: 'OKT', full: 'Oktober' },
  { short: 'NOV', full: 'November' },
  { short: 'DES', full: 'Desember' },
] as const;

const MONTHS = MATRIX_MONTHS;

const MONTH_NAME_MATCHERS = [
  ['januari', 'january', 'jan'],
  ['februari', 'february', 'feb'],
  ['maret', 'march', 'mar'],
  ['april', 'apr'],
  ['mei', 'may'],
  ['juni', 'june', 'jun'],
  ['juli', 'july', 'jul'],
  ['agustus', 'august', 'agu', 'ags', 'aug'],
  ['september', 'sep', 'sept'],
  ['oktober', 'october', 'okt', 'oct'],
  ['november', 'nov'],
  ['desember', 'december', 'des', 'dec'],
];

/**
 * Extracts target year and month (0-11) from a payment record's period or paymentDate.
 */
function resolvePaymentMonth(pay: PublicMemberPaymentItem, targetYear: number): number | null {
  const period = (pay.period || '').trim().toLowerCase();

  // Pattern 1: YYYY-MM or YYYY-MM-DD
  const isoMatch = period.match(/^(\d{4})-(\d{2})/);
  if (isoMatch) {
    const pYear = Number(isoMatch[1]);
    const pMonth = Number(isoMatch[2]) - 1;
    if (pYear === targetYear && pMonth >= 0 && pMonth <= 11) {
      return pMonth;
    }
    return null;
  }

  // Pattern 2: Indonesian/English month name in period string
  const hasExplicitYear = period.match(/\b(20\d{2})\b/);
  const paymentDateYear = pay.paymentDate?.slice(0, 4);
  const inferredYear = hasExplicitYear ? Number(hasExplicitYear[1]) : Number(paymentDateYear);

  if (inferredYear === targetYear) {
    for (let m = 0; m < 12; m++) {
      if (MONTH_NAME_MATCHERS[m].some((token) => new RegExp(`\\b${token}\\b`, 'i').test(period))) {
        return m;
      }
    }
  }

  // Pattern 3: Fallback to paymentDate YYYY-MM-DD
  if (pay.paymentDate && pay.paymentDate.startsWith(`${targetYear}-`)) {
    const m = Number(pay.paymentDate.slice(5, 7)) - 1;
    if (m >= 0 && m <= 11) return m;
  }

  return null;
}

export interface ComputedMatrixCell {
  monthIndex: number;
  status: 'lunas' | 'sebagian' | 'belum';
  paid: number;
  due: number;
  dateLabel: string;
  payments: PublicMemberPaymentItem[];
}

export interface ComputedMatrixRow {
  member: MatrixMemberRow;
  cells: ComputedMatrixCell[];
  paidMonthsCount: number;
  partialMonthsCount: number;
  missingMonths: number;
  totalPaidYear: number;
  remainingAmount: number;
}

export function computeMemberMatrixRows(
  members: MatrixMemberRow[],
  year: number,
  monthlyTargetAmount: number
): ComputedMatrixRow[] {
  return members
    .map((member) => {
      const cells: ComputedMatrixCell[] = MONTHS.map((_, monthIndex) => ({
        monthIndex,
        status: 'belum',
        paid: 0,
        due: 0,
        dateLabel: '',
        payments: [],
      }));

      member.payments.forEach((pay) => {
        const mIdx = resolvePaymentMonth(pay, year);
        if (mIdx === null) return;
        const cell = cells[mIdx];
        cell.payments.push(pay);
        cell.paid += Number(pay.amountPaid) || 0;
        cell.due += Number(pay.amountDue) || 0;
      });

      let paidMonthsCount = 0;
      let partialMonthsCount = 0;
      let totalPaidYear = 0;

      cells.forEach((cell) => {
        totalPaidYear += cell.paid;
        const hasLunas = cell.payments.some((p) => p.status === 'Lunas');
        const effectiveDue = cell.due > 0 ? cell.due : monthlyTargetAmount;
        if (cell.payments.length > 0) {
          if (hasLunas || (effectiveDue > 0 && cell.paid >= effectiveDue)) {
            cell.status = 'lunas';
            paidMonthsCount += 1;
          } else if (cell.paid > 0) {
            cell.status = 'sebagian';
            partialMonthsCount += 1;
          }
          const latestPaid = cell.payments
            .filter((p) => p.amountPaid > 0 && p.paymentDate)
            .sort((a, b) => b.paymentDate.localeCompare(a.paymentDate))[0];
          cell.dateLabel = latestPaid ? formatDateID(latestPaid.paymentDate) : '';
        }
      });

      const annualTarget =
        monthlyTargetAmount > 0 ? monthlyTargetAmount * 12 : cells.reduce((s, c) => s + c.due, 0);
      const remainingAmount = Math.max(0, annualTarget - totalPaidYear);
      const missingMonths = Math.max(0, 12 - paidMonthsCount);

      return {
        member,
        cells,
        paidMonthsCount,
        partialMonthsCount,
        missingMonths,
        totalPaidYear,
        remainingAmount,
      };
    })
    .sort((a, b) => {
      if (b.paidMonthsCount !== a.paidMonthsCount) return b.paidMonthsCount - a.paidMonthsCount;
      if (b.totalPaidYear !== a.totalPaidYear) return b.totalPaidYear - a.totalPaidYear;
      if (b.partialMonthsCount !== a.partialMonthsCount)
        return b.partialMonthsCount - a.partialMonthsCount;
      return a.member.fullName.localeCompare(b.member.fullName, 'id');
    });
}

export function MemberDuesMatrix({
  members,
  year,
  monthlyTargetAmount,
  mode,
  onViewMember,
  onEditMember,
  onDeleteMember,
  onSelectMonthCell,
  emptyActionLabel,
  onEmptyAction,
}: MemberDuesMatrixProps) {
  const computedRows = useMemo(
    () => computeMemberMatrixRows(members, year, monthlyTargetAmount),
    [members, year, monthlyTargetAmount]
  );

  if (members.length === 0) {
    return (
      <EmptyState
        icon={Users}
        title="Belum ada data anggota"
        description="Daftar nama anggota beserta tabel iuran 12 bulan (Jan–Des) akan tampil otomatis setelah data anggota ditambahkan."
        actionLabel={emptyActionLabel}
        onAction={onEmptyAction}
      />
    );
  }

  return (
    <div>
      {/* Legend Bar (light lime-green theme matching reference layout) */}
      <div className="px-5 py-3 border-b border-[#F3F4F6] bg-[#FAFDF7] flex flex-wrap items-center justify-between gap-3 text-xs">
        <span className="text-[#6B7280] font-medium">
          Keterangan Status ({year}):
        </span>
        <div className="flex flex-wrap items-center gap-4">
          <span className="inline-flex items-center gap-1.5 text-[#365314] font-medium">
            <span className="w-2.5 h-2.5 rounded-full bg-[#65A30D]" />
            Lunas
          </span>
          <span className="inline-flex items-center gap-1.5 text-amber-700 font-medium">
            <span className="w-2.5 h-2.5 rounded-full bg-amber-400" />
            Sebagian
          </span>
          <span className="inline-flex items-center gap-1.5 text-[#6B7280] font-medium">
            <span className="w-2.5 h-2.5 rounded-full bg-[#D1D5DB]" />
            Belum Bayar
          </span>
        </div>
      </div>

      {/* Responsive 12-Month Matrix Table */}
      <div className="overflow-x-auto">
        <table className="w-full min-w-[1040px] border-collapse">
          <thead>
            <tr className="border-b border-[#E5E7EB] bg-[#F9FAFB] text-[11px] font-semibold text-[#6B7280] tracking-wide">
              <th className="px-5 py-3 text-left sticky left-0 bg-[#F9FAFB] z-10 min-w-[190px]">
                NAMA ANGGOTA
              </th>
              {MONTHS.map((m) => (
                <th key={m.short} className="px-1.5 py-3 text-center w-[42px]">
                  {m.short}
                </th>
              ))}
              <th className="px-4 py-3 text-right min-w-[108px]">TERBAYAR</th>
              <th className="px-4 py-3 text-right min-w-[116px]">SISA KURANG</th>
              <th className="px-4 py-3 text-center min-w-[138px]">STATUS</th>
              <th className="px-5 py-3 text-right min-w-[96px]">AKSI</th>
            </tr>
          </thead>

          <tbody className="divide-y divide-[#F3F4F6]">
            {computedRows.map(
              ({ member, cells, paidMonthsCount, missingMonths, totalPaidYear, remainingAmount }, index) => {
                const rank = index + 1;
                const hasPayment = paidMonthsCount > 0 || totalPaidYear > 0;
                const rankStyle =
                  hasPayment && rank === 1
                    ? 'bg-[#365314] text-[#A3E635] border border-[#365314]'
                    : hasPayment && rank === 2
                    ? 'bg-[#65A30D] text-white border border-[#65A30D]'
                    : hasPayment && rank === 3
                    ? 'bg-[#ECF7D9] text-[#365314] border border-[#BEF264]'
                    : 'bg-[#F3F4F6] text-[#6B7280] border border-[#E5E7EB]';

                return (
              <tr key={member.id} className="hover:bg-[#F8FAF7] transition-colors group">
                {/* Member Rank, Name & Compact Meta */}
                <td className="px-5 py-3.5 sticky left-0 bg-white group-hover:bg-[#F8FAF7] transition-colors z-10">
                  <button
                    type="button"
                    onClick={() => onViewMember(member.id)}
                    className="flex items-center gap-2.5 text-left cursor-pointer group/name focus:outline-none"
                  >
                    <span
                      title={`Peringkat ${rank}`}
                      className={`w-6 h-6 rounded-lg text-[11px] font-bold tabular-nums flex items-center justify-center shrink-0 ${rankStyle}`}
                    >
                      {rank}
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#1F2937] group-hover/name:text-[#365314] leading-snug truncate max-w-[165px] transition-colors">
                        {member.fullName}
                      </p>
                      <div className="flex items-center gap-1.5 mt-0.5 text-[11px] text-[#6B7280] tabular-nums">
                        <span className="font-medium text-[#365314]">
                          {member.status === 'Aktif' ? 'Anggota' : 'Nonaktif'}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{paidMonthsCount}/12 Bln</span>
                      </div>
                    </div>
                  </button>
                </td>

                {/* 12 Monthly Squares (JAN–DES) */}
                {cells.map((cell) => {
                  const monthObj = MONTHS[cell.monthIndex];
                  const tooltip =
                    cell.status === 'lunas'
                      ? `${monthObj.full} ${year} — Lunas${cell.dateLabel ? ` (${cell.dateLabel})` : ''} · ${formatRupiah(cell.paid)}`
                      : cell.status === 'sebagian'
                      ? `${monthObj.full} ${year} — Sebagian${cell.dateLabel ? ` (${cell.dateLabel})` : ''} · ${formatRupiah(cell.paid)}`
                      : `${monthObj.full} ${year} — Belum Bayar`;

                  return (
                    <td key={cell.monthIndex} className="px-1 py-3 text-center">
                      <button
                        type="button"
                        title={tooltip}
                        aria-label={tooltip}
                        onClick={() =>
                          onSelectMonthCell
                            ? onSelectMonthCell(member, cell.monthIndex, monthObj.full, cell.payments)
                            : onViewMember(member.id)
                        }
                        className={`w-7 h-7 mx-auto rounded-lg border flex items-center justify-center transition-all cursor-pointer ${
                          cell.status === 'lunas'
                            ? 'bg-[#65A30D] border-[#65A30D] text-white hover:bg-[#365314] hover:border-[#365314]'
                            : cell.status === 'sebagian'
                            ? 'bg-amber-100 border-amber-400 text-amber-800 hover:bg-amber-200'
                            : 'bg-[#F3F4F6] border-[#E5E7EB] text-[#9CA3AF] hover:border-[#A3E635] hover:bg-[#F4FBE8]'
                        }`}
                      >
                        {cell.status === 'lunas' ? (
                          <Check className="w-3.5 h-3.5 stroke-[2.6]" />
                        ) : cell.status === 'sebagian' ? (
                          <span className="text-[10px] font-bold">½</span>
                        ) : (
                          <span className="text-xs leading-none">-</span>
                        )}
                      </button>
                    </td>
                  );
                })}

                {/* Terbayar */}
                <td className="px-4 py-3.5 text-right text-xs font-bold tabular-nums text-[#65A30D] whitespace-nowrap">
                  {formatRupiah(totalPaidYear)}
                </td>

                {/* Sisa Kurang */}
                <td
                  className={`px-4 py-3.5 text-right text-xs font-bold tabular-nums whitespace-nowrap ${
                    remainingAmount > 0 ? 'text-red-600' : 'text-[#65A30D]'
                  }`}
                >
                  {formatRupiah(remainingAmount)}
                </td>

                {/* Status */}
                <td className="px-4 py-3.5 text-center whitespace-nowrap">
                  {missingMonths === 0 ? (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#F0F9DE] border border-[#BEF264] text-[11px] font-semibold text-[#365314]">
                      <CheckCircle2 className="w-3.5 h-3.5 text-[#65A30D]" />
                      Lunas 12 Bln
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-50 border border-amber-200 text-[11px] font-semibold text-amber-700 tabular-nums">
                      <Clock className="w-3.5 h-3.5 text-amber-600" />
                      Kurang {missingMonths} Bln
                    </span>
                  )}
                </td>

                {/* Actions */}
                <td className="px-5 py-3.5">
                  <div className="flex items-center justify-end gap-1">
                    <button
                      type="button"
                      onClick={() => onViewMember(member.id)}
                      title="Lihat rincian tanggal bayar"
                      aria-label={`Lihat rincian ${member.fullName}`}
                      className="w-7 h-7 rounded-lg bg-[#F3F4F6] hover:bg-[#E4F4C5] text-[#4B5563] hover:text-[#365314] flex items-center justify-center transition-colors cursor-pointer"
                    >
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                    {mode === 'admin' && onEditMember && (
                      <button
                        type="button"
                        onClick={() => onEditMember(member.id)}
                        title="Edit anggota"
                        aria-label={`Edit ${member.fullName}`}
                        className="w-7 h-7 rounded-lg bg-[#F3F4F6] hover:bg-[#F0F9DE] text-[#4B5563] hover:text-[#65A30D] flex items-center justify-center transition-colors cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                    )}
                    {mode === 'admin' && onDeleteMember && (
                      <button
                        type="button"
                        onClick={() => onDeleteMember(member.id)}
                        title="Hapus anggota"
                        aria-label={`Hapus ${member.fullName}`}
                        className="w-7 h-7 rounded-lg bg-[#F3F4F6] hover:bg-red-50 text-[#4B5563] hover:text-red-600 flex items-center justify-center transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </td>
              </tr>
                );
              }
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
