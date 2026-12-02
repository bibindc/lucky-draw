# Design

## Context

See proposal.md for why. The requirements are in `specs/payment-ledger/spec.md` (AC-PMT-1..10).

What exists today:

- **Payments.** A `PaymentTransaction` holds `amountPaise`, `method`, `reference`, `paidOn` (00:00 Asia/Kolkata of the day the money was received, stored as UTC), `status` (`RECORDED`/`VOIDED`), `recordedByAdminId`, `collectedByAgentId?`, `createdAt` and `voidedAt`. It covers one or more draws through `PaymentAllocation` → `DrawPayment` → `Draw`. All 8 existing transactions have allocations, so allocations are a reliable source for "draws covered".
- **Agent payments.** An agent's payment is an `ApprovalRequest` of type `PAYMENT` whose JSON `payload` is `{ count? | drawIds?, method, reference?, paidOn? }`. When it is approved, `recordParticipantPayment(..., { collectedByAgentId })` creates the transaction. The draws a `count` selects are chosen by the exported pure function `selectPaymentDraws`, and the amount is `perDrawAmountPaise × draws`.
- **Patterns to reuse.** The participant list's agent scoping (`buildParticipantListFilter`: an agent is forced to their own id, and an agent filter they send is ignored). Pagination (`page`, `pageSize` 25/50/100, `{ pagination: { page, pageSize, total, pageCount } }`). The export endpoint, which returns all matching rows, is capped by `maxExportRows` (10,000) with `EXPORT_TOO_LARGE`, and is turned into Excel or PDF in the browser (`winnerListExport.ts`, `exportFiles.ts`, `write-excel-file`, `jspdf` + `jspdf-autotable`). The India-date helpers are `indiaToday` and `startOfIndiaDate`.
- **Routing.** Payment routes are super-admin-only per route (`requireSuperAdmin`). Agents reach shared routes because guards are per route, not router-wide (G9 in 04-agent-module.md).
- **Frontend.** `pages/payments/` exists but holds only `.gitkeep`. Navigation is defined in `App.tsx` (`superAdminNavigation`, `agentNavigation`).

## Goals / Non-Goals

**Goals:**
- One query definition (the "ledger filter") shared by the list, the summary and the export, so the tiles, the rows and the file can never disagree.
- Agent scoping enforced on the server for all three endpoints, in the same way as the participant list.
- No schema change.

**Non-Goals:**
- Handover tracking or any write path (proposal, out of scope).
- Showing pending requests to super admins as list rows. They already have Approvals.
- Precomputed or cached totals. Aggregates are computed per request.

## Decisions

### D1. Three read-only endpoints on one filter

| Method | Path | Who | Returns |
|---|---|---|---|
| GET | `/campaigns/:id/payments` | super admin, agent (scoped) | `{ payments: LedgerRow[], pagination }` |
| GET | `/campaigns/:id/payments/summary` | super admin, agent (scoped) | `{ summary: { collectedPaise, paymentCount, voidedCount, awaiting: { count, amountPaise }, byMethod: { CASH, UPI, BANK_TRANSFER, OTHER } }, draws: { id, drawNumber }[] }`. `draws` feeds the draw filter, because agents may not call `/campaigns/:id/draws` (AC-AGT-12). |
| GET | `/campaigns/:id/payments/export` | super admin, agent (scoped) | `{ payments: LedgerRow[], summary, total }`, all matches up to `maxExportRows`, else 422 `EXPORT_TOO_LARGE` |

Query parameters, the same on all three: `serial` (int), `name` (string, trimmed, max 120), `drawId` (uuid of a draw in this campaign), `agent` (`<agent uuid>` or `office`; super admins only), `from` and `to` (`YYYY-MM-DD` India dates, `from ≤ to`), plus `page` and `pageSize` on the list. Validation uses a Zod schema in `payment.validator.ts`. Errors are `VALIDATION_ERROR` with `details`. An unknown campaign returns 404. A `drawId` from another campaign is a validation error.

