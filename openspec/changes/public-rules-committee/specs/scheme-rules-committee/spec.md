# Spec Delta

## Purpose

Lets the organizer publish the scheme's rules and the committee's contact details on the public website, so members can read the rules and call the right office-bearer without asking an agent.

## ADDED Requirements

### Requirement: Scheme rules setting
Super admins SHALL be able to save an ordered list of scheme rules with the other site settings on the **Public website** screen. Each rule is plain text, trimmed, 1 to 400 characters. The list holds at most 20 rules, keeps the order it is saved in, and may be empty. Agents SHALL NOT be able to read or change it (403).

#### Scenario: AC-PUB-22 super admin saves rules in order
- **WHEN** a super admin saves three rules in the order "Pay ₹3,000 at once or in 10 instalments of ₹300.", "Pay each instalment before 4:00 PM on draw day.", "The committee's decision is final."
- **THEN** `GET /site-settings` returns the same three rules in the same order

#### Scenario: AC-PUB-22 reordering is kept
- **WHEN** a super admin moves the third rule to the top and saves
- **THEN** the stored list has that rule first and the other two after it in their previous order

#### Scenario: AC-PUB-22 blank rule rejected
- **WHEN** a super admin saves a list in which one rule is empty or only whitespace
- **THEN** the request is rejected with `VALIDATION_ERROR` and a field error on that rule's position, and nothing is saved

#### Scenario: AC-PUB-22 rule too long
- **WHEN** a super admin saves a rule of 401 characters
- **THEN** the request is rejected with `VALIDATION_ERROR` and a field error on that rule's position, and nothing is saved

#### Scenario: AC-PUB-22 too many rules
- **WHEN** a super admin saves 21 rules
- **THEN** the request is rejected with `VALIDATION_ERROR` on the rules field, and nothing is saved

#### Scenario: AC-PUB-22 empty list clears the rules
- **WHEN** a super admin saves the settings with no rules
- **THEN** no rules are stored, and the public site shows no rules section

#### Scenario: AC-PUB-22 agent cannot change rules
- **WHEN** an agent calls `PUT /site-settings` with rules
- **THEN** the response is 403 and nothing is saved

### Requirement: Committee contacts setting
Super admins SHALL be able to save an ordered list of committee members with the other site settings. Each member has a role (1 to 60 characters), a name (1 to 80 characters) and a phone number, all required. The phone number follows the `contactPhone` rules: 7 to 15 digits with an optional leading `+`, with spaces and dashes removed. The list holds at most 12 members and may be empty. Agents get 403.

#### Scenario: AC-PUB-23 super admin saves committee members
- **WHEN** a super admin saves "Convener / Liju S. Raj / 94978 75494" and "Accountant / Shijin R. / 8281479919"
- **THEN** `GET /site-settings` returns both members in that order, with the first phone stored as "9497875494"

#### Scenario: AC-PUB-23 missing field rejected
- **WHEN** a super admin saves a member with a role and name but no phone
- **THEN** the request is rejected with `VALIDATION_ERROR` and a field error on that member's phone, and nothing is saved

#### Scenario: AC-PUB-23 invalid phone rejected
- **WHEN** a super admin saves a member whose phone is "12ab"
- **THEN** the request is rejected with `VALIDATION_ERROR` and the message "Enter 7 to 15 digits, optionally starting with +." on that member's phone

#### Scenario: AC-PUB-23 too many members
- **WHEN** a super admin saves 13 committee members
- **THEN** the request is rejected with `VALIDATION_ERROR` on the committee field, and nothing is saved

#### Scenario: AC-PUB-23 agent cannot change committee
- **WHEN** an agent calls `PUT /site-settings` with committee members
- **THEN** the response is 403 and nothing is saved

### Requirement: Editing the lists on the settings screen
The **Public website** screen, which only super admins can open, SHALL let a super admin add, edit, remove and reorder rules and committee members, and save them with the other settings in one Save. It SHALL show a character count per rule, and it SHALL show server field errors next to the rule or member they belong to.

#### Scenario: AC-PUB-24 add, reorder and remove before saving
- **WHEN** a super admin adds two rules, moves the second above the first, removes a committee member, and presses Save
- **THEN** a single save request is sent with the rules in the new order and without the removed member, and the success message is shown

