import type { Request, Response } from 'express';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { PrismaClient } from '@prisma/client';
import { createTestDatabase } from './testDatabase';

// Campaign edits and the structure lock against a throwaway SQLite database built from the real migrations.
let cleanup: (() => void) | undefined;
let prisma: PrismaClient;
let campaignStructureLock: typeof import('../../src/services/campaign.service').campaignStructureLock;
let controller: typeof import('../../src/controllers/campaign.controller');
let adminId: string;
let agentId: string;
let nextSerial = 1000;

const dayMs = 86_400_000;
const daysFromNow = (days: number) => new Date(Date.now() + days * dayMs);
const schedule = (count: number, prizeCount = 2) =>
  Array.from({ length: count }, (_, index) => ({ scheduledAt: daysFromNow(10 + index * 7).toISOString(), prizeCount }));

beforeAll(async () => {
  ({ cleanup } = createTestDatabase('campaigns'));
  ({ prisma } = await import('../../src/lib/prisma'));
  ({ campaignStructureLock } = await import('../../src/services/campaign.service'));
  controller = await import('../../src/controllers/campaign.controller');

  adminId = (await prisma.admin.create({ data: { email: 'admin@example.com', name: 'Admin', passwordHash: 'x' } })).id;
  agentId = (await prisma.agent.create({
    data: { agentCode: 'AG-1000', name: 'Agent One', email: 'agent@example.com', mobile: '9876543210', passwordHash: 'x' },
  })).id;
}, 60_000);

afterAll(async () => {
  await prisma?.$disconnect();
  cleanup?.();
});

/** A campaign with `drawCount` scheduled future draws, ₹300 per draw, and optional participants with one installment per draw. */
async function createCampaign(drawCount: number, participantCount = 0) {
  const campaign = await prisma.campaign.create({
    data: { name: 'Autumn Circle', durationMonths: 5, drawCount, totalAmountPaise: drawCount * 30_000, perDrawAmountPaise: 30_000 },
  });
  const draws = [];
  for (const [index, draw] of schedule(drawCount).entries()) {
    draws.push(await prisma.draw.create({ data: { campaignId: campaign.id, drawNumber: index + 1, scheduledAt: new Date(draw.scheduledAt), prizeCount: 2 } }));
  }
  const participants = [];
  for (let index = 0; index < participantCount; index += 1) {
    const serial = nextSerial++;
    participants.push(await prisma.participant.create({
      data: {
        campaignId: campaign.id, name: `Person ${serial}`, participantNumber: serial, email: `p${serial}@example.com`,
        drawPayments: { create: draws.map((draw) => ({ drawId: draw.id })) },
      },
    }));
  }
  return { campaign, draws, participants };
}

async function call(handler: (request: Request, response: Response) => Promise<unknown>, id: string, body?: unknown) {
  const json = vi.fn();
  const status = vi.fn();
  const response = { status, json } as unknown as Response;
  status.mockReturnValue(response);
  await handler({ params: { id }, body } as unknown as Request, response);
  return { status: status.mock.calls[0]?.[0] ?? 200, body: json.mock.calls[0][0] };
}

const patch = (id: string, body: unknown) => call(controller.updateCampaign, id, body);
const issuePaths = (body: { error: { details: { path: (string | number)[] }[] } }) => body.error.details.map((issue) => issue.path.join('.'));

