import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { PrismaClient } from '@prisma/client';
import type { Express } from 'express';
import { createTestDatabase } from './testDatabase';

// Payments module (08-payments-module.md, AC-PMT-1..10) through the real router and a live database.

let cleanup: (() => void) | undefined;
let prisma: PrismaClient;
let app: Express;
let adminId: string;
let adminCookie: string;
let anitaCookie: string;
let raviCookie: string;
let anitaId: string;
let raviId: string;
let campaignId: string;
let otherCampaignId: string;
const drawIds: string[] = [];
const participants: Record<'asha' | 'pasha' | 'bala', string> = { asha: '', pasha: '', bala: '' };
let voidedId: string;

const day = 86_400_000;
const base = (campaign = campaignId) => `/api/v1/campaigns/${campaign}/payments`;

beforeAll(async () => {
  ({ cleanup } = createTestDatabase('payment-ledger'));
  const secret = 'a-test-secret-with-more-than-32-characters!!';
  process.env.JWT_SECRET = secret;
  ({ prisma } = await import('../../src/lib/prisma'));
  ({ app } = await import('../../src/app'));
  const { authCookieName, createAuthToken } = await import('../../src/utils/authToken');
  const { recordParticipantPayment, voidParticipantPayment } = await import('../../src/services/payment.service');

  const admin = await prisma.admin.create({ data: { email: 'admin@example.com', name: 'Admin Person', passwordHash: 'x' } });
  adminId = admin.id;
  const anita = await prisma.agent.create({ data: { agentCode: 'AG-1001', name: 'Anita K', email: 'anita@example.com', mobile: '9876500001', passwordHash: 'x' } });
  const ravi = await prisma.agent.create({ data: { agentCode: 'AG-1002', name: 'Ravi M', email: 'ravi@example.com', mobile: '9876500002', passwordHash: 'x' } });
  anitaId = anita.id;
  raviId = ravi.id;
  adminCookie = `${authCookieName}=${createAuthToken(admin.id, secret, Date.now(), 'SUPER_ADMIN')}`;
  anitaCookie = `${authCookieName}=${createAuthToken(anita.id, secret, Date.now(), 'AGENT')}`;
  raviCookie = `${authCookieName}=${createAuthToken(ravi.id, secret, Date.now(), 'AGENT')}`;

  const now = Date.now();
  const campaign = await prisma.campaign.create({
    data: {
      name: 'Lucky fest', durationMonths: 10, drawCount: 8, totalAmountPaise: 240_000, perDrawAmountPaise: 30_000,
      draws: { create: Array.from({ length: 8 }, (_, index) => ({ drawNumber: index + 1, scheduledAt: new Date(now + (index + 5) * day), prizeCount: 1 })) },
    },
    include: { draws: { orderBy: { drawNumber: 'asc' } } },
  });
  campaignId = campaign.id;
  drawIds.push(...campaign.draws.map((draw) => draw.id));
  const people = [['asha', 'Asha Ramanathan', 1042, anita.id], ['pasha', 'Pasha K', 1043, ravi.id], ['bala', 'Bala', 1044, anita.id]] as const;
  for (const [key, name, participantNumber, agentId] of people) {
    participants[key] = (await prisma.participant.create({
      data: { campaignId, agentId, name, participantNumber, drawPayments: { create: drawIds.map((drawId) => ({ drawId })) } },
    })).id;
  }

  // Asha: one advance payment covering draws 1-5, collected by Anita (an approved request in real life).
  await recordParticipantPayment(participants.asha, admin.id, { count: 5, method: 'CASH', paidOn: '2026-11-20' }, { collectedByAgentId: anita.id });
  // Pasha: draw 1 by UPI, collected by Ravi.
  await recordParticipantPayment(participants.pasha, admin.id, { count: 1, method: 'UPI', paidOn: '2026-11-25' }, { collectedByAgentId: ravi.id });
  // Bala: draw 1 recorded directly by the office.
  await recordParticipantPayment(participants.bala, admin.id, { count: 1, method: 'CASH', paidOn: '2026-11-22' });
  // Bala: draw 2 collected by Anita, then voided.
  voidedId = (await recordParticipantPayment(participants.bala, admin.id, { count: 1, method: 'UPI', paidOn: '2026-11-18' }, { collectedByAgentId: anita.id })).id;
  await voidParticipantPayment(voidedId);

  // Another campaign whose payments must never leak in.
  const other = await prisma.campaign.create({
    data: { name: 'Other', durationMonths: 1, drawCount: 1, totalAmountPaise: 30_000, perDrawAmountPaise: 30_000, draws: { create: [{ drawNumber: 1, scheduledAt: new Date(now + 9 * day), prizeCount: 1 }] } },
    include: { draws: true },
  });
  otherCampaignId = other.id;
  const outsider = await prisma.participant.create({ data: { campaignId: other.id, agentId: anita.id, name: 'Asha Outsider', participantNumber: 2001, drawPayments: { create: [{ drawId: other.draws[0].id }] } } });
  await recordParticipantPayment(outsider.id, admin.id, { count: 1, method: 'CASH', paidOn: '2026-11-21' }, { collectedByAgentId: anita.id });
}, 60_000);

