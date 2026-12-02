# Tasks

## 1. Index and migrations

- [x] 1.1 Add `@@index([collectedByAgentId, paidOn])` to `PaymentTransaction` in `backend/prisma/schema.prisma` (design D7). Verify that `npx prisma validate --schema backend/prisma/schema.prisma` passes.
- [x] 1.2 Back up `backend/dev.db` to `backend/dev.db.before-payment-ledger.bak`, stop the API dev server if it holds the Prisma engine, then run `npm run prisma:migrate --workspace backend -- --name add_payment_ledger_index` and `npm run prisma:generate --workspace backend`. Verify that the new migration contains only the `CREATE INDEX` and that the payment count in `dev.db` is unchanged.
- [x] 1.3 Run `npm run postgres:migration --workspace backend -- add_payment_ledger_index`. Verify that `npm run postgres:check --workspace backend` passes.

## 2. Ledger filter and list endpoint

- [x] 2.1 Add `paymentLedgerQuerySchema` to `backend/src/validators/payment.validator.ts` (`serial`, `name`, `drawId`, `agent` = uuid or `office`, `from`/`to` India dates with `from ≤ to`, `page`, `pageSize` 25/50/100). Verify with unit tests in `backend/tests/payment.validator.test.ts` tagged AC-PMT-4 (valid combinations, `from` after `to`, a bad serial, an unknown `agent` value).
- [x] 2.2 Create `backend/src/services/paymentLedger.service.ts` with `buildLedgerScope` (agents forced to their own id and the `agent` filter ignored; a `drawId` must belong to the campaign) and `transactionWhere` (serial, `containsText` name, covers-draw through allocations, collector agent or `office` = null, inclusive India date range on `paidOn`), per design D2.
- [x] 2.3 Add `listPayments` (ordered by `paidOn` desc, then `createdAt` desc; explicit row shape with `drawNumbers` and `collector` AGENT/OFFICE; pagination) and route `GET /campaigns/:id/payments`, open to super admins and agents. Verify with a new `backend/tests/integration/paymentLedger.test.ts` covering:
  - AC-PMT-2: an advance payment is one row with draws 3–7; collector agent vs Office; order by payment date
  - AC-PMT-3: page sizes, totals and page count
  - AC-PMT-4: every filter, plus Office, the inclusive date range and `VALIDATION_ERROR`
  - AC-PMT-5: an agent sees only their own payments; an agent filter they send is ignored; a reassigned participant's payment stays with the collector; office payments are hidden from agents
  - AC-PMT-7: voided rows are listed with status VOIDED
  - AC-PMT-1: no session → 401; an unknown campaign → 404
- [x] 2.4 For agents, add their pending `PAYMENT` requests as `AWAITING_APPROVAL` rows on page 1 (draws via `selectPaymentDraws` without writing; amount = per-draw × draws in paise; date = `payload.paidOn` or the India date of `submittedAt`; same filters; not counted in `pagination.total`), per design D3. Verify with integration tests tagged AC-PMT-6: a pending request shows for its agent only; after approval it becomes a recorded payment row; super admins get no request rows; a request whose draws can no longer be selected still shows with its count.

## 3. Summary and export endpoints

