import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import { formatDateID, formatRupiah, todayISO } from './format';
import {
  computeMemberMatrixRows,
  MATRIX_MONTHS,
  type MatrixMemberRow,
} from '../components/MemberDuesMatrix';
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

  // Closing balance footer callout & 3-column signature block
  const pageHeight = doc.internal.pageSize.getHeight();
  const orgName = payload.settings.organizationName || 'REMAKO DABORIBO';
  const lastTableY =
    (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 120;

  let calloutY = lastTableY + 9;
  const sigCardHeight = 52;
  const needsNewPage = calloutY + 10 + sigCardHeight > pageHeight - 16;

  if (needsNewPage) {
    doc.addPage();
    calloutY = 22;
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(54, 83, 20);
  doc.text(
    `Saldo Akhir Periode: ${formatRupiah(payload.closingBalance)}`,
    pageWidth - 14,
    calloutY,
    { align: 'right' }
  );

  // Elegant 3-column signature card matching the REMAKO DABORIBO light lime-green theme
  const sigX = 14;
  const sigW = pageWidth - 28;
  const sigY = calloutY + 8;

  // Card background & border
  doc.setFillColor(250, 253, 247);
  doc.setDrawColor(217, 230, 195);
  doc.setLineWidth(0.35);
  doc.roundedRect(sigX, sigY, sigW, sigCardHeight, 2.5, 2.5, 'FD');

  // Slim top accent bar
  doc.setFillColor(101, 163, 13);
  doc.rect(sigX + 0.5, sigY, sigW - 1, 1.4, 'F');

  // Card header strip
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(54, 83, 20);
  doc.text('PENGESAHAN LAPORAN KEUANGAN', sigX + 5, sigY + 7);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.2);
  doc.setTextColor(107, 114, 128);
  doc.text(`Tanggal: ${formatDateID(todayISO())}`, sigX + sigW - 5, sigY + 7, { align: 'right' });

  doc.setDrawColor(229, 231, 235);
  doc.setLineWidth(0.25);
  doc.line(sigX + 4, sigY + 9.8, sigX + sigW - 4, sigY + 9.8);

  const colW = sigW / 2;
  const signers = [
    {
      role: 'SEKRETARIS',
      name: 'Ujang',
      sub: `Sekretaris · ${orgName}`,
      accent: [101, 163, 13] as [number, number, number],
      signature: 'ujang' as const,
    },
    {
      role: 'BENDAHARA',
      name: 'Toif M.',
      sub: `Bendahara · ${orgName}`,
      accent: [54, 83, 20] as [number, number, number],
      signature: 'toif' as const,
    },
  ];

  const drawDummySignature = (kind: 'ujang' | 'toif', cx: number, baselineY: number) => {
    doc.setDrawColor(30, 41, 59);
    doc.setLineWidth(0.55);
    doc.setLineCap('round');
    doc.setLineJoin('round');

    if (kind === 'ujang') {
      // Stylized cursive signature stroke for Ujang
      doc.lines(
        [
          [1.5, 6.2, 4.5, 6.8, 6.2, -1.6],
          [1.1, -3.4, 2.4, 4.4, 4.1, 2.1],
          [2.4, -4.2, 4.6, -2.4, 5.6, 1.4],
          [2.0, 2.4, 5.2, 1.6, 9.2, -1.1],
        ],
        cx - 13,
        baselineY - 8.5,
        [1, 1],
        'S',
        false
      );
      // Flowing underline flourish
      doc.setLineWidth(0.4);
      doc.lines(
        [[6, -0.4, 14, -1.3, 21.5, -2.1]],
        cx - 10,
        baselineY - 1.8,
        [1, 1],
        'S',
        false
      );
    } else {
      // Stylized cursive signature stroke for Toif M.
      // Top crossbar of T
      doc.lines(
        [[4.8, -1.1, 9.6, -0.7, 12.8, -1.5]],
        cx - 14.5,
        baselineY - 11.2,
        [1, 1],
        'S',
        false
      );
      // Main flowing stem + loops
      doc.lines(
        [
          [-1.5, 4.4, -3.4, 8.2, -1.0, 9.2],
          [2.2, 0.8, 3.8, -5.2, 5.6, -4.2],
          [1.7, 1.0, 1.1, 5.0, 3.5, 4.0],
          [2.2, -1.0, 3.4, -7.0, 5.1, -6.0],
          [1.4, 0.8, -0.4, 6.8, 1.9, 5.8],
          [2.7, -1.2, 4.4, -4.0, 7.0, -2.6],
        ],
        cx - 8.2,
        baselineY - 11.2,
        [1, 1],
        'S',
        false
      );
      doc.setFillColor(30, 41, 59);
      doc.circle(cx + 14.8, baselineY - 4.2, 0.45, 'F');
    }
  };

  signers.forEach((signer, idx) => {
    const colStartX = sigX + idx * colW;
    const centerX = colStartX + colW / 2;

    // Subtle vertical divider between columns
    if (idx > 0) {
      doc.setDrawColor(229, 231, 235);
      doc.setLineWidth(0.25);
      doc.line(colStartX, sigY + 13.5, colStartX, sigY + sigCardHeight - 5);
    }

    // Role title
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(signer.accent[0], signer.accent[1], signer.accent[2]);
    doc.text(signer.role, centerX, sigY + 16, { align: 'center' });

    // Stylized dummy signature above the underline
    const lineY = sigY + 35.5;
    drawDummySignature(signer.signature, centerX, lineY - 0.8);

    // Crisp underline with small endpoint dots
    const lineHalfW = 24;
    doc.setDrawColor(signer.accent[0], signer.accent[1], signer.accent[2]);
    doc.setLineWidth(0.45);
    doc.line(centerX - lineHalfW, lineY, centerX + lineHalfW, lineY);
    doc.setFillColor(signer.accent[0], signer.accent[1], signer.accent[2]);
    doc.circle(centerX - lineHalfW, lineY, 0.55, 'F');
    doc.circle(centerX + lineHalfW, lineY, 0.55, 'F');

    // Signer Name
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(31, 41, 55);
    doc.text(signer.name, centerX, sigY + 41.5, { align: 'center' });

    // Subtitle
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.8);
    doc.setTextColor(107, 114, 128);
    doc.text(signer.sub, centerX, sigY + 46, { align: 'center', maxWidth: colW - 10 });
  });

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