afterAll(async () => {
  await prisma?.$disconnect();
  cleanup?.();
});

type Row = { id: string; kind: string; participant: { participantNumber: number; name: string }; amountPaise: number; drawNumbers: number[]; method: string; collector: { type: string; name?: string }; status: string; paidOn: string };
const list = async (cookie: string, query: Record<string, string | number> = {}) => {
  const response = await request(app).get(base()).query(query).set('Cookie', cookie);
  expect(response.status, JSON.stringify(response.body)).toBe(200);
  return response.body as { payments: Row[]; pagination: { page: number; pageSize: number; total: number; pageCount: number } };
};
const serials = (rows: Row[]) => rows.map((row) => row.participant.participantNumber);

describe('payments list (AC-PMT-1..5, 7)', () => {
  it('AC-PMT-1 needs a session, and a known campaign', async () => {
    expect((await request(app).get(base())).status).toBe(401);
    expect((await request(app).get(`${base()}/summary`)).status).toBe(401);
    expect((await request(app).get(`${base()}/export`)).status).toBe(401);
    expect((await request(app).get(base('00000000-0000-4000-8000-000000000000')).set('Cookie', adminCookie)).status).toBe(404);
  });

  it('AC-PMT-2 lists one row per payment, newest payment date first, with draws and collector', async () => {
    const { payments } = await list(adminCookie);
    expect(payments.map((row) => row.paidOn.slice(0, 10))).toEqual(['2026-11-24', '2026-11-21', '2026-11-19', '2026-11-17']);
    const advance = payments.find((row) => row.participant.participantNumber === 1042)!;
    expect(advance).toMatchObject({ kind: 'PAYMENT', amountPaise: 150_000, drawNumbers: [1, 2, 3, 4, 5], method: 'CASH', status: 'RECORDED', collector: { type: 'AGENT', name: 'Anita K' } });
    expect(payments.find((row) => row.participant.participantNumber === 1044 && row.status === 'RECORDED')!.collector).toEqual({ type: 'OFFICE' });
    expect(payments.some((row) => row.participant.name === 'Asha Outsider')).toBe(false);
  });

  it('AC-PMT-7 keeps voided payments in the list, marked VOIDED', async () => {
    const { payments } = await list(adminCookie);
    expect(payments.find((row) => row.id === voidedId)).toMatchObject({ status: 'VOIDED', amountPaise: 30_000 });
  });

  it('AC-PMT-3 paginates with totals', async () => {
    const first = await list(adminCookie, { pageSize: 25 });
    expect(first.pagination).toEqual({ page: 1, pageSize: 25, total: 4, pageCount: 1 });
    const empty = await list(adminCookie, { page: 2, pageSize: 25 });
    expect(empty.payments).toEqual([]);
    expect((await request(app).get(base()).query({ pageSize: 30 }).set('Cookie', adminCookie)).status).toBe(400);
  });

  it('AC-PMT-4 filters by ID number, name, draw, agent, Office and an inclusive date range', async () => {
    expect(serials((await list(adminCookie, { serial: 1042 })).payments)).toEqual([1042]);
    expect(serials((await list(adminCookie, { name: 'ASHA' })).payments).sort()).toEqual([1042, 1043]);
    expect(serials((await list(adminCookie, { drawId: drawIds[4] })).payments)).toEqual([1042]);
    expect(serials((await list(adminCookie, { drawId: drawIds[0] })).payments).sort()).toEqual([1042, 1043, 1044]);
    expect((await list(adminCookie, { agent: anitaId })).payments.every((row) => row.collector.name === 'Anita K')).toBe(true);
    expect((await list(adminCookie, { agent: anitaId })).payments).toHaveLength(2);
    expect((await list(adminCookie, { agent: 'office' })).payments.map((row) => row.collector.type)).toEqual(['OFFICE']);
    expect((await list(adminCookie, { from: '2026-11-20', to: '2026-11-22' })).payments.map((row) => row.paidOn.slice(0, 10))).toEqual(['2026-11-21', '2026-11-19']);
    expect((await list(adminCookie, { from: '2026-11-25', to: '2026-11-25' })).payments.map((row) => row.participant.participantNumber)).toEqual([1043]);
  });

  it('AC-PMT-4 rejects invalid filters with VALIDATION_ERROR', async () => {
    for (const query of [{ from: '2026-11-26', to: '2026-11-25' }, { serial: 'abc' }, { agent: 'everyone' }]) {
      const response = await request(app).get(base()).query(query).set('Cookie', adminCookie);
      expect(response.status).toBe(400);
      expect(response.body.error.code).toBe('VALIDATION_ERROR');
    }
    const otherDraw = await prisma.draw.findFirstOrThrow({ where: { campaignId: otherCampaignId } });
    const response = await request(app).get(base()).query({ drawId: otherDraw.id }).set('Cookie', adminCookie);
    expect(response.status).toBe(400);
    expect(response.body.error.details[0].path).toEqual(['drawId']);
  });

  it('AC-PMT-5 shows an agent only what they collected, ignoring any agent filter they send', async () => {
    const anita = await list(anitaCookie);
    expect(anita.payments.every((row) => row.collector.name === 'Anita K')).toBe(true);
    expect(anita.payments).toHaveLength(2);
    expect((await list(anitaCookie, { agent: raviId })).payments).toHaveLength(2);
    expect((await list(anitaCookie, { agent: 'office' })).payments).toHaveLength(2);
    expect(serials((await list(raviCookie)).payments)).toEqual([1043]);
    for (const path of ['/summary', '/export']) {
      const response = await request(app).get(`${base()}${path}`).query({ agent: raviId }).set('Cookie', anitaCookie);
      expect(response.status).toBe(200);
      expect(JSON.stringify(response.body)).not.toContain('Ravi M');
      expect(JSON.stringify(response.body)).not.toContain('admin@example.com');
    }
  });

  it('AC-PMT-5 keeps a payment with its collector when the participant is reassigned', async () => {
    await prisma.participant.update({ where: { id: participants.asha }, data: { agentId: raviId } });
    expect(serials((await list(anitaCookie)).payments)).toContain(1042);
    expect(serials((await list(raviCookie)).payments)).not.toContain(1042);
    await prisma.participant.update({ where: { id: participants.asha }, data: { agentId: anitaId } });
  });
});

