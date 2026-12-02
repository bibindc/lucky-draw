# organizer-branding Specification

## Purpose

Shows who organises the lucky draw in the admin app and on the public website: the organizer's name, subtitle and logo. Super admins manage these, and anyone can see them, including before signing in.

## Requirements

### Requirement: Organizer name and subtitle settings
Super admins SHALL be able to set an optional organizer subtitle, up to 120 characters, alongside the existing organizer name (up to 120 characters) on the **Public website** settings screen. It is saved with the other site settings. Empty text clears the subtitle. Agents SHALL NOT be able to read or change these settings (403).

#### Scenario: AC-PUB-15 super admin saves name and subtitle
- **WHEN** a super admin saves organiser name "CSI Ayira" and subtitle "South Kerala Diocese"
- **THEN** both values are stored and returned by `GET /site-settings`

#### Scenario: AC-PUB-15 subtitle too long
- **WHEN** a super admin saves a subtitle of 121 characters
- **THEN** the request is rejected with `VALIDATION_ERROR` and a field error on the subtitle, and nothing is saved

#### Scenario: AC-PUB-15 blank subtitle clears it
- **WHEN** a super admin saves the settings with an empty or whitespace-only subtitle
- **THEN** the stored subtitle is null

#### Scenario: AC-PUB-15 agent cannot change settings
- **WHEN** an agent calls `PUT /site-settings` with a subtitle
- **THEN** the response is 403 and nothing is saved

### Requirement: Organizer logo upload
Super admins SHALL be able to upload, replace and remove one organizer logo on the **Public website** settings screen. The logo SHALL follow the prize image rules: JPG, PNG or WebP identified by the file's contents, at most 2 MB. Saving the other site settings SHALL NOT change or remove the logo. Agents and anonymous callers SHALL NOT be able to upload or remove it.

#### Scenario: AC-PUB-16 super admin uploads a logo
- **WHEN** a super admin uploads a 500 KB PNG as the logo
- **THEN** the logo is stored, the logo version changes, and the settings screen shows a preview of it

#### Scenario: AC-PUB-16 logo replaced
- **WHEN** a super admin uploads a new logo while one exists
- **THEN** the new logo replaces the old one and the logo version changes

#### Scenario: AC-PUB-16 logo removed
- **WHEN** a super admin removes the logo
- **THEN** no logo is stored, the logo version becomes null, and both apps show the default brand mark

#### Scenario: AC-PUB-16 file that is not an image
- **WHEN** a super admin uploads a file whose contents are not JPG, PNG or WebP, whatever its name or declared type
- **THEN** the upload is rejected with `INVALID_IMAGE` (415) and the existing logo, if any, is unchanged

#### Scenario: AC-PUB-16 file too large
- **WHEN** a super admin uploads a logo larger than 2 MB
- **THEN** the upload is rejected with `IMAGE_TOO_LARGE` (413) and the existing logo, if any, is unchanged

#### Scenario: AC-PUB-16 settings save keeps the logo
- **WHEN** a super admin saves the contact details after uploading a logo
- **THEN** the logo and its version are unchanged

#### Scenario: AC-PUB-16 agent cannot upload
- **WHEN** an agent or an unauthenticated caller tries to upload or remove the logo
- **THEN** the response is 403 for the agent, 401 for the unauthenticated caller, and the logo is unchanged

### Requirement: Public read of the organizer brand
Anyone, without signing in, SHALL be able to read the organizer name, subtitle and logo version, and download the logo. This SHALL work whether or not a campaign is featured, as an explicit exception to P4. The logo SHALL be served with public caching, and a new version SHALL change its URL. No other site setting or admin data SHALL be added to these responses.

#### Scenario: AC-PUB-17 brand readable without a session
- **WHEN** an anonymous caller requests the public brand
- **THEN** the response contains only the organizer name, subtitle and logo version (each possibly null)

#### Scenario: AC-PUB-17 logo served publicly
- **WHEN** an anonymous caller requests the logo while one is stored
- **THEN** the image is returned with its stored content type and `Cache-Control: public`

#### Scenario: AC-PUB-17 no logo
- **WHEN** an anonymous caller requests the logo while none is stored
- **THEN** the response is 404 `NOT_FOUND`

#### Scenario: AC-PUB-17 no featured campaign
- **WHEN** no campaign is featured and a logo is stored
- **THEN** the public brand and the logo are still returned