- [x] 3.1 Add `GET /campaigns/:id/payments/summary` (recorded total and count, voided count, by-method sums with every method present, awaiting count and amount; agent-scoped; same filters), per design D4. Verify with integration tests tagged AC-PMT-8 (an agent's handover total for a date range, with cash and UPI split; totals across more than one page; awaiting count and amount for super admins with an agent filter) and AC-PMT-7 (voided payments excluded from every sum).
- [x] 3.2 Add `GET /campaigns/:id/payments/export` (all matches in list order with the summary; 422 `EXPORT_TOO_LARGE` above `maxExportRows`; agents get their awaiting rows too). Verify with integration tests tagged AC-PMT-9 (matches the filters across pages, agent scoping) and AC-PMT-10 (the too-large refusal using a lowered limit).
- [x] 3.3 Add the three ledger routes to `backend/tests/routing.test.ts` as reachable by agents, and keep `POST /participants/:id/payments` and `POST /payments/:id/void` blocked for agents. Verify that `npm test --workspace backend` passes (AC-PMT-1, AC-PMT-5).

## 4. Specs documents

- [x] 4.1 Create `specs/08-payments-module.md` (purpose, decisions, AC-PMT-1..10 marked Built, API, screens, out of scope), widen AC-AGT-12 and the permission and screen sections in `specs/04-agent-module.md`, and add the endpoints, screen and a pointer to 08 in `specs/02-design.md`. Verify by reading that every AC id in `openspec/changes/payments-module/specs/payment-ledger/spec.md` appears in `specs/08-payments-module.md`.

## 5. Payments screen

- [x] 5.1 Add `frontend/src/api/payments.ts` (`listPayments`, `getPaymentSummary`, `exportPayments` with the shared filter type, and `CampaignApiError` on failure). Verify with a unit test that filters become query parameters (empty values omitted, `agent=office`).
- [x] 5.2 Declare the `Wallet` icon in `frontend/src/lucide-react.d.ts`, add Payments to `superAdminNavigation` (after Participants) and to `agentNavigation` (between Participants and My requests) in `App.tsx`, and route it to the new page. Verify with `App.test.tsx` cases tagged AC-PMT-1 (both roles see Payments; an agent sees exactly Participants, Payments and My requests).
- [x] 5.3 Build `frontend/src/pages/payments/PaymentsPage.tsx`: the campaign picker, the filter bar (debounced name, draw select, agent select for super admins only with Office, a date range capped at India today, Clear), the table (draws shown compactly, voided rows struck through, awaiting rows marked) and the pagination footer, using only existing colour tokens. Verify with `PaymentsPage.test.tsx` cases tagged AC-PMT-2, AC-PMT-3, AC-PMT-4 (filters reset to page 1; no agent select for agents), AC-PMT-6 and AC-PMT-7, and the agents' empty state.
- [x] 5.4 Add the overview tiles fed by the summary query (keyed on campaign and filters, not page; "You collected" wording for agents; rupees with Indian grouping). Verify with tests tagged AC-PMT-8 (the tiles change with the filters and not with the page).

## 6. Export

- [x] 6.1 Add `frontend/src/utils/paymentListExport.ts` (Excel sheets `Payments` and `Export details` with the campaign, filters or "All payments", count, totals by method and generation time in Asia/Kolkata; PDF in A4 landscape with the same header and page numbers; `payments-<slug>-<date>` file names; awaiting rows labelled and excluded from totals). Verify with `paymentListExport.test.ts` tagged AC-PMT-9 and AC-PMT-10 (rows, filter description, totals, file name).
- [x] 6.2 Wire Export Excel and Export PDF on the page: disabled while loading, while exporting or when nothing matches; the `EXPORT_TOO_LARGE` message shown on failure. Verify with `PaymentsPage.test.tsx` cases tagged AC-PMT-9 and AC-PMT-10.

## 7. Integration checks

- [x] 7.1 In the running apps (`npm run dev`): as a super admin, open Payments for "Lucky fest -2026" and check the 8 existing payments show as Office with the right totals. Filter by draw, ID number, name and date range and watch the tiles follow. Export Excel and PDF and open both. As an agent, submit a payment request: check it appears as Awaiting approval; approve it as a super admin; check it moves into the agent's collected total. Check the agent sees no agent filter and no other agent's payments.
- [x] 7.2 Run `npm test`, `npm run lint` and `npm run build` from the repository root, and verify that all pass.

## Workflow follow-up

- Archive the change with `/opsx:archive payments-module` after review.
- Handover tracking (Level 2) is a separate future change.
