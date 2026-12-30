import React, { useMemo, useState } from 'react';
import { ShieldCheck, Search, Lock } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { EmptyState, SectionCard } from '../components/UI';
import { formatTimestampID, getAuditActionLabel } from '../lib/format';

export function AuditLogsPage() {
  const { auditLogs } = useApp();
  const [search, setSearch] = useState('');
  const [actionFilter, setActionFilter] = useState('');

  const availableActions = useMemo(() => {
    const set = new Set<string>();
    auditLogs.forEach((l) => set.add(l.action));
    return Array.from(set).sort();
  }, [auditLogs]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return auditLogs.filter((log) => {
      if (actionFilter && log.action !== actionFilter) return false;
      if (q) {
        return (
          log.adminName.toLowerCase().includes(q) ||
          log.adminEmail.toLowerCase().includes(q) ||
          log.summary.toLowerCase().includes(q) ||
          getAuditActionLabel(log.action).toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [auditLogs, search, actionFilter]);

  return (
    <div className="space-y-5 animate-fade-in">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-[#1F2937]">Aktivitas Administrator</h2>
          <p className="text-xs text-[#6B7280] mt-0.5">
            Riwayat perubahan bersifat permanen (immutable) dan tidak dapat diedit atau dihapus.
          </p>
        </div>
        <div className="inline-flex items-center gap-1.5 text-xs font-medium text-[#365314] bg-[#F0F9DE] px-3 py-1.5 rounded-xl shrink-0">
          <Lock className="w-3.5 h-3.5" />
          Dilindungi Audit Trail
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white border border-[#E5E7EB] rounded-2xl p-4 flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#9CA3AF] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Cari admin, email, atau deskripsi aktivitas..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-9 pr-3 py-2 text-xs bg-[#F9FAFB] border border-[#E5E7EB] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#A3E635] focus:bg-white"
          />
        </div>
        <select
          value={actionFilter}
          onChange={(e) => setActionFilter(e.target.value)}
          className="px-3 py-2 text-xs bg-white border border-[#E5E7EB] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#A3E635]"
        >
          <option value="">Semua Jenis Aktivitas</option>
          {availableActions.map((act) => (
            <option key={act} value={act}>
              {getAuditActionLabel(act)}
            </option>
          ))}
        </select>
      </div>

      <SectionCard noPadding>
        {filtered.length === 0 ? (
          <EmptyState
            icon={ShieldCheck}
            title="Belum ada catatan aktivitas"
            description="Setiap login, perubahan transaksi, iuran, anggota, pengaturan, dan ekspor laporan akan tercatat otomatis di sini."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm min-w-[740px]">
              <thead>
                <tr className="border-b border-[#E5E7EB] bg-[#F9FAFB] text-left text-xs font-medium text-[#6B7280]">
                  <th className="px-5 py-3">Waktu</th>
                  <th className="px-4 py-3">Administrator</th>
                  <th className="px-4 py-3">Jenis Aktivitas</th>
                  <th className="px-4 py-3">Entitas</th>
                  <th className="px-5 py-3">Rincian Perubahan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F3F4F6]">
                {filtered.map((log) => (
                  <tr key={log.id} className="hover:bg-[#F8FAF7]">
                    <td className="px-5 py-3.5 text-xs text-[#6B7280] whitespace-nowrap tabular-nums">
                      {formatTimestampID(log.createdAt)}
                    </td>
                    <td className="px-4 py-3.5">
                      <p className="text-xs font-semibold text-[#1F2937]">{log.adminName}</p>
                      <p className="text-[11px] text-[#6B7280]">{log.adminEmail}</p>
                    </td>
                    <td className="px-4 py-3.5 text-xs font-semibold text-[#365314] whitespace-nowrap">
                      {getAuditActionLabel(log.action)}
                    </td>
                    <td className="px-4 py-3.5 text-xs text-[#6B7280] font-mono">
                      {log.entityType}
                    </td>
                    <td className="px-5 py-3.5 text-xs text-[#374151] leading-relaxed">
                      {log.summary}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </SectionCard>
    </div>
  );
}