- *Why a separate summary endpoint, not totals inside the list response?* The list refetches on every page change. The summary only depends on the filters, so the client caches it per filter set (React Query key without `page`), and paging does not recompute aggregates. *Alternative:* return totals with each page. Rejected because it recomputes aggregates on every page turn.
- *Why `/campaigns/:id/payments`?* It matches `/campaigns/:id/participants` and `/campaigns/:id/winners`, and keeps the campaign scope explicit. The existing `/participants/:id/payments` (participant history) is unchanged.

### D2. The ledger filter: one `where` builder in `paymentLedger.service.ts`

```
buildLedgerScope(request) -> { campaignId, agentScope: 'all' | 'office' | agentId, serial?, name?, drawId?, from?, to? }

transactionWhere(scope) = {
  participant: { campaignId, participantNumber?: serial, name?: { contains: name } },
  allocations?: { some: { drawPayment: { drawId } } },           // AC-PMT-4 "covers draw N"
  collectedByAgentId?: agentId | null (office),                    // AC-PMT-4/5
  paidOn?: { gte: startOfIndiaDate(from), lt: startOfIndiaDate(to) + 1 day },  // inclusive India range
}
```

- **Agent scope (AC-PMT-5).** When `request.role === 'AGENT'`, the scope is always `request.agentId`, and any `agent` parameter is ignored, as in `buildParticipantListFilter`. Scoping by `collectedByAgentId`, not by `participant.agentId`, means a later reassignment does not move a payment (AC-PMT-5).
- **Name match.** It is case-insensitive. SQLite's `contains` is case-insensitive for ASCII but Postgres's is not, so the filter uses `mode: 'insensitive'` on Postgres. The participant search already handles this with `containsText` in `backend/src/lib/textSearch.ts`, which the ledger reuses.
- **Dates (Asia/Kolkata).** `paidOn` is already 00:00 IST in UTC (AC-PAY-8). "To 25 Nov" means `paidOn < startOfIndiaDate('2026-11-26')`, so the whole India day is included. A `from` after `to` is rejected in the schema.
- **Ordering (AC-PMT-2).** `orderBy: [{ paidOn: 'desc' }, { createdAt: 'desc' }]`.
- **Row shape.** Every field is picked explicitly: `{ id, kind: 'PAYMENT', paidOn, createdAt, participant: { id, participantNumber, name }, amountPaise, drawNumbers: number[], method, reference, collector: { type: 'AGENT', id, name } | { type: 'OFFICE' }, status }`. Agents get the same shape. No admin email or recording admin is exposed to agents (G4 in 04-agent-module.md).

### D3. Pending payment requests as rows for agents only

For an agent, the list, summary and export also read `ApprovalRequest { type: 'PAYMENT', status: 'PENDING', campaignId, agentId: me }` and turn each one into `{ kind: 'REQUEST', status: 'AWAITING_APPROVAL', ... }`:

- **Draws and amount.** Use the request's `drawIds`, or, for a `count`, call `selectPaymentDraws(participant.drawPayments, payload)` without writing anything. The amount is `perDrawAmountPaise × draws.length`, in paise. If the selection now fails (for example, a draw has started), the row shows the requested count with no draw numbers and the amount `perDrawAmountPaise × count`. It stays visible, because the cash is still with the agent.
- **Payment date.** It is `payload.paidOn`, else the India date of `submittedAt`. The same serial, name, draw and date filters apply in memory after loading the agent's pending requests for the campaign. The volume is small (one agent's open requests), so in-memory filtering is fine.
- **Placement.** Requests are listed first, above the recorded payments, on page 1 only, and are not counted in `pagination.total`. This keeps server pagination simple over transactions. *Alternative:* merge requests and transactions into one sorted, paginated stream. Rejected because it needs a union query across two tables for little benefit, given an agent's requests are few.
- **Super admins.** The summary's `awaiting` counts all pending `PAYMENT` requests of the campaign that match the filters, where an `agent` filter means the requesting agent. They are not list rows (AC-PMT-6).

### D4. Summary aggregates on the server

`collectedPaise` and `paymentCount` come from `paymentTransaction.aggregate` with `status: 'RECORDED'` on the ledger filter. `byMethod` comes from `groupBy(['method'])` with `_sum.amountPaise`, and every method is always returned (0 when none). `voidedCount` is a count with `status: 'VOIDED'`. `awaiting` follows D3. All amounts are integer paise, and the UI formats them as rupees with Indian grouping (`inrText`). Voided payments never reach a sum (AC-PMT-7).

