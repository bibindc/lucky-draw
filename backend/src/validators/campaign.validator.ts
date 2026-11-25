import { z } from 'zod';

const drawInputSchema = z.object({
  scheduledAt: z.iso.datetime({ offset: true }).transform((value) => new Date(value)),
  prizeCount: z.number().int().min(1),
});

export const createCampaignSchema = z
  .object({
    name: z.string().trim().min(1),
    durationMonths: z.number().int().min(1).default(5),
    drawCount: z.number().int().min(1).default(10),
    totalAmountPaise: z.number().int().positive().default(300_000),
    perDrawAmountPaise: z.number().int().positive().default(30_000),
    draws: z.array(drawInputSchema).min(1),
  })
  .superRefine((campaign, context) => {
    if (campaign.totalAmountPaise !== campaign.drawCount * campaign.perDrawAmountPaise) {
      context.addIssue({
        code: 'custom',
        path: ['totalAmountPaise'],
        message: 'Total amount must equal draw count multiplied by per-draw amount.',
      });
    }

    if (campaign.draws.length !== campaign.drawCount) {
      context.addIssue({
        code: 'custom',
        path: ['draws'],
        message: `Provide a schedule for all ${campaign.drawCount} draws.`,
      });
    }

    scheduleIssues(campaign.draws, campaign.durationMonths).forEach((issue) => context.addIssue({ code: 'custom', ...issue }));
  });

// Field-level shape of a campaign edit (AC-CAM-11..15). Rules that depend on the stored campaign
// (amount totals, schedule length, lock state) are checked by the campaign service.
export const updateCampaignSchema = z
  .object({
    name: z.string().trim().min(1, 'Campaign name is required.'),
    durationMonths: z.number().int().min(1),
    drawCount: z.number().int().min(1),
    totalAmountPaise: z.number().int().positive(),
    perDrawAmountPaise: z.number().int().positive(),
    draws: z.array(drawInputSchema).min(1),
  })
  .partial()
  .refine((data) => Object.values(data).some((value) => value !== undefined), 'Provide at least one campaign field to update.');

export type UpdateCampaignInput = z.infer<typeof updateCampaignSchema>;

export type ScheduleIssue ={ path: (string | number)[]; message: string };

/**
 * AC-CAM-4 checks on a draw schedule ordered by draw number: unique, chronological and within
 * `durationMonths` of the first draw. New schedules must also be in the future; pass
 * `requireFuture: false` to re-check stored draws against a new duration (AC-CAM-12).
 */
export function scheduleIssues(
  draws: { scheduledAt: Date }[],
  durationMonths: number,
  { requireFuture = true }: { requireFuture?: boolean } = {},
): ScheduleIssue[] {
  const firstDate = draws[0]?.scheduledAt;
  if (!firstDate) return [];

  const latestDate = addUtcMonths(firstDate, durationMonths);
  const seenDates = new Set<number>();
  const issues: ScheduleIssue[] = [];

  draws.forEach((draw, index) => {
    const path = ['draws', index, 'scheduledAt'];
    const timestamp = draw.scheduledAt.getTime();
    if (requireFuture && timestamp <= Date.now()) {
      issues.push({ path, message: 'Draw date and time must be in the future.' });
    }
    if (seenDates.has(timestamp)) {
      issues.push({ path, message: 'Draw dates and times must be unique.' });
    }
    seenDates.add(timestamp);

    if (index > 0 && timestamp <= draws[index - 1].scheduledAt.getTime()) {
      issues.push({ path, message: 'Draws must be scheduled in chronological order.' });
    }
    if (timestamp > latestDate.getTime()) {
      issues.push({ path, message: 'Draw date must fall within the campaign duration.' });
    }
  });

  return issues;
}

export const updateDrawSchema = z
  .object({
    scheduledAt: z.iso.datetime({ offset: true }).transform((value) => new Date(value)).optional(),
    prizeCount: z.number().int().min(1).optional(),
  })
  .refine((data) => Object.keys(data).length > 0, 'Provide a draw date or prize count to update.');

export function addUtcMonths(date: Date, months: number): Date {
  const targetMonth = date.getUTCMonth() + months;
  const year = date.getUTCFullYear() + Math.floor(targetMonth / 12);
  const month = targetMonth % 12;
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();

  return new Date(
    Date.UTC(
      year,
      month,
      Math.min(date.getUTCDate(), lastDay),
      date.getUTCHours(),
      date.getUTCMinutes(),
      date.getUTCSeconds(),
      date.getUTCMilliseconds(),
    ),
  );
}