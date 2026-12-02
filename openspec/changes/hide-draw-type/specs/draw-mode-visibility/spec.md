# Spec Delta

## Purpose

Decides where a draw's type (Automatic or Manual) is shown. It appears only on the screens used to run and review a draw, never in lists, exports or the public website.

## ADDED Requirements

### Requirement: Draw type hidden from admin lists
The admin app SHALL NOT show the draw type (Automatic/Manual) in lists. On the Draws list, a completed draw's status SHALL read "Completed". On the Winners list, no Automatic/Manual tag SHALL appear for a winner's draw. This applies to super admins and agents alike. Other labels, such as the bumper tag and draw status, are unchanged.

#### Scenario: AC-DMV-1 completed draw in the Draws list
- **WHEN** a super admin opens the Draws list and draw 1 was completed in Manual mode
- **THEN** its status reads "Completed", with no "Manual" or "Automatic"

#### Scenario: AC-DMV-1 Winners list
- **WHEN** a super admin opens the Winners list for a campaign with automatic and manual draws
- **THEN** no row shows "Automatic" or "Manual"

#### Scenario: AC-DMV-1 bumper tag kept
- **WHEN** a super admin opens the Draws list
- **THEN** the final draw still shows its BUMPER tag

### Requirement: Draw type hidden from winner exports
The winners export (Excel and PDF), available to super admins, SHALL NOT contain a draw-type column or any Automatic/Manual value. Every other column of AC-WIN-8 remains, in the same order.

#### Scenario: AC-DMV-2 Excel export
- **WHEN** a super admin exports the winners list to Excel
- **THEN** the Winners sheet has no "Mode" column, and no cell contains "Automatic" or "Manual"

#### Scenario: AC-DMV-2 PDF export
- **WHEN** a super admin exports the winners list to PDF
- **THEN** the table has no MODE column

### Requirement: Draw type hidden from the public website
The public website SHALL NOT show the draw type on past results, and the public site API SHALL NOT include it in any field, for any visitor.

#### Scenario: AC-DMV-3 past results
- **WHEN** a visitor views past draw results on the public website
- **THEN** each result shows its date and winners, and no "Automatic draw" or "Manual draw" label

#### Scenario: AC-DMV-3 public API
- **WHEN** the public site summary is requested
- **THEN** past results have no `mode` field, and the raw response contains neither `AUTOMATIC` nor `MANUAL`

### Requirement: Draw type kept where draws are run and reviewed
Super admins SHALL still choose Automatic or Manual when starting a draw. The draw room and the draw result dialog SHALL still show the draw type, including the manual record details (when held, who conducted it, method, venue, witnesses, notes, evidence reference) for manual draws. The stored draw type SHALL be unchanged.

#### Scenario: AC-DMV-4 start a draw
- **WHEN** a super admin starts a due draw
- **THEN** the Start draw dialog asks for Automatic or Manual, as before (AC-MDR-1)

#### Scenario: AC-DMV-4 result dialog
- **WHEN** a super admin opens the result of a completed manual draw from the Draws list
- **THEN** the result shows that it was a manual draw, with its manual record details
