# Proposal

## Why

The organizer's scheme card has nine rules and a committee of six office-bearers. Members ask about these all the time: when the instalment must be paid, whether winners keep paying, who is eligible for the bumper prize, and whom to call. The public site has no place for either. Today the only option is the 600-character join note, which can hold a summary and one or two phone numbers. As a result, Bhagyadhara 2026 is showcased without its rules and with only part of its committee.

## What Changes

- **Scheme rules setting.** Super admins can keep an ordered list of scheme rules on the **Public website** settings screen. They can add, edit, remove and reorder rules. Each rule is plain text. There are at most 20 rules, and each rule is at most 400 characters.
- **Committee contacts setting.** Super admins can keep an ordered list of committee members. Each member has a role (e.g. "Convener"), a name and a phone number, and the phone number uses the same rules as `contactPhone`. There are at most 12 members.
- **Rules section on the public site.** A numbered "Rules of the scheme" section is shown after "How it works", with a "Rules" link in the header. It is shown only when a campaign is featured and at least one rule is set.
- **Committee section on the public site.** A "Committee" section is shown inside the contact / join area. Each card shows the role, the name and the phone number, and the phone number is a `tel:` link ("tap to call"). It is also shown when no campaign is featured, as contact details are today. It is hidden when no members are set.
- **Public API.** `GET /public/site` returns `rules` (strings) and `committee` (`{ role, name, phone }`). They are built from a fixed allow-list (P4, AC-PUB-9).
- **AC-PUB-12 widened.** The contact / join section is also shown when only committee members are set.

Out of scope:
- Rules per campaign. The rules belong to the single site settings row, like the join note, because only one campaign is featured at a time (P1). When the featured campaign changes, a super admin updates the rules.
- Rich text, links or images inside rules, and Malayalam or other translations. Multiple languages are already out of scope (§9).
- Committee photos, email or WhatsApp per member, and linking committee members to agent or admin accounts.
- Printing or exporting the rules, and showing them in the admin app outside the settings screen.
- Sponsor or advertisement blocks (e.g. the hospital ad on the coupon card).

## Capabilities

### New Capabilities
- `scheme-rules-committee`: The rules and committee contacts that super admins publish on the public website. Covers how they are stored and validated, who can change them, what the public API exposes, and how the two sections behave on the site, including when they are hidden. It extends `specs/07-public-website.md` (§4 SiteSettings, §5 with new AC-PUB-22 to AC-PUB-27, §6 API, §7 Screens).

### Modified Capabilities
None in `openspec/specs/`. `organizer-branding` and `visual-theme` do not change. In the baseline `specs/07-public-website.md`:
- AC-PUB-1 (fields on the settings screen) gains the two lists.
- AC-PUB-3 / §6 (the shape of the public summary) gains `rules` and `committee`.
- AC-PUB-9 (privacy) still holds. Committee phone numbers are organizer contact details that a super admin publishes deliberately, like `contactPhone`. They are not participant data. The spec will say this explicitly.
- AC-PUB-12 (when contact / join is hidden) changes as described above.
- P5 (site content) gains the rules and committee sections.

None of these contradict the baseline. They are additions, and `specs/07-public-website.md` will be updated to match.

## Impact

- **Specs:** `specs/07-public-website.md` §2 P5, §4, §5 (AC-PUB-1, 3, 9 and 12 widened; AC-PUB-22 to 27 added), §6 and §7. The site-settings row of the API table in `specs/02-design.md`.
- **Database:** two nullable JSON columns on `SiteSettings` (`schemeRules`, `committeeMembers`). This needs a SQLite migration and the generated Postgres schema and migration.
- **Backend:** `site.validator.ts`, `site.service.ts` (`getSiteSettings`, `saveSiteSettings`, `getPublicSite`), and the integration tests in `backend/tests/integration/publicSite.test.ts`.
- **Admin app:** `frontend/src/pages/site/SiteSettingsPage.tsx` (two list editors) and `frontend/src/api/site.ts` (types).
- **Public site:** `site/src/api.ts` (types), `site/src/components/Sections.tsx` (new `Rules` and `Committee` sections), `site/src/App.tsx` (header link, section order), `site/src/styles.css`.
- **Existing data:** No payments, draws, winners or other history change. The existing settings row gets null in both new columns, so both sections stay hidden until a super admin fills them in. The current Bhagyadhara join note, which includes two committee phone numbers, keeps working. A super admin can shorten it once the committee section is filled in.
