# Tasks

## 1. Data model and migrations

- [x] 1.1 Add `schemeRules Json?` and `committeeMembers Json?` to `SiteSettings` in `backend/prisma/schema.prisma` (design D1). Verify that `npx prisma validate --schema backend/prisma/schema.prisma` passes.
- [x] 1.2 Back up the dev database by copying `backend/dev.db` to `backend/dev.db.before-rules-committee.bak`. Then run `npm run prisma:migrate --workspace backend -- --name add_site_rules_committee` and `npm run prisma:generate --workspace backend`. Verify that the new migration has the two `ADD COLUMN`s only and that the existing settings row still has its organizer name and featured campaign.
- [x] 1.3 Run `npm run postgres:migration --workspace backend -- add_site_rules_committee`. Verify that `npm run postgres:check --workspace backend` passes and that the Postgres migration folder was created.

## 2. Backend settings: validation and storage

- [x] 2.1 Extend `siteSettingsSchema` in `backend/src/validators/site.validator.ts` with `schemeRules` and `committeeMembers` (design D2), reusing the `phone` schema. Verify with tests in `backend/tests/` tagged AC-PUB-22 (rule order kept, a blank rule rejected at `schemeRules.N`, 401 characters rejected, 21 rules rejected, an empty list accepted) and AC-PUB-23 (phone normalized, a missing phone rejected at `committeeMembers.N.phone` with the `contactPhone` message, 13 members rejected, unknown member keys rejected).
- [x] 2.2 In `backend/src/services/site.service.ts`, save both lists in `saveSiteSettings` (`[]` when omitted), and return them from `getSiteSettings` and `emptySettings` as arrays through the D3 guards. Verify with integration tests in `backend/tests/integration/publicSite.test.ts` tagged AC-PUB-22/23: a `PUT` followed by a `GET /site-settings` round-trips the lists in order; an agent `PUT` → 403 with nothing saved; a row holding malformed JSON reads as `[]`; saving only rules leaves the logo and the other fields unchanged (AC-PUB-24).

## 3. Backend public response

- [x] 3.1 Add `rules` (empty when no campaign is featured) and `committee` (always returned) to `getPublicSite`, including its no-campaign return (design D4). Verify with integration tests tagged AC-PUB-25: the lists are returned in order without a session; with no featured campaign `rules` is `[]` and `committee` is full; with nothing set both are `[]`; each member has exactly the keys `role`, `name` and `phone`. Extend the AC-PUB-9 raw-response privacy test so it seeds rules and committee members and still passes.
- [x] 3.2 Update `specs/07-public-website.md`: P5 content; the §4 `schemeRules`/`committeeMembers` rows; AC-PUB-1, 3, 9 and 12 widened as in the proposal; AC-PUB-22 to 27 added; the §6 `/public/site` shape; and the §7 settings screen and site sections. Update the site-settings and public rows in the API table in `specs/02-design.md`. Verify by reading that every AC id in `openspec/changes/public-rules-committee/specs/scheme-rules-committee/spec.md` appears in `specs/07-public-website.md`.

## 4. Admin Public website screen

- [x] 4.1 Add `schemeRules: string[]` and `committeeMembers: { role; name; phone }[]` to the settings types and the save payload in `frontend/src/api/site.ts`. Verify that `npm run build --workspace frontend` type-checks.
- [x] 4.2 Add the "Rules of the scheme" editor to `frontend/src/pages/site/SiteSettingsPage.tsx`: a row per rule with a textarea and an `n/400` count, Move up / Move down / Remove buttons with labels, and "Add rule" disabled at 20 (design D6). Verify with tests in `SiteSettingsPage.test.tsx` tagged AC-PUB-24: add, reorder and remove, then Save sends one request with the rules in the new order.
- [x] 4.3 Add the "Committee contacts" editor: Role, Name and Phone inputs per row, the same row controls, and "Add member" disabled at 12. Extend the page's error mapping to nested keys (`committeeMembers.1.phone`, `schemeRules.3`). Verify with tests tagged AC-PUB-24: a server field error appears under the right member's phone and the unsaved edits are kept; the other settings fields are still sent unchanged.

## 5. Public site sections

- [x] 5.1 Add `rules: string[]` and `committee: { role; name; phone }[]` to `PublicSite` in `site/src/api.ts`. Add a `Rules` section to `site/src/components/Sections.tsx` (an `<ol>`, `id="rules"`, heading "Rules of the scheme", `white-space: pre-line`), render it after `HowItWorks` in `site/src/App.tsx`, and add the "Rules" link to the header and mobile menu only when there are rules. Verify with `site/src/App.test.tsx` cases tagged AC-PUB-26: 9 rules numbered in order; the link present; no section and no link with `[]`; `<b>` shown as literal text.
- [x] 5.2 Pass `committee` to `Contact`. Render committee cards (role, name, a `tel:` link named "Call {name}, {role}"), and include `committee.length` in the section's hide check and in `hasContact`. Add the grid, 44 px link height and wrapping styles to `site/src/styles.css` (design D5). Verify with tests tagged AC-PUB-27: 6 cards in order with the right `tel:` href and accessible name; committee-only settings render the section and the "Join now" link; the no-featured view shows the cards; no members → no committee heading. Check at 360 px in the running site (`npm run dev`) that there is no horizontal scroll.

## 6. Integration check

- [x] 6.1 Run `npm test` and `npm run lint` from the repository root and confirm both pass. Then, with the dev servers running, enter the Bhagyadhara 2026 rules (9) and committee (6) on the admin **Public website** screen, and confirm that the public site shows the numbered rules after "How it works" and the six tap-to-call committee cards in the contact area.

## Workflow follow-up

- Archive the change once it is reviewed, which syncs `scheme-rules-committee` into `openspec/specs/`.
