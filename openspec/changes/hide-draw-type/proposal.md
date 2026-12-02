# Proposal

## Why

Whether a draw was run Automatic (by the system) or Manual (offline, recorded by an admin) is an operating detail, not something the people reading winners lists, exports or the public website need. Showing it on every list and report adds noise and invites questions ("why was this one manual?"). It also suggests some results are more trustworthy than others, although both modes follow the same rules (AC-MDR-4).

## What Changes

The draw type (Automatic/Manual) is no longer shown in lists, reports or the public website:

- **Draws list (admin):** a completed draw's status reads "Completed" instead of "Completed · Automatic" or "Completed · Manual".
- **Winners list (admin):** the Automatic/Manual tag under each winner's draw is removed.
- **Winners export (Excel and PDF):** the "Mode" column is removed. **BREAKING** for anyone relying on that column in the spreadsheet.
- **Public website:** the "Automatic draw" / "Manual draw" chip on past results is removed, and `GET /public/site` no longer returns `pastResults[].mode`. **BREAKING** (API) for any client reading that field. The only known client is the public site itself, updated in the same change.

Unchanged (where the operator works):
- The **Start draw** dialog still asks for Automatic or Manual (AC-MDR-1, AC-MDR-2). It is needed to run the draw.
- The **draw room** and the **draw result** dialog keep showing the mode, and the manual record details for manual draws (held at, conducted by, method, venue, witnesses, notes, evidence) stay as they are.
- The stored data (`Draw.executionMode`, `ManualDrawRecord`) and the admin draw APIs are unchanged.

Out of scope:
- Removing manual draws, or changing how draws are run.
- The draw room, the result dialog and the Start draw dialog (above).
- The Payments and Participants lists and reports, which do not show the draw type today.

## Capabilities

### New Capabilities
- `draw-mode-visibility`: Where the draw type (Automatic/Manual) may and may not appear: hidden in lists, exports and the public website, shown only in the screens used to run and review a draw. It narrows `specs/01-requirements.md` AC-MDR-6 and AC-WIN-8 and `specs/07-public-website.md` AC-PUB-8. None of these is in `openspec/specs/` yet.

### Modified Capabilities
None in `openspec/specs/` (`organizer-branding` and `visual-theme` are not affected). In the baseline documents:
- AC-MDR-6 loses "the draw list show[s] the mode" and "The Winners list shows the mode".
- AC-WIN-8 loses the draw-mode column.
- AC-PUB-8 loses the mode on past results.

These are explicit reversals of the earlier requirements.

## Impact

- **Specs:** `specs/01-requirements.md` (AC-MDR-6, AC-WIN-8), `specs/07-public-website.md` (AC-PUB-8, the `/public/site` description in §6), `specs/02-design.md` (screen notes, if they mention the mode in lists).
- **Admin app:**
  - `frontend/src/pages/draws/DrawsPage.tsx` (the status label)
  - `frontend/src/pages/winners/WinnersPage.tsx` (the row tag)
  - `frontend/src/utils/winnerListExport.ts` (the Excel and PDF columns)
  - their tests
- **Backend:** `backend/src/services/site.service.ts` (drop `mode` from `pastResults`), `backend/tests/integration/publicSite.test.ts`.
- **Public site:** `site/src/components/Sections.tsx` (the chip), `site/src/api.ts` (the type), `site/src/App.test.tsx`.
- **Existing data:** none changed. `executionMode` and manual records stay in the database and remain visible in the draw room and result dialog. No payment, draw or winner history is altered.
