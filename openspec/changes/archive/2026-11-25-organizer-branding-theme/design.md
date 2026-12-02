# Design

## Context

See proposal.md for why this change is needed. The requirements are in `specs/organizer-branding/spec.md` (AC-PUB-15..21) and `specs/visual-theme/spec.md` (AC-THM-1..4).

What exists today:

- **Site settings.** `SiteSettings` is a single row (`id = 1`) that is created on first save. `PUT /site-settings` is for super admins only and replaces every field from the form body (`site.validator.ts`, `.strict()`). `GET /public/site` returns `contact.organizerName` and is cached for 60 s (AC-PUB-2).
- **Images.** Prize and complimentary option images share one pipeline. `readImageBody` reads the raw body and enforces 2 MB. `image.service.checkImage` identifies JPG, PNG or WebP by magic bytes. Bytes are stored in a separate 1:1 table (`PrizeImage`), and an `imageUpdatedAt` on the owning row acts as the cache-busting version (`?v=`). `imageHandlers.ts` is keyed by an `:id` param. Public image routes set `Cache-Control: public, max-age=86400`.
- **Routing.** `/api/v1/public/*` is mounted before `requireAuth`, with `cors()` open to any origin. Everything else under `/api/v1` needs a session.
- **Admin brand.** The "luckydraw" wordmark is hard-coded in `App.tsx` (sidebar) and `LoginPage.tsx` (twice). The admin app has no favicon, and its `<title>` is static in `frontend/index.html`.
- **Admin styles.** `frontend/src/styles.css` (about 970 lines) has 6 custom properties and about 480 colour literals across about 365 distinct hex values. Many are near-duplicate greys and greens. Danger states already use a terracotta family (`#9f553d` text, `#cc7958` border, `#fcf0eb` / `#fcf2ee` background). Decorative "coral" accents (`#d98761`, `#c77f5d`, `#d89472`) appear on dots, metric icons and activity icons.
- **Site styles.** `site/src/styles.css` (about 280 lines) is already built on tokens (`--emerald-*`, `--gold-*`, `--cream`, `--ink*`). It still has a few literals: `rgba(242,207,98,…)` gold glows, `#ff6b5b` (the live pulse) and `#b8452f`.

## Goals / Non-Goals

**Goals:**
- Store the logo with the existing image pipeline, so the upload rules and error codes are the same as for prizes.
- Give the admin app a small, cheap, unauthenticated way to get the brand. The sign-in page and agents both need it.
- Make the admin palette swappable in one place: everything goes through tokens.
- Keep error states visually separate from the new crimson accent.

**Non-Goals:**
- A runtime theming engine, CSS-in-JS, or colours stored in the database.
- Image processing on the server (resizing, cropping, generating a favicon). The uploaded file is served as it is.
- Changing fonts, spacing or layout beyond what the brand block needs.

## Decisions

### D1. Store the logo in its own singleton table, and keep its version on `SiteSettings`

```
SiteSettings (existing, id = 1)             SiteLogo (new, id = 1)
  ...                                         id        Int      @id @default(1)
  organizerSubtitle  String?   (new)          mimeType  String
  logoUpdatedAt      DateTime? (new) <--+     data      Bytes
                                        |     size      Int
                                        +-- version   updatedAt DateTime @updatedAt
```

- The bytes live in a separate table, as with `PrizeImage`, so `getSiteSettings()` and `GET /public/site`, which run on every public refresh, never load a blob of up to 2 MB.
- `logoUpdatedAt` on `SiteSettings` is the `?v=` version and also the "is there a logo" flag (null means none). It is written in the same transaction as the bytes. The value is stored in UTC and is never shown to users, so no Asia/Kolkata formatting applies.
- Uploading a logo before any settings were ever saved upserts the `SiteSettings` row (`id = 1`), leaving the other fields null.
- *Alternative considered:* a `logo Bytes?` column directly on `SiteSettings`. Rejected because every settings read would carry the blob, or would need careful `select`s everywhere.
- *Alternative considered:* the filesystem or object storage. Rejected because Render's free tier has an ephemeral disk, and prize images already live in the database.

### D2. Logo upload uses its own endpoints, separate from the settings form

| Method | Path | Who | Notes |
|---|---|---|---|
| PUT | `/site-settings/logo` | super admin | `readImageBody` + `checkImage`; returns `{ settings }` |
| DELETE | `/site-settings/logo` | super admin | returns `{ settings }` with `logoUpdatedAt: null` |
| GET | `/site-settings` | super admin | gains `organizerSubtitle`, `logoUpdatedAt` (read-only) |
| PUT | `/site-settings` | super admin | gains `organizerSubtitle`; never touches the logo |
| GET | `/public/brand` | anyone | `{ organizerName, organizerSubtitle, logoUpdatedAt }`, `Cache-Control: public, max-age=60` |
| GET | `/public/site-logo` | anyone | image bytes, `Cache-Control: public, max-age=86400`; 404 when none |
| GET | `/public/site` | anyone | `contact` gains `organizerSubtitle`, `logoUpdatedAt` |

