import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import PaymentsPage from './PaymentsPage';
import { listAgents } from '../../api/agents';
import { CampaignApiError, listCampaigns } from '../../api/campaigns';
import { exportPayments, getPaymentSummary, listPayments, type LedgerRow, type LedgerSummary } from '../../api/payments';
import { exportPaymentListExcel, exportPaymentListPdf } from '../../utils/paymentListExport';

vi.mock('../../api/campaigns', async (importOriginal) => ({ ...(await importOriginal<typeof import('../../api/campaigns')>()), listCampaigns: vi.fn() }));
vi.mock('../../api/agents', async (importOriginal) => ({ ...(await importOriginal<typeof import('../../api/agents')>()), listAgents: vi.fn() }));
vi.mock('../../api/payments', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../api/payments')>()),
  listPayments: vi.fn(),
  getPaymentSummary: vi.fn(),
  exportPayments: vi.fn(),
}));
vi.mock('../../utils/paymentListExport', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../utils/paymentListExport')>()),
  exportPaymentListExcel: vi.fn(),
  exportPaymentListPdf: vi.fn(),
}));

const campaign = { id: 'c1', name: 'Lucky fest -2026', durationMonths: 5, drawCount: 10, totalAmountPaise: 300_000, perDrawAmountPaise: 30_000, status: 'ACTIVE' };
const draws = [{ id: 'd1', drawNumber: 1 }, { id: 'd2', drawNumber: 2 }, { id: 'd3', drawNumber: 3 }];

function row(overrides: Partial<LedgerRow> = {}): LedgerRow {
  return {
    id: `r-${Math.random()}`, kind: 'PAYMENT', paidOn: '2026-11-19T18:30:00.000Z', createdAt: '2026-11-20T05:00:00.000Z',
    participant: { id: 'p1', participantNumber: 1042, name: 'Asha Ramanathan' },
    amountPaise: 150_000, drawNumbers: [1, 2, 3, 4, 5], method: 'CASH', reference: null,
    collector: { type: 'AGENT', id: 'a1', name: 'Anita K' }, status: 'RECORDED', ...overrides,
  };
}

function summary(overrides: Partial<LedgerSummary> = {}): LedgerSummary {
  return {
    collectedPaise: 180_000, paymentCount: 2, voidedCount: 1, awaiting: { count: 0, amountPaise: 0 },
    byMethod: { CASH: 150_000, UPI: 30_000, BANK_TRANSFER: 0, OTHER: 0 }, ...overrides,
  };
}

const page = (payments: LedgerRow[], total = payments.length, pageSize = 25) => ({ payments, pagination: { page: 1, pageSize, total, pageCount: Math.ceil(total / pageSize) } });

function renderPage(role: 'SUPER_ADMIN' | 'AGENT' = 'SUPER_ADMIN') {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={queryClient}><PaymentsPage role={role} /></QueryClientProvider>);
}

const lastListCall = () => vi.mocked(listPayments).mock.calls.at(-1)!;
const lastSummaryCall = () => vi.mocked(getPaymentSummary).mock.calls.at(-1)!;

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(listCampaigns).mockResolvedValue([campaign] as never);
  vi.mocked(listAgents).mockResolvedValue([{ id: 'a1', agentCode: 'AG-1001', name: 'Anita K', email: '', mobile: '', isActive: true }] as never);
  vi.mocked(getPaymentSummary).mockResolvedValue({ summary: summary(), draws });
  vi.mocked(listPayments).mockResolvedValue(page([
    row(),
    row({ id: 'office', participant: { id: 'p2', participantNumber: 1044, name: 'Bala' }, amountPaise: 30_000, drawNumbers: [1], collector: { type: 'OFFICE' } }),
    row({ id: 'voided', participant: { id: 'p2', participantNumber: 1044, name: 'Bala' }, amountPaise: 30_000, drawNumbers: [2, 4], method: 'UPI', status: 'VOIDED' }),
  ]));
});

