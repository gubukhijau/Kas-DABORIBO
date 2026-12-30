import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import { formatDateID, formatRupiah, todayISO } from './format';
import type {
  AppSettings,
  Category,
  DueRecord,
  MemberRecord,
  PaymentRecord,
  TransactionRecord,
} from '../types';

export interface FinancialReportPayload {
  title: string;
  periodLabel: string;
  settings: AppSettings;
  categories: Category[];
  transactions: TransactionRecord[];
  openingBalance: number;
  totalIncome: number;
  totalExpense: number;
  closingBalance: number;
  generatedBy: string;
}

async function loadImageAsDataUrl(src: string): Promise<string | null> {
  try {
    return await new Promise((resolve) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        try {
          const canvas = document.createElement('canvas');
          canvas.width = img.naturalWidth || 160;
          canvas.height = img.naturalHeight || 160;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve(null);
            return;
          }
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          ctx.drawImage(img, 0, 0);
          resolve(canvas.toDataURL('image/png'));
        } catch {
          resolve(null);
        }
      };
      img.onerror = () => resolve(null);
      img.src = src;
    });
  } catch {
    return null;
  }
}

export async function exportReportToPDF(payload: FinancialReportPayload): Promise<void> {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const logoData = await loadImageAsDataUrl(payload.settings.logoUrl);

  // Header brand block
  doc.setFillColor(248, 250, 247);
  doc.rect(0, 0, pageWidth, 34, 'F');
  doc.setDrawColor(101, 163, 13);
  doc.setLineWidth(0.6);
  doc.line(14, 34, pageWidth - 14, 34);

  let textStartX = 14;
  if (logoData) {
    try {
      doc.addImage(logoData, 'PNG', 14, 6, 20, 20);
      textStartX = 38;
    } catch {
      textStartX = 14;
    }
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.setTextColor(54, 83, 20);
  doc.text(payload.settings.organizationName || 'REMAKO DABORIBO', textStartX, 13);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(75, 85, 99);
  doc.text(payload.settings.appSubtitle || 'Sistem Informasi Keuangan Online', textStartX, 18.5);
  if (payload.settings.address || payload.settings.contactPhone) {
    const contact = [payload.settings.address, payload.settings.contactPhone]
      .filter(Boolean)
      .join(' · ');
    doc.setFontSize(8);
    doc.text(contact, textStartX, 23.5);
  }

  // Right-aligned print metadata
  doc.setFontSize(8);
  doc.setTextColor(107, 114, 128);
  doc.text(`Tanggal Cetak: ${formatDateID(todayISO())}`, pageWidth - 14, 13, { align: 'right' });
  doc.text(`Dicetak oleh: ${payload.generatedBy}`, pageWidth - 14, 18, { align: 'right' });

  // Report title & period
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(31, 41, 55);
  doc.text(payload.title, 14, 44);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(107, 114, 128);
  doc.text(`Periode Laporan: ${payload.periodLabel}`, 14, 49.5);

  // Financial summary grid (4 columns)
  const boxY = 55;
  const boxW = (pageWidth - 28 - 9) / 4;
  const summaryItems = [
    { label: 'Saldo Awal', value: formatRupiah(payload.openingBalance), color: [31, 41, 55] },
    { label: 'Total Pemasukan', value: formatRupiah(payload.totalIncome), color: [101, 163, 13] },
    { label: 'Total Pengeluaran', value: formatRupiah(payload.totalExpense), color: [185, 28, 28] },
    { label: 'Saldo Akhir', value: formatRupiah(payload.closingBalance), color: [54, 83, 20] },
  ];

  summaryItems.forEach((item, idx) => {
    const x = 14 + idx * (boxW + 3);
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(229, 231, 235);
    doc.setLineWidth(0.3);
    doc.roundedRect(x, boxY, boxW, 18, 2, 2, 'FD');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(107, 114, 128);
    doc.text(item.label, x + 3, boxY + 6.5);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(item.color[0], item.color[1], item.color[2]);
    doc.text(item.value, x + 3, boxY + 13.5);
  });

  // Transactions table
  const tableRows = payload.transactions.map((tx, index) => [
    String(index + 1),
    formatDateID(tx.date),
    tx.title,
    tx.type === 'income' ? formatRupiah(tx.amount) : '-',
    tx.type === 'expense' ? formatRupiah(tx.amount) : '-',
  ]);

  autoTable(doc, {
    startY: 79,
    head: [['No', 'Tanggal', 'Nama Transaksi', 'Pemasukan', 'Pengeluaran']],
    body: tableRows.length > 0 ? tableRows : [['-', '-', 'Belum ada transaksi pada periode ini.', '-', '-']],
    foot: [
      [
        '',
        '',
        'TOTAL',
        formatRupiah(payload.totalIncome),
        formatRupiah(payload.totalExpense),
      ],
    ],
    styles: {
      fontSize: 8.5,
      cellPadding: 3,
      textColor: [31, 41, 55],
      lineColor: [229, 231, 235],
      lineWidth: 0.15,
    },
    headStyles: {
      fillColor: [54, 83, 20],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
    },
    footStyles: {
      fillColor: [248, 250, 247],
      textColor: [31, 41, 55],
      fontStyle: 'bold',
    },
    columnStyles: {
      0: { cellWidth: 12, halign: 'center' },
      1: { cellWidth: 32 },
      3: { cellWidth: 34, halign: 'right' },
      4: { cellWidth: 34, halign: 'right' },
    },
    margin: { left: 14, right: 14 },
  });

  // Closing balance footer callout
  const finalY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 120;
  if (finalY < 260) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(54, 83, 20);
    doc.text(
      `Saldo Akhir Periode: ${formatRupiah(payload.closingBalance)}`,
      pageWidth - 14,
      finalY + 9,
      { align: 'right' }
    );
  }

  // Page numbering
  const pageCount = doc.getNumberOfPages();
  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(156, 163, 175);
    doc.text(
      `${payload.settings.footerText || 'REMAKO DABORIBO'} — Halaman ${i} dari ${pageCount}`,
      pageWidth / 2,
      doc.internal.pageSize.getHeight() - 8,
      { align: 'center' }
    );
  }

  const safeFile = payload.title.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  doc.save(`${safeFile}-${todayISO()}.pdf`);
}