- Uploading separately means the JSON settings form stays `.strict()` and unchanged in shape. A settings save cannot clear the logo by accident (AC-PUB-16), and an upload does not need to re-send the form.
- `imageHandlers.ts` is built around an `:id` route param, but the logo is a singleton. The logo therefore gets small dedicated handlers in `site.controller.ts`, reusing `readImageBody`, `checkImage` and `ImageError`, so error codes and statuses stay the same (`INVALID_IMAGE` 400/415, `IMAGE_TOO_LARGE` 413).
- `GET /public/brand` is separate from `GET /public/site` because the sign-in page and the sidebar need three fields. They should not pull the featured campaign's draws, prizes and winners on every admin page load. Both endpoints read the same settings row, so they cannot disagree.
- **Exception to P4.** `/public/brand` and `/public/site-logo` are not tied to the featured campaign. They return organizer identity only, built from a fixed allow-list of fields, so the AC-PUB-9 tests are extended to cover them.

### D3. The admin app gets the brand from one query, and saves update it immediately

- A `useBrand()` hook (React Query, key `['brand']`) fetches `GET /public/brand`. It is used by a shared `BrandBlock` component that renders in `App.tsx` (sidebar) and `LoginPage.tsx` (desktop and mobile). It works before sign-in because the route is public.
- **Freshness.** `/public/brand` is HTTP-cached for 60 s, so the admin app fetches it with `cache: 'no-store'`. The payload is a few hundred bytes. After saving the settings, uploading or removing a logo, the Public website page invalidates `['brand']`, so the saving super admin's sidebar updates without a reload (AC-PUB-18). Other open sessions pick up the change on their next refetch or reload.
- **Fallback (AC-PUB-20).** While the brand is loading, if it fails, or if `<img onError>` fires, `BrandBlock` renders today's `TicketCheck` mark and "Lucky Draw". A failed brand fetch never blocks sign-in.
- **Layout.** A 44 px square logo box (`object-fit: contain`) sits on a white rounded plate. Next to it are the name (crimson, Manrope 800), the subtitle (muted, two-line clamp) and a small "LUCKY DRAW" label. The name and subtitle are clamped, with the full text in the link's `aria-label` and `title` (AC-PUB-18 long names).
- **Title and favicon (AC-PUB-21).** A `useEffect` in the same hook sets `document.title` to `"<name> | Lucky Draw"` and points a `<link rel="icon">` at `/public/site-logo?v=…`. When the brand has no name or no logo, the static defaults in `index.html` are left alone. The public site does the same from the `contact` data it already loads.
- *Alternative considered:* reading `/site-settings` for super admins and `/public/site` for others. Rejected because there would be two code paths, and the sign-in page has no session.

### D4. Tokenise the admin stylesheet first, then change the palette

The admin re-theme is two separable steps, so each diff is reviewable:

1. **Tokenise, with the look unchanged.** Add a token layer to `:root` and replace every colour literal with the nearest token. The about 365 distinct values are collapsed into a short scale: `--neutral-0..900` (about 10 greys), `--green-50..950`, `--gold-50..700`, `--accent-*` (today's coral), and `--danger-50/500/700` (today's terracotta). At the end of this step, the tokens hold the current colours, so the app looks the same. Near-duplicate greys that merge shift by a barely visible amount.
2. **Switch the values to the new palette.** Change only the `:root` values, plus the role assignments below.

Palette (the logo colours are the anchors; tuning within ±5% lightness during implementation is fine):

| Token | Value | Role |
|---|---|---|
| `--green-950` / `--green-900` | `#022b14` / `#033f1e` | Dark surfaces (site hero, admin overview banner) |
| `--green-800` | `#04692f` | **Primary**: buttons, active navigation, links (6.8:1 on white) |
| `--green-700` | `#0b7a3b` | Hover |
| `--green-100` / `--green-50` | `#e3f1e7` / `#f2f8f3` | Tints, selected rows |
| `--gold-500` | `#fdb913` | **Highlight** fills (countdown, figures, featured chips), always with dark text |
| `--gold-200` / `--gold-50` | `#fee7a8` / `#fff8e6` | Highlight tints |
| `--gold-700` | `#8a6100` | Gold-coloured *text* on light backgrounds (5.6:1) |
| `--crimson-600` | `#b81e41` | **Accent**: organizer name, winner badges, live-draw cues (6.0:1 on white) |
| `--crimson-50` | `#fbeaee` | Accent badge background |
| `--danger-700` / `--danger-500` / `--danger-50` | `#9f553d` / `#cc7958` / `#fcf0eb` | Errors, voids, destructive actions: unchanged terracotta |

