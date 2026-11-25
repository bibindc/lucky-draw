# Design

## Context

The behaviour is defined in `specs/campaigns/spec.md` (AC-CAM-10..16), and the motivation is in proposal.md.

The current state shapes the approach:

- Campaigns are only ever created (`POST /campaigns`). The create-time checks live in `createCampaignSchema` in `backend/src/validators/campaign.validator.ts`: total = draws × per-draw (AC-CAM-3), and the schedule must be future, unique, ordered and within the duration (AC-CAM-4). `updateDraw` in `campaign.controller.ts` repeats a subset of the same schedule checks inline.
- When a participant is registered, `participant.service.ts` creates one `DrawPayment` row (status `NOT_PAID`) for **every draw** of the campaign. These rows are later what the payments, eligibility and complimentary logic count. So a draw-count change must add or remove these rows.
- Many tables point at `Draw` with `onDelete: Restrict` (`DrawPayment`, `Prize.drawId`, `Winner`, `ManualDrawRecord`). The draw IDs of draws that are kept must therefore stay stable.
- Agents never see the Campaigns page in the admin app, and `requireSuperAdmin` already returns 403 for agents.
- The front end has `spreadDrawDates` in `frontend/src/utils/drawSchedule.ts` for the AC-CAM-9 even schedule. It works on Asia/Kolkata wall-clock `datetime-local` values.

## Goals / Non-Goals

**Goals:**
- One endpoint `PATCH /api/v1/campaigns/:id` that applies a whole edit atomically, or nothing.
- One server-side definition of "structure locked", used by both the edit and the campaign detail.
- Reuse the create-time validation instead of writing a third copy.

**Non-Goals:**
- No schema change and no migration. The existing `Campaign` and `Draw` columns cover everything.
- No new audit table. `Campaign.updatedAt` is the only record of an edit (see proposal, out of scope).
- `PATCH /draws/:id` and its rules are not changed.

## Decisions

### D1. A single PATCH with a full schedule only when the draw count changes
The body is `{ name?, durationMonths?, drawCount?, perDrawAmountPaise?, totalAmountPaise?, draws? }`, with at least one field present.
- `draws` (an array of `{ scheduledAt, prizeCount }`) is required when `drawCount` differs from the current count, and rejected otherwise. Moving the dates of an unchanged schedule stays the job of `PATCH /draws/:id`.
- Any amount or count change is checked against the **resulting** values (submitted values merged over the stored ones): total = drawCount × perDrawAmountPaise, all in paise.
- *Alternative considered:* separate endpoints for details, amounts and schedule. Rejected because a draw-count change has to change the amounts and the schedule together, and splitting them leaves windows where the campaign is invalid.

### D2. Lock rule computed by the server, in one helper
Add `campaignStructureLock(campaignId, tx)` in a new `backend/src/services/campaign.service.ts`. It returns `{ locked, reasons[] }` with reasons out of `PAYMENTS_EXIST`, `PAYMENT_REQUESTS_PENDING` and `DRAWS_STARTED`:
- `PAYMENTS_EXIST`: any `PaymentTransaction` for a participant of the campaign, whatever its status. Voided ones count too, because voiding keeps history (Constitution 9).
- `PAYMENT_REQUESTS_PENDING`: any `ApprovalRequest` of type `PAYMENT` with status `PENDING` for the campaign. If it were approved after the amounts changed, it would apply the old amount.
- `DRAWS_STARTED`: any draw of the campaign whose status is not `SCHEDULED`.

`GET /campaigns/:id` adds `structureLock: { locked, reasons }`. A structural field in a PATCH while locked → `409 CAMPAIGN_STRUCTURE_LOCKED`, with the reasons in `details`. The lock is checked again **inside** the write transaction, so that a payment recorded between the read and the write still blocks the edit.
- *Alternative considered:* a stored `structureLocked` flag on `Campaign`. Rejected because it can drift from the real data and would need a migration and a backfill.