#### Scenario: AC-PUB-17 public site summary includes the brand
- **WHEN** the public site summary is requested
- **THEN** its contact details include the organizer subtitle and the logo version, alongside the existing organizer name

#### Scenario: AC-PUB-17 brand responses stay private-data free
- **WHEN** the raw public brand and public site responses are inspected
- **THEN** they contain no admin ids, uploader identity, phone or email beyond what AC-PUB-9 and AC-PUB-12 already allow

### Requirement: Brand block in the admin app
The admin app sidebar and sign-in page (desktop and mobile layouts) SHALL show the organizer brand: the logo, the organizer name, the subtitle, and a small "Lucky Draw" label. Super admins and agents SHALL see the same brand. After a super admin saves a new name, subtitle or logo, the super admin's own app SHALL show it without a reload.

#### Scenario: AC-PUB-18 sign-in page shows the brand
- **WHEN** someone who is not signed in opens the admin app with name "CSI Ayira", subtitle "South Kerala Diocese" and a logo set
- **THEN** the sign-in page shows the logo, "CSI Ayira", "South Kerala Diocese" and "Lucky Draw"

#### Scenario: AC-PUB-18 agent sidebar shows the brand
- **WHEN** an agent signs in
- **THEN** the sidebar shows the same logo, name and subtitle as a super admin sees

#### Scenario: AC-PUB-18 brand updates after saving
- **WHEN** a super admin uploads a new logo or saves a new organizer name
- **THEN** the sidebar shows the new logo or name without reloading the page

#### Scenario: AC-PUB-18 long name stays readable
- **WHEN** the organizer name and subtitle are each 120 characters
- **THEN** the sidebar brand wraps or truncates them within the sidebar width, with no horizontal overflow, and the full text is available as an accessible name

### Requirement: Brand on the public website
The public site SHALL show the logo, organizer name and subtitle in the header, the hero and the footer, for all visitors without signing in.

#### Scenario: AC-PUB-19 site shows the brand
- **WHEN** a visitor opens the public site with name, subtitle and logo set
- **THEN** the header and footer show the logo next to the name, and the hero shows the logo with the name and subtitle

#### Scenario: AC-PUB-19 brand with no featured campaign
- **WHEN** a visitor opens the public site while no campaign is featured
- **THEN** the "No lucky draw is being showcased right now" view still shows the organizer logo, name and subtitle

#### Scenario: AC-PUB-19 logo has alt text
- **WHEN** the logo is shown on either app
- **THEN** it has alt text naming the organizer (e.g. "CSI Ayira logo"), or "Lucky Draw" when no name is set

### Requirement: Brand fallbacks
When a brand part is not set, both apps SHALL fall back without leaving gaps. With no logo, the default ticket brand mark is shown. With no organizer name, "Lucky Draw" is shown as the name. With no subtitle, the subtitle line is hidden. If the logo fails to load, the default brand mark is shown.

#### Scenario: AC-PUB-20 nothing set
- **WHEN** no organizer name, subtitle or logo is set
- **THEN** both apps show the default brand mark and "Lucky Draw", with no empty subtitle line

#### Scenario: AC-PUB-20 name without logo
- **WHEN** the organizer name is set but no logo is stored
- **THEN** both apps show the default brand mark next to the organizer name

#### Scenario: AC-PUB-20 brand cannot be loaded
- **WHEN** the admin app cannot reach the public brand or the logo fails to load
- **THEN** the sign-in page and sidebar show the default brand mark and "Lucky Draw", and signing in still works

### Requirement: Page title and favicon follow the brand
Both apps SHALL use the organizer name in the browser page title, in the form "<organizer name> | Lucky Draw", and SHALL use the logo as the favicon when one is set. Without a name or logo, they SHALL keep their current title and icon.

#### Scenario: AC-PUB-21 title and favicon with a brand
- **WHEN** the organizer name is "CSI Ayira" and a logo is set
- **THEN** both apps' page titles read "CSI Ayira | Lucky Draw" and their favicon is the logo

#### Scenario: AC-PUB-21 no brand set
- **WHEN** no organizer name or logo is set
- **THEN** the admin app keeps "Lucky Draw | Campaign desk", and the public site keeps "Lucky Draw | Prizes, draws and winners" and its current favicon
