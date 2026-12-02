import { useEffect, useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, FileSpreadsheet, FileText, Wallet, X } from 'lucide-react';
import { listAgents } from '../../api/agents';
import { listCampaigns } from '../../api/campaigns';
import { exportPayments, getPaymentSummary, listPayments, type LedgerFilters, type LedgerRow, type PaymentMethod } from '../../api/payments';
import {
  collectorName,
  exportPaymentListExcel,
  exportPaymentListPdf,
  formatDrawNumbers,
  methodLabels,
  statusLabels,
  type PaymentFilterLabels,
} from '../../utils/paymentListExport';

// Payments module (08-payments-module.md, AC-PMT-1..10): read-only list, tiles and exports.

const pageSizes = [25, 50, 100] as const;
const emptyFilters: Required<LedgerFilters> = { serial: '', name: '', drawId: '', agent: '', from: '', to: '' };
const rupees = (paise: number) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(paise / 100);
const paidOnText = (value: string) => new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeZone: 'Asia/Kolkata' }).format(new Date(value));
const indiaToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());

/** The name box applies as you type, after a short pause (design D5). */
function useDebounced<T>(value: T, delay = 300) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}

type PaymentsPageProps = { role?: 'SUPER_ADMIN' | 'AGENT' };

export default function PaymentsPage({ role = 'SUPER_ADMIN' }: PaymentsPageProps) {
  const isAgent = role === 'AGENT';
  const campaignsQuery = useQuery({ queryKey: ['campaigns'], queryFn: listCampaigns });
  const agentsQuery = useQuery({ queryKey: ['agents'], queryFn: () => listAgents(), enabled: !isAgent });
  const [campaignId, setCampaignId] = useState('');
  const [form, setForm] = useState(emptyFilters);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<number>(pageSizes[0]);
  const [exporting, setExporting] = useState<'xlsx' | 'pdf' | null>(null);
  const [exportError, setExportError] = useState('');
  const [exportNotice, setExportNotice] = useState('');

  useEffect(() => {
    if (!campaignId && campaignsQuery.data?.length) setCampaignId(campaignsQuery.data[0].id);
  }, [campaignId, campaignsQuery.data]);

  const name = useDebounced(form.name);
  // Agents never send an agent filter; the server ignores one anyway (AC-PMT-5).
  const filters: LedgerFilters = { ...form, name, agent: isAgent ? '' : form.agent };
  const filterKey = JSON.stringify(filters);

  // AC-PMT-3: any filter change goes back to the first page.
  useEffect(() => setPage(1), [filterKey, campaignId, pageSize]);

  const listQuery = useQuery({
    queryKey: ['payments', campaignId, filterKey, page, pageSize],
    queryFn: () => listPayments(campaignId, filters, page, pageSize),
    enabled: Boolean(campaignId),
    placeholderData: keepPreviousData,
  });
  // AC-PMT-8: the tiles follow the filters, not the page.
  const summaryQuery = useQuery({
    queryKey: ['payments-summary', campaignId, filterKey],
    queryFn: () => getPaymentSummary(campaignId, filters),
    enabled: Boolean(campaignId),
    placeholderData: keepPreviousData,
  });

  function update(field: keyof LedgerFilters, value: string) {
    setForm((current) => ({ ...current, [field]: value }));
    setExportNotice('');
  }

  const campaign = campaignsQuery.data?.find((item) => item.id === campaignId);
  const draws = summaryQuery.data?.draws ?? [];
  const pagination = listQuery.data?.pagination;
  const rows = listQuery.data?.payments ?? [];
  const requestRows = rows.filter((row) => row.kind === 'REQUEST');
  const paymentRows = rows.filter((row) => row.kind === 'PAYMENT');
  const summary = summaryQuery.data?.summary;
  const hasFilters = Object.values(form).some(Boolean);
  const exportDisabled = exporting !== null || !campaign || listQuery.isPending || listQuery.isError || rows.length === 0;

  function filterLabels(): PaymentFilterLabels {
    const agentName = filters.agent === 'office' ? 'Office' : agentsQuery.data?.find((agent) => agent.id === filters.agent)?.name;
    return {
      serial: filters.serial?.trim() || undefined,
      name: filters.name?.trim() || undefined,
      drawNumber: draws.find((draw) => draw.id === filters.drawId)?.drawNumber,
      agent: agentName,
      from: filters.from || undefined,
      to: filters.to || undefined,
    };
  }

  async function exportList(format: 'xlsx' | 'pdf') {
    if (!campaign) return;
    setExportError('');
    setExportNotice('');
    setExporting(format);
    try {
      // AC-PMT-9: every match, not only this page, fetched fresh.
      const result = await exportPayments(campaignId, filters);
      if (format === 'xlsx') await exportPaymentListExcel(result.payments, result.summary, campaign, filterLabels());
      else await exportPaymentListPdf(result.payments, result.summary, campaign, filterLabels());
      setExportNotice(`Exported ${result.payments.length} ${result.payments.length === 1 ? 'record' : 'records'} to ${format === 'xlsx' ? 'Excel' : 'PDF'}.`);
    } catch (error) {
      setExportError(error instanceof Error ? error.message : 'The payments could not be exported.');
    } finally {
      setExporting(null);
    }
  }

  const renderRow = (row: LedgerRow) => (
    <tr className={`ledger-row ${row.status.toLowerCase().replace('_', '-')}`} key={row.id}>
      <td>{paidOnText(row.paidOn)}</td>
      <td><span className="ledger-serial">#{row.participant.participantNumber}</span></td>
      <td className="ledger-name">{row.participant.name}</td>
      <td className="ledger-amount"><span>{rupees(row.amountPaise)}</span></td>
      <td>{row.drawNumbers.length ? formatDrawNumbers(row.drawNumbers) : '—'}</td>
      <td>{methodLabels[row.method] ?? row.method}</td>
      <td>{collectorName(row)}</td>
      <td><span className={`ledger-status ${row.status.toLowerCase().replace('_', '-')}`}><i />{statusLabels[row.status]}</span></td>
    </tr>
  );

  return (
    <section className="payments-page">
      <div className="campaign-page-heading">
        <div>
          <div className="section-kicker">{isAgent ? 'MY COLLECTIONS' : 'COLLECTIONS'}</div>
          <h1>Payments</h1>
          <p>{isAgent ? 'Payments you collected, to check your total and hand the cash over.' : 'Every payment received for the campaign, with totals that follow your filters.'}</p>
        </div>
        <div className="payments-heading-actions">
          {campaignsQuery.data?.length ? <label className="campaign-select-label">CAMPAIGN<select aria-label="Campaign" onChange={(event) => { setCampaignId(event.target.value); setForm((current) => ({ ...current, drawId: '' })); }} value={campaignId}>{campaignsQuery.data.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label> : null}
          <div className="participant-export-actions" role="group" aria-label="Export payments">
            <button className="quiet-button" disabled={exportDisabled} onClick={() => void exportList('xlsx')} title="Export the filtered payments to Excel" type="button"><FileSpreadsheet size={14} />{exporting === 'xlsx' ? 'Exporting…' : 'Export Excel'}</button>
            <button className="quiet-button" disabled={exportDisabled} onClick={() => void exportList('pdf')} title="Export the filtered payments to PDF" type="button"><FileText size={14} />{exporting === 'pdf' ? 'Exporting…' : 'Export PDF'}</button>
          </div>
        </div>
      </div>

      {campaignsQuery.isPending ? <div className="campaign-loading">Loading campaigns…</div> : campaignsQuery.isError ? <div className="campaign-error">{campaignsQuery.error.message}</div> : !campaignId ? (
        <div className="campaign-empty"><span className="empty-mark"><Wallet size={21} /></span><h2>Create a campaign first</h2><p>Payments are listed per campaign.</p></div>
      ) : (
        <>
          <div className="payment-tiles" aria-label="Payment totals" role="region">
            <div className="payment-tile primary">
              <span>{isAgent ? 'You collected' : 'Collected'}</span>
              <strong>{summary ? rupees(summary.collectedPaise) : '—'}</strong>
              <small>{summary ? `${summary.paymentCount} ${summary.paymentCount === 1 ? 'payment' : 'payments'}${summary.voidedCount ? ` · ${summary.voidedCount} voided, not counted` : ''}` : 'Loading…'}</small>
            </div>
            <div className="payment-tile">
              <span>Awaiting approval</span>
              <strong>{summary ? `${summary.awaiting.count} ${summary.awaiting.count === 1 ? 'request' : 'requests'}` : '—'}</strong>
              <small>{summary ? `${rupees(summary.awaiting.amountPaise)} not yet counted` : ''}</small>
            </div>
            <div className="payment-tile methods">
              <span>By method</span>
              <dl>
                {(Object.keys(methodLabels) as PaymentMethod[]).map((method) => (
                  <div key={method}><dt>{methodLabels[method]}</dt><dd>{summary ? rupees(summary.byMethod[method]) : '—'}</dd></div>
                ))}
              </dl>
            </div>
          </div>

          <div className="payment-filters" role="search" aria-label="Filter payments">
            <label>ID NUMBER<input aria-label="ID number" inputMode="numeric" onChange={(event) => update('serial', event.target.value.replace(/\D/g, ''))} placeholder="e.g. 1042" value={form.serial} /></label>
            <label>NAME<input aria-label="Name" onChange={(event) => update('name', event.target.value)} placeholder="Search name" value={form.name} /></label>
            <label>DRAW<select aria-label="Draw" onChange={(event) => update('drawId', event.target.value)} value={form.drawId}><option value="">All draws</option>{draws.map((draw) => <option key={draw.id} value={draw.id}>Draw {draw.drawNumber}</option>)}</select></label>
            {!isAgent && (
              <label>AGENT<select aria-label="Agent" onChange={(event) => update('agent', event.target.value)} value={form.agent}>
                <option value="">All collectors</option>
                <option value="office">Office (recorded directly)</option>
                {agentsQuery.data?.map((agent) => <option key={agent.id} value={agent.id}>{agent.name} · {agent.agentCode}</option>)}
              </select></label>
            )}
            <label>PAID FROM<input aria-label="Paid from" max={form.to || indiaToday()} onChange={(event) => update('from', event.target.value)} type="date" value={form.from} /></label>
            <label>PAID TO<input aria-label="Paid to" max={indiaToday()} min={form.from || undefined} onChange={(event) => update('to', event.target.value)} type="date" value={form.to} /></label>
            {hasFilters && <button className="text-button payment-clear" onClick={() => setForm(emptyFilters)} type="button"><X size={13} /> Clear filters</button>}
          </div>
          {exportNotice && <div className="prize-notice winners-notice" role="status">{exportNotice}</div>}
          {exportError && <div className="campaign-error winners-notice" role="alert">{exportError}</div>}

          <div className="winners-panel payments-panel">
            {listQuery.isPending ? <div className="campaign-loading">Loading payments…</div> : listQuery.isError ? <div className="campaign-error" role="alert">{listQuery.error.message}</div> : rows.length === 0 ? (
              <div className="prize-empty"><Wallet size={21} />
                <strong>{hasFilters ? 'No payments match these filters' : 'No payments yet'}</strong>
                <span>{isAgent ? 'Payments you collect through payment requests appear here once approved.' : 'Payments recorded for this campaign appear here.'}</span>
              </div>
            ) : (
              <div className="schedule-table-wrap">
                <table className="winners-table payments-table">
                  <thead><tr><th>PAID ON</th><th>ID</th><th>NAME</th><th>AMOUNT</th><th>DRAWS</th><th>METHOD</th><th>COLLECTED BY</th><th>STATUS</th></tr></thead>
                  {requestRows.length > 0 && (
                    <tbody className="payment-requests">
                      <tr className="payment-group"><th colSpan={8} scope="rowgroup">Awaiting approval ({requestRows.length})</th></tr>
                      {requestRows.map(renderRow)}
                    </tbody>
                  )}
                  <tbody>
                    {requestRows.length > 0 && paymentRows.length > 0 && <tr className="payment-group"><th colSpan={8} scope="rowgroup">Recorded payments</th></tr>}
                    {paymentRows.map(renderRow)}
                  </tbody>
                </table>
              </div>
            )}
            {pagination && pagination.total > 0 && (
              <nav aria-label="Payment pages" className="participant-pagination">
                <span>Showing {(page - 1) * pageSize + 1}–{Math.min(page * pageSize, pagination.total)} of {pagination.total} {pagination.total === 1 ? 'payment' : 'payments'}</span>
                <label>Rows per page<select aria-label="Rows per page" onChange={(event) => setPageSize(Number(event.target.value))} value={pageSize}>{pageSizes.map((size) => <option key={size} value={size}>{size}</option>)}</select></label>
                <div className="participant-page-buttons">
                  <button aria-label="Previous page" className="quiet-button" disabled={page <= 1} onClick={() => setPage((current) => current - 1)} type="button"><ChevronLeft size={14} /> Previous</button>
                  <span aria-current="page">Page {page} of {Math.max(1, pagination.pageCount)}</span>
                  <button aria-label="Next page" className="quiet-button" disabled={page >= pagination.pageCount} onClick={() => setPage((current) => current + 1)} type="button">Next <ChevronRight size={14} /></button>
                </div>
              </nav>
            )}
          </div>
        </>
      )}
    </section>
  );
}
