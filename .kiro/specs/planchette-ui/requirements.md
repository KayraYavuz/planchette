# Requirements: The séance interface

## Introduction

A haunted, but genuinely usable, single-page interface. The spirit board is the drop zone and its
planchette is the progress indicator; results appear with a death certificate and an X-ray.

## Requirements

### Requirement 1: Summoning

**User Story:** As a visitor, I want an obvious way to open a file or try a sample.

#### Acceptance Criteria

1. THE SYSTEM SHALL accept a file dropped anywhere on the page and highlight the board while dragging.
2. THE SYSTEM SHALL offer a keyboard-accessible "Choose a file" button.
3. THE SYSTEM SHALL list every supported format as a spirit card whose portrait is its own sample file decoded live, each with a "Summon a sample" button.

### Requirement 2: The ritual

**User Story:** As a visitor, I want a memorable moment that also tells me what was found.

#### Acceptance Criteria

1. WHEN a file has been identified THE SYSTEM SHALL move the planchette across the board to spell the format's name and then land on YES.
2. WHEN no spirit answers THE SYSTEM SHALL move the planchette to NO.
3. THE SYSTEM SHALL let the user skip the ritual.
4. WHILE `prefers-reduced-motion: reduce` is set THE SYSTEM SHALL skip the spelling animation.
5. THE SYSTEM SHALL announce the spelled word to screen readers.

### Requirement 3: The resurrection

**User Story:** As a user, I want to see my content and save it in a modern format.

#### Acceptance Criteria

1. THE SYSTEM SHALL render images on a pixel-exact canvas with Fit, 1×, 2× and 4× zoom.
2. THE SYSTEM SHALL render documents in a costume matching their era (paper, amber phosphor, green-bar printout, terminal).
3. THE SYSTEM SHALL render tables as a ledger and let the user hide deleted ghost records.
4. THE SYSTEM SHALL render Cardfile cards as index cards and ANSI art on a VGA-coloured canvas.
5. WHEN the result is a container THE SYSTEM SHALL list buried files and allow a nested séance, with breadcrumbs back.
6. THE SYSTEM SHALL show a death certificate (format history + file facts + exports + alternative spirits).
7. THE SYSTEM SHALL show an X-ray: vitals, region legend and a colour-coded, paged hex dump.

### Requirement 4: Trust

#### Acceptance Criteria

1. THE SYSTEM SHALL never send file contents over the network.
2. THE SYSTEM SHALL work offline after the first visit (service worker).
3. THE SYSTEM SHALL never inject decoded content as HTML.
