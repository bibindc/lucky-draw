import type { Request, Response } from 'express';
import { z } from 'zod';
import { LedgerError, exportLedger, ledgerDrawOptions, listLedger, resolveLedgerScope, summarizeLedger, type LedgerScope } from '../services/paymentLedger.service';
import { paymentLedgerQuerySchema, type PaymentLedgerQuery } from '../validators/payment.validator';

// Payments module (08-payments-module.md): read-only, for super admins and (scoped) agents.

async function readScope(request: Request, response: Response): Promise<{ scope: LedgerScope; query: PaymentLedgerQuery } | null> {
  const campaignId = z.uuid().safeParse(request.params.id);
  if (!campaignId.success) {
    response.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'A valid campaign id is required.' } });
    return null;
  }
  const query = paymentLedgerQuerySchema.safeParse(request.query);
  if (!query.success) {
    response.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Payment filters are invalid.', details: query.error.issues } });
    return null;
  }
  try {
    return { scope: await resolveLedgerScope(campaignId.data, query.data, { role: request.role, agentId: request.agentId }), query: query.data };
  } catch (error) {
    sendLedgerError(error, response);
    return null;
  }
}

function sendLedgerError(error: unknown, response: Response) {
  if (!(error instanceof LedgerError)) throw error;
  return response.status(error.status).json({ error: { code: error.code, message: error.message, ...(error.details ? { details: error.details } : {}) } });
}

export async function listPayments(request: Request, response: Response) {
  const resolved = await readScope(request, response);
  if (!resolved) return;
  return response.json(await listLedger(resolved.scope, resolved.query.page, resolved.query.pageSize));
}

export async function paymentSummary(request: Request, response: Response) {
  const resolved = await readScope(request, response);
  if (!resolved) return;
  // The draw filter's options travel with the summary: agents may not call the Draws API (AC-AGT-12).
  const [summary, draws] = await Promise.all([summarizeLedger(resolved.scope), ledgerDrawOptions(resolved.scope)]);
  return response.json({ summary, draws });
}

export async function exportPayments(request: Request, response: Response) {
  const resolved = await readScope(request, response);
  if (!resolved) return;
  try {
    return response.json(await exportLedger(resolved.scope));
  } catch (error) {
    return sendLedgerError(error, response);
  }
}