describe('summary (AC-PMT-7, AC-PMT-8)', () => {
  const summary = async (cookie: string, query: Record<string, string> = {}) => {
    const response = await request(app).get(`${base()}/summary`).query(query).set('Cookie', cookie);
    expect(response.status).toBe(200);
    return response.body.summary;
  };

  it('AC-PMT-7/8 totals every matching recorded payment, by method, without voided ones', async () => {
    expect(await summary(adminCookie)).toEqual({
      collectedPaise: 210_000, paymentCount: 3, voidedCount: 1,
      awaiting: { count: 0, amountPaise: 0 },
      byMethod: { CASH: 180_000, UPI: 30_000, BANK_TRANSFER: 0, OTHER: 0 },
    });
  });

  it("AC-PMT-8 gives an agent their handover amount for a date range", async () => {
    expect(await summary(anitaCookie, { from: '2026-11-18', to: '2026-11-25' })).toMatchObject({ collectedPaise: 150_000, paymentCount: 1, voidedCount: 1, byMethod: { CASH: 150_000, UPI: 0 } });
    expect(await summary(adminCookie, { agent: 'office' })).toMatchObject({ collectedPaise: 30_000, paymentCount: 1 });
  });

  it('AC-PMT-8 follows the filters, not the page', async () => {
    expect((await summary(adminCookie, { drawId: drawIds[0] })).paymentCount).toBe(3);
    const firstPage = await list(adminCookie, { drawId: drawIds[0], pageSize: 25, page: 1 });
    expect(firstPage.pagination.total).toBe(3);
  });
});

