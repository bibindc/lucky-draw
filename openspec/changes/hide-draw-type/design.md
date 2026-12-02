# Design

## Context

See proposal.md for why. The requirements are in `specs/draw-mode-visibility/spec.md` (AC-DMV-1..4).

Where the draw type is shown today:

| Place | Code | Shown as |
|---|---|---|
| Draws list status | `frontend/src/pages/draws/DrawsPage.tsx` `statusPill` | `Completed · Automatic` / `Completed · Manual` |
| Winners list | `frontend/src/pages/winners/WinnersPage.tsx` row | `<small class="draw-mode-tag automatic|manual">` |
| Winners export | `frontend/src/utils/winnerListExport.ts` | `mode` row field; Excel column "Mode", PDF column "MODE" |
| Public past results | `site/src/components/Sections.tsx` | `mode-chip` "Automatic draw" / "Manual draw" |
| Public API | `backend/src/services/site.service.ts` `pastResults[].mode` | `AUTOMATIC` / `MANUAL` |
| Draw room, result dialog, Start draw | `DrawRoomDialog.tsx`, `DrawsPage.tsx` result section, `StartDrawDialog.tsx` | kept (AC-DMV-4) |

The `draw-mode-tag` CSS class is shared with the **BUMPER** tag on the Draws list (`draw-mode-tag bumper`), which stays.

## Goals / Non-Goals

**Goals:**
- Remove the draw type from the four places above, with no change to stored data or to how draws run.

**Non-Goals:**
- Removing `executionMode` from the admin APIs (`/campaigns/:id/draws`, `/campaigns/:id/winners`, the draw result). The admin result dialog and draw room still need it.
- Renaming CSS classes or restructuring the pages.

## Decisions

### D1. Hide in the UI, keep the field in admin APIs

The admin endpoints keep returning `executionMode`. The Draws page and the result dialog read the same draw objects, and the result dialog must still show the mode. Removing it only from the list markup is the smallest change.
- *Alternative considered:* strip it from `/campaigns/:id/winners`. Rejected because nothing on the admin side treats it as sensitive, and keeping it avoids a breaking change to a signed-in API.

### D2. Drop `mode` from the public API

The public response is a fixed allow-list (AC-PUB-9). Once nothing on the site shows the mode, the field is removed from `pastResults` instead of being sent and ignored. That way the website can't expose it by accident later. The public site's `PublicSite` type loses `mode` in the same change.

### D3. Exports drop the column entirely

`WinnerListExportRow.mode` is removed. The Excel headers, cells and column widths, and the PDF head, body and `columnStyles` indexes, shift by one. The PDF `columnStyles` keys refer to column positions: today `3` is POS (centered) and `9` is VALUE (right-aligned). After removing MODE they become `2` and `8`.

### D4. Draws list status

`statusPill` returns `{ tone: 'ready', label: 'Completed' }` for completed draws. `modeLabels` stays in `drawFormat.ts`, because the result dialog and draw room use it.

### D5. CSS clean-up

Remove `.draw-mode-tag.manual` and `.draw-mode-tag.automatic` from `frontend/src/styles.css`, and keep `.draw-mode-tag` and `.draw-mode-tag.bumper`. Remove `.mode-chip` from `site/src/styles.css`.

## Risks / Trade-offs

- **[Someone relied on the Excel "Mode" column]** → Called out as BREAKING in the proposal. The information is still in the draw result dialog.
- **[A cached public response still has `mode`]** → The site ignores unknown fields, and caches last at most 60 s (AC-PUB-2).
- **[PDF column alignment shifts wrongly after removing a column]** → Covered by updating `columnStyles` indexes (D3) and checked by opening an exported PDF in task 4.1.

## Migration Plan

Code-only. No schema change, no migration and no data backfill. Deploy the backend and both apps together; the order doesn't matter, because the site tolerates `mode` being present or absent. Rollback is reverting the commit.
