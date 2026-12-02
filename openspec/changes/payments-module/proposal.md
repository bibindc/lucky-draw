# Proposal

## Why

Payments can only be seen one participant at a time, and only by super admins. Nobody can answer "what came in this week?", "what did Anita collect for draw 3?" or "how much cash should Ravi hand over?" without opening each participant. Agents collect money in the field (through payment requests, `06-agent-approvals-module.md`) but cannot see a total of what they collected, so handing the cash over to the office relies on their own notes.

## What Changes

- New **Payments** module in the admin app: a list of payments for one campaign, one row per payment transaction (a payment covering several draws is one row, listing the draws it covers). Paginated, newest payment date first.
- **Filters:** ID number (participant serial), name (partial match), draw (payments covering that draw), agent (super admins only), and a payment-date range (the India date the money was received, AC-PAY-8).
- **Agent means the collecting agent:** the agent whose approved payment request created the payment (`collectedByAgentId`). Payments a super admin records directly show **Office** as the collector, and the agent filter offers "Office" as a choice.
- **Overview tiles at the top, following the filters:** amount collected, number of payments, payment requests awaiting approval (count and amount), and the amount by method (cash, UPI, bank transfer, other). With a date range and an agent selected, "Collected" and its cash line are that agent's handover amount.
- **Voided payments** stay in the list, marked Voided, and are left out of every total.
- **Export** to Excel and PDF of every payment that matches the current filters (not only the visible page), with the campaign, filters, totals and generation time, following the participant and winner exports.
- **Agents get the module too, limited to their own collections.** The server forces the filter to the signed-in agent and ignores any agent filter they send. Their list also shows their own pending payment requests as "Awaiting approval" rows, counted only in the awaiting-approval tile. **BREAKING (spec):** AC-AGT-12 ("an agent sees only the Participants menu") is widened: agents see Participants, Payments and My requests.
- New read-only endpoints for the list, summary and export. No payment can be recorded, edited or voided from this module.

Out of scope:
- Tracking cash handovers (marking payments as handed over, recording who received the cash, a "cash in hand" balance). Planned as a follow-up. This change only shows totals and exports.
- A view across all campaigns, and per-agent commission or performance reports (04-agent-module.md §1).
- Recording, editing or voiding payments here. Those stay on the participant screens and in Approvals (AC-PAY-1..8, AC-APR-*).
- Showing other agents' collections to an agent, or payments for an agent's participants that a super admin recorded directly.

## Capabilities

### New Capabilities
- `payment-ledger`: The campaign's list of payment transactions: who can see which payments, the filters, the overview totals, how voided payments and pending payment requests are shown, and the Excel and PDF exports. It is documented in a new `specs/08-payments-module.md` (AC-PMT-1 onwards), as the agent, complimentary, approval and public-website modules are.

### Modified Capabilities
None in `openspec/specs/`. The existing capabilities there (`organizer-branding`, `visual-theme`) are not affected. In the baseline documents, `specs/04-agent-module.md` AC-AGT-12 and its permission table are widened to give agents the Payments menu (see What Changes). `specs/01-requirements.md` US-3 (AC-PAY-*) and `specs/06-agent-approvals-module.md` are reused unchanged.

## Impact

- **Specs:** new `specs/08-payments-module.md`. `specs/04-agent-module.md` AC-AGT-12, its permission table and its screens. `specs/02-design.md` gets the API table rows, screen list and a pointer to 08.
- **Backend:** new payment-ledger routes, controller and service (list with pagination, summary, export), using `PaymentTransaction`, `PaymentAllocation`, `DrawPayment`, `Participant` and pending `ApprovalRequest` rows of type `PAYMENT`. The agent scoping follows the participant list (`buildParticipantListFilter`), and the export follows the same pattern, including the `EXPORT_TOO_LARGE` cap.
- **Frontend:** a new `pages/payments/` screen (the folder exists but is empty), a navigation item for both roles in `App.tsx`, an API client, and an Excel/PDF export helper built like `winnerListExport.ts`.
- **Database:** no schema change and no migration. Every field needed already exists (`paidOn`, `method`, `status`, `collectedByAgentId`, allocations). An index on `PaymentTransaction(collectedByAgentId, paidOn)` may be added if the design calls for it.
- **Existing data:** read-only, so no payment, draw or winner is changed. The 8 payments recorded so far were entered directly by a super admin, so they show as **Office**, and agents' lists start empty until their payment requests are approved.
