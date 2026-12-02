import type { jsPDF as JsPDFDocument } from 'jspdf';
import type { Campaign } from '../api/campaigns';
import type { LedgerRow, LedgerSummary, PaymentMethod } from '../api/payments';
import { dateInIndia, excelHeaderCell, exportFileName, inrText } from './exportFiles';

// Payments module exports (08-payments-module.md AC-PMT-9/10), built like the winners export.

export const methodLabels: Record<PaymentMethod, string> = { CASH: 'Cash', UPI: 'UPI', BANK_TRANSFER: 'Bank transfer', OTHER: 'Other' };
export const statusLabels: Record<LedgerRow['status'], string> = { RECORDED: 'Recorded', VOIDED: 'Voided', AWAITING_APPROVAL: 'Awaiting approval' };

/** Readable filter labels, as chosen on screen (draw number, agent name), for the export header. */
export type PaymentFilterLabels = {
  serial?: string;
  name?: string;
  drawNumber?: number;
  agent?: string;
  from?: string;
  to?: string;
};

export function describePaymentFilters(filters: PaymentFilterLabels): string {
  const parts = [
    filters.serial ? `ID number ${filters.serial}` : '',
    filters.name ? `Name contains "${filters.name}"` : '',
    filters.drawNumber ? `Draw ${filters.drawNumber}` : '',
    filters.agent ? `Collected by ${filters.agent}` : '',
    filters.from || filters.to ? `Paid ${filters.from ? `from ${filters.from}` : ''}${filters.from && filters.to ? ' ' : ''}${filters.to ? `to ${filters.to}` : ''}` : '',
  ].filter(Boolean);
  return parts.length ? parts.join(' · ') : 'All payments';
}

/** Draw numbers as compact ranges: [1,2,3,5] -> "1–3, 5". */
export function formatDrawNumbers(drawNumbers: number[]): string {
  const sorted = [...drawNumbers].sort((a, b) => a - b);
  const ranges: string[] = [];
  for (let index = 0; index < sorted.length; index += 1) {
    const start = sorted[index];
    while (index + 1 < sorted.length && sorted[index + 1] === sorted[index] + 1) index += 1;
    ranges.push(start === sorted[index] ? String(start) : `${start}–${sorted[index]}`);
  }
  return ranges.join(', ');
}

export const collectorName = (row: LedgerRow) => (row.collector.type === 'AGENT' ? row.collector.name : 'Office');
const paidOnText = (row: LedgerRow) => dateInIndia(row.paidOn, false);

export type PaymentExportRow = {
  paidOn: string;
  serial: number;
  name: string;
  amountRupees: number;
  draws: string;
  method: string;
  reference: string;
  collector: string;
  status: string;
};

/** Rows in list order (the server's order); awaiting rows keep their label (AC-PMT-9). */
export function buildPaymentRows(rows: LedgerRow[]): PaymentExportRow[] {
  return rows.map((row) => ({
    paidOn: paidOnText(row),
    serial: row.participant.participantNumber,
    name: row.participant.name,
    amountRupees: row.amountPaise / 100,
    draws: row.drawNumbers.length ? formatDrawNumbers(row.drawNumbers) : '—',
    method: methodLabels[row.method] ?? row.method,
    reference: row.reference ?? '',
    collector: collectorName(row),
    status: statusLabels[row.status],
  }));
}

function totalLines(summary: LedgerSummary): [string, number][] {
  return [
    ['Collected (₹)', summary.collectedPaise / 100],
    ...(Object.keys(methodLabels) as PaymentMethod[]).map((method) => [`  ${methodLabels[method]} (₹)`, summary.byMethod[method] / 100] as [string, number]),
  ];
}

