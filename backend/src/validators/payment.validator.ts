import { z } from 'zod';
import { indiaToday } from '../utils/indiaDate';

export const recordPaymentSchema = z
  .object({
    count: z.number().int().positive().optional(),
    drawIds: z.array(z.uuid()).min(1).optional(),
    method: z.enum(['CASH', 'UPI', 'BANK_TRANSFER', 'OTHER']),
    reference: z.string().trim().max(500).optional(),
    // The day the money was received (India date); defaults to today. Agents may collect first and enter it later.
    paidOn: z.iso.date().optional(),
  })
  .superRefine((payment, context) => {
    if (payment.paidOn && payment.paidOn > indiaToday()) {
      context.addIssue({ code: 'custom', path: ['paidOn'], message: 'The payment date cannot be in the future.' });
    }
    if (Boolean(payment.count) === Boolean(payment.drawIds?.length)) {
      context.addIssue({
        code: 'custom',
        path: ['drawIds'],
        message: 'Provide either a draw count or specific draw IDs.',
      });
    }
    if (payment.drawIds && new Set(payment.drawIds).size !== payment.drawIds.length) {
      context.addIssue({ code: 'custom', path: ['drawIds'], message: 'Draw IDs must be unique.' });
    }
  });

const blankToUndefined = (value: unknown) => (typeof value === 'string' && value.trim() === '' ? undefined : value);

/** Payments module filters (08-payments-module.md AC-PMT-3/4); the same on the list, summary and export. */
export const paymentLedgerQuerySchema = z
  .object({
    serial: z.preprocess(blankToUndefined, z.coerce.number().int('Enter a whole ID number.').positive('Enter a valid ID number.').max(999_999_999).optional()),
    name: z.preprocess(blankToUndefined, z.string().trim().max(120, 'Use at most 120 characters.').optional()),
    drawId: z.preprocess(blankToUndefined, z.uuid('Choose a draw.').optional()),
    agent: z.preprocess(blankToUndefined, z.union([z.literal('office'), z.uuid()], 'Choose an agent or Office.').optional()),
    from: z.preprocess(blankToUndefined, z.iso.date('Enter a valid date.').optional()),
    to: z.preprocess(blankToUndefined, z.iso.date('Enter a valid date.').optional()),
    page: z.preprocess(blankToUndefined, z.coerce.number().int().min(1).default(1)),
    pageSize: z.preprocess(blankToUndefined, z.coerce.number().pipe(z.union([z.literal(25), z.literal(50), z.literal(100)], 'Choose 25, 50 or 100 rows.')).default(25)),
  })
  .superRefine((query, context) => {
    if (query.from && query.to && query.from > query.to) {
      context.addIssue({ code: 'custom', path: ['from'], message: 'The start date must be on or before the end date.' });
    }
  });

export type PaymentLedgerQuery = z.infer<typeof paymentLedgerQuerySchema>;