- **Danger stays terracotta (AC-THM-3).** Today's error family leans orange-brown, and crimson leans blue-red, so the two can be told apart. Keeping the error colours means no error state changes appearance. Error states already have text messages, and that stays required.
- **Coral decorative accents move to gold, not crimson.** They are on dots, metric icons and "participant" activity icons. AC-THM-2 limits crimson to the brand name, winner badges and live-draw cues.
- **Public site.** Rename `--emerald-*` to `--green-*` and set the new values. Add `--crimson-*`. Replace the leftover literals: gold `rgba(242,207,98,…)` becomes gold-500-based rgba, `#ff6b5b` (the live pulse) becomes crimson, and `#b8452f` becomes danger. The favicon fallback stays `site/public/favicon.svg`.
- **Logo on dark surfaces.** The logo's green wreath would disappear against the dark-green hero, so wherever the logo sits on a dark surface it gets a white circular plate.
- **Contrast check (AC-THM-4).** A small Vitest test in each app reads the `:root` tokens from its stylesheet and asserts the AA ratio for a listed set of foreground and background pairs (ink on paper, white on green-800, crimson on white and on crimson-50, gold-700 on white, ink on gold-500, danger-700 on danger-50). If the palette is retuned below AA, CI fails.

### D5. No change to fonts or the component structure

DM Sans and Manrope stay. Apart from `BrandBlock`, no component is restructured. The theme is a CSS-only change.

## Risks / Trade-offs

- **[Admin re-theme touches every screen]** → Tokenise (D4 step 1) and change the palette (step 2) in separate commits. Step 1 is verified as "looks the same" in the running app. Step 2 gets a screen-by-screen visual pass (sign-in, Overview, Campaigns, Draws, Participants, Payments, Winners, Approvals, Agents, Public website) against AC-THM-2 and AC-THM-3.
- **[Merging near-duplicate greys shifts some borders and text slightly]** → Accepted. The admin palette becomes consistent, and the shifts sit within a few lightness points.
- **[Logo blobs in Postgres on the Neon free tier]** → One row of at most 2 MB, the same order of size as one prize image. That's negligible.
- **[A large or odd-shaped logo]** → Shown with `object-fit: contain` in a fixed square box, so a wide logo letterboxes and does not break the layout. The upload hint suggests a square PNG with a transparent background.
- **[Every admin page load fetches `/public/brand` without cache]** → A tiny response, read from one primary-key row. React Query deduplicates it within a session (`staleTime` 5 min, plus invalidation after saves).
- **[Existing tests assert the "luckydraw" wordmark or the site's brand text]** → Update them to the `BrandBlock` output and its fallback. Add tests for the new endpoints, the fallbacks and the privacy allow-list.

## Migration Plan

1. **Schema.** In `backend/prisma/schema.prisma`, add `SiteSettings.organizerSubtitle String?`, `SiteSettings.logoUpdatedAt DateTime?`, and the `SiteLogo` model from D1.
2. **SQLite.** Back up the dev database (`backend/dev.db` → `backend/dev.db.before-organizer-branding.bak`, following the existing convention), then run `npm run prisma:migrate --workspace backend -- --name add_organizer_branding`. This creates `backend/prisma/migrations/<timestamp>_add_organizer_branding` with the two `ALTER TABLE "SiteSettings" ADD COLUMN` statements and `CREATE TABLE "SiteLogo"`. Then run `npm run prisma:generate --workspace backend`.
3. **Postgres.** Run `npm run postgres:migration --workspace backend -- add_organizer_branding`. It regenerates `backend/prisma/postgres/schema.prisma` and writes the matching migration under `backend/prisma/postgres/migrations/`. Run `npm run postgres:check --workspace backend` to confirm they are in sync, otherwise the Render build fails.
4. **Backfill.** None. Both new columns are nullable and start as null. `SiteLogo` starts empty. The existing `organizerName` is kept. Payments, draws and winners are not touched. No amounts are involved.
5. **Deploy.** The Render build runs `prisma migrate deploy` on Neon as it does today. Then a super admin enters "CSI Ayira" and "South Kerala Diocese" and uploads the logo on the Public website screen. That is a data step, not code.
6. **Rollback.** Revert the code. The added columns and table are harmless to the old code (nullable, unused). If they need to go, a follow-up migration drops `SiteLogo` and the two columns. No history is affected.

## Open Questions

- Exact tint values (`-50`/`-100`/`-200`) may need small adjustments once seen on real screens. The contrast test bounds any change, and none of this affects the specs or tasks.
