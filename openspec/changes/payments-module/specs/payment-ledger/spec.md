# Spec Delta

## Purpose

Lets super admins see every payment of a campaign, and agents see the payments they collected, with filters, overview totals and exports, so collections can be checked and agents can hand their cash over to the office.

## ADDED Requirements

### Requirement: Payments module access
The admin app SHALL show a **Payments** menu item to super admins and to agents. Super admins SHALL see every payment of the chosen campaign. Agents SHALL see only payments they collected. Public visitors and signed-out users SHALL have no access. The module SHALL be read-only: nothing can be recorded, edited or voided from it.

#### Scenario: AC-PMT-1 both roles see the menu
- **WHEN** a super admin or an agent signs in
- **THEN** the sidebar shows a Payments item; an agent's sidebar shows Participants, Payments and My requests

#### Scenario: AC-PMT-1 no session
- **WHEN** a caller without a session requests the payments list, summary or export
- **THEN** the response is 401

#### Scenario: AC-PMT-1 read-only
- **WHEN** a super admin opens the Payments module
- **THEN** no record, edit or void action is offered

### Requirement: One row per payment
The list SHALL show one row per payment transaction of the chosen campaign. Each row shows the payment date (the India day the money was received), the participant's serial number and name, the amount in rupees, the draw numbers it covers, the method, the collector (the agent's name, or "Office" when a super admin recorded it directly) and its status. Rows are ordered by payment date, newest first, then by entry time.

#### Scenario: AC-PMT-2 advance payment is one row
- **WHEN** a super admin views a campaign where participant #1042 paid Rs 1,500 for draws 3 to 7 in one payment
- **THEN** the list has one row for it, showing Rs 1,500 and draws 3, 4, 5, 6, 7

#### Scenario: AC-PMT-2 collector shown
- **WHEN** one payment came from an approved request of agent Anita K and another was recorded directly by a super admin
- **THEN** the first row shows "Anita K" as the collector and the second shows "Office"

#### Scenario: AC-PMT-2 order
- **WHEN** payments have payment dates 20 Nov, 25 Nov and 22 Nov
- **THEN** they are listed 25 Nov, 22 Nov, 20 Nov

### Requirement: Pagination
The list SHALL be paginated, 25 rows per page by default with 50 or 100 available, and SHALL show the range and total, the current page and the page count. Previous and Next SHALL be disabled at the first and last page. Changing the campaign, a filter or the page size SHALL return to the first page.

#### Scenario: AC-PMT-3 page through payments
- **WHEN** 60 payments match and the page size is 25
- **THEN** the list shows "Showing 1–25 of 60", page 1 of 3, with Previous disabled

#### Scenario: AC-PMT-3 filter resets the page
- **WHEN** a super admin on page 3 changes the draw filter
- **THEN** the list returns to page 1

### Requirement: Filters
Users SHALL be able to filter by ID number (exact participant serial), name (case-insensitive partial match), draw (payments that cover that draw of the campaign), payment date range (from and to, India dates, inclusive) and, for super admins only, agent (a collecting agent, or "Office" for payments recorded directly). Filters combine with AND. Invalid filter values SHALL be rejected with `VALIDATION_ERROR`.

#### Scenario: AC-PMT-4 filter by ID number
- **WHEN** a super admin filters by ID number 1042
- **THEN** only payments of participant #1042 are listed

#### Scenario: AC-PMT-4 filter by name
- **WHEN** a super admin filters by name "asha"
- **THEN** payments of "Asha Ramanathan" and "Pasha K" are listed and others are not

#### Scenario: AC-PMT-4 filter by draw
- **WHEN** a super admin filters by draw 5
- **THEN** the Rs 1,500 payment covering draws 3 to 7 is listed, and a payment covering only draw 2 is not

#### Scenario: AC-PMT-4 filter by agent and Office
- **WHEN** a super admin filters by agent Anita K, then by "Office"
- **THEN** the first shows only payments from Anita's approved requests, and the second only payments a super admin recorded directly

#### Scenario: AC-PMT-4 filter by date range
- **WHEN** a super admin filters from 18 Nov to 25 Nov
- **THEN** payments whose payment date is 18 Nov through 25 Nov (India dates) are listed, including both ends

#### Scenario: AC-PMT-4 invalid date range
- **WHEN** the "from" date is after the "to" date
- **THEN** the request is rejected with `VALIDATION_ERROR` and the list is unchanged

### Requirement: Agents see only their own collections
For an agent, the server SHALL restrict the list, summary and export to payments whose collecting agent is that agent, whatever filters they send, including an agent filter. A participant later reassigned to another agent SHALL NOT move the payment: it stays with the agent who collected it. Agents SHALL NOT see payments a super admin recorded directly.