export interface MembersMatrixPDFPayload {
  settings: AppSettings;
  members: MatrixMemberRow[];
  year: number;
  monthlyTargetAmount: number;
  generatedBy: string;
}

export async function exportMembersMatrixToPDF(payload: MembersMatrixPDFPayload): Promise<void> {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const logoData = await loadImageAsDataUrl(payload.settings.logoUrl);

  // Header brand block matching the main financial report PDF
  doc.setFillColor(248, 250, 247);
  doc.rect(0, 0, pageWidth, 28, 'F');
  doc.setDrawColor(101, 163, 13);
  doc.setLineWidth(0.6);
  doc.line(12, 28, pageWidth - 12, 28);

  let textStartX = 12;
  if (logoData) {
    try {
      doc.addImage(logoData, 'PNG', 12, 5, 18, 18);
      textStartX = 34;
    } catch {
      textStartX = 12;
    }
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13.5);
  doc.setTextColor(54, 83, 20);
  doc.text(payload.settings.organizationName || 'REMAKO DABORIBO', textStartX, 12.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(75, 85, 99);
  doc.text(payload.settings.appSubtitle || 'Sistem Informasi Keuangan Online', textStartX, 17.5);
  if (payload.settings.address || payload.settings.contactPhone) {
    const contact = [payload.settings.address, payload.settings.contactPhone]
      .filter(Boolean)
      .join(' · ');
    doc.setFontSize(7.5);
    doc.text(contact, textStartX, 22);
  }

  // Right-aligned print metadata
  doc.setFontSize(8);
  doc.setTextColor(107, 114, 128);
  doc.text(`Tanggal Cetak: ${formatDateID(todayISO())}`, pageWidth - 12, 12, { align: 'right' });
  doc.text(`Dicetak oleh: ${payload.generatedBy}`, pageWidth - 12, 17, { align: 'right' });

  // Title & subtitle
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(31, 41, 55);
  doc.text(`Daftar Anggota & Rekap Iuran Tahun ${payload.year}`, 12, 36.5);

  const computedRows = computeMemberMatrixRows(
    payload.members,
    payload.year,
    payload.monthlyTargetAmount
  );

  const totalMembers = computedRows.length;
  const totalLunas12 = computedRows.filter((r) => r.missingMonths === 0).length;
  const totalPaidAll = computedRows.reduce((s, r) => s + r.totalPaidYear, 0);
  const totalRemainingAll = computedRows.reduce((s, r) => s + r.remainingAmount, 0);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(107, 114, 128);
  doc.text(
    'Diurutkan berdasarkan peringkat iuran terbanyak & lunas (klasemen)',
    12,
    41.5
  );

  // Compact 4-box summary bar
  const boxY = 45.5;
  const boxW = (pageWidth - 24 - 9) / 4;
  const summaryItems = [
    { label: 'Total Anggota', value: `${totalMembers} Orang`, color: [31, 41, 55] },
    { label: 'Lunas 12 Bulan', value: `${totalLunas12} Orang`, color: [101, 163, 13] },
    { label: 'Total Terbayar', value: formatRupiah(totalPaidAll), color: [54, 83, 20] },
    { label: 'Total Sisa Kurang', value: formatRupiah(totalRemainingAll), color: [185, 28, 28] },
  ];

  summaryItems.forEach((item, idx) => {
    const x = 12 + idx * (boxW + 3);
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(229, 231, 235);
    doc.setLineWidth(0.3);
    doc.roundedRect(x, boxY, boxW, 14.5, 2, 2, 'FD');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.setTextColor(107, 114, 128);
    doc.text(item.label, x + 3.5, boxY + 5.2);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(item.color[0], item.color[1], item.color[2]);
    doc.text(item.value, x + 3.5, boxY + 11.2);
  });

  // 12-Month Matrix Table
  const headRow = [
    'Rank',
    'Nama Anggota',
    ...MATRIX_MONTHS.map((m) => m.short),
    'Terbayar',
    'Sisa Kurang',
    'Status',
  ];

  const bodyRows = computedRows.map((row, idx) => [
    String(idx + 1),
    `${row.member.fullName} (${row.paidMonthsCount}/12)`,
    ...row.cells.map((c) => (c.status === 'lunas' ? 'L' : c.status === 'sebagian' ? 'S' : '-')),
    formatRupiah(row.totalPaidYear),
    formatRupiah(row.remainingAmount),
    row.missingMonths === 0 ? 'Lunas 12 Bln' : `Kurang ${row.missingMonths} Bln`,
  ]);

  const monthColStyles: Record<number, { cellWidth: number; halign: 'center' }> = {};
  for (let i = 0; i < 12; i++) {
    monthColStyles[2 + i] = { cellWidth: 11.5, halign: 'center' };
  }

  autoTable(doc, {
    startY: 64.5,
    head: [headRow],
    body:
      bodyRows.length > 0
        ? bodyRows
        : [['-', 'Belum ada data anggota.', ...Array(12).fill('-'), '-', '-', '-']],
    styles: {
      fontSize: 7.4,
      cellPadding: 2.3,
      textColor: [31, 41, 55],
      lineColor: [229, 231, 235],
      lineWidth: 0.15,
      valign: 'middle',
    },
    headStyles: {
      fillColor: [54, 83, 20],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      halign: 'center',
      fontSize: 7.2,
    },
    columnStyles: {
      0: { cellWidth: 11, halign: 'center', fontStyle: 'bold' },
      1: { cellWidth: 46, halign: 'left' },
      ...monthColStyles,
      14: { cellWidth: 25, halign: 'right', fontStyle: 'bold' },
      15: { cellWidth: 25, halign: 'right', fontStyle: 'bold' },
      16: { cellWidth: 24, halign: 'center' },
    },
    didParseCell: (data) => {
      if (data.section === 'body') {
        const colIdx = data.column.index;
        const val = String(data.cell.raw || '');
        if (colIdx >= 2 && colIdx <= 13) {
          if (val === 'L') {
            data.cell.styles.fillColor = [236, 247, 217];
            data.cell.styles.textColor = [54, 83, 20];
            data.cell.styles.fontStyle = 'bold';
          } else if (val === 'S') {
            data.cell.styles.fillColor = [254, 243, 199];
            data.cell.styles.textColor = [146, 64, 14];
            data.cell.styles.fontStyle = 'bold';
          } else {
            data.cell.styles.textColor = [156, 163, 175];
          }
        } else if (colIdx === 14) {
          data.cell.styles.textColor = [101, 163, 13];
        } else if (colIdx === 15) {
          const isZero = val === 'Rp0' || val === 'Rp 0';
          data.cell.styles.textColor = isZero ? [101, 163, 13] : [185, 28, 28];
        } else if (colIdx === 16) {
          if (val === 'Lunas 12 Bln') {
            data.cell.styles.textColor = [54, 83, 20];
            data.cell.styles.fontStyle = 'bold';
          } else {
            data.cell.styles.textColor = [180, 83, 9];
          }
        }
      }
    },
    margin: { left: 12, right: 12 },
  });

  // Simple legend below the table (NO signatures as requested)
  const finalY =
    (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 120;
  if (finalY + 8 < doc.internal.pageSize.getHeight() - 12) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(107, 114, 128);
    doc.text('Keterangan kolom bulan:   L = Lunas   ·   S = Sebagian   ·   - = Belum Bayar', 12, finalY + 6.5);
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
      doc.internal.pageSize.getHeight() - 7,
      { align: 'center' }
    );
  }

  doc.save(`daftar-anggota-iuran-${payload.year}-${todayISO()}.pdf`);
}
