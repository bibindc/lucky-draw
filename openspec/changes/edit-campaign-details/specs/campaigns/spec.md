# Spec Delta

## Purpose

Lets a super admin correct a campaign's configuration after creation, without ever changing payment, draw result or winner history.

## ADDED Requirements

### Requirement: Only super admins edit campaigns
The system SHALL let only a super admin edit a campaign. Agents and unauthenticated callers SHALL be refused, and the campaign SHALL stay unchanged.

#### Scenario: Agent tries to edit a campaign (AC-CAM-10)
- **WHEN** a signed-in agent submits an edit to a campaign
- **THEN** the request is refused as forbidden and the campaign is unchanged

#### Scenario: Unauthenticated edit (AC-CAM-10)
- **WHEN** a caller with no session submits an edit to a campaign
- **THEN** the request is refused as unauthenticated and the campaign is unchanged

#### Scenario: Edit of an unknown campaign (AC-CAM-10)
- **WHEN** a super admin submits an edit for a campaign id that does not exist
- **THEN** the request is refused as not found

### Requirement: Campaign name is always editable
A super admin SHALL be able to rename a campaign at any time, whatever its payments or draw states. The name SHALL be trimmed and non-empty. The new name SHALL appear everywhere the campaign is shown, including the public website.

#### Scenario: Rename a campaign with payments and completed draws (AC-CAM-11)
- **WHEN** a super admin changes the name of a campaign that has recorded payments and a completed draw
- **THEN** the name is saved, and every payment, draw and winner is unchanged

#### Scenario: Blank name rejected (AC-CAM-11)
- **WHEN** a super admin submits a name that is empty or only spaces
- **THEN** the edit is rejected with a field-level error on the name and nothing is saved

### Requirement: Duration is editable while existing draws still fit
A super admin SHALL be able to change the duration in months (minimum 1) at any time. The change SHALL be accepted only if every draw of the campaign still falls within the new duration from the first draw's date and time (AC-CAM-4).

#### Scenario: Extend the duration (AC-CAM-12)
- **WHEN** a super admin changes a 5-month campaign to 6 months
- **THEN** the duration is saved and no draw changes

#### Scenario: Shorten the duration below an existing draw (AC-CAM-12)
- **WHEN** a super admin shortens the duration so that the last draw would fall after first draw + new duration
- **THEN** the edit is rejected with a field-level error on the duration and nothing is saved

### Requirement: Structure locks once the campaign has money or draw activity
A campaign's structure (draw count, per-draw amount, total amount) SHALL be locked once the campaign has a payment transaction (recorded or voided), a pending agent payment request, or a draw that is not Scheduled. The campaign detail SHALL report whether the structure is locked and why.

#### Scenario: Structure open on a fresh campaign (AC-CAM-13)
- **WHEN** a super admin views a campaign with no payments, no pending payment requests and only Scheduled draws
- **THEN** the campaign detail reports the structure as unlocked

#### Scenario: Locked after a payment, even once voided (AC-CAM-13)
- **WHEN** a payment was recorded for a participant of the campaign and later voided
- **THEN** the campaign detail reports the structure as locked because payments exist

#### Scenario: Locked by a pending agent payment request (AC-CAM-13)
- **WHEN** an agent has a pending payment request for the campaign
- **THEN** the campaign detail reports the structure as locked because payment requests are pending

#### Scenario: Locked by a started draw (AC-CAM-13)
- **WHEN** any draw of the campaign is In progress, Completed or Cancelled
- **THEN** the campaign detail reports the structure as locked because draws have started

#### Scenario: Locked structural edit rejected (AC-CAM-13)
- **WHEN** a super admin submits a new draw count, per-draw amount or total amount for a locked campaign
- **THEN** the edit is rejected as a conflict that names the lock reason, and nothing is saved, including any name or duration in the same request

### Requirement: Amounts are editable while the structure is unlocked
While the structure is unlocked, a super admin SHALL be able to change the per-draw amount and total amount. Amounts are whole paise, both greater than 0, and total SHALL equal draw count × per-draw amount (AC-CAM-3).

