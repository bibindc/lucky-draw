import { Router } from 'express';
import { requireSuperAdmin } from '../middleware/auth';
import { getPaymentHistory, recordPayment, voidPayment } from '../controllers/payment.controller';
import { exportPayments, listPayments, paymentSummary } from '../controllers/paymentLedger.controller';

export const paymentRouter = Router();

// Per-route guards: a router-wide guard on this /api/v1-mounted router would block agents from later routes.
paymentRouter.post('/participants/:id/payments', requireSuperAdmin, recordPayment);
paymentRouter.get('/participants/:id/payments', requireSuperAdmin, getPaymentHistory);
paymentRouter.post('/payments/:transactionId/void', requireSuperAdmin, voidPayment);

// Payments module (08-payments-module.md): super admins and agents; the service scopes agents to their own collections (AC-PMT-5).
paymentRouter.get('/campaigns/:id/payments', listPayments);
paymentRouter.get('/campaigns/:id/payments/summary', paymentSummary);
paymentRouter.get('/campaigns/:id/payments/export', exportPayments);