describe('pending payment requests (AC-PMT-6, AC-PMT-8)', () => {
  let requestId: string;

  it('AC-PMT-6 shows an agent their own pending request, outside the collected total', async () => {
    const submitted = await request(app).post('/api/v1/approval-requests').set('Cookie', anitaCookie)
      .send({ type: 'PAYMENT', participantId: participants.bala, payload: { count: 2, method: 'CASH', paidOn: '2026-11-24' } });
    expect(submitted.status, JSON.stringify(submitted.body)).toBe(201);
    requestId = submitted.body.request.id;

    const anita = await list(anitaCookie);
    expect(anita.payments[0]).toMatchObject({ kind: 'REQUEST', status: 'AWAITING_APPROVAL', amountPaise: 60_000, drawNumbers: [2, 3], method: 'CASH', collector: { type: 'AGENT', name: 'Anita K' } });
    expect(anita.payments[0].paidOn.slice(0, 10)).toBe('2026-11-23');
    expect(anita.pagination.total).toBe(2);
    expect((await list(anitaCookie, { drawId: drawIds[2], serial: 1044 })).payments.map((row) => row.kind)).toEqual(['REQUEST']);
    expect((await list(anitaCookie, { serial: 1042 })).payments.some((row) => row.kind === 'REQUEST')).toBe(false);
    expect((await list(raviCookie)).payments.some((row) => row.kind === 'REQUEST')).toBe(false);

    const tiles = (await request(app).get(`${base()}/summary`).set('Cookie', anitaCookie)).body.summary;
    expect(tiles).toMatchObject({ collectedPaise: 150_000, awaiting: { count: 1, amountPaise: 60_000 } });
  });

  it('AC-PMT-6/8 super admins see pending requests only in the awaiting tile', async () => {
    expect((await list(adminCookie)).payments.some((row) => row.kind === 'REQUEST')).toBe(false);
    const all = (await request(app).get(`${base()}/summary`).set('Cookie', adminCookie)).body.summary;
    expect(all.awaiting).toEqual({ count: 1, amountPaise: 60_000 });
    const office = (await request(app).get(`${base()}/summary`).query({ agent: 'office' }).set('Cookie', adminCookie)).body.summary;
    expect(office.awaiting).toEqual({ count: 0, amountPaise: 0 });
    const ravi = (await request(app).get(`${base()}/summary`).query({ agent: raviId }).set('Cookie', adminCookie)).body.summary;
    expect(ravi.awaiting.count).toBe(0);
  });

  it('AC-PMT-6 keeps a request whose draws can no longer be chosen, with its count', async () => {
    const stale = await prisma.approvalRequest.create({
      data: { type: 'PAYMENT', campaignId, participantId: participants.bala, agentId: anitaId, payload: { count: 9, method: 'UPI' } },
    });
    const row = (await list(anitaCookie)).payments.find((payment) => payment.id === stale.id)!;
    expect(row).toMatchObject({ status: 'AWAITING_APPROVAL', drawNumbers: [], amountPaise: 270_000 });
    await prisma.approvalRequest.delete({ where: { id: stale.id } });
  });

  it('AC-PMT-6 an approved request becomes a recorded payment collected by the agent', async () => {
    const approved = await request(app).post(`/api/v1/approval-requests/${requestId}/approve`).set('Cookie', adminCookie).send({});
    expect(approved.status, JSON.stringify(approved.body)).toBe(200);

    const anita = await list(anitaCookie);
    expect(anita.payments.some((row) => row.kind === 'REQUEST')).toBe(false);
    expect(anita.payments.find((row) => row.drawNumbers.join() === '2,3')).toMatchObject({ kind: 'PAYMENT', status: 'RECORDED', amountPaise: 60_000, collector: { name: 'Anita K' } });
    expect((await request(app).get(`${base()}/summary`).set('Cookie', anitaCookie)).body.summary).toMatchObject({ collectedPaise: 210_000, awaiting: { count: 0 } });
  });
});

