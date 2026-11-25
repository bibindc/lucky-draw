# Proposal

## Why

Once a campaign is created, nothing about it can be changed except individual draw dates and prize counts. A typo in the name, a wrong duration, or a wrong draw count or amount entered at creation can only be fixed by creating a new campaign. AC-CAM-7 already says that structural settings stay editable until the first payment, but no edit feature exists to honour it.

## What Changes

- Super admins can edit a campaign's **name** at any time.
- Super admins can edit the **duration in months** at any time, as long as every existing draw still falls within the new duration from the first draw (AC-CAM-4).
- Super admins can edit the **draw count, per-draw amount and total amount** while the campaign's structure is unlocked. The same rule applies as at creation: total = draws × per-draw amount (AC-CAM-3).
- The structure locks once the campaign has any payment transaction (recorded or voided), any pending agent payment request, or any draw that is no longer `Scheduled`. A locked structure is reported by the API and shown in the form, and edits to locked fields are rejected.
- Changing the draw count replaces the draw schedule with a new one that the admin reviews. The form proposes it with the even-schedule rule (AC-CAM-9), and it must pass the AC-CAM-4 checks. Draws that are kept keep their identity and their prizes. Draws that are removed must have no prizes assigned.
- New endpoint `PATCH /api/v1/campaigns/:id`, plus an "Edit campaign" action on the campaign schedule screen.
- Agents cannot edit campaigns.

Out of scope:
- Changing campaign status (close, complete, archive) and deleting campaigns.
- Editing structural fields after payments exist, and any recalculation of what participants owe.
- An audit trail of campaign edits. Only `updatedAt` changes.
- Agent-submitted campaign edits through the approval flow.
- Editing an individual draw's date or prize count. That stays with `PATCH /draws/:id` (AC-CAM-7).

## Capabilities

### New Capabilities
- `campaigns`: Campaign configuration after creation: which fields a super admin may edit, when the structure locks, and how a draw-count change rebuilds the schedule. It extends US-1 (AC-CAM-1..9) in `specs/01-requirements.md` with new AC-CAM-10 onwards.

### Modified Capabilities
None. `openspec/specs/` has no specs yet, and the existing behaviour in `specs/01-requirements.md` (US-1, AC-CAM-3, AC-CAM-4, AC-CAM-7, AC-CAM-9) is reused unchanged.

## Impact

- **Specs:** `specs/01-requirements.md` US-1 (adds AC-CAM-10 onwards). The `specs/02-design.md` API table and screens section gain the new endpoint and form.
- **Backend:** `backend/src/routes/campaign.routes.ts`, `backend/src/controllers/campaign.controller.ts`, `backend/src/validators/campaign.validator.ts` (shared schedule checks with create), and `GET /campaigns/:id` (adds lock state). There is no Prisma schema change and no migration.
- **Frontend:** `frontend/src/pages/campaigns/CampaignsPage.tsx`, `frontend/src/api/campaigns.ts`, and reuse of `frontend/src/utils/drawSchedule.ts`.
- **Public website:** shows the new name automatically, because it reads the campaign name live.
- **Existing data:** names and duration change in place. Structural edits are only possible when no payments, payment requests, started draws or winners exist, so no payment, draw result or winner history is ever changed. Removing a draw is refused while prizes are attached to it, so prize records are never orphaned or deleted.
