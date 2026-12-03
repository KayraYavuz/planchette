# Requirements: Possession (the séance runs both ways)

## Introduction

Raising the dead turns old files into modern ones. **Possession** does the opposite: it takes a living
file (a photo, a text, a CSV) and makes it speak a dead format, constraints included, so it can be
loaded on real vintage hardware or in an emulator. Every possessed file is checked by decoding it back
with Planchette's own decoders, and that decoded file is what the preview shows.

Audience: retro-computing hobbyists and demosceners who make art for old machines, teachers showing
how hardware limits shaped art, and anyone curious how their photo would have looked in 1982.

## Requirements

### Requirement 1: Recognise living files

**User Story:** As a visitor who drops a modern file, I want Planchette to tell me it is not dead and
offer something useful instead of an error.

#### Acceptance Criteria

1. WHEN no dead format answers and the bytes are PNG, JPEG, GIF, WebP, BMP or AVIF THE SYSTEM SHALL classify the file as a living image.
2. WHEN no dead format answers and the bytes are valid UTF-8 text THE SYSTEM SHALL classify it as living text, or as a living table when at least two lines share the same comma or tab separated column count.
3. WHEN a living file is detected THE SYSTEM SHALL spell ALIVE with the planchette, land on NO, and offer possession targets.

### Requirement 2: Possess images into dead machines

**User Story:** As a retro artist, I want my image converted under each machine's real constraints.

#### Acceptance Criteria

1. THE SYSTEM SHALL produce a ZX Spectrum SCREEN$ (256 × 192) in which every 8 × 8 cell uses at most two colours of one brightness.
2. THE SYSTEM SHALL produce a Koala Painter file (160 × 200 multicolour) in which every 4 × 8 cell uses the background plus at most three colours.
3. THE SYSTEM SHALL produce an Amiga HAM6 IFF ILBM using a 16-colour base palette chosen from the image.
4. THE SYSTEM SHALL produce a 576 × 720 MacPaint document using Atkinson dithering.
5. THE SYSTEM SHALL produce a 256-colour VGA PCX with a palette chosen by median cut and Floyd–Steinberg dithering.
6. THE SYSTEM SHALL produce 80-column ANSI art using half-block characters, 16 colours and a SAUCE record.
7. WHEN an image has already been resurrected from a dead format THE SYSTEM SHALL offer to possess it into the other machines ("transmigration").

### Requirement 3: Possess text and tables

#### Acceptance Criteria

1. WHEN living text is possessed THE SYSTEM SHALL produce a WordStar document, a Microsoft Write document and a deck of EBCDIC punched cards, keeping `**bold**` and `*italic*` markers as formatting where the format supports it.
2. WHEN a living table is possessed THE SYSTEM SHALL produce a dBase III table with column types inferred (numeric, date, logical, character) and names shortened to 10 characters without collisions.
3. THE SYSTEM SHALL offer to bury any file in uuencode for a trip through 1990s Usenet.

### Requirement 4: Prove the possession

#### Acceptance Criteria

1. Every possessed file SHALL be decoded by the matching Planchette decoder before it is shown; the preview SHALL be that decoded result.
2. THE SYSTEM SHALL let the user download the possessed file and open it in a normal séance.
3. Possession SHALL run entirely in the browser.