describe('payments screen (AC-PMT-2..8)', () => {
  it('AC-PMT-2/7 lists one row per payment with compact draws, collector and status; voided rows struck through', async () => {
    renderPage();
    const table = await screen.findByRole('table');
    const rows = within(table).getAllByRole('row').slice(1);
    expect(rows.map((item) => within(item).getAllByRole('cell').map((cell) => cell.textContent))).toEqual([
      ['20 Nov 2026', '#1042', 'Asha Ramanathan', '₹1,500', '1–5', 'Cash', 'Anita K', 'Recorded'],
      ['20 Nov 2026', '#1044', 'Bala', '₹300', '1', 'Cash', 'Office', 'Recorded'],
      ['20 Nov 2026', '#1044', 'Bala', '₹300', '2, 4', 'UPI', 'Anita K', 'Voided'],
    ]);
    expect(rows[2]).toHaveClass('ledger-row', 'voided');
    expect(screen.queryByRole('button', { name: /record|void/i })).not.toBeInTheDocument();
  });

  it('AC-PMT-8 shows the tiles from the server summary', async () => {
    renderPage();
    const tiles = within(await screen.findByRole('region', { name: 'Payment totals' }));
    expect(await tiles.findByText('₹1,800')).toBeInTheDocument();
    expect(tiles.getByText('2 payments · 1 voided, not counted')).toBeInTheDocument();
    expect(tiles.getByText('0 requests')).toBeInTheDocument();
    expect(tiles.getByText('Cash').nextSibling).toHaveTextContent('₹1,500');
    expect(tiles.getByText('UPI').nextSibling).toHaveTextContent('₹300');
  });

  it('AC-PMT-4/3/8 sends every filter, returns to page 1, and the tiles follow filters but not pages', async () => {
    vi.mocked(listPayments).mockResolvedValue(page([row()], 60));
    const user = userEvent.setup();
    renderPage();
    await screen.findByRole('table');

    await user.click(screen.getByRole('button', { name: /Next page/ }));
    await waitFor(() => expect(lastListCall()[2]).toBe(2));
    const summaryCallsBefore = vi.mocked(getPaymentSummary).mock.calls.length;
    expect(summaryCallsBefore).toBe(1);

    await user.type(screen.getByLabelText('ID number'), '10a42');
    await user.type(screen.getByLabelText('Name'), 'asha');
    await user.selectOptions(screen.getByLabelText('Draw'), 'd3');
    await user.selectOptions(screen.getByLabelText('Agent'), 'office');
    await user.type(screen.getByLabelText('Paid from'), '2026-11-18');
    await user.type(screen.getByLabelText('Paid to'), '2026-11-25');

    await waitFor(() => expect(lastListCall()[1]).toEqual({ serial: '1042', name: 'asha', drawId: 'd3', agent: 'office', from: '2026-11-18', to: '2026-11-25' }));
    expect(lastListCall()[2]).toBe(1);
    expect(lastSummaryCall()[1]).toEqual(lastListCall()[1]);
    expect(screen.getByText('Showing 1–25 of 60 payments')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Clear filters/ }));
    await waitFor(() => expect(lastListCall()[1]).toEqual({ serial: '', name: '', drawId: '', agent: '', from: '', to: '' }));
  });

  it('AC-PMT-3 changes the page size and shows the range', async () => {
    vi.mocked(listPayments).mockResolvedValue(page([row()], 60));
    const user = userEvent.setup();
    renderPage();
    await screen.findByRole('table');
    expect(screen.getByRole('button', { name: /Previous page/ })).toBeDisabled();
    await user.selectOptions(screen.getByLabelText('Rows per page'), '50');
    await waitFor(() => expect(lastListCall()[3]).toBe(50));
  });
});

