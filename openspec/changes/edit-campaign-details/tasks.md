# Tasks

No change to `schema.prisma`, so no migration, `dev.db` backup or Postgres regeneration is needed.

## 1. Shared validation

- [x] 1.1 Extract the schedule checks from `createCampaignSchema` into an exported `scheduleIssues(draws, durationMonths)` in `backend/src/validators/campaign.validator.ts`, and use it in `createCampaignSchema`. Verify that the existing `backend/tests/campaign.validator.test.ts` passes unchanged.
- [x] 1.2 Add `updateCampaignSchema` (optional `name`, `durationMonths`, `drawCount`, `perDrawAmountPaise`, `totalAmountPaise`, `draws`; at least one field; trimmed non-empty name; ints ≥ 1 / > 0). Verify it with new cases in `campaign.validator.test.ts` tagged AC-CAM-11, AC-CAM-12 and AC-CAM-14 (blank name, duration < 1, non-positive amounts, empty body).

## 2. Lock rule and campaign detail

- [x] 2.1 Create `backend/src/services/campaign.service.ts` with `campaignStructureLock(campaignId, tx)`, which returns `{ locked, reasons }` for `PAYMENTS_EXIST` (any status), `PAYMENT_REQUESTS_PENDING` and `DRAWS_STARTED`. Verify it with a new `backend/tests/integration/campaign.service.test.ts` (using `createTestDatabase`) covering each reason, the voided payment case and the fresh campaign case (AC-CAM-13).
- [x] 2.2 Add `structureLock` to the `GET /campaigns/:id` response. Verify with an integration test that a fresh campaign reports unlocked and a campaign with a payment reports `PAYMENTS_EXIST` (AC-CAM-13).

## 3. Edit endpoint

- [x] 3.1 Add `updateCampaign` (in the controller, with the logic in `campaign.service.ts`) and route `PATCH /campaigns/:id` behind `requireSuperAdmin`. It handles name and duration edits, with the duration checked against the stored draw dates through `scheduleIssues`. Verify with integration tests: rename on a campaign with payments and a completed draw leaves the payments, draws and winners unchanged (AC-CAM-11); extending the duration succeeds and shortening it below the last draw returns 400 on `durationMonths` (AC-CAM-12); an agent gets 403, no session gets 401 and an unknown id gets 404 (AC-CAM-10). Add the route to `backend/tests/routing.test.ts` if that file lists routes.
- [x] 3.2 Apply amount edits while unlocked, with total = drawCount × perDraw checked against the merged values, and return 409 `CAMPAIGN_STRUCTURE_LOCKED` with reasons when locked, re-checked inside the transaction. Verify with integration tests: ₹500 × 10 = 500000 paise is saved, a mismatched total gives 400 on `totalAmountPaise` (AC-CAM-14), and a locked structural edit returns 409 and also leaves a name sent in the same request unsaved (AC-CAM-13).
- [x] 3.3 Implement the draw-count rebuild from design D3: update kept draws in place, create new draws plus `NOT_PAID` `DrawPayment` rows for existing participants, remove draws only if they have no prizes, otherwise 409 `DRAW_HAS_PRIZES` with `drawNumbers`; require `draws` exactly when the count changes. Verify with integration tests for AC-CAM-15: increase from 5 to 10 keeps the prizes and draw IDs of draws 1–5; decrease from 10 to 5 removes draws 6–10 and their installment rows; each participant has one installment per draw afterwards; a draw with a prize blocks the edit and nothing changes; a missing or wrong-length schedule and past, duplicate or out-of-order dates give 400 with paths.
- [x] 3.4 Verify that a `PARTICIPANT_CREATE` approval approved after a draw-count change gives the new participant installments for the new schedule. Add the case to `backend/tests/integration/approval.service.test.ts` (AC-CAM-15).

## 4. Admin app

- [x] 4.1 Add the `structureLock` type to `Campaign` and add `patchCampaign(id, body)` to `frontend/src/api/campaigns.ts`, reusing `CampaignApiError`. Verify with `npm run build --workspace frontend` (type check).
- [x] 4.2 Add the Edit campaign dialog to `CampaignsPage.tsx` per design D5: prefilled values, structural fields read-only with plain-language lock reasons, a schedule table from `spreadDrawDates` when the draw count changes (prize counts kept by index, Asia/Kolkata wall-clock inputs), field errors beside inputs, and Cancel discarding edits. On save it invalidates the campaign, draws, dashboard and site queries. Verify with new cases in `CampaignsPage.test.tsx` tagged AC-CAM-16: open and cancel, locked fields read-only with the reason shown, a changed draw count shows the proposed schedule, and server field errors keep the entered values.
- [ ] 4.3 Check by hand in the running app (`npm run dev`): rename a campaign and see the new name in the Overview selector and on the public site at http://localhost:5180 when it is featured; on a fresh campaign change 5→10 draws and see the new schedule on the Draws screen.

## 5. Documentation and checks

- [x] 5.1 Add AC-CAM-10..16 under US-1 in `specs/01-requirements.md`, add `PATCH /campaigns/:id` and the `structureLock` field to the API table in `specs/02-design.md`, describe the Edit campaign dialog in its screens section, and add a task line in `specs/03-tasks.md`. Verify that every AC id in the delta spec appears in `specs/01-requirements.md`.
- [ ] 5.2 Run `npm test` and `npm run lint` from the repository root, and verify both pass.

## Workflow follow-up

- Archive the change with `/opsx:archive` after review, which creates `openspec/specs/campaigns/spec.md`.