export function exportReportToExcel(payload: FinancialReportPayload): void {
  const wb = XLSX.utils.book_new();

  // Summary Sheet
  const summaryData = [
    ['REMAKO DABORIBO — LAPORAN KEUANGAN'],
    ['Judul Laporan', payload.title],
    ['Periode', payload.periodLabel],
    ['Tanggal Cetak', formatDateID(todayISO())],
    ['Dicetak Oleh', payload.generatedBy],
    [],
    ['RINGKASAN KEUANGAN', 'NOMINAL (IDR)'],
    ['Saldo Awal', payload.openingBalance],
    ['Total Pemasukan', payload.totalIncome],
    ['Total Pengeluaran', payload.totalExpense],
    ['Saldo Akhir', payload.closingBalance],
    ['Jumlah Transaksi', payload.transactions.length],
  ];
  const wsSummary = XLSX.utils.aoa_to_sheet(summaryData);
  wsSummary['!cols'] = [{ wch: 30 }, { wch: 24 }];
  XLSX.utils.book_append_sheet(wb, wsSummary, 'Ringkasan');

  // Transactions Sheet
  const txRows = payload.transactions.map((tx, idx) => ({
    No: idx + 1,
    Tanggal: tx.date,
    'Tanggal (ID)': formatDateID(tx.date),
    'Nama Transaksi': tx.title,
    Keterangan: tx.description || '',
    'Pemasukan (IDR)': tx.type === 'income' ? tx.amount : 0,
    'Pengeluaran (IDR)': tx.type === 'expense' ? tx.amount : 0,
    'Dicatat Oleh': tx.createdByName || tx.createdBy,
  }));
  const wsTx = XLSX.utils.json_to_sheet(txRows);
  wsTx['!cols'] = [
    { wch: 5 },
    { wch: 12 },
    { wch: 18 },
    { wch: 30 },
    { wch: 36 },
    { wch: 16 },
    { wch: 16 },
    { wch: 22 },
  ];
  XLSX.utils.book_append_sheet(wb, wsTx, 'Transaksi');

  const safeFile = payload.title.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  XLSX.writeFile(wb, `${safeFile}-${todayISO()}.xlsx`);
}

export function exportFullBackupJSON(data: {
  settings: AppSettings;
  categories: Category[];
  transactions: TransactionRecord[];
  members: MemberRecord[];
  dues: DueRecord[];
  payments: PaymentRecord[];
}): void {
  const payload = {
    app: 'REMAKO DABORIBO',
    exportedAt: new Date().toISOString(),
    ...data,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `remako-daboribo-backup-${todayISO()}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

export function exportFullBackupExcel(data: {
  categories: Category[];
  transactions: TransactionRecord[];
  members: MemberRecord[];
  dues: DueRecord[];
  payments: PaymentRecord[];
}): void {
  const wb = XLSX.utils.book_new();

  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(
      data.transactions.map((t) => ({
        Tanggal: t.date,
        Judul: t.title,
        Keterangan: t.description,
        Nominal: t.amount,
        DicatatOleh: t.createdBy,
      }))
    ),
    'Transaksi'
  );

  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(
      data.members.map((m) => ({
        Kode: m.memberCode,
        Nama: m.fullName,
        WhatsApp: m.whatsapp,
        Alamat: m.address,
        TanggalGabung: m.joinDate,
        Status: m.status,
        Keterangan: m.notes || '',
      }))
    ),
    'Anggota'
  );

  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(
      data.dues.map((d) => ({
        Nama: d.name,
        Nominal: d.amount,
        Periode: d.period,
        Frekuensi: d.frequency,
        JatuhTempo: d.dueDate || '',
        Aktif: d.active ? 'Ya' : 'Tidak',
        Keterangan: d.description || '',
      }))
    ),
    'JenisIuran'
  );

  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(
      data.payments.map((p) => ({
        Pembayar: p.payerName,
        Periode: p.period,
        Tagihan: p.amountDue,
        Dibayar: p.amountPaid,
        Status: p.status,
        TanggalBayar: p.paymentDate,
        Catatan: p.notes || '',
      }))
    ),
    'PembayaranIuran'
  );

  XLSX.writeFile(wb, `remako-daboribo-backup-${todayISO()}.xlsx`);
}
