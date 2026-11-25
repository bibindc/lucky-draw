# Tasks

## 1. Data model and migrations

- [x] 1.1 In `backend/prisma/schema.prisma`, add `SiteSettings.organizerSubtitle String?`, `SiteSettings.logoUpdatedAt DateTime?`, and the singleton `SiteLogo` model (`id Int @id @default(1)`, `mimeType`, `data Bytes`, `size`, `updatedAt @updatedAt`) from design D1. Verify that `npx prisma validate --schema backend/prisma/schema.prisma` passes.
- [x] 1.2 Back up the dev database by copying `backend/dev.db` to `backend/dev.db.before-organizer-branding.bak`, then run `npm run prisma:migrate --workspace backend -- --name add_organizer_branding` and `npm run prisma:generate --workspace backend`. Verify that the new migration folder contains the two `ADD COLUMN`s and `CREATE TABLE "SiteLogo"`, and that the existing site settings row still has its `organizerName`.
- [x] 1.3 Run `npm run postgres:migration --workspace backend -- add_organizer_branding`. Verify that `npm run postgres:check --workspace backend` passes and that `backend/prisma/postgres/migrations/` has the new migration.

## 2. Organizer subtitle setting (backend)

- [x] 2.1 Add `organizerSubtitle` (optional, trimmed, max 120, blank → null) to `siteSettingsSchema` in `backend/src/validators/site.validator.ts`, and to `getSiteSettings`/`saveSiteSettings` in `site.service.ts`. Return `logoUpdatedAt` read-only from `GET /site-settings`, and make sure a settings save never writes it. Verify with validator and integration tests tagged AC-PUB-15: save and read back; 121 characters → `VALIDATION_ERROR` on `organizerSubtitle`; whitespace → null; an agent `PUT` → 403.
- [x] 2.2 Add `organizerSubtitle` and `logoUpdatedAt` to `contact` in `getPublicSite`. Verify with a test tagged AC-PUB-17 on the `GET /public/site` response, and extend the AC-PUB-9 raw-response privacy test so it still passes with the new fields.

## 3. Logo upload and public brand (backend)

- [x] 3.1 Add `saveSiteLogo` / `removeSiteLogo` / `loadSiteLogo` in `site.service.ts` (`checkImage`; upsert `SiteLogo` and `SiteSettings.logoUpdatedAt` in one transaction, creating the settings row if missing). Add `PUT` and `DELETE /site-settings/logo` behind `requireSuperAdmin` with `readImageBody`, returning `{ settings }`. Verify with integration tests tagged AC-PUB-16: PNG upload stores it and sets the version; re-upload changes the version; delete nulls it; non-image bytes → 415 `INVALID_IMAGE` with the old logo kept; > 2 MB → 413 `IMAGE_TOO_LARGE`; a later `PUT /site-settings` keeps the logo; agent → 403; no session → 401; upload before any settings exist succeeds.
- [x] 3.2 Add the unauthenticated `GET /public/brand` (`{ organizerName, organizerSubtitle, logoUpdatedAt }`, `Cache-Control: public, max-age=60`) and `GET /public/site-logo` (stored content type, `Cache-Control: public, max-age=86400`, 404 `NOT_FOUND` when none) to `publicRouter`. Verify with integration tests tagged AC-PUB-17: works without a session; works with no featured campaign; exact key set on `/public/brand` (no admin ids, no contact fields); 404 with no logo. Add both routes to `backend/tests/routing.test.ts` if it lists routes.
- [x] 3.3 Update `specs/07-public-website.md`: the P4 exception for the organizer brand, `organizerSubtitle` and the logo in §4, AC-PUB-1 widened and AC-PUB-15..21 added in §5, the new endpoints in §6, and the screens in §7. Also update the API table in `specs/02-design.md`. Verify by reading that every AC id in `openspec/changes/organizer-branding-theme/specs/organizer-branding/spec.md` appears in `specs/07-public-website.md`.

## 4. Admin app brand block

- [x] 4.1 Add `getPublicBrand()` (fetch `/public/brand` with `cache: 'no-store'`) and `siteLogoUrl(version)` to `frontend/src/api/site.ts`, and a `useBrand()` React Query hook (key `['brand']`, 5 min `staleTime`). Verify with a unit test of the URL building (`?v=` encoded; null when there is no version).
- [x] 4.2 Create a `BrandBlock` component with the logo on a white plate in a 44 px `object-fit: contain` box, the organizer name (crimson accent), a clamped subtitle, a "Lucky Draw" label, and the full text in `aria-label`/`title`. It falls back to the `TicketCheck` mark and "Lucky Draw" while loading, on a fetch error, on `<img onError>`, or when there is no name or logo. Verify with component tests tagged AC-PUB-18 and AC-PUB-20: full brand; name without logo; nothing set; fetch rejects; image error; subtitle hidden when null; alt text "CSI Ayira logo" (AC-PUB-19).
- [x] 4.3 Replace the hard-coded wordmark in `frontend/src/App.tsx` (sidebar) and `frontend/src/pages/auth/LoginPage.tsx` (desktop and mobile) with `BrandBlock`. Update the existing tests that expected "luckydraw". Verify that `npm test --workspace frontend` passes and that the sign-in page renders the brand with no session (AC-PUB-18).
- [x] 4.4 In `useBrand`, set `document.title` to `"<name> | Lucky Draw"` and the `<link rel="icon">` to the logo URL when they are set, and leave the `index.html` defaults otherwise. Verify with a test tagged AC-PUB-21 for both cases.

