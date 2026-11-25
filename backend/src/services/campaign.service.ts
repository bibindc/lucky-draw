import type { Prisma } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { scheduleIssues, type ScheduleIssue, type UpdateCampaignInput } from '../validators/campaign.validator';

type Client = Prisma.TransactionClient | typeof prisma;

export type StructureLockReason = 'PAYMENTS_EXIST' | 'PAYMENT_REQUESTS_PENDING' | 'DRAWS_STARTED';
export type StructureLock = { locked: boolean; reasons: StructureLockReason[] };

const lockReasonText: Record<StructureLockReason, string> = {
  PAYMENTS_EXIST: 'payments have been recorded',
  PAYMENT_REQUESTS_PENDING: 'agent payment requests are pending',
  DRAWS_STARTED: 'draws have started',
};

export class CampaignRuleError extends Error {
  code: string;
  status: number;
  details?: unknown;

  constructor(code: string, message: string, status = 409, details?: unknown) {
    super(message);
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

/** AC-CAM-13: draw count and amounts lock once money or draw activity exists. Voided payments still count. */
export async function campaignStructureLock(campaignId: string, client: Client = prisma): Promise<StructureLock> {
  const [payments, pendingPaymentRequests, startedDraws] = await Promise.all([
    client.paymentTransaction.count({ where: { participant: { campaignId } } }),
    client.approvalRequest.count({ where: { campaignId, type: 'PAYMENT', status: 'PENDING' } }),
    client.draw.count({ where: { campaignId, status: { not: 'SCHEDULED' } } }),
  ]);
  const reasons: StructureLockReason[] = [];
  if (payments > 0) reasons.push('PAYMENTS_EXIST');
  if (pendingPaymentRequests > 0) reasons.push('PAYMENT_REQUESTS_PENDING');
  if (startedDraws > 0) reasons.push('DRAWS_STARTED');
  return { locked: reasons.length > 0, reasons };
}

function validationError(issues: ScheduleIssue[]) {
  return new CampaignRuleError('VALIDATION_ERROR', 'Campaign configuration is invalid.', 400, issues);
}

/**
 * Applies a super-admin campaign edit atomically (AC-CAM-11..15). A draw-count change rebuilds the
 * schedule by draw number: kept draws are updated in place (so prizes and installments stay
 * attached), new draws get a Not Paid installment per participant, removed draws must have no prizes.
 */
export async function updateCampaign(campaignId: string, input: UpdateCampaignInput) {
  return prisma.$transaction(async (transaction) => {
    const campaign = await transaction.campaign.findUnique({
      where: { id: campaignId },
      include: { draws: { orderBy: { drawNumber: 'asc' } } },
    });
    if (!campaign) throw new CampaignRuleError('NOT_FOUND', 'Campaign was not found.', 404);

    const merged = {
      durationMonths: input.durationMonths ?? campaign.durationMonths,
      drawCount: input.drawCount ?? campaign.drawCount,
      perDrawAmountPaise: input.perDrawAmountPaise ?? campaign.perDrawAmountPaise,
      totalAmountPaise: input.totalAmountPaise ?? campaign.totalAmountPaise,
    };
    const drawCountChanged = merged.drawCount !== campaign.drawCount;
    const structureChanged =
      drawCountChanged ||
      input.draws !== undefined ||
      merged.perDrawAmountPaise !== campaign.perDrawAmountPaise ||
      merged.totalAmountPaise !== campaign.totalAmountPaise;

    if (structureChanged) {
      const lock = await campaignStructureLock(campaign.id, transaction);
      if (lock.locked) {
        throw new CampaignRuleError(
          'CAMPAIGN_STRUCTURE_LOCKED',
          `Draw count and amounts can no longer change because ${lock.reasons.map((reason) => lockReasonText[reason]).join(' and ')}.`,
          409,
          { reasons: lock.reasons },
        );
      }
    }

    const issues: ScheduleIssue[] = [];
    if (merged.totalAmountPaise !== merged.drawCount * merged.perDrawAmountPaise) {
      issues.push({ path: ['totalAmountPaise'], message: 'Total amount must equal draw count multiplied by per-draw amount.' });
    }
    if (drawCountChanged && !input.draws) {
      issues.push({ path: ['draws'], message: `Provide a schedule for all ${merged.drawCount} draws.` });
    } else if (!drawCountChanged && input.draws) {
      issues.push({ path: ['draws'], message: 'A new schedule is only accepted with a new draw count; edit individual draws instead.' });
    } else if (input.draws) {
      if (input.draws.length !== merged.drawCount) {
        issues.push({ path: ['draws'], message: `Provide a schedule for all ${merged.drawCount} draws.` });
      }
      issues.push(...scheduleIssues(input.draws, merged.durationMonths));
    } else if (merged.durationMonths !== campaign.durationMonths && scheduleIssues(campaign.draws, merged.durationMonths, { requireFuture: false }).length > 0) {
      issues.push({ path: ['durationMonths'], message: 'Every existing draw must fall within the duration from the first draw.' });
    }
    if (issues.length > 0) throw validationError(issues);

    if (input.draws) {
      const newDraws = input.draws;
      const removedDraws = campaign.draws.filter((draw) => draw.drawNumber > newDraws.length);
      if (removedDraws.length > 0) {
        const withPrizes = await transaction.prize.findMany({
          where: { drawId: { in: removedDraws.map((draw) => draw.id) } },
          select: { draw: { select: { drawNumber: true } } },
        });
        const drawNumbers = [...new Set(withPrizes.map((prize) => prize.draw!.drawNumber))].sort((a, b) => a - b);
        if (drawNumbers.length > 0) {
          throw new CampaignRuleError(
            'DRAW_HAS_PRIZES',
            `Remove or move the prizes of draw ${drawNumbers.join(', ')} before reducing the draw count.`,
            409,
            { drawNumbers },
          );
        }
        const removedIds = removedDraws.map((draw) => draw.id);
        // Unlocked means no payments, so these installments are all Not Paid with no allocations.
        await transaction.drawPayment.deleteMany({ where: { drawId: { in: removedIds } } });
        await transaction.draw.deleteMany({ where: { id: { in: removedIds } } });
      }

      for (const draw of campaign.draws.filter((existing) => existing.drawNumber <= newDraws.length)) {
        await transaction.draw.update({ where: { id: draw.id }, data: newDraws[draw.drawNumber - 1] });
      }

      const addedDraws = newDraws.slice(campaign.draws.length);
      if (addedDraws.length > 0) {
        const participants = await transaction.participant.findMany({ where: { campaignId: campaign.id }, select: { id: true } });
        for (const [offset, draw] of addedDraws.entries()) {
          const created = await transaction.draw.create({
            data: { ...draw, campaignId: campaign.id, drawNumber: campaign.draws.length + offset + 1 },
          });
          if (participants.length > 0) {
            await transaction.drawPayment.createMany({
              data: participants.map((participant) => ({ participantId: participant.id, drawId: created.id })),
            });
          }
        }
      }
    }

    await transaction.campaign.update({
      where: { id: campaign.id },
      data: { ...(input.name !== undefined && { name: input.name }), ...merged },
    });
    return transaction.campaign.findUniqueOrThrow({
      where: { id: campaign.id },
      include: { draws: { orderBy: { drawNumber: 'asc' } } },
    });
  });
}