#### Scenario: AC-PMT-5 agent sees own collections only
- **WHEN** agent Anita K opens Payments in a campaign where she collected 3 payments, Ravi M collected 2 and the office recorded 4
- **THEN** her list shows her 3 payments only

#### Scenario: AC-PMT-5 agent filter ignored
- **WHEN** an agent calls the list, summary or export API with another agent's id as the agent filter
- **THEN** the response still contains only the signed-in agent's payments

#### Scenario: AC-PMT-5 reassigned participant
- **WHEN** Anita collected a payment from a participant who was later reassigned to Ravi
- **THEN** the payment still appears in Anita's list and not in Ravi's

### Requirement: Pending payment requests in the agent's list
An agent's list SHALL also show their own pending payment requests for the campaign as "Awaiting approval" rows (payment date, participant, amount, draws, method). They match the same filters. They SHALL NOT count towards the collected total, the payment count or the method totals. Super admins SHALL NOT see these rows in the list; they act on them in Approvals.

#### Scenario: AC-PMT-6 pending request shown to its agent
- **WHEN** Anita has a pending request for Rs 600 covering draws 4 and 5
- **THEN** her list shows a row marked "Awaiting approval" for Rs 600, and her "Collected" total does not include it

#### Scenario: AC-PMT-6 approved request becomes a payment
- **WHEN** a super admin approves that request
- **THEN** Anita's list shows it as a recorded payment collected by her, and the awaiting-approval row is gone

#### Scenario: AC-PMT-6 super admin list
- **WHEN** a super admin views the list while requests are pending
- **THEN** no awaiting-approval rows are listed, and the awaiting-approval tile shows their count and amount

### Requirement: Voided payments
Voided payments SHALL stay in the list, marked "Voided" with the amount struck through, and SHALL be left out of every total.

#### Scenario: AC-PMT-7 voided payment shown but not counted
- **WHEN** a Rs 300 payment has been voided
- **THEN** it is listed with the status "Voided", and the collected total and payment count exclude it

### Requirement: Overview tiles follow the filters
Above the list, the module SHALL show tiles computed by the server for everything that matches the current filters, not only the visible page: amount collected and number of payments (recorded payments only), payment requests awaiting approval (count and amount), and amount by method (cash, UPI, bank transfer, other). For agents, every tile covers only their own collections and requests. Amounts are stored in paise and shown as rupees with Indian digit grouping.

#### Scenario: AC-PMT-8 handover amount
- **WHEN** agent Anita filters from 18 Nov to 25 Nov and collected Rs 9,900 in cash and Rs 2,400 by UPI in that period
- **THEN** the tiles show Collected Rs 12,300, Cash Rs 9,900 and UPI Rs 2,400

#### Scenario: AC-PMT-8 tiles follow filters across pages
- **WHEN** 60 payments match a draw filter and the page shows 25
- **THEN** the collected tile totals all 60 matching payments

#### Scenario: AC-PMT-8 awaiting approval for super admins
- **WHEN** a super admin views a campaign with 6 pending payment requests totalling Rs 3,300 that match the filters
- **THEN** the awaiting-approval tile shows 6 requests and Rs 3,300

### Requirement: Export
Super admins and agents SHALL be able to export, as Excel (`.xlsx`) or PDF, every payment that matches the current filters (not only the visible page), within the same visibility rules as the list. Rows follow the list order and show the list's columns.

#### Scenario: AC-PMT-9 export matches the filters
- **WHEN** a super admin filters by agent Anita K and draw 3 and exports to Excel
- **THEN** the file contains every matching payment across all pages, in list order

#### Scenario: AC-PMT-9 agent export
- **WHEN** an agent exports to PDF
- **THEN** the file contains only their own payments and their awaiting-approval rows (marked as such), and the totals exclude awaiting and voided rows

### Requirement: Export details and limits
Each export SHALL identify the campaign, the filters applied (or "All payments"), the number of records, the totals (collected and by method) and when it was generated (Asia/Kolkata). Exports above the existing row limit SHALL be refused with `EXPORT_TOO_LARGE`. Export actions SHALL be disabled while loading, while an export runs, or when nothing matches.

#### Scenario: AC-PMT-10 export details
- **WHEN** a super admin exports with a draw filter applied
- **THEN** the Excel file has an export-details sheet, and the PDF a header, naming the campaign, the draw filter, the record count, the totals and the generation time

#### Scenario: AC-PMT-10 too many rows
- **WHEN** more payments match than the export row limit
- **THEN** the export is refused with `EXPORT_TOO_LARGE`, a message asks the user to narrow the filters, and the list is unchanged

#### Scenario: AC-PMT-10 nothing to export
- **WHEN** no payments match the filters
- **THEN** both export actions are disabled