describe('agents (AC-PMT-5, AC-PMT-6)', () => {
  it('AC-PMT-5 has no agent filter and never sends one', async () => {
    renderPage('AGENT');
    await screen.findByRole('table');
    expect(screen.queryByLabelText('Agent')).not.toBeInTheDocument();
    expect(lastListCall()[1].agent).toBe('');
    expect(listAgents).not.toHaveBeenCalled();
    expect(screen.getByText('You collected')).toBeInTheDocument();
  });

  it('AC-PMT-6 shows pending requests as a separate "Awaiting approval" group', async () => {
    vi.mocked(listPayments).mockResolvedValue({
      payments: [row({ id: 'req', kind: 'REQUEST', status: 'AWAITING_APPROVAL', amountPaise: 60_000, drawNumbers: [2, 3] }), row()],
      pagination: { page: 1, pageSize: 25, total: 1, pageCount: 1 },
    });
    vi.mocked(getPaymentSummary).mockResolvedValue({ summary: summary({ awaiting: { count: 1, amountPaise: 60_000 } }), draws });
    renderPage('AGENT');
    expect(await screen.findByRole('rowheader', { name: 'Awaiting approval (1)' })).toBeInTheDocument();
    expect(screen.getByRole('rowheader', { name: 'Recorded payments' })).toBeInTheDocument();
    const pending = screen.getByText('₹600').closest('tr')!;
    expect(pending).toHaveClass('awaiting-approval');
    expect(within(pending).getByText('Awaiting approval')).toBeInTheDocument();
    expect(screen.getByText('1 request')).toBeInTheDocument();
    expect(screen.getByText('Showing 1–1 of 1 payment')).toBeInTheDocument();
  });

  it("shows agents how their list fills up when they have no payments yet", async () => {
    vi.mocked(listPayments).mockResolvedValue(page([]));
    vi.mocked(getPaymentSummary).mockResolvedValue({ summary: summary({ collectedPaise: 0, paymentCount: 0, voidedCount: 0 }), draws });
    renderPage('AGENT');
    expect(await screen.findByText('No payments yet')).toBeInTheDocument();
    expect(screen.getByText('Payments you collect through payment requests appear here once approved.')).toBeInTheDocument();
  });
});

describe('export (AC-PMT-9, AC-PMT-10)', () => {
  it('AC-PMT-9 exports every match with readable filter labels', async () => {
    const all = [row(), row({ id: 'x' })];
    vi.mocked(exportPayments).mockResolvedValue({ payments: all, summary: summary(), total: 2 });
    const user = userEvent.setup();
    renderPage();
    await screen.findByRole('table');
    await user.selectOptions(screen.getByLabelText('Draw'), 'd3');
    await user.selectOptions(screen.getByLabelText('Agent'), 'a1');
    await waitFor(() => expect(lastListCall()[1].agent).toBe('a1'));

    await user.click(screen.getByRole('button', { name: /Export Excel/ }));
    await waitFor(() => expect(exportPaymentListExcel).toHaveBeenCalledWith(all, summary(), expect.objectContaining({ id: 'c1' }), expect.objectContaining({ drawNumber: 3, agent: 'Anita K' })));
    expect(exportPayments).toHaveBeenCalledWith('c1', expect.objectContaining({ drawId: 'd3', agent: 'a1' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Exported 2 records to Excel.');

    await user.click(screen.getByRole('button', { name: /Export PDF/ }));
    await waitFor(() => expect(exportPaymentListPdf).toHaveBeenCalled());
  });

  it('AC-PMT-10 shows the EXPORT_TOO_LARGE message and keeps the list', async () => {
    vi.mocked(exportPayments).mockRejectedValue(new CampaignApiError('12000 payments match these filters; narrow them to 10,000 or fewer to export.', undefined, 422));
    const user = userEvent.setup();
    renderPage();
    await screen.findByRole('table');
    await user.click(screen.getByRole('button', { name: /Export PDF/ }));
    expect(await screen.findByRole('alert')).toHaveTextContent('narrow them to 10,000 or fewer');
    expect(screen.getByRole('table')).toBeInTheDocument();
  });

  it('AC-PMT-10 disables export when nothing matches', async () => {
    vi.mocked(listPayments).mockResolvedValue(page([]));
    renderPage();
    expect(await screen.findByText('No payments yet')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Export Excel/ })).toBeDisabled();
    expect(screen.getByRole('button', { name: /Export PDF/ })).toBeDisabled();
  });
});
