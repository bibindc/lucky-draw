# Public Website Module

The single source of truth for the public showcase website: a site anyone can open, without signing in, that presents one featured campaign — its upcoming draws, prizes, recent winners and past results — and tells visitors how to join. Other specs refer here instead of repeating these rules.

Status key: **Built**, **Proposed** (agreed, not yet implemented), **Open** (needs a decision).

---

## 1. Purpose and scope

The admin app is private. Members and prospective members need a trustworthy, attractive place to see what the lucky draw offers and that draws really happen and are won.

In scope:
- A separate public website app (`site/`), with no sign-in.
- A public, read-only API that exposes only what the website shows.
- Site settings managed by super admins: which campaign is featured, contact details, and the organizer brand (name, subtitle, logo).
- The organizer brand in the admin app too (sign-in page and sidebar), and the shared colour theme of both apps.

Out of scope (see §9): participant self-service (sign-in, viewing own payments), online sign-up or payment, multiple featured campaigns, a CMS for free-form pages, multiple languages.

## 2. Decisions

- **P1. One featured campaign.** A super admin chooses at most one campaign to feature. Only the featured campaign's data is ever public. With no featured campaign, the site shows a "No lucky draw is being showcased right now" message and the contact details.
- **P2. Winner privacy.** Winners are shown by first name and last initial (e.g. "Asha R.") and serial number. A single-word name shows as-is. Mobile, email, address, agent, payments and claim or delivery status are never public.
- **P3. Separate app.** The website is its own app in the repository (`site/`), built and hosted separately from the admin app. It ships no admin code and sends no cookies.
- **P4. Read-only, aggregated API.** The public API is one summary endpoint plus image endpoints, all `GET`, all unauthenticated, all limited to the featured campaign. **Exception:** the organizer brand (name, subtitle and logo, AC-PUB-17) is public whether or not a campaign is featured. It is organizer identity, not campaign data, and is built from a fixed allow-list of three fields.
- **P6. Organizer brand.** The organizer's logo, name and subtitle appear on the public site and in the admin app (sign-in page and sidebar), with "Lucky Draw" as a small label. Both apps share one fixed colour theme taken from the logo: leaf green as the primary colour, saffron gold for highlights, and crimson only as an accent. Errors keep a distinct terracotta danger colour. The palette is fixed in code (AC-THM-1..4 in `openspec/specs/visual-theme/spec.md`).
- **P5. Content.** The site has: a hero with the next draw and a live countdown, headline figures, upcoming draws, the prizes of every draw, complimentary gifts, recent winners, past draw results, how it works, the rules of the scheme, and contact / join details with the committee's contacts.

## 3. Glossary

| Term | Meaning |
|---|---|
| Featured campaign | The one campaign the site showcases (P1). |
| Public name | A winner's first name plus the initial of their last name (P2). |
| Next draw | The earliest `Scheduled` draw of the featured campaign. |

## 4. Data model

`SiteSettings` — a single row (id = 1), created on first save.

| Field | Rules |
|---|---|
| `featuredCampaignId` | Optional campaign. Null means nothing is featured. |
| `organizerName` | Optional, up to 120 characters. Shown as the site's organiser / brand line, and as the brand name in the admin app (P6). |
| `organizerSubtitle` | Optional, up to 120 characters. Second brand line (e.g. "South Kerala Diocese"). Hidden when empty. |
| `logoUpdatedAt` | Set by the server when the logo is uploaded, null when there is none. The logo's version (the `?v=` cache key). Never set through the settings form. |
| `contactPhone` | Optional, 7–15 digits with an optional leading `+`; spaces and dashes are removed. |
| `whatsappNumber` | Optional, same format as `contactPhone`. Shown as a "Chat on WhatsApp" link. |
| `contactEmail` | Optional, a valid email up to 160 characters. |
| `joinNote` | Optional, up to 600 characters, plain text. How to join (e.g. "Contact your area agent or call us"). |
| `schemeRules` | Ordered list of plain-text rules, each trimmed and 1–400 characters, at most 20. Empty or null means none (AC-PUB-22). |
| `committeeMembers` | Ordered list of `{ role, name, phone }`: role 1–60 characters, name 1–80 characters, phone in the `contactPhone` format, at most 12 members. Empty or null means none (AC-PUB-23). |
| `updatedAt` | Set by the database. |
| `updatedByAdminId` | The super admin who last saved the settings or the logo. |

`SiteLogo` — a single row (id = 1) holding the organizer logo's bytes, type and size. It is kept apart from `SiteSettings` so settings reads never load the image. The upload rules match prize images: JPG, PNG or WebP identified by contents, at most 2 MB.

## 5. Acceptance criteria