describe('campaign structure lock (AC-CAM-13)', () => {
  it('is unlocked for a fresh campaign and reported on the campaign detail', async () => {
    const { campaign } = await createCampaign(3, 2);

    expect(await campaignStructureLock(campaign.id)).toEqual({ locked: false, reasons: [] });
    const detail = await call(controller.getCampaign, campaign.id);
    expect(detail.body.campaign.structureLock).toEqual({ locked: false, reasons: [] });
  });

  it('locks once a payment exists, even after it is voided', async () => {
    const { campaign, participants } = await createCampaign(3, 1);
    await prisma.paymentTransaction.create({
      data: { participantId: participants[0].id, amountPaise: 30_000, method: 'CASH', status: 'VOIDED', voidedAt: new Date(), recordedByAdminId: adminId },
    });

    expect(await campaignStructureLock(campaign.id)).toEqual({ locked: true, reasons: ['PAYMENTS_EXIST'] });
    const detail = await call(controller.getCampaign, campaign.id);
    expect(detail.body.campaign.structureLock).toEqual({ locked: true, reasons: ['PAYMENTS_EXIST'] });
  });

  it('locks while an agent payment request is pending, but not once it is decided', async () => {
    const { campaign, participants } = await createCampaign(3, 1);
    const pending = await prisma.approvalRequest.create({
      data: { type: 'PAYMENT', campaignId: campaign.id, participantId: participants[0].id, agentId, payload: {} },
    });
    expect(await campaignStructureLock(campaign.id)).toEqual({ locked: true, reasons: ['PAYMENT_REQUESTS_PENDING'] });

    await prisma.approvalRequest.update({ where: { id: pending.id }, data: { status: 'REJECTED' } });
    expect((await campaignStructureLock(campaign.id)).locked).toBe(false);
  });

  it('locks once any draw is no longer scheduled', async () => {
    const { campaign, draws } = await createCampaign(3);
    await prisma.draw.update({ where: { id: draws[0].id }, data: { status: 'CANCELLED' } });

    expect(await campaignStructureLock(campaign.id)).toEqual({ locked: true, reasons: ['DRAWS_STARTED'] });
  });

  it('rejects a structural edit on a locked campaign and saves nothing from the request', async () => {
    const { campaign, participants } = await createCampaign(3, 1);
    await prisma.paymentTransaction.create({ data: { participantId: participants[0].id, amountPaise: 30_000, method: 'CASH', recordedByAdminId: adminId } });

    const result = await patch(campaign.id, { name: 'Renamed', perDrawAmountPaise: 50_000, totalAmountPaise: 150_000 });

    expect(result.status).toBe(409);
    expect(result.body.error).toEqual(expect.objectContaining({ code: 'CAMPAIGN_STRUCTURE_LOCKED', details: { reasons: ['PAYMENTS_EXIST'] } }));
    expect(result.body.error.message).toContain('payments have been recorded');
    expect(await prisma.campaign.findUnique({ where: { id: campaign.id } })).toEqual(
      expect.objectContaining({ name: 'Autumn Circle', perDrawAmountPaise: 30_000, totalAmountPaise: 90_000 }),
    );
  });
});

