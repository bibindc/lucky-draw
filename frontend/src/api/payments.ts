import { CampaignApiError } from './campaigns';

// Payments module (08-payments-module.md): read-only list, summary and export for super admins and agents.

export type PaymentMethod = 'CASH' | 'UPI' | 'BANK_TRANSFER' | 'OTHER';

export type LedgerRow = {
  id: string;
  kind: 'PAYMENT' | 'REQUEST';
  paidOn: string;
  createdAt: string;
  participant: { id: string; participantNumber: number; name: string };
  amountPaise: number;
  drawNumbers: number[];
  method: PaymentMethod;
  reference: string | null;
  collector: { type: 'AGENT'; id: string; name: string } | { type: 'OFFICE' };
  status: 'RECORDED' | 'VOIDED' | 'AWAITING_APPROVAL';
};

export type LedgerSummary = {
  collectedPaise: number;
  paymentCount: number;
  voidedCount: number;
  awaiting: { count: number; amountPaise: number };
  byMethod: Record<PaymentMethod, number>;
};

export type LedgerFilters = {
  serial?: string;
  name?: string;
  drawId?: string;
  /** An agent id, or `office` for payments a super admin recorded directly. Ignored by the server for agents. */
  agent?: string;
  from?: string;
  to?: string;
};

export type LedgerPagination = { page: number; pageSize: number; total: number; pageCount: number };

const apiBaseUrl = import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:4000/api/v1';

/** Query string for the filters; empty values are left out so the server sees only what is set. */
export function ledgerQuery(filters: LedgerFilters, extra: Record<string, string | number> = {}) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) {
    const text = typeof value === 'string' ? value.trim() : '';
    if (text) query.set(key, text);
  }
  for (const [key, value] of Object.entries(extra)) query.set(key, String(value));
  return query.toString();
}

async function request<T>(path: string): Promise<T> {
  const response = await fetch(`${apiBaseUrl}${path}`, { credentials: 'include' });
  const body = (await response.json().catch(() => null)) as (T & { error?: { message?: string; details?: unknown } }) | null;
  if (!response.ok || !body) {
    throw new CampaignApiError(body?.error?.message ?? 'The payments request could not be completed.', body?.error?.details, response.status);
  }
  return body;
}

export function listPayments(campaignId: string, filters: LedgerFilters, page: number, pageSize: number) {
  return request<{ payments: LedgerRow[]; pagination: LedgerPagination }>(`/campaigns/${campaignId}/payments?${ledgerQuery(filters, { page, pageSize })}`);
}

export function getPaymentSummary(campaignId: string, filters: LedgerFilters) {
  return request<{ summary: LedgerSummary; draws: { id: string; drawNumber: number }[] }>(`/campaigns/${campaignId}/payments/summary?${ledgerQuery(filters)}`);
}

export function exportPayments(campaignId: string, filters: LedgerFilters) {
  return request<{ payments: LedgerRow[]; summary: LedgerSummary; total: number }>(`/campaigns/${campaignId}/payments/export?${ledgerQuery(filters)}`);
}
