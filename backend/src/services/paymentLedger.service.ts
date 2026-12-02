import type { Prisma } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { containsText } from '../lib/textSearch';
import { indiaToday, startOfIndiaDate } from '../utils/indiaDate';
import { recordPaymentSchema, type PaymentLedgerQuery } from '../validators/payment.validator';
import { selectPaymentDraws } from './payment.service';

// Payments module (08-payments-module.md, AC-PMT-1..10). One filter definition feeds the list, the summary
// and the export, so the tiles, the rows and the file can never disagree (design D2).

export class LedgerError extends Error {
  constructor(public code: string, message: string, public status: number, public details?: unknown) {
    super(message);
  }
}

/** Export row limit, shared with the participant export; a setting so tests can lower it. */
export const ledgerLimits = { maxExportRows: 10_000 };

export const paymentMethods = ['CASH', 'UPI', 'BANK_TRANSFER', 'OTHER'] as const;
type Method = (typeof paymentMethods)[number];

type Viewer = { role?: 'SUPER_ADMIN' | 'AGENT'; agentId?: string };
type Collector = { kind: 'all' } | { kind: 'office' } | { kind: 'agent'; agentId: string };

export type LedgerScope = {
  campaignId: string;
  perDrawAmountPaise: number;
  /** Set for agents: they only ever see their own collections and their own pending requests (AC-PMT-5/6). */
  viewerAgentId: string | null;
  collector: Collector;
  serial?: number;
  name?: string;
  drawId?: string;
  from?: string;
  to?: string;
};

export type LedgerRow = {
  id: string;
  kind: 'PAYMENT' | 'REQUEST';
  paidOn: string;
  createdAt: string;
  participant: { id: string; participantNumber: number; name: string };
  amountPaise: number;
  drawNumbers: number[];
  method: string;
  reference: string | null;
  collector: { type: 'AGENT'; id: string; name: string } | { type: 'OFFICE' };
  status: 'RECORDED' | 'VOIDED' | 'AWAITING_APPROVAL';
};

/** Checks the campaign and draw, and applies the agent rule: an agent's filter is always themselves (AC-PMT-5). */
export async function resolveLedgerScope(campaignId: string, query: PaymentLedgerQuery, viewer: Viewer): Promise<LedgerScope> {
  const campaign = await prisma.campaign.findUnique({ where: { id: campaignId }, select: { id: true, perDrawAmountPaise: true } });
  if (!campaign) throw new LedgerError('NOT_FOUND', 'Campaign was not found.', 404);
  if (query.drawId) {
    const draw = await prisma.draw.findFirst({ where: { id: query.drawId, campaignId }, select: { id: true } });
    if (!draw) throw new LedgerError('VALIDATION_ERROR', 'Payment filters are invalid.', 400, [{ path: ['drawId'], message: 'Choose a draw of this campaign.' }]);
  }

  let viewerAgentId: string | null = null;
  let collector: Collector = { kind: 'all' };
  if (viewer.role === 'AGENT') {
    if (!viewer.agentId) throw new LedgerError('UNAUTHORIZED', 'Agent session is invalid.', 401);
    viewerAgentId = viewer.agentId;
    collector = { kind: 'agent', agentId: viewer.agentId };
  } else if (query.agent === 'office') {
    collector = { kind: 'office' };
  } else if (query.agent) {
    collector = { kind: 'agent', agentId: query.agent };
  }

  return {
    campaignId,
    perDrawAmountPaise: campaign.perDrawAmountPaise,
    viewerAgentId,
    collector,
    serial: query.serial,
    name: query.name || undefined,
    drawId: query.drawId,
    from: query.from,
    to: query.to,
  };
}

const dayAfter = (date: string) => new Date(startOfIndiaDate(date).getTime() + 86_400_000);