describe('campaign name and duration edits', () => {
  it('AC-CAM-10: an unknown campaign is not found', async () => {
    const result = await patch('00000000-0000-4000-8000-000000000999', { name: 'Ghost' });
    expect(result.status).toBe(404);
  });

  it('AC-CAM-11: renames a campaign with payments and a completed draw without touching history', async () => {
    const { campaign, draws, participants } = await createCampaign(2, 1);
    await prisma.draw.update({ where: { id: draws[0].id }, data: { status: 'COMPLETED' } });
    const payment = await prisma.paymentTransaction.create({ data: { participantId: participants[0].id, amountPaise: 30_000, method: 'CASH', recordedByAdminId: adminId } });
    const prize = await prisma.prize.create({ data: { campaignId: campaign.id, drawId: draws[0].id, name: 'Gold coin', rank: 1, totalQuantity: 1, assignedQuantity: 1 } });
    const winner = await prisma.winner.create({ data: { drawId: draws[0].id, participantId: participants[0].id, prizeId: prize.id } });
    const before = await Promise.all([
      prisma.paymentTransaction.findUnique({ where: { id: payment.id } }),
      prisma.draw.findMany({ where: { campaignId: campaign.id }, orderBy: { drawNumber: 'asc' } }),
      prisma.winner.findUnique({ where: { id: winner.id } }),
    ]);

    const result = await patch(campaign.id, { name: '  Diwali Circle  ' });

    expect(result.status).toBe(200);
    expect(result.body.campaign.name).toBe('Diwali Circle');
    expect(result.body.campaign.structureLock.locked).toBe(true);
    expect(await Promise.all([
      prisma.paymentTransaction.findUnique({ where: { id: payment.id } }),
      prisma.draw.findMany({ where: { campaignId: campaign.id }, orderBy: { drawNumber: 'asc' } }),
      prisma.winner.findUnique({ where: { id: winner.id } }),
    ])).toEqual(before);
  });

  it('AC-CAM-11: rejects a blank name with a field error', async () => {
    const { campaign } = await createCampaign(2);
    const result = await patch(campaign.id, { name: '   ' });

    expect(result.status).toBe(400);
    expect(issuePaths(result.body)).toEqual(['name']);
  });

  it('AC-CAM-12: extends the duration without changing draws', async () => {
    const { campaign, draws } = await createCampaign(3);
    const result = await patch(campaign.id, { durationMonths: 6 });

    expect(result.status).toBe(200);
    expect(result.body.campaign.durationMonths).toBe(6);
    expect(result.body.campaign.draws.map((draw: { id: string }) => draw.id)).toEqual(draws.map((draw) => draw.id));
  });

  it('AC-CAM-12: stays editable on a locked campaign whose draws are in the past', async () => {
    const { campaign, draws } = await createCampaign(2);
    await prisma.draw.update({ where: { id: draws[0].id }, data: { status: 'COMPLETED', scheduledAt: daysFromNow(-30) } });

    const result = await patch(campaign.id, { durationMonths: 4 });
    expect(result.status).toBe(200);
  });

  it('AC-CAM-12: rejects a duration that would leave the last draw outside it', async () => {
    const { campaign } = await createCampaign(2);
    await prisma.draw.updateMany({ where: { campaignId: campaign.id, drawNumber: 2 }, data: { scheduledAt: daysFromNow(10 + 60) } });

    const result = await patch(campaign.id, { durationMonths: 1 });

    expect(result.status).toBe(400);
    expect(issuePaths(result.body)).toEqual(['durationMonths']);
    expect((await prisma.campaign.findUnique({ where: { id: campaign.id } }))?.durationMonths).toBe(5);
  });
});

describe('campaign amount edits (AC-CAM-14)', () => {
  it('changes the per-draw and total amounts while unlocked', async () => {
    const { campaign } = await createCampaign(10);
    const result = await patch(campaign.id, { perDrawAmountPaise: 50_000, totalAmountPaise: 500_000 });

    expect(result.status).toBe(200);
    expect(result.body.campaign).toEqual(expect.objectContaining({ perDrawAmountPaise: 50_000, totalAmountPaise: 500_000 }));
  });

  it('rejects a total that is not draw count × per-draw amount', async () => {
    const { campaign } = await createCampaign(10);
    const result = await patch(campaign.id, { perDrawAmountPaise: 50_000 });

    expect(result.status).toBe(400);
    expect(issuePaths(result.body)).toEqual(['totalAmountPaise']);
  });
});