### D3. Rebuilding the schedule keeps draws by draw number
Inside one `prisma.$transaction`:
1. Re-check the lock (D2).
2. For draw numbers `1..min(old,new)`: update `scheduledAt` and `prizeCount` in place. The IDs stay the same, so prizes and `DrawPayment` rows stay attached.
3. For new draw numbers `old+1..new`: create `Draw` rows, then create one `NOT_PAID` `DrawPayment` per existing participant of the campaign (`createMany`).
4. For removed draw numbers `new+1..old`: if any has a `Prize` row, roll back with `409 DRAW_HAS_PRIZES` (`details.drawNumbers`). Otherwise delete their `DrawPayment` rows, then the draws.
5. Update the campaign fields.

Deleting `DrawPayment` rows is safe here. While unlocked, no transaction exists, so every row is `NOT_PAID` with no allocations, and nothing of payment history is lost.

To avoid a transient clash on the `@@unique([campaignId, drawNumber])` constraint, updates touch only draw numbers that exist in both schedules. Draw numbers never shift.

- *Alternative considered:* delete all draws and recreate them. Rejected because prizes (Restrict) and `DrawPayment` rows would block it or be lost.
- *Alternative considered:* silently moving prizes from removed draws to remaining ones or to unassigned stock. Rejected because it changes prize configuration without the admin seeing it. The 409 tells them which draws to clear first.

### D4. Shared schedule and amount validation
Extract the schedule checks from `createCampaignSchema` (future, unique, chronological, within `durationMonths` of the first draw via `addUtcMonths`) into one exported function `scheduleIssues(draws, durationMonths)`. Use it in create, in the campaign PATCH, and in the duration check: an edit that changes only the duration validates the **stored** draw dates against the new duration. `updateDraw` may adopt it too, as long as its messages stay the same.

All dates are UTC instants. The front end converts to and from Asia/Kolkata wall-clock values exactly as the create form does today.

Validation failures → `400 VALIDATION_ERROR`, with zod-style `details` paths (`name`, `durationMonths`, `totalAmountPaise`, `draws[i].scheduledAt`) so the form can place errors beside fields (AC-CAM-8, AC-CAM-16).

### D5. Front end: an Edit campaign dialog on the schedule view
In `CampaignsPage.tsx`, the campaign header (next to the name) gets an "Edit campaign" button that opens a dialog in the same style as the existing draw editor:
- The form is prefilled from `GET /campaigns/:id`. Structural inputs are disabled when `structureLock.locked`, with a note listing the reasons in plain words.
- When the draw count changes, the dialog shows a schedule table built with `spreadDrawDates(currentFirstDraw, duration, count)`. Prize counts already entered are kept by index, as in the create form. If the draw count goes back to the stored value, the schedule table is hidden and `draws` is not sent.
- The total amount is shown and sent explicitly, as in the create form, so the server's AC-CAM-3 check stays the single source of truth.
- `patchCampaign(id, body)` in `frontend/src/api/campaigns.ts` reuses `CampaignApiError`. On success, invalidate the campaign list, campaign detail, draws, dashboard and site settings queries.

## Risks / Trade-offs

- [A payment is recorded while an admin has the edit dialog open] → The lock is re-checked inside the transaction (D2), so the save fails with 409 and the dialog shows the reason after a refetch.
- [A pending `PARTICIPANT_CREATE` approval is approved after a draw-count change] → `participant.service.ts` reads the campaign's draws at approval time, so the new participant gets rows for the new schedule. No extra work is needed, and a test will cover it.
- [Removing a prize-carrying draw is refused] → The admin first moves or deletes those prizes on the Prizes screen. The error lists the draw numbers.
- [Large campaigns (e.g. 500 participants × 10 new draws = 5,000 rows) in one transaction] → `createMany` keeps this to one statement per draw. This is acceptable for SQLite locally and for Neon.
- [No audit of who changed the name or amounts] → Accepted for now (out of scope). Structural edits can only happen before any money is recorded.

## Migration Plan

There is no data migration. `backend/prisma/schema.prisma` does not change, so `postgres:check` stays green. The deploy is a normal Render build. To roll back, revert the commit. Any edits already made are ordinary row updates and remain valid under the old code.
