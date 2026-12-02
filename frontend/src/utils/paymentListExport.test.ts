import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Campaign } from '../api/campaigns';
import type { LedgerRow, LedgerSummary } from '../api/payments';
import { buildPaymentRows, describePaymentFilters, exportPaymentListExcel, formatDrawNumbers } from './paymentListExport';

const writer = vi.hoisted(() => ({ toFile: vi.fn(), writeXlsxFile: vi.fn() }));
vi.mock('write-excel-file/browser', () => ({ default: writer.writeXlsxFile }));

const campaign: Campaign = {
  id: 'campaign-id', name: 'Lucky fest -2026', durationMonths: 5, drawCount: 10,
  totalAmountPaise: 300_000, perDrawAmountPaise: 30_000, status: 'ACTIVE',
};

function row(overrides: Partial<LedgerRow> = {}): LedgerRow {
  return {
    id: `r-${Math.random()}`, kind: 'PAYMENT', paidOn: '2026-11-19T18:30:00.000Z', createdAt: '2026-11-20T05:00:00.000Z',
    participant: { id: 'p', participantNumber: 1042, name: 'Asha Ramanathan' },
    amountPaise: 150_000, drawNumbers: [1, 2, 3, 4, 5], method: 'CASH', reference: null,
    collector: { type: 'AGENT', id: 'a', name: 'Anita K' }, status: 'RECORDED',
    ...overrides,
  };
}

const summary: LedgerSummary = {
  collectedPaise: 180_000, paymentCount: 2, voidedCount: 1,
  awaiting: { count: 1, amountPaise: 60_000 },
  byMethod: { CASH: 150_000, UPI: 30_000, BANK_TRANSFER: 0, OTHER: 0 },
};

describe('payments list export (AC-PMT-9, AC-PMT-10)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    writer.writeXlsxFile.mockReturnValue({ toFile: writer.toFile });
  });

  it('formats draw numbers as compact ranges', () => {
    expect(formatDrawNumbers([3, 1, 2, 5])).toBe('1–3, 5');
    expect(formatDrawNumbers([2, 4])).toBe('2, 4');
    expect(formatDrawNumbers([7])).toBe('7');
  });

  it('AC-PMT-9 keeps list order and labels Office, voided and awaiting rows', () => {
    const rows = buildPaymentRows([
      row({ kind: 'REQUEST', status: 'AWAITING_APPROVAL', amountPaise: 60_000, drawNumbers: [] }),
      row(),
      row({ collector: { type: 'OFFICE' }, status: 'VOIDED', method: 'BANK_TRANSFER', amountPaise: 30_000, drawNumbers: [2] }),
    ]);
    expect(rows.map((item) => [item.status, item.collector, item.draws, item.amountRupees])).toEqual([
      ['Awaiting approval', 'Anita K', '—', 600],
      ['Recorded', 'Anita K', '1–5', 1500],
      ['Voided', 'Office', '2', 300],
    ]);
    expect(rows[1].paidOn).toBe('20 Nov 2026');
    expect(rows[2].method).toBe('Bank transfer');
  });

  it('AC-PMT-10 describes the filters, or "All payments"', () => {
    expect(describePaymentFilters({})).toBe('All payments');
    expect(describePaymentFilters({ serial: '1042', drawNumber: 3, agent: 'Office', from: '2026-11-18', to: '2026-11-25' }))
      .toBe('ID number 1042 · Draw 3 · Collected by Office · Paid from 2026-11-18 to 2026-11-25');
  });

  it('AC-PMT-10 writes a Payments sheet and export details with totals and a dated file name', async () => {
    await exportPaymentListExcel([row()], summary, campaign, { drawNumber: 3 }, new Date('2026-11-25T06:00:00.000Z'));
    const [sheets] = writer.writeXlsxFile.mock.calls[0];
    expect(sheets.map((sheet: { sheet: string }) => sheet.sheet)).toEqual(['Payments', 'Export details']);
    const details = sheets[1].data.map((line: unknown[]) => line.map((cell) => (typeof cell === 'object' && cell ? (cell as { value: unknown }).value : cell)));
    expect(details).toEqual(expect.arrayContaining([
      ['Campaign', 'Lucky fest -2026'],
      ['Filters', 'Draw 3'],
      ['Records', 1],
      ['Collected (₹)', 1800],
      ['  Cash (₹)', 1500],
      ['Voided (not counted)', 1],
    ]));
    expect(writer.toFile).toHaveBeenCalledWith('payments-lucky-fest-2026-2026-11-25.xlsx');
  });
});
