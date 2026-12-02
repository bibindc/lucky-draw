# Proposal

## Why

The lucky draw is organised by CSI Ayira, South Kerala Diocese, but neither app says so in a way people recognise. The admin app shows a generic "luckydraw" wordmark. The public site shows only a text organiser name and has no logo. The colours are a generic emerald and gold. Members and agents should see the diocese's logo, name and colours, so they can trust whose draw it is.

## What Changes

- **Organizer logo.** Super admins can upload, replace and remove an organizer logo on the **Public website** settings screen. It follows the same rules as prize images: JPG, PNG or WebP, at most 2 MB, the server checks the file contents, and it is stored in the database.
- **Organizer subtitle.** A new optional `organizerSubtitle` setting, up to 120 characters, joins `organizerName`, so the brand can show two lines: "CSI Ayira" and "South Kerala Diocese".
- **Public read of the brand.** The logo is served from a new unauthenticated `GET /public/site-logo`, with `Cache-Control: public` and cache-busting by `?v=`. `GET /public/site` adds `organizerSubtitle` and the logo's version to its settings. The admin login page and the agent sidebar both need the brand, and neither can read `/site-settings`, which is for super admins only.
- **Brand block in the admin app.** The sidebar and the login page (desktop and mobile) show the logo, the organizer name and subtitle, and a small "Lucky Draw" label. They replace the "luckydraw" wordmark.
- **Brand on the public site.** The hero shows the logo with the organiser name and subtitle. The header and footer show the logo next to the name.
- **Fallbacks.** With no logo, today's ticket icon is shown. With no organizer name, "Lucky Draw" is shown. The subtitle line is hidden when it is empty.
- **Page title and favicon.** Both apps use the organizer name in the page `<title>` (e.g. "CSI Ayira | Lucky Draw") and use the logo as the favicon when one is set.
- **Theme from the logo, fixed in code.** Both apps move to the logo's palette:
  - leaf green: primary (navigation, primary buttons, links)
  - saffron gold: highlights (countdown, figures, featured items)
  - crimson: accent only (the organizer name, winner badges, live-draw / "Draw now" cues)
  - Error and danger states (validation errors, voided payments) keep a red that is visibly different from the crimson accent, so they are not mistaken for branding.
- **Admin stylesheet uses colour tokens.** `frontend/src/styles.css` has about 480 hard-coded colours. They become CSS custom properties, and the tokens then point to the new palette. The public site already uses tokens, so only their values change.

Out of scope:
- Colours that admins can configure, or colours derived at runtime from the uploaded logo. The palette is fixed in code.
- Dark mode.
- Multiple organizers or tenants. There is one organizer per installation.
- Renaming the product, or changing labels and copy beyond the brand block, page titles and favicon.
- Logos per campaign, or branding on exported PDFs (participant or payment reports). These can follow later.

## Capabilities

### New Capabilities
- `organizer-branding`: The organizer's identity across both apps: name, subtitle and logo settings, the logo upload rules, public read access to the brand, where the brand block appears, and its fallbacks. It extends `specs/07-public-website.md` (§4 SiteSettings, §6 API, §7 Screens) with new AC-PUB-15 onwards, and widens AC-PUB-1 with the subtitle and logo.
- `visual-theme`: The fixed palette shared by the admin app and the public site: the roles of green, gold and the crimson accent, error states that stay distinct from the accent, and contrast that stays readable. No `specs/` document covers visual design today, so this is new ground.

### Modified Capabilities
None. `openspec/specs/` has no specs yet. The baseline behaviour in `specs/07-public-website.md` is extended, not contradicted. P4 ("one summary endpoint plus image endpoints, all limited to the featured campaign") gains one exception: the organizer logo, which is not campaign data and is public even when no campaign is featured. `specs/07-public-website.md` must say so explicitly.

## Impact

- **Specs:** `specs/07-public-website.md` §2 P4 (the logo exception), §4 (`organizerSubtitle`, logo), §5 (AC-PUB-1 widened, AC-PUB-15 onwards), §6 (new endpoints), §7 (screens). The `specs/02-design.md` API table gets the same additions.
- **Database:** `backend/prisma/schema.prisma` gets an `organizerSubtitle` column on `SiteSettings` and an organizer logo stored like `PrizeImage` (bytes, MIME type, size, `updatedAt`). This needs a SQLite migration, plus the generated Postgres schema and migration from `backend/scripts/postgres-schema.mjs`, otherwise the Render build fails.
- **Backend:** site settings routes, controller and validator (subtitle; logo `PUT` and `DELETE` for super admins only), the public routes (`GET /public/site-logo`, extra fields on `GET /public/site`), and the existing image content checks reused.
- **Admin app:** `frontend/src/App.tsx` (sidebar brand), `frontend/src/pages/auth/LoginPage.tsx`, the Public website settings page (subtitle field, logo upload), `frontend/src/api/images.ts` patterns, `frontend/src/styles.css` (tokens plus the new palette), `frontend/index.html` (title, favicon).
- **Public site:** `site/src/components/Hero.tsx`, `Sections.tsx` (header and footer), `site/src/api.ts`, `site/src/styles.css` (token values), `site/index.html`.
- **Existing data:** No payments, draws, winners or other history change. The existing `organizerName` stays as it is. The subtitle and logo start empty, so both apps look as they do today, apart from the new colours, until a super admin fills them in.
- **Tests:** Snapshot and visual assertions on class names are unaffected. Tests that check the "luckydraw" wordmark or the site's brand text need updating. The AC-PUB-9 privacy tests should also cover the new public fields.
