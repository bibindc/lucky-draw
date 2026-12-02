# Design

## Context

Site settings are one row, `SiteSettings` (id = 1). The admin screen saves the whole row with one `PUT /site-settings`, and `siteSettingsSchema` is `.strict()`. `getSiteSettings` picks each field explicitly, and `getPublicSite` builds a `contact` object field by field. That object is the AC-PUB-9 allow-list. The public `Contact` section returns `null` when no contact field is set, and `App.tsx` renders it with or without a featured campaign. `HowItWorks` renders only when a campaign is featured. The schema already uses `Json` columns on SQLite (`Draw.poolSnapshot`, `ApprovalRequest.payload`), and `postgres-schema.mjs` copies the schema across with only the datasource changed.

## Goals / Non-Goals

**Goals:**
- Store both lists on the existing settings row, saved in the same request as the other settings.
- Validate in the backend (Zod in `site.validator.ts`). The admin UI only mirrors the limits.
- Keep the public response an explicit allow-list.

**Non-Goals:**
- A generic content or CMS model, or a reusable list-editor library.
- Saving each rule or member through its own endpoint.

## Decisions

**D1. Two nullable `Json` columns on `SiteSettings`: `schemeRules Json?` and `committeeMembers Json?`.**
The lists are small (≤ 20 × 400 characters, ≤ 12 × 3 short fields), always read and written whole, never queried by content, and saved with the rest of the singleton.
- Alternative: separate `SchemeRule` and `CommitteeMember` tables with a `position` column. This would need reorder logic, would make the single settings save multi-table, and would add two models for what is effectively one document. Rejected.
- Alternative: rules as newline-separated text in a `String` column. This cannot hold a rule that spans several lines, and it does not fit the committee data. Rejected.

`null` and `[]` both mean "none". The service always returns arrays.

**D2. Validation in `siteSettingsSchema`.**
- `schemeRules`: `z.array(z.string().trim().min(1).max(400)).max(20)`, optional. If omitted, it is saved as `[]`.
- `committeeMembers`: `z.array(z.object({ role: trim 1–60, name: trim 1–80, phone: the existing phone schema }).strict()).max(12)`, optional, `[]` when omitted.

Zod issue paths such as `['schemeRules', 3]` and `['committeeMembers', 1, 'phone']` go through the existing `VALIDATION_ERROR` field details, so the UI can match errors to rows (AC-PUB-24). The existing `phone` helper is reused, so the message matches `contactPhone`.

Omitting a field clears it, like the other optional settings fields, because the admin form always sends every field. A client that does not send the new fields clears them. Only the admin form calls this endpoint, so this is acceptable.

**D3. Reading stored JSON defensively.**
`getSiteSettings` parses the stored JSON through a small guard (`asStringArray`, `asMembers`) that drops anything malformed and returns `[]`. A hand-edited row therefore cannot break the public site or leak extra keys. Members are rebuilt as `{ role, name, phone }`, never spread from storage.

**D4. Public shape.**
`getPublicSite` returns two new top-level keys next to `contact`:
- `rules`: `campaign ? settings.schemeRules : []`. The rules describe the featured scheme, so they are not exposed when no campaign is featured (P1).
- `committee`: always returned. It is contact data, like `contact`, which is already public in the no-featured view.

Keeping them top-level, rather than inside `contact`, keeps `contact` to scalar fields.

**D5. Public site rendering.**
- A new `Rules` section (`id="rules"`) renders an `<ol>` with `white-space: pre-line` after `HowItWorks`, inside the featured-campaign branch. React escapes the text, so rules stay plain text (AC-PUB-26).
- The header link to `#rules` is added only when `site.rules.length > 0`.
- `Contact` takes `committee` as a prop. Its "nothing to show" check, and `hasContact` in `App.tsx` (which controls "Join now"), both include `committee.length > 0`.
- Committee cards sit below the join note and contact links, in a CSS grid: one column under 640 px, and `repeat(auto-fill, minmax(220px, 1fr))` above. Each card is an `<a href="tel:…">` with a 44 px minimum height and an `aria-label` of "Call {name}, {role}".

**D6. Admin list editors.**
`SiteSettingsPage.tsx` gets two fieldsets, "Rules of the scheme" and "Committee contacts". Each row has its inputs, Move up, Move down and Remove buttons (icon buttons with `aria-label`s), and an "Add rule" / "Add member" button that is disabled at the limit. They are plain component state in the existing form object. There is no drag-and-drop dependency.

Error paths from D2 are mapped to keys like `schemeRules.3` and `committeeMembers.1.phone`. The page's existing error map is keyed by field name, so nested keys need a small extension.

## Risks / Trade-offs

- **[Risk] JSON columns differ between SQLite (TEXT) and Postgres (JSONB).** → Prisma's `Json` type hides the difference, and the project already relies on it for `poolSnapshot`. Only whole-value reads and writes are used, never JSON filters.
- **[Risk] Rules are not tied to a campaign, so changing the featured campaign can show the old scheme's rules.** → The proposal leaves this out of scope. The settings screen shows the rules next to the featured-campaign selector, so the admin sees them together. Rules per campaign can follow if a second campaign runs.
- **[Trade-off] Committee phone numbers become public.** → This is deliberate and admin-controlled, the same as `contactPhone`. Spec AC-PUB-25 records it so it is not later mistaken for a privacy leak.
- **[Risk] The public response grows.** → At most about 8 KB of rules and 12 short members. It stays under the existing 60-second cache.

## Migration Plan

1. Back up `backend/dev.db`, add the two columns to `backend/prisma/schema.prisma`, and run the SQLite migration `add_site_rules_committee`. It is two nullable `ALTER TABLE "SiteSettings" ADD COLUMN` statements, with the column type Prisma uses for `Json` on SQLite, the same as `poolSnapshot`. Existing rows get `NULL`, which reads as `[]`, so there is no backfill.
2. Run `npm run postgres:migration --workspace backend -- add_site_rules_committee` to regenerate `backend/prisma/postgres/schema.prisma` and its migration. `postgres:check` must pass for the Render build.
3. Deploy the backend and the frontends together. An old public site that ignores the new keys still works, and an old admin form would clear the lists on save (D2). The admin app and the backend therefore ship together, as they already do on Render.
4. After deploying, a super admin enters the Bhagyadhara 2026 rules and committee on the settings screen, and may shorten the join note.

Rollback: revert the code. The extra nullable columns can stay, or a follow-up migration can drop them. No other data depends on them.