- AC-PUB-1: A super admin can open **Public website** in the admin app, choose the featured campaign (or none), and edit the organiser name and subtitle, the organizer logo, phone, WhatsApp number, email, join note, scheme rules and committee contacts, with the validation in §4. Agents cannot see the screen or call its API (403). **Built**
- AC-PUB-2: Saved settings appear on the public site within a minute (public responses are cached for at most 60 seconds). **Built**
- AC-PUB-3: The public summary contains only the featured campaign: name, per-draw amount, total amount, number of draws, duration, status, member count, and headline figures (draws completed, winners so far, prizes in total), plus the scheme rules and committee contacts (AC-PUB-25). No other campaign is reachable through the public API. **Built**
- AC-PUB-4: Every draw of the featured campaign is listed with its number, scheduled date and time, status (`Upcoming`, `Happening now` when in progress, `Results soon` when its time has passed but it has not started, `Completed`), and number of prizes. **Built**
- AC-PUB-5: The hero shows the next draw with a live countdown (days, hours, minutes, seconds) to its scheduled time. When a draw is in progress it shows "Draw N is happening now" instead; when the time has passed it shows "Results coming soon"; when every draw is completed it shows a "All draws completed — thank you" message. **Built**
- AC-PUB-6: Prizes are shown per draw with name, description, rank, value (when set), quantity and image (placeholder when none). Complimentary gift options that are active are shown with name, description and image, explaining that every member who pays all dues without winning chooses one. **Built**
- AC-PUB-7: Recent winners show the latest 8 winners across the featured campaign, newest first: public name (P2), serial number, prize, draw number and when it was drawn. **Built**
- AC-PUB-8: Past results list every completed draw, newest first, with its date and its winners in round order (public name, serial, prize). The draw type (Automatic or Manual) is not shown and is not part of the public response (AC-DMV-3). **Built**
- AC-PUB-9: No public response contains a participant's mobile, email, address, agent, full surname, payments, claim status or any admin data. Tests assert this on the raw response. Committee members' names and phones are organizer contact details a super admin publishes on purpose (like `contactPhone`), not participant data. **Built**
- AC-PUB-10: Prize and complimentary option images of the featured campaign are served publicly (`Cache-Control: public`, cache-busted by `?v=`). Images of any other campaign return 404. **Built**
- AC-PUB-11: "How it works" explains, using the campaign's figures: join through an agent, pay the per-draw amount for each draw, winners are drawn each draw from members who have paid every installment up to that draw (a missed one can be paid to get back in), a winner sits out the other draws but can keep paying to enter the final bumper draw, and members who pay every draw without winning choose a complimentary gift. **Built**
- AC-PUB-12: Contact / join shows the join note and only the contact details that are set: phone as a `tel:` link, WhatsApp as a `https://wa.me/` link, email as a `mailto:` link, and the committee cards (AC-PUB-27). The section is hidden when none of these, the join note or committee members, is set. **Built**
- AC-PUB-13: The site works without signing in, is responsive from 360 px phones to desktops, meets basic accessibility (landmarks, headings, alt text, visible focus, reduced motion respected), and refreshes its data every 60 seconds so a countdown that reaches zero and newly drawn winners appear without a reload. **Built**
- AC-PUB-14: If the API cannot be reached, the site shows a friendly "We could not load the latest draw details" message with a Retry button instead of a blank page. **Built**
- AC-PUB-15: A super admin can set an optional organiser subtitle (up to 120 characters; blank clears it) next to the organiser name. Agents get 403. **Built**
- AC-PUB-16: A super admin can upload, replace and remove the organizer logo (JPG, PNG or WebP by contents, at most 2 MB; `INVALID_IMAGE` 415, `IMAGE_TOO_LARGE` 413). Saving the other settings never changes the logo. Agents get 403, and callers with no session get 401. **Built**
- AC-PUB-17: Anyone can read the organizer name, subtitle and logo version (`GET /public/brand`) and download the logo (`GET /public/site-logo`, `Cache-Control: public`, 404 when none), whether or not a campaign is featured. `GET /public/site` also carries the subtitle and logo version. No admin data is exposed. **Built**
- AC-PUB-18: The admin app's sign-in page (desktop and mobile) and sidebar show the logo, organiser name, subtitle and a "Lucky Draw" label for super admins and agents alike. A super admin's own sidebar updates as soon as they save. Long names stay within the sidebar, with the full text as the accessible name. **Built**
- AC-PUB-19: The public site shows the logo with the name in the header and footer, and the logo with the name and subtitle in the hero, including the no-featured-campaign view. The logo's alt text names the organizer. **Built**
- AC-PUB-20: Fallbacks: with no logo, or if it fails to load, both apps show the default ticket mark. With no name they show "Lucky Draw". With no subtitle the line is hidden. If the brand cannot be fetched, signing in still works. **Built**
- AC-PUB-21: Both apps use "<organiser name> | Lucky Draw" as the page title and the logo as the favicon when these are set. Otherwise they keep their default title and icon. **Built**
- AC-PUB-22: A super admin can save an ordered list of scheme rules (§4) with the other settings: order is kept, a blank rule or one over 400 characters is a `VALIDATION_ERROR` at that rule's position, more than 20 is rejected, an empty list clears them. Agents get 403. **Built**
- AC-PUB-23: A super admin can save an ordered list of committee members (§4): phones are normalised like `contactPhone`, a missing or invalid field is a `VALIDATION_ERROR` at that member's field, more than 12 is rejected. Agents get 403. **Built**
- AC-PUB-24: The **Public website** screen lets a super admin add, edit, remove and reorder rules (with a per-rule character count) and committee members, and saves them with the other settings in one Save. Server field errors appear on the matching row, and unsaved edits are kept. Saving them never changes the other settings or the logo. **Built**
- AC-PUB-25: `GET /public/site` returns `rules` (strings) and `committee` (`{ role, name, phone }` only), in the saved order. `rules` is empty when no campaign is featured; `committee` is returned either way. Both are `[]` when nothing is set. **Built**
- AC-PUB-26: With at least one rule, the site shows a numbered "Rules of the scheme" section after "How it works", in the saved order, as plain text, with a "Rules" link in the header and mobile menu. With no rules, neither appears. **Built**
- AC-PUB-27: With at least one committee member, the contact / join section shows a "Committee" card per member (role, name, a `tel:` link named "Call {name}, {role}"), also when no campaign is featured. Cards stack on 360 px phones with 44 px touch targets. With none, no committee heading or cards appear. **Built**