#### Scenario: AC-PUB-24 server error shown on the right row
- **WHEN** the server rejects the save with a field error on the phone of the second committee member
- **THEN** the error is shown under that member's phone field and the screen keeps the unsaved edits

#### Scenario: AC-PUB-24 existing settings untouched
- **WHEN** a super admin edits only the rules and saves
- **THEN** the featured campaign, organizer name, subtitle, logo, contact fields and join note are unchanged

### Requirement: Public rules and committee data
`GET /public/site` SHALL include `rules` (an array of strings) and `committee` (an array of `{ role, name, phone }`), in the saved order and built from a fixed allow-list. Committee details are organizer contact data, not participant data, so AC-PUB-9 still holds. `rules` SHALL be empty when no campaign is featured. `committee` SHALL be returned whether or not a campaign is featured.

#### Scenario: AC-PUB-25 public response carries both lists
- **WHEN** a campaign is featured and the settings have 9 rules and 6 committee members
- **THEN** `GET /public/site`, called without a session, returns the 9 rules and the 6 members in order, each member with exactly the keys `role`, `name` and `phone`

#### Scenario: AC-PUB-25 no featured campaign
- **WHEN** no campaign is featured and the settings have rules and committee members
- **THEN** `GET /public/site` returns `rules` as an empty array and `committee` with every member

#### Scenario: AC-PUB-25 nothing set
- **WHEN** the settings row has never stored rules or committee members
- **THEN** `GET /public/site` returns `rules: []` and `committee: []`

#### Scenario: AC-PUB-25 privacy unchanged
- **WHEN** the AC-PUB-9 raw-response privacy test runs with rules and committee members set
- **THEN** no participant mobile, email, address, agent, surname, payment, claim status or admin id appears in the response

### Requirement: Rules section on the public site
When the featured campaign has at least one rule, the public site SHALL show a "Rules of the scheme" section after "How it works". The rules SHALL be listed as a numbered list in the saved order, with line breaks kept, and the header SHALL have a "Rules" link to the section. With no rules, the section and its link SHALL NOT appear.

#### Scenario: AC-PUB-26 rules shown in order
- **WHEN** the public summary has 9 rules
- **THEN** the site shows a "Rules of the scheme" heading followed by an ordered list of the 9 rules, numbered 1 to 9 in the saved order

#### Scenario: AC-PUB-26 header link
- **WHEN** the rules section is shown
- **THEN** the header navigation (desktop and the mobile menu) has a "Rules" link to `#rules`

#### Scenario: AC-PUB-26 hidden without rules
- **WHEN** the public summary has no rules
- **THEN** neither the rules section nor the "Rules" link is rendered

#### Scenario: AC-PUB-26 rules are plain text
- **WHEN** a rule contains `<b>` or a URL
- **THEN** it is shown as literal text, not as markup or a link

### Requirement: Committee section on the public site
When at least one committee member is set, the contact / join area SHALL show a "Committee" section with one card per member in the saved order. Each card shows the role, the name and the phone number, and the phone number is a `tel:` link with an accessible name such as "Call Liju S. Raj, Convener". The section SHALL also show when no campaign is featured, and it SHALL be hidden when no members are set.

#### Scenario: AC-PUB-27 committee cards with tap-to-call
- **WHEN** the public summary has 6 committee members
- **THEN** the site shows 6 cards in order, and the first card shows "Convener", "Liju S. Raj" and a link to `tel:9497875494` named "Call Liju S. Raj, Convener"

#### Scenario: AC-PUB-27 contact section shown for committee only
- **WHEN** no phone, WhatsApp, email or join note is set but committee members are
- **THEN** the contact / join section is rendered with the committee cards, and the header's "Join now" link is shown (widens AC-PUB-12)

#### Scenario: AC-PUB-27 shown without a featured campaign
- **WHEN** no campaign is featured and committee members are set
- **THEN** the "No lucky draw is being showcased right now" view still shows the committee cards

#### Scenario: AC-PUB-27 hidden without members
- **WHEN** the public summary has no committee members
- **THEN** no committee heading or cards are rendered, and the contact section follows the AC-PUB-12 rules as before

#### Scenario: AC-PUB-27 small screens
- **WHEN** the site is viewed at 360 px wide
- **THEN** committee cards stack in one column, long names wrap without horizontal scrolling, and each phone link has a touch target at least 44 px high