describe('draw count changes rebuild the schedule (AC-CAM-15)', () => {
  const installments = (participantId: string) =>
    prisma.drawPayment.findMany({ where: { participantId }, include: { draw: true }, orderBy: { draw: { drawNumber: 'asc' } } });

  it('increases the draw count, keeping draws 1–5 and their prizes', async () => {
    const { campaign, draws, participants } = await createCampaign(5, 2);
    const prize = await prisma.prize.create({ data: { campaignId: campaign.id, drawId: draws[2].id, name: 'Watch', rank: 1, totalQuantity: 2 } });
    const newSchedule = schedule(10, 3);

    const result = await patch(campaign.id, { drawCount: 10, totalAmountPaise: 300_000, draws: newSchedule });

    expect(result.status).toBe(200);
    const updated = result.body.campaign.draws as { id: string; drawNumber: number; scheduledAt: Date; prizeCount: number; status: string }[];
    expect(updated.map((draw) => draw.drawNumber)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(updated.slice(0, 5).map((draw) => draw.id)).toEqual(draws.map((draw) => draw.id));
    expect(updated.every((draw) => draw.prizeCount === 3 && draw.status === 'SCHEDULED')).toBe(true);
    expect(updated.map((draw) => new Date(draw.scheduledAt).toISOString())).toEqual(newSchedule.map((draw) => draw.scheduledAt));
    expect((await prisma.prize.findUnique({ where: { id: prize.id } }))?.drawId).toBe(draws[2].id);
    for (const participant of participants) {
      const rows = await installments(participant.id);
      expect(rows.map((row) => row.draw.drawNumber)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
      expect(rows.every((row) => row.status === 'NOT_PAID')).toBe(true);
    }
  });

  it('decreases the draw count, removing later draws and their installments', async () => {
    const { campaign, draws, participants } = await createCampaign(10, 2);

    const result = await patch(campaign.id, { drawCount: 5, totalAmountPaise: 150_000, draws: schedule(5) });

    expect(result.status).toBe(200);
    expect(result.body.campaign.draws.map((draw: { id: string }) => draw.id)).toEqual(draws.slice(0, 5).map((draw) => draw.id));
    expect(await prisma.draw.count({ where: { id: { in: draws.slice(5).map((draw) => draw.id) } } })).toBe(0);
    for (const participant of participants) {
      expect((await installments(participant.id)).map((row) => row.draw.drawNumber)).toEqual([1, 2, 3, 4, 5]);
    }
  });

  it('refuses to remove a draw that has prizes and changes nothing', async () => {
    const { campaign, draws } = await createCampaign(10);
    await prisma.prize.create({ data: { campaignId: campaign.id, drawId: draws[7].id, name: 'Bike', rank: 1, totalQuantity: 1 } });

    const result = await patch(campaign.id, { name: 'Smaller', drawCount: 5, totalAmountPaise: 150_000, draws: schedule(5) });

    expect(result.status).toBe(409);
    expect(result.body.error).toEqual(expect.objectContaining({ code: 'DRAW_HAS_PRIZES', details: { drawNumbers: [8] } }));
    expect(await prisma.draw.count({ where: { campaignId: campaign.id } })).toBe(10);
    expect((await prisma.campaign.findUnique({ where: { id: campaign.id } }))?.name).toBe('Autumn Circle');
  });

  it('requires a schedule of exactly the new draw count', async () => {
    const { campaign } = await createCampaign(5);

    const missing = await patch(campaign.id, { drawCount: 6, totalAmountPaise: 180_000 });
    expect(missing.status).toBe(400);
    expect(issuePaths(missing.body)).toEqual(['draws']);

    const wrongLength = await patch(campaign.id, { drawCount: 6, totalAmountPaise: 180_000, draws: schedule(4) });
    expect(wrongLength.status).toBe(400);
    expect(issuePaths(wrongLength.body)).toContain('draws');

    const unchangedCount = await patch(campaign.id, { draws: schedule(5) });
    expect(unchangedCount.status).toBe(400);
    expect(issuePaths(unchangedCount.body)).toEqual(['draws']);
  });

  it('rejects past, duplicate and out-of-order dates with per-draw errors', async () => {
    const { campaign } = await createCampaign(2);
    const draws = schedule(3);
    draws[0].scheduledAt = daysFromNow(-1).toISOString();
    draws[2].scheduledAt = draws[1].scheduledAt;

    const result = await patch(campaign.id, { drawCount: 3, totalAmountPaise: 90_000, draws });

    expect(result.status).toBe(400);
    expect(issuePaths(result.body)).toEqual(expect.arrayContaining(['draws.0.scheduledAt', 'draws.2.scheduledAt']));
    expect(await prisma.draw.count({ where: { campaignId: campaign.id } })).toBe(2);
  });

  it('rejects a prize count below one', async () => {
    const { campaign } = await createCampaign(2);
    const result = await patch(campaign.id, { drawCount: 3, totalAmountPaise: 90_000, draws: schedule(3, 0) });

    expect(result.status).toBe(400);
    expect(issuePaths(result.body)).toEqual(expect.arrayContaining(['draws.0.prizeCount']));
  });
});