/** AC-PMT-4: serial, name, covers-draw, collector (agent or Office) and an inclusive India date range. */
export function transactionWhere(scope: LedgerScope): Prisma.PaymentTransactionWhereInput {
  const paidOn: Prisma.DateTimeFilter = {};
  if (scope.from) paidOn.gte = startOfIndiaDate(scope.from);
  if (scope.to) paidOn.lt = dayAfter(scope.to);
  return {
    participant: {
      campaignId: scope.campaignId,
      ...(scope.serial !== undefined ? { participantNumber: scope.serial } : {}),
      ...(scope.name ? { name: containsText(scope.name) } : {}),
    },
    ...(scope.drawId ? { allocations: { some: { drawPayment: { drawId: scope.drawId } } } } : {}),
    ...(scope.collector.kind === 'office' ? { collectedByAgentId: null } : {}),
    ...(scope.collector.kind === 'agent' ? { collectedByAgentId: scope.collector.agentId } : {}),
    ...(scope.from || scope.to ? { paidOn } : {}),
  };
}

const transactionInclude = {
  participant: { select: { id: true, participantNumber: true, name: true } },
  collectedByAgent: { select: { id: true, name: true } },
  allocations: { select: { drawPayment: { select: { draw: { select: { drawNumber: true } } } } } },
} satisfies Prisma.PaymentTransactionInclude;

type TransactionWithDetails = Prisma.PaymentTransactionGetPayload<{ include: typeof transactionInclude }>;

// Every field is picked explicitly; agents get the same shape, without any admin identity (04-agent-module.md G4).
function toRow(payment: TransactionWithDetails): LedgerRow {
  return {
    id: payment.id,
    kind: 'PAYMENT',
    paidOn: payment.paidOn.toISOString(),
    createdAt: payment.createdAt.toISOString(),
    participant: payment.participant,
    amountPaise: payment.amountPaise,
    drawNumbers: payment.allocations.map(({ drawPayment }) => drawPayment.draw.drawNumber).sort((a, b) => a - b),
    method: payment.method,
    reference: payment.reference,
    collector: payment.collectedByAgent ? { type: 'AGENT', ...payment.collectedByAgent } : { type: 'OFFICE' },
    status: payment.status === 'VOIDED' ? 'VOIDED' : 'RECORDED',
  };
}

const ledgerOrder: Prisma.PaymentTransactionOrderByWithRelationInput[] = [{ paidOn: 'desc' }, { createdAt: 'desc' }];

/**
 * Pending payment requests as rows (design D3). For an agent: their own. For super admins: every agent's,
 * or one agent's when filtered; "Office" has none, as only agents submit requests.
 */
async function pendingRequestRows(scope: LedgerScope): Promise<LedgerRow[]> {
  if (scope.collector.kind === 'office') return [];
  const requests = await prisma.approvalRequest.findMany({
    where: {
      type: 'PAYMENT',
      status: 'PENDING',
      campaignId: scope.campaignId,
      ...(scope.collector.kind === 'agent' ? { agentId: scope.collector.agentId } : {}),
    },
    orderBy: { submittedAt: 'desc' },
    include: {
      agent: { select: { id: true, name: true } },
      participant: {
        select: {
          id: true,
          participantNumber: true,
          name: true,
          drawPayments: { select: { id: true, drawId: true, status: true, draw: { select: { status: true, drawNumber: true } } } },
        },
      },
    },
  });

  const rows: LedgerRow[] = [];
  for (const request of requests) {
    const parsed = recordPaymentSchema.safeParse(request.payload);
    if (!parsed.success || !request.participant) continue;
    const payload = parsed.data;
    const { drawPayments, ...participant } = request.participant;

    // The same selection approval will make, without writing; if it no longer fits, keep the row with its count.
    let draws: { drawId: string; drawNumber: number }[] = [];
    try {
      draws = selectPaymentDraws(drawPayments, payload).map((payment) => ({ drawId: payment.drawId, drawNumber: payment.draw.drawNumber }));
    } catch {
      draws = [];
    }
    const drawCount = draws.length || payload.count || payload.drawIds?.length || 0;
    const date = payload.paidOn ?? indiaToday(request.submittedAt);

    if (scope.serial !== undefined && participant.participantNumber !== scope.serial) continue;
    if (scope.name && !participant.name.toLowerCase().includes(scope.name.toLowerCase())) continue;
    if (scope.drawId && !(draws.some((draw) => draw.drawId === scope.drawId) || payload.drawIds?.includes(scope.drawId))) continue;
    if (scope.from && date < scope.from) continue;
    if (scope.to && date > scope.to) continue;

    rows.push({
      id: request.id,
      kind: 'REQUEST',
      paidOn: startOfIndiaDate(date).toISOString(),
      createdAt: request.submittedAt.toISOString(),
      participant,
      amountPaise: scope.perDrawAmountPaise * drawCount,
      drawNumbers: draws.map((draw) => draw.drawNumber).sort((a, b) => a - b),
      method: payload.method,
      reference: payload.reference ?? null,
      collector: { type: 'AGENT', id: request.agent.id, name: request.agent.name },
      status: 'AWAITING_APPROVAL',
    });
  }
  return rows;
}