### D5. Screen

`pages/payments/PaymentsPage.tsx`:
- **Header.** Campaign picker (as on Participants and Winners), Export Excel, Export PDF.
- **Tiles row.** Collected (with "n payments · m voided not counted"), Awaiting approval (count · amount), and By method (four lines). The agent's copy says "You collected".
- **Filter bar.**
  - ID number (numeric input)
  - Name (search input, debounced 300 ms)
  - Draw select (draws of the campaign)
  - Agent select (super admins only): All, Office, then agents by name
  - From and to date inputs (`max` = India today)
  - A Clear filters link
- **Table columns:** Paid on, ID, Name, Amount, Draws (compact, e.g. "3–7" or "2, 5"), Method, Collected by, Status.
  - Voided: status pill "Voided", amount struck through, muted row.
  - Awaiting approval (agents): gold pill, italic row.
- **Pagination footer** as on Participants (AC-PAR-30 wording).
- **Navigation.** Add `{ label: 'Payments', icon: Wallet }` to `superAdminNavigation` after Participants, and to `agentNavigation` between Participants and My requests.
- **Colours.** Use only the existing tokens (visual-theme spec). Voided uses `--danger-*`, and awaiting approval uses `--gold-*`. No crimson, because these are not winner or live-draw cues.

### D6. Exports in the browser

`utils/paymentListExport.ts`, modelled on `winnerListExport.ts`:
- **Excel.** A sheet `Payments` with a frozen header and numeric rupee amounts, plus an `Export details` sheet: campaign, filters (or "All payments"), record count, collected total, totals by method, and generation time (Asia/Kolkata).
- **PDF.** A4 landscape with the same details in the header and page numbers in the footer.
- **File name.** `payments-<campaign-slug>-<YYYY-MM-DD>.xlsx|pdf`, using the existing `exportFileName`.
- **Agents.** Their awaiting-approval rows are included, labelled "Awaiting approval", and excluded from totals (AC-PMT-9).

### D7. Index

Add `@@index([collectedByAgentId, paidOn])` on `PaymentTransaction`. This is the agent's handover query. Campaign queries go through `participant.campaignId` (participants are indexed by campaign). *Decision:* include the index. It is cheap and makes the agent's most common query use an index on Postgres.

Migration:
- **SQLite:** back up `backend/dev.db`, then `npm run prisma:migrate --workspace backend -- --name add_payment_ledger_index` (`CREATE INDEX ... ON "PaymentTransaction"("collectedByAgentId", "paidOn")`).
- **Postgres:** `npm run postgres:migration --workspace backend -- add_payment_ledger_index`.

No rows are migrated or backfilled. The index covers existing rows automatically, and no column changes.

## Risks / Trade-offs

- **[Pending requests sit outside server pagination (D3)]** → They appear only on page 1 and are not in `total`. The UI labels them as a separate group ("Awaiting approval (2)") so the count line ("Showing 1–25 of 41 payments") stays truthful.
- **[A preview of a `count` request may differ from what approval later picks]** → It uses the same `selectPaymentDraws` on current data, so it only differs if draw states change before approval. The row is labelled "Awaiting approval", and the amount is unaffected unless the count changes.
- **[Case-insensitive name search differs between SQLite and Postgres]** → Reuse the participant search's existing approach (D2) and cover it with an integration test.
- **[Agents start with empty lists, because existing payments are Office]** → Expected (proposal, Existing data). The empty state says "Payments you collect through payment requests appear here once approved."
- **[AC-AGT-12 is widened]** → Update `specs/04-agent-module.md` and the routing tests so agents reach only the three ledger routes and stay blocked from record and void.

## Migration Plan

1. Add the D7 index (SQLite migration, then the regenerated Postgres migration and `postgres:check`).
2. Deploy the backend and frontend together. The endpoints are new and nothing existing changes shape.
3. Rollback: revert the code. The index is harmless to leave, or can be dropped with a follow-up migration. No data is changed.