#### Scenario: Change the per-draw amount (AC-CAM-14)
- **WHEN** a super admin of an unlocked 10-draw campaign sets per-draw 50000 paise (₹500) and total 500000 paise (₹5,000)
- **THEN** both amounts are saved

#### Scenario: Mismatched total rejected (AC-CAM-14)
- **WHEN** a super admin submits a total that is not draw count × per-draw amount
- **THEN** the edit is rejected with a field-level error on the total amount and nothing is saved

### Requirement: Draw count change replaces the schedule
While the structure is unlocked, a super admin MAY change the draw count (minimum 1) only together with a full schedule of that many draws. The schedule SHALL pass the AC-CAM-4 checks. Draw numbers that remain SHALL keep their identity and prizes, taking the new date and prize count.

#### Scenario: Increase the draw count (AC-CAM-15)
- **WHEN** a super admin changes an unlocked campaign from 5 to 10 draws with a valid 10-draw schedule and matching amounts
- **THEN** draws 1 to 5 keep their prizes and take the new dates and prize counts, and draws 6 to 10 are added as Scheduled

#### Scenario: Decrease the draw count (AC-CAM-15)
- **WHEN** a super admin changes an unlocked campaign from 10 to 5 draws with a valid 5-draw schedule and matching amounts, and draws 6 to 10 have no prizes
- **THEN** draws 6 to 10 are removed and draws 1 to 5 take the new dates and prize counts

#### Scenario: Existing participants follow the new schedule (AC-CAM-15)
- **WHEN** an unlocked campaign with registered participants changes its draw count
- **THEN** each participant has exactly one Not Paid installment for every draw of the new schedule, and none for removed draws

#### Scenario: Removing a draw that has prizes (AC-CAM-15)
- **WHEN** a reduced draw count would remove a draw that has prizes assigned
- **THEN** the edit is rejected as a conflict that names the affected draw numbers, and nothing is saved

#### Scenario: Schedule missing or the wrong length (AC-CAM-15)
- **WHEN** a super admin changes the draw count without a schedule, or with a schedule whose length differs from the new draw count
- **THEN** the edit is rejected with a field-level error on the draws and nothing is saved

#### Scenario: Invalid schedule (AC-CAM-15)
- **WHEN** the submitted schedule has a past, duplicate, out-of-order or out-of-duration date, or a prize count below 1
- **THEN** the edit is rejected with field-level errors on the offending draws and nothing is saved

### Requirement: Edit campaign form
The campaign screen SHALL offer super admins an Edit campaign form, prefilled with the current values. While locked, structural fields SHALL be read-only with the lock reason shown. Changing the draw count SHALL propose an even schedule (AC-CAM-9). Saving SHALL apply valid edits; cancelling SHALL discard them.

#### Scenario: Open and cancel (AC-CAM-16)
- **WHEN** a super admin opens Edit campaign, changes fields and chooses Cancel
- **THEN** the form closes and the campaign shows its original values

#### Scenario: Locked fields shown read-only (AC-CAM-16)
- **WHEN** a super admin opens Edit campaign for a campaign that has payments
- **THEN** name and duration are editable, draw count and amounts are read-only, and the form says they are locked because payments exist

#### Scenario: New draw count proposes a schedule (AC-CAM-16)
- **WHEN** a super admin of an unlocked campaign changes the draw count in the form
- **THEN** the form shows a proposed schedule of that many draws, spread evenly from the current first draw and keeping entered prize counts, which the admin can adjust before saving

#### Scenario: Validation errors keep the entered values (AC-CAM-16)
- **WHEN** the server rejects an edit with field-level errors
- **THEN** the form stays open with the entered values and shows each error beside its field

#### Scenario: Agent sees no edit action (AC-CAM-16)
- **WHEN** an agent views campaign information
- **THEN** no Edit campaign action is shown
