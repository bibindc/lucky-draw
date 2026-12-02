# Tasks

No change to `schema.prisma`, so no migration, `dev.db` backup or Postgres regeneration is needed.

## 1. Admin lists

- [x] 1.1 In `frontend/src/pages/draws/DrawsPage.tsx`, make `statusPill` label completed draws "Completed" without the mode (design D4), and keep the BUMPER tag. Update `DrawsPage.test.tsx`: the AC-MDR-6 test becomes AC-DMV-1 (the list shows "Completed" with no "Manual" or "Automatic") and AC-DMV-4 (the result dialog still shows the manual mode and its details). Verify that `npx vitest run src/pages/draws` passes.
- [x] 1.2 In `frontend/src/pages/winners/WinnersPage.tsx`, remove the Automatic/Manual tag from the draw cell. Add a `WinnersPage.test.tsx` case tagged AC-DMV-1 asserting that no row shows "Automatic" or "Manual". Verify that `npx vitest run src/pages/winners` passes.
- [x] 1.3 Remove `.draw-mode-tag.manual` and `.draw-mode-tag.automatic` from `frontend/src/styles.css`, keeping `.draw-mode-tag` and `.draw-mode-tag.bumper` (design D5). Verify that the frontend theme test still passes, and that `grep -n "draw-mode-tag" frontend/src` shows only the bumper usage.

## 2. Winners export

- [x] 2.1 In `frontend/src/utils/winnerListExport.ts`, remove the `mode` field, the Excel "Mode" header, cell and column width, and the PDF "MODE" column, then shift the PDF `columnStyles` indexes (POS 3→2, VALUE 9→8; design D3). Update `winnerListExport.test.ts`: tagged AC-DMV-2, rows carry no `mode`, the Excel headers contain no "Mode", and no cell is "Automatic" or "Manual". Verify that `npx vitest run src/utils/winnerListExport.test.ts` passes.

## 3. Public website

- [x] 3.1 In `backend/src/services/site.service.ts`, drop `mode` from `pastResults` (design D2). Update `backend/tests/integration/publicSite.test.ts`: past results have no `mode` key, and the raw `/public/site` response contains neither `AUTOMATIC` nor `MANUAL` (AC-DMV-3). Verify that `npx vitest run tests/integration/publicSite.test.ts` passes in `backend`.
- [x] 3.2 Remove `mode` from `PublicSite['pastResults']` in `site/src/api.ts`, the `mode-chip` from `site/src/components/Sections.tsx` and `.mode-chip` from `site/src/styles.css`. Update `site/src/App.test.tsx` fixtures and add a case tagged AC-DMV-3: past results show no "Automatic draw" or "Manual draw". Verify that `npm test --workspace site` passes.

## 4. Specs and checks

- [x] 4.1 Update `specs/01-requirements.md` (AC-MDR-6: the mode is shown only in draw results and the draw room, not in the draw list or the Winners list; AC-WIN-8: no draw-mode column) and `specs/07-public-website.md` (AC-PUB-8 without the mode; §6 `/public/site` unchanged except that past results carry no mode). Check `specs/02-design.md` for list or export mentions of the mode. Verify by `grep -n "mode" specs/01-requirements.md specs/07-public-website.md` showing no list, export or past-results mention of the mode.
- [x] 4.2 In the running apps (`npm run dev`), check:
  - the Draws list shows "Completed" without the mode
  - the Winners list has no mode tag
  - an exported winners PDF and Excel have no Mode column, with POS and VALUE still aligned
  - the public site's past results have no mode chip
  - the draw result dialog still shows Manual or Automatic with the manual details

  Then run `npm test`, `npm run lint` and `npm run build` from the repository root and verify that all pass.

## Workflow follow-up

- Archive the change with `/opsx:archive hide-draw-type` after review.
