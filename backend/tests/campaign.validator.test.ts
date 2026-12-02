import { describe, expect, it } from 'vitest';
import { createCampaignSchema, scheduleIssues, updateCampaignSchema } from '../src/validators/campaign.validator';

function campaignWithDates(firstOffsetDays: number, secondOffsetDays: number) {
  return {
    name: 'Spring Circle',
    durationMonths: 2,
    drawCount: 2,
    totalAmountPaise: 60_000,
    perDrawAmountPaise: 30_000,
    draws: [firstOffsetDays, secondOffsetDays].map((offset, index) => ({
      scheduledAt: new Date(Date.now() + offset * 24 * 60 * 60 * 1000).toISOString(),
      prizeCount: index + 1,
    })),
  };
}

describe('campaign configuration validation', () => {
  it('accepts a valid campaign and scheduled draw list', () => {
    const result = createCampaignSchema.safeParse(campaignWithDates(20, 40));

    expect(result.success).toBe(true);
  });

  it('rejects amount mismatch, duplicate dates, and incomplete schedules', () => {
    const input = campaignWithDates(20, 20);
    input.totalAmountPaise = 50_000;

    const result = createCampaignSchema.safeParse(input);

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.map((issue) => issue.path.join('.'))).toEqual(
        expect.arrayContaining(['totalAmountPaise', 'draws.1.scheduledAt']),
      );
    }
  });

  it('rejects non-chronological and out-of-duration draw dates', () => {
    const nonChronological = createCampaignSchema.safeParse(campaignWithDates(80, 20));

    expect(nonChronological.success).toBe(false);
    if (!nonChronological.success) {
      expect(nonChronological.error.issues.some((issue) => issue.message.includes('chronological'))).toBe(true);
    }

    const outsideDuration = campaignWithDates(20, 80);
    outsideDuration.durationMonths = 1;
    const durationResult = createCampaignSchema.safeParse(outsideDuration);
    expect(durationResult.success).toBe(false);
    if (!durationResult.success) {
      expect(durationResult.error.issues.some((issue) => issue.message.includes('campaign duration'))).toBe(true);
    }
  });
});

describe('campaign edit validation', () => {
  function issuePaths(input: unknown) {
    const result = updateCampaignSchema.safeParse(input);
    return result.success ? [] : result.error.issues.map((issue) => issue.path.join('.'));
  }

  it('AC-CAM-11: accepts a rename and rejects a blank name', () => {
    expect(updateCampaignSchema.safeParse({ name: '  Diwali Circle  ' }).data).toEqual({ name: 'Diwali Circle' });
    expect(issuePaths({ name: '   ' })).toEqual(['name']);
  });

  it('AC-CAM-12: rejects a duration below one month', () => {
    expect(issuePaths({ durationMonths: 0 })).toEqual(['durationMonths']);
    expect(updateCampaignSchema.safeParse({ durationMonths: 6 }).success).toBe(true);
  });

  it('AC-CAM-14: rejects non-positive and fractional paise amounts', () => {
    expect(issuePaths({ perDrawAmountPaise: 0, totalAmountPaise: -100 })).toEqual(
      expect.arrayContaining(['perDrawAmountPaise', 'totalAmountPaise']),
    );
    expect(issuePaths({ perDrawAmountPaise: 300.5 })).toEqual(['perDrawAmountPaise']);
  });

  it('rejects an empty edit', () => {
    expect(updateCampaignSchema.safeParse({}).success).toBe(false);
  });

  it('AC-CAM-12: re-checks stored draws against a new duration without requiring future dates', () => {
    const draws = [new Date('2026-01-10T12:30:00Z'), new Date('2026-04-10T12:30:00Z')].map((scheduledAt) => ({ scheduledAt }));

    expect(scheduleIssues(draws, 3, { requireFuture: false })).toEqual([]);
    expect(scheduleIssues(draws, 2, { requireFuture: false })).toEqual([
      { path: ['draws', 1, 'scheduledAt'], message: 'Draw date must fall within the campaign duration.' },
    ]);
  });
});