/** AC-PMT-2/3/6: one page of payments; an agent's own pending requests lead page 1 and are not in `total`. */
export async function listLedger(scope: LedgerScope, page: number, pageSize: number) {
  const where = transactionWhere(scope);
  const [transactions, total, requests] = await Promise.all([
    prisma.paymentTransaction.findMany({ where, include: transactionInclude, orderBy: ledgerOrder, skip: (page - 1) * pageSize, take: pageSize }),
    prisma.paymentTransaction.count({ where }),
    scope.viewerAgentId && page === 1 ? pendingRequestRows(scope) : Promise.resolve([]),
  ]);
  return {
    payments: [...requests, ...transactions.map(toRow)],
    pagination: { page, pageSize, total, pageCount: Math.ceil(total / pageSize) },
  };
}

/** AC-PMT-7/8: totals over everything matching the filters; voided payments and requests never count as collected. */
export async function summarizeLedger(scope: LedgerScope) {
  const where = transactionWhere(scope);
  const recorded = { ...where, status: 'RECORDED' };
  const [totals, byMethodRows, voidedCount, requests] = await Promise.all([
    prisma.paymentTransaction.aggregate({ where: recorded, _sum: { amountPaise: true }, _count: { _all: true } }),
    prisma.paymentTransaction.groupBy({ by: ['method'], where: recorded, _sum: { amountPaise: true } }),
    prisma.paymentTransaction.count({ where: { ...where, status: 'VOIDED' } }),
    pendingRequestRows(scope),
  ]);
  const byMethod = Object.fromEntries(paymentMethods.map((method) => [method, 0])) as Record<Method, number>;
  for (const row of byMethodRows) {
    if ((paymentMethods as readonly string[]).includes(row.method)) byMethod[row.method as Method] = row._sum.amountPaise ?? 0;
  }
  return {
    collectedPaise: totals._sum.amountPaise ?? 0,
    paymentCount: totals._count._all,
    voidedCount,
    awaiting: { count: requests.length, amountPaise: requests.reduce((sum, row) => sum + row.amountPaise, 0) },
    byMethod,
  };
}

/** The draw filter's options (AC-PMT-4): number and id only, so agents can filter without the Draws API. */
export async function ledgerDrawOptions(scope: LedgerScope) {
  return prisma.draw.findMany({ where: { campaignId: scope.campaignId }, select: { id: true, drawNumber: true }, orderBy: { drawNumber: 'asc' } });
}

/** AC-PMT-9/10: every match in list order (an agent's pending requests first), with the summary. */
export async function exportLedger(scope: LedgerScope) {
  const where = transactionWhere(scope);
  const total = await prisma.paymentTransaction.count({ where });
  if (total > ledgerLimits.maxExportRows) {
    throw new LedgerError(
      'EXPORT_TOO_LARGE',
      `${total} payments match these filters; narrow them to ${ledgerLimits.maxExportRows.toLocaleString('en-IN')} or fewer to export.`,
      422,
    );
  }
  const [transactions, requests, summary] = await Promise.all([
    prisma.paymentTransaction.findMany({ where, include: transactionInclude, orderBy: ledgerOrder }),
    scope.viewerAgentId ? pendingRequestRows(scope) : Promise.resolve([]),
    summarizeLedger(scope),
  ]);
  return { payments: [...requests, ...transactions.map(toRow)], summary, total };
}