## 6. API

Public (no authentication, mounted before the session check, no cookies needed):

| Method | Path | Purpose |
|---|---|---|
| GET | /public/site | Everything the site shows (AC-PUB-3..8, 11, 12, 25): `{ contact, committee, rules, campaign \| null, stats, draws, nextDraw, complimentaryOptions, recentWinners, pastResults }`. `Cache-Control: public, max-age=60`. |
| GET | /public/prizes/:id/image | A featured campaign's prize image (AC-PUB-10). |
| GET | /public/complimentary-options/:id/image | A featured campaign's complimentary option image (AC-PUB-10). |
| GET | /public/brand | `{ organizerName, organizerSubtitle, logoUpdatedAt }` (AC-PUB-17). Public even with no featured campaign (P4 exception). `Cache-Control: public, max-age=60`. |
| GET | /public/site-logo | The organizer logo (AC-PUB-17). `Cache-Control: public, max-age=86400`, cache-busted by `?v=logoUpdatedAt`; 404 when none. |

Super admin:

| Method | Path | Purpose |
|---|---|---|
| GET | /site-settings | Current settings (defaults when never saved). |
| PUT | /site-settings | Save settings, including `schemeRules` and `committeeMembers` (AC-PUB-1, AC-PUB-15, AC-PUB-22, AC-PUB-23). `VALIDATION_ERROR` with field details; unknown campaign → `CAMPAIGN_NOT_FOUND`. Never changes the logo. |
| PUT | /site-settings/logo | Upload or replace the organizer logo; the raw image is the request body (AC-PUB-16). Returns `{ settings }`. |
| DELETE | /site-settings/logo | Remove the organizer logo (AC-PUB-16). Returns `{ settings }`. |

`/public/*` allows any browser origin (it is read-only and uses no cookies), so the site can be hosted on any domain. The signed-in API keeps its own allow-list: `CORS_ORIGIN` may list several origins, separated by commas.

## 7. Screens

- **Admin → Public website** (super admin only, in the sidebar): featured campaign selector (None + every campaign with its status), organiser name and subtitle, organizer logo (preview, upload / replace / remove), contact fields, join note with a character count, "Rules of the scheme" and "Committee contacts" list editors (add, edit, move up / down, remove; AC-PUB-24), Save, a success message, and an **Open public website** link (`VITE_SITE_URL`).
- **Admin sign-in and sidebar**: the brand block (logo, organiser name, subtitle, "Lucky Draw" label), falling back to the ticket mark and "Lucky Draw" (AC-PUB-18, AC-PUB-20).
- **Public site** (one page, section links in the header with the organizer logo, port 5180 in development): hero (organizer logo, name and subtitle, campaign name, next draw and countdown, "See the prizes" and "How to join" buttons, and a spotlight of the top prize of the next draw that has prizes — or the latest winner when no upcoming draw has prizes yet), figures strip, draw calendar, prizes by draw (opening on the next draw with prizes), complimentary gifts, recent winners, past results, how it works, rules of the scheme (AC-PUB-26), contact / join with committee cards (AC-PUB-27), footer.

## 8. Non-functional

- The public API reads only; it never writes. Responses are built from a fixed allow-list of fields (P4, AC-PUB-9).
- The site uses only public data and works if hosted on a different domain from the admin app.

## 9. Out of scope / later

- Participant self-service and online joining or payment.
- More than one featured campaign, or campaign archives beyond the featured one.
- Rate limiting at the API (recommended at the hosting proxy for production).
