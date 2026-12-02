# Payments Module

The single source of truth for the **Payments** screen: a campaign's list of payments, with filters, overview totals and exports. Super admins use it to check collections. Agents use it to see what they collected and hand the cash over to the office. Other specs refer here instead of repeating these rules. The OpenSpec capability is `openspec/specs/payment-ledger/spec.md`.

Status key: **Built**, **Proposed** (agreed, not yet implemented), **Open** (needs a decision).

---

## 1. Purpose and scope

Payments are recorded per participant (US-3, AC-PAY-1..8) and, for agents, through approved payment requests (`06-agent-approvals-module.md`). Before this module, payments could only be seen one participant at a time.

In scope:
- A read-only list of one campaign's payments, one row per payment transaction.
- Filters, overview tiles computed from the filters, and Excel/PDF export.
- Access for super admins (all payments) and agents (their own collections and pending requests).

Out of scope (§8): recording, editing or voiding payments here; tracking cash handovers; views across campaigns; agent commission or performance reports.

## 2. Decisions

- **M1. One row per payment.** A payment covering several draws (an advance or catch-up) is one row that lists the draws it covers. Totals therefore match money actually received.
- **M2. "Agent" means the collecting agent.** It is the agent whose approved payment request created the payment (`PaymentTransaction.collectedByAgentId`). Payments a super admin records directly show **Office** as the collector. Reassigning a participant does not move their past payments.
- **M3. Agents see only their own collections.** The server forces the scope to the signed-in agent on every endpoint and ignores any agent filter they send. Agents also see their own pending payment requests as "Awaiting approval" rows.
- **M4. Tiles follow the filters.** With a date range and an agent selected, "Collected" and its cash line are that agent's handover amount.
- **M5. Per campaign.** Like Participants and Winners, the screen works on one campaign chosen with the campaign picker.
- **M6. Totals only.** There is no handover tracking yet (§8).

## 3. Glossary

| Term | Meaning |
|---|---|
| Payment | A `PaymentTransaction`: one amount received, covering one or more draws. |
| Collector | The agent who collected the payment, or Office when a super admin recorded it directly (M2). |
| Awaiting approval | An agent's pending `PAYMENT` approval request, shown to that agent only. It is not a payment yet. |
| Payment date | The India day the money was received (`paidOn`, AC-PAY-8). |

## 4. Acceptance criteria

- AC-PMT-1: Super admins and agents see a **Payments** menu item. An agent's sidebar shows Participants, Payments and My requests. The list, summary and export need a session (401 otherwise). The module is read-only: no record, edit or void actions. **Built**
- AC-PMT-2: The list shows one row per payment transaction of the chosen campaign: payment date, serial number, name, amount, draws covered, method, collector (agent name or Office) and status. Rows are ordered by payment date, newest first, then by entry time. **Built**
- AC-PMT-3: The list is paginated, 25 rows per page by default with 50 or 100 available, showing the range, total, page and page count. Previous and Next are disabled at the ends. Changing the campaign, a filter or the page size returns to page 1. **Built**
- AC-PMT-4: Filters: ID number (exact serial), name (case-insensitive partial match), draw (payments covering it), payment date from and to (India dates, inclusive) and, for super admins, agent (a collecting agent or Office). Filters combine with AND. Invalid values, including a start date after the end date or a draw of another campaign, return `VALIDATION_ERROR`. **Built**
- AC-PMT-5: Agents see only payments they collected, on the list, summary and export, whatever filters they send. A reassigned participant's payment stays with the agent who collected it. Agents never see office-recorded payments. **Built**
- AC-PMT-6: An agent's own pending payment requests appear in their list as "Awaiting approval" rows (date, participant, amount, draws, method), above their payments on the first page, matching the same filters. They are not counted as collected. When a request is approved, the row becomes a recorded payment collected by that agent. Super admins do not see these rows; they see the count and amount in the awaiting-approval tile and act in Approvals. **Built**
- AC-PMT-7: Voided payments stay in the list, marked Voided with the amount struck through, and are left out of every total. **Built**
- AC-PMT-8: Tiles above the list, computed by the server for everything matching the filters (not only the visible page): amount collected and number of payments (recorded only, with the voided count), requests awaiting approval (count and amount), and amount by method (cash, UPI, bank transfer, other). Agents' tiles cover only their own collections and requests. **Built**
- AC-PMT-9: Super admins and agents can export every payment matching the filters to Excel (`.xlsx`) or PDF, under the same visibility rules, in list order. An agent's export includes their awaiting-approval rows, labelled and excluded from totals. **Built**
- AC-PMT-10: Each export names the campaign, the filters (or "All payments"), the record count, the totals (collected and by method) and the generation time (Asia/Kolkata). Exports above 10,000 rows are refused with `EXPORT_TOO_LARGE`. Export actions are disabled while loading, while exporting, or when nothing matches. **Built**