describe('export (AC-PMT-9, AC-PMT-10)', () => {
  it('AC-PMT-9 exports every match across pages, in list order, with the summary', async () => {
    const response = await request(app).get(`${base()}/export`).query({ drawId: drawIds[0] }).set('Cookie', adminCookie);
    expect(response.status).toBe(200);
    expect(response.body.total).toBe(3);
    expect(response.body.payments.map((row: Row) => row.paidOn.slice(0, 10))).toEqual(['2026-11-24', '2026-11-21', '2026-11-19']);
    expect(response.body.summary.collectedPaise).toBe(210_000);
  });

  it("AC-PMT-9 gives an agent only their own payments, plus their pending requests", async () => {
    const pending = await request(app).post('/api/v1/approval-requests').set('Cookie', raviCookie)
      .send({ type: 'PAYMENT', participantId: participants.pasha, payload: { count: 1, method: 'UPI' } });
    expect(pending.status).toBe(201);
    const response = await request(app).get(`${base()}/export`).set('Cookie', raviCookie);
    expect(response.body.payments.map((row: Row) => row.kind)).toEqual(['REQUEST', 'PAYMENT']);
    expect(response.body.payments.every((row: Row) => row.collector.name === 'Ravi M')).toBe(true);
    expect(response.body.summary).toMatchObject({ collectedPaise: 30_000, awaiting: { count: 1, amountPaise: 30_000 } });
  });

  it('AC-PMT-10 refuses exports above the row limit', async () => {
    const { ledgerLimits } = await import('../../src/services/paymentLedger.service');
    const original = ledgerLimits.maxExportRows;
    ledgerLimits.maxExportRows = 2;
    try {
      const response = await request(app).get(`${base()}/export`).set('Cookie', adminCookie);
      expect(response.status).toBe(422);
      expect(response.body.error.code).toBe('EXPORT_TOO_LARGE');
    } finally {
      ledgerLimits.maxExportRows = original;
    }
  });
});

describe('read-only (AC-PMT-1)', () => {
  it('AC-PMT-1 offers no write routes under the payments list', async () => {
    for (const call of [request(app).post(base()), request(app).put(base()), request(app).delete(base())]) {
      expect((await call.set('Cookie', adminCookie).send({})).status).toBe(404);
    }
    expect(adminId).toBeTruthy();
  });
});

describe('draw filter options (AC-PMT-4)', () => {
  it('AC-PMT-4 gives agents the campaign draws for the filter, without the Draws API', async () => {
    const response = await request(app).get(`${base()}/summary`).set('Cookie', anitaCookie);
    expect(response.body.draws.map((draw: { drawNumber: number }) => draw.drawNumber)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(Object.keys(response.body.draws[0]).sort()).toEqual(['drawNumber', 'id']);
    expect((await request(app).get(`/api/v1/campaigns/${campaignId}/draws`).set('Cookie', anitaCookie)).status).toBe(403);
  });
});