export async function exportPaymentListExcel(rows: LedgerRow[], summary: LedgerSummary, campaign: Campaign, filters: PaymentFilterLabels, now = new Date()) {
  const { default: writeXlsxFile } = await import('write-excel-file/browser');
  const data = buildPaymentRows(rows);
  const headers = ['Paid on (IST)', 'ID number', 'Name', 'Amount (₹)', 'Draws', 'Method', 'Reference', 'Collected by', 'Status'];
  const paymentSheet = [
    headers.map((value) => ({ value, ...excelHeaderCell })),
    ...data.map((row) => [
      row.paidOn,
      { value: row.serial, type: Number },
      row.name,
      { value: row.amountRupees, type: Number, format: '#,##0.00' },
      row.draws,
      row.method,
      row.reference,
      row.collector,
      row.status,
    ]),
  ];
  const detailsSheet = [
    [{ value: 'Lucky Draw payments export', fontWeight: 'bold' as const }, ''],
    ['Campaign', campaign.name],
    ['Filters', describePaymentFilters(filters)],
    ['Records', { value: data.length, type: Number }],
    ['Payments counted', { value: summary.paymentCount, type: Number }],
    ...totalLines(summary).map(([label, value]) => [label, { value, type: Number, format: '#,##0.00' }]),
    ['Voided (not counted)', { value: summary.voidedCount, type: Number }],
    ['Awaiting approval (not counted)', `${summary.awaiting.count} · ${inrText(summary.awaiting.amountPaise / 100)}`],
    ['Generated (IST)', dateInIndia(now)],
  ];
  await writeXlsxFile([
    { sheet: 'Payments', data: paymentSheet, stickyRowsCount: 1, columns: [14, 10, 24, 14, 12, 14, 22, 18, 18].map((width) => ({ width })) },
    { sheet: 'Export details', data: detailsSheet, columns: [{ width: 30 }, { width: 60 }] },
  ]).toFile(exportFileName('payments', campaign.name, 'xlsx', now));
}

export async function exportPaymentListPdf(rows: LedgerRow[], summary: LedgerSummary, campaign: Campaign, filters: PaymentFilterLabels, now = new Date()) {
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')]);
  const data = buildPaymentRows(rows);
  const document = new jsPDF({ unit: 'pt', format: 'a4', orientation: 'landscape' });
  const pageWidth = document.internal.pageSize.getWidth();
  const pageHeight = document.internal.pageSize.getHeight();
  const margin = 36;
  const methods = (Object.keys(methodLabels) as PaymentMethod[]).map((method) => `${methodLabels[method]} ${inrText(summary.byMethod[method] / 100)}`).join(' · ');

  document.setFont('helvetica', 'bold');
  document.setFontSize(16);
  document.setTextColor('#04692f');
  document.text(`Payments · ${campaign.name}`, margin, 44);
  document.setFont('helvetica', 'normal');
  document.setFontSize(9);
  document.setTextColor('#4a574e');
  document.text(`${describePaymentFilters(filters)} · ${data.length} ${data.length === 1 ? 'record' : 'records'} · Collected ${inrText(summary.collectedPaise / 100)} (${summary.paymentCount} payments)`, margin, 61);
  document.text(`${methods} · Voided ${summary.voidedCount} · Awaiting approval ${summary.awaiting.count} (${inrText(summary.awaiting.amountPaise / 100)}), not counted`, margin, 74);
  document.setTextColor('#718078');
  document.text(`Generated ${dateInIndia(now)} · Asia/Kolkata`, margin, 87);
  document.setDrawColor('#dfe7df');
  document.line(margin, 96, pageWidth - margin, 96);

  autoTable(document, {
    startY: 106,
    head: [['PAID ON', 'ID', 'NAME', 'AMOUNT', 'DRAWS', 'METHOD', 'REFERENCE', 'COLLECTED BY', 'STATUS']],
    body: data.map((row) => [row.paidOn, String(row.serial), row.name, inrText(row.amountRupees), row.draws, row.method, row.reference || '—', row.collector, row.status]),
    theme: 'grid',
    styles: { font: 'helvetica', fontSize: 7.5, cellPadding: 3.5, textColor: [55, 67, 59], overflow: 'linebreak' },
    headStyles: { fillColor: [4, 105, 47], textColor: [255, 255, 255], fontStyle: 'bold', fontSize: 7 },
    alternateRowStyles: { fillColor: [247, 249, 246] },
    columnStyles: { 1: { halign: 'center', cellWidth: 40 }, 3: { halign: 'right' } },
    margin: { left: margin, right: margin, bottom: 36 },
  });

  const pageCount = (document as JsPDFDocument).getNumberOfPages();
  for (let page = 1; page <= pageCount; page += 1) {
    document.setPage(page);
    document.setFont('helvetica', 'normal');
    document.setFontSize(8);
    document.setTextColor('#89948c');
    document.text(`${campaign.name} payments · Page ${page} of ${pageCount}`, margin, pageHeight - 18);
  }
  document.save(exportFileName('payments', campaign.name, 'pdf', now));
}