## 5. API

All three endpoints are open to super admins and agents. Agents are scoped by the server (M3).

| Method | Path | Returns |
|---|---|---|
| GET | /campaigns/:id/payments | `{ payments: LedgerRow[], pagination: { page, pageSize, total, pageCount } }`. An agent's awaiting rows lead page 1 and are not in `total`. |
| GET | /campaigns/:id/payments/summary | `{ summary: { collectedPaise, paymentCount, voidedCount, awaiting: { count, amountPaise }, byMethod: { CASH, UPI, BANK_TRANSFER, OTHER } }, draws: { id, drawNumber }[] }`. The draws feed the draw filter, because agents cannot use the Draws API (AC-AGT-12). |
| GET | /campaigns/:id/payments/export | `{ payments: LedgerRow[], summary, total }`: every match, or 422 `EXPORT_TOO_LARGE` |

Query parameters, the same on all three: `serial`, `name`, `drawId`, `agent` (`<agent id>` or `office`; super admins only), `from`, `to` (`YYYY-MM-DD`), plus `page` and `pageSize` (25, 50 or 100) on the list. An unknown campaign returns 404.

`LedgerRow`: `{ id, kind: 'PAYMENT' | 'REQUEST', paidOn, createdAt, participant: { id, participantNumber, name }, amountPaise, drawNumbers, method, reference, collector: { type: 'AGENT', id, name } | { type: 'OFFICE' }, status: 'RECORDED' | 'VOIDED' | 'AWAITING_APPROVAL' }`. Amounts are integer paise. No admin identity is included.

For an awaiting row, the draws and amount are the ones approval would select now: `selectPaymentDraws` with the request's count or draw IDs, multiplied by the per-draw amount. If they can no longer be selected, the row keeps the requested count and shows no draw numbers.

## 6. Screen

**Payments** (sidebar, after Participants; for agents, between Participants and My requests):
- **Header.** Campaign picker, **Export Excel** and **Export PDF**.
- **Tiles.** Collected (with the payment count and "n voided, not counted"); Awaiting approval (count and amount); By method (cash, UPI, bank transfer, other). For agents the first tile reads "You collected".
- **Filters.**
  - ID number
  - Name (applied as you type)
  - Draw
  - Agent (super admins only: All, Office, then agents)
  - Paid from and to (no future dates)
  - Clear filters
- **Table.** Paid on, ID, Name, Amount, Draws (e.g. "1–5" or "2, 4"), Method, Collected by, Status.
  - Voided rows are muted, with the amount struck through.
  - Awaiting-approval rows carry a gold "Awaiting approval" pill.
- **Footer.** Pagination as on Participants.
- **Agents' empty state.** "Payments you collect through payment requests appear here once approved."
- **Exports.**
  - Excel has a `Payments` sheet and an `Export details` sheet; the PDF is A4 landscape.
  - File name: `payments-<campaign>-<YYYY-MM-DD>`.

## 7. Non-functional

- One filter definition feeds the list, the summary and the export, so the tiles, the rows and the file always agree.
- The index `PaymentTransaction(collectedByAgentId, paidOn)` serves an agent's date-range query.

## 8. Out of scope / later

- **Handover tracking:** marking payments as handed over, recording who received the cash, a "cash in hand" balance.
- A view across all campaigns.
- Commission or performance reports per agent.
- Recording, editing or voiding payments from this screen (they stay on the participant screens and in Approvals).