## 5. Admin Public website settings screen

- [x] 5.1 Add an "Organiser subtitle" field (optional, max 120) under the organiser name in `frontend/src/pages/site/SiteSettingsPage.tsx`, change the placeholder to an example like "e.g. CSI Ayira", and invalidate `['brand']` after a successful save. Verify with tests tagged AC-PUB-15 (subtitle saved and sent; a server field error shown) and AC-PUB-18 (the brand query is invalidated after a save).
- [x] 5.2 Add a logo section that shows the current logo preview or "No logo", upload (client check with `imageProblem`), replace and remove controls, and a hint ("Square PNG with a transparent background works best, up to 2 MB"). Add `uploadSiteLogo`/`removeSiteLogo` to `frontend/src/api/site.ts` and invalidate `['brand']` after each. Verify with tests tagged AC-PUB-16: upload shows the preview; a wrong type or > 2 MB is rejected client-side with a message; remove returns to "No logo"; a server `INVALID_IMAGE` message is shown.

## 6. Public site brand

- [x] 6.1 Add `organizerSubtitle` and `logoUpdatedAt` to `PublicSite['contact']` and a `siteLogoUrl` helper in `site/src/api.ts`. Show the logo, with the `TicketCheck` fallback and an `onError` fallback, next to the name in the header (`App.tsx`) and the footer (`Sections.tsx`). Show the logo on a white circular plate with the name and subtitle in the hero, including the no-featured-campaign view (`Hero.tsx`). Verify with `site/src/App.test.tsx` cases tagged AC-PUB-19 (full brand, no featured campaign, alt text) and AC-PUB-20 (nothing set → "Lucky Draw", no empty subtitle).
- [x] 6.2 Set `document.title` to `"<name> | Lucky Draw"` and the favicon to the logo when they are set, keeping `site/public/favicon.svg` and the current title otherwise. Verify with a test tagged AC-PUB-21.

## 7. Admin theme: tokenise without changing the look

- [x] 7.1 Add the token layer to `:root` in `frontend/src/styles.css` (`--neutral-*`, `--green-*`, `--gold-*`, `--accent-*` for today's coral, `--danger-*` for today's terracotta), holding today's colours. Verify that the file still builds (`npm run build --workspace frontend`).
- [x] 7.2 Replace every colour literal in `frontend/src/styles.css` with a token, merging near-duplicate greys into the neutral scale. Verify that `grep -cE "#[0-9a-fA-F]{3,8}\b|rgba?\(" frontend/src/styles.css` counts only lines inside the `:root` token block, and that the running admin app (`npm run dev`) looks unchanged on sign-in, Overview, Campaigns, Participants, Payments and Public website.

## 8. Admin theme: switch to the logo palette

- [x] 8.1 Set the `:root` token values to the D4 palette. Point the primary roles at `--green-800`, highlights at `--gold-*` (with dark text), and the former coral decorative accents at gold. Keep `--danger-*` as it is. Verify by viewing each admin screen in the running app.
- [x] 8.2 Apply the crimson accent only to the brand name, winner badges and live-draw cues ("Draw now" / in-progress draw), as AC-THM-2 requires. Verify with a screen-by-screen check (sign-in, Overview, Campaigns, Draws, Participants, Payments, Winners, Approvals, Agents, Public website) that crimson appears nowhere else, and that validation errors and voided payments still use the danger colour with text (AC-THM-3).
- [x] 8.3 Add `frontend/src/theme.test.ts`, which parses the `:root` tokens from `styles.css` and asserts WCAG AA for the D4 pairs (ink/paper, white/green-800, crimson-600/white, crimson-600/crimson-50, gold-700/white, ink/gold-500, danger-700/danger-50). Verify it passes and is tagged AC-THM-4.

## 9. Public site theme

- [x] 9.1 In `site/src/styles.css`, rename `--emerald-*` to `--green-*` with the D4 values, add `--crimson-*`, set `--gold-*` to the new gold, and replace the leftover literals (gold rgba glows, `#ff6b5b` live pulse → crimson, `#b8452f` → danger). Verify that `grep` finds no `emerald` and no colour literals outside `:root`, and that the running site (http://localhost:5180) shows green primary, gold countdown and figures, and crimson only on the brand name, winner badges and the "Happening now" cue (AC-THM-1, AC-THM-2).
- [x] 9.2 Add `site/src/theme.test.ts` with the same AA contrast assertions for the site's tokens, plus white text on `--green-900` for the hero. Verify it passes and is tagged AC-THM-4.

## 10. Integration checks

- [x] 10.1 In the running apps (`npm run dev`), as a super admin enter "CSI Ayira" / "South Kerala Diocese" and upload the diocese logo on Public website. Check that the sidebar updates without a reload, that the sign-in page (signed out) and an agent's sidebar show the brand, that the public site's header, hero and footer show it within a minute, and that both tabs show "CSI Ayira | Lucky Draw" with the logo favicon. Remove the logo and check that the ticket mark returns everywhere. Tab through the sign-in page and the public site and check the focus outlines are visible (AC-THM-4).
- [x] 10.2 Run `npm test`, `npm run lint` and `npm run build` from the repository root, and verify that all pass.

## Workflow follow-up

- After implementation, a super admin enters the real organizer details and uploads the logo in production. This is a data step, not part of the code change.
- Archive the change with `/opsx:archive` once it has been reviewed.
