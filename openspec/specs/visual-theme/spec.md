# visual-theme Specification

## Purpose

Defines the fixed colour palette that the admin app and the public website share, based on the organizer's logo: which colour plays which role, how errors stay recognisable, and the contrast every combination must meet.

## Requirements

### Requirement: Shared palette from the organizer logo
The admin app and the public website SHALL use one fixed palette, based on the organizer logo: leaf green (about #04692F), saffron gold (about #FDB913), and crimson (about #B81E41), plus neutral greys and white. Admins SHALL NOT be able to change it. Every role (super admin, agent, public visitor) sees the same colours.

#### Scenario: AC-THM-1 both apps use the palette
- **WHEN** a super admin opens the admin app and a visitor opens the public site
- **THEN** both show leaf green as the primary colour, saffron gold for highlights and crimson as the accent, with no screen keeping the old emerald and gold

#### Scenario: AC-THM-1 palette is not configurable
- **WHEN** a super admin opens the Public website settings
- **THEN** there is no control for changing colours

### Requirement: Colour roles
Leaf green SHALL be the primary colour: navigation, primary buttons, links, the selected state. Saffron gold SHALL mark highlights: the draw countdown, headline figures, featured items. Crimson SHALL be used only as an accent: the organizer name in the brand block, winner badges, and live-draw cues ("Draw now", "Happening now"). It SHALL NOT be used for page backgrounds, body text, navigation or primary buttons.

#### Scenario: AC-THM-2 primary actions are green
- **WHEN** a super admin views any screen with a primary button (e.g. Save on Public website, Record payment)
- **THEN** the button uses leaf green, not crimson or gold

#### Scenario: AC-THM-2 crimson appears only on accents
- **WHEN** the admin app and the public site are reviewed screen by screen
- **THEN** crimson appears only on the organizer name, winner badges and live-draw cues

#### Scenario: AC-THM-2 countdown and figures in gold
- **WHEN** a visitor views the public site hero and figures strip
- **THEN** the countdown and headline figures are highlighted with saffron gold

### Requirement: Error and danger states stay distinct from the accent
Errors, warnings and destructive actions SHALL use a red-orange danger colour that is clearly different from the crimson accent. This covers validation errors, failed requests, voided payments, removals and sign-out errors. Each SHALL also be identified by text or an icon, not by colour alone.

#### Scenario: AC-THM-3 validation error vs winner badge
- **WHEN** a form shows a validation error on a screen that also shows a winner badge
- **THEN** the error uses the danger colour, the badge uses crimson, and the error has a text message

#### Scenario: AC-THM-3 voided payment
- **WHEN** a super admin views a voided payment
- **THEN** it is marked with the danger colour and the word "Voided"

### Requirement: Readable contrast
Every text and background pair in both apps SHALL meet WCAG 2.1 AA contrast: 4.5:1 for normal text, and 3:1 for large text, icons and focus outlines. Saffron gold SHALL NOT be used for normal-size text on white; gold highlights SHALL carry dark text, or use a darker gold for text.

#### Scenario: AC-THM-4 contrast holds
- **WHEN** the palette's text and background pairs are checked with a contrast tool
- **THEN** every pair meets the AA ratio for its text size

#### Scenario: AC-THM-4 gold with dark text
- **WHEN** a badge or chip uses a saffron gold background
- **THEN** its text is dark ink, not white

#### Scenario: AC-THM-4 focus visible
- **WHEN** a keyboard user tabs through either app
- **THEN** every focused control shows a visible outline with at least 3:1 contrast against its background
