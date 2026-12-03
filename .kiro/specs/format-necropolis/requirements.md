# Requirements: The format necropolis

## Introduction

Fifteen dead or forgotten formats, each implemented as a `FormatHandler` with a matching encoder.
Families: images (MacPaint, PCX, IFF ILBM/PBM incl. HAM & EHB, ZX Spectrum SCREEN$, Koala Painter,
Netpbm, XBM), documents (Microsoft Write, WordStar, Windows Cardfile), data (dBase/FoxPro DBF),
art (ANSI + SAUCE), containers (uuencode/base64, BinHex 4.0) and text in lost encodings
(EBCDIC punched cards, Mac Roman, CP437).

## Requirements

### Requirement 1: Pictures from dead paint programs

**User Story:** As someone with old artwork on floppies, I want to see and save my pictures as PNG.

#### Acceptance Criteria

1. WHEN a MacPaint file (with or without a MacBinary wrapper) is opened THE SYSTEM SHALL decode all 720 PackBits scanlines into a 576 × 720 bitmap.
2. WHEN a PCX file is opened THE SYSTEM SHALL support 1-bit, 2-bit CGA, 4-plane EGA, 8-bit VGA (palette from the 0x0C trailer) and 24/32-bit planar images.
3. WHEN an IFF ILBM file is opened THE SYSTEM SHALL decode 1–8, 24 and 32 bitplanes, ByteRun1 compression, mask planes, Extra Half-Brite and HAM6/HAM8.
4. WHEN a Deluxe Paint PBM (chunky IFF) file is opened THE SYSTEM SHALL decode its chunky rows.
5. WHEN a 6,912-byte ZX Spectrum screen (optionally with a +3DOS header) is opened THE SYSTEM SHALL map the interleaved bitmap thirds and attributes, including BRIGHT, and animate FLASH cells.
6. WHEN a Koala Painter file is opened THE SYSTEM SHALL decode the 160 × 200 multicolour bitmap with the C64 palette and display it at 320 × 200.
7. WHEN a Netpbm file is opened THE SYSTEM SHALL support P1–P6, comments and 16-bit samples.
8. WHEN an XBM file is opened THE SYSTEM SHALL parse X10 (short) and X11 (char) C arrays, least-significant bit first.

### Requirement 2: Documents from dead word processors

**User Story:** As someone with old letters and manuscripts, I want the text back with its formatting.

#### Acceptance Criteria

1. WHEN a Microsoft Write file is opened THE SYSTEM SHALL extract Windows-1252 text and apply bold, italic and underline from the character-property pages.
2. IF a Write paragraph is a picture THEN THE SYSTEM SHALL replace it with a "[picture]" placeholder instead of binary garbage.
3. WHEN a WordStar 3/4 file is opened THE SYSTEM SHALL strip high-bit word endings, join soft returns, honour ^B ^S ^Y ^X ^D print toggles and remove dot-command lines while reporting them.
4. WHEN a WordStar 5+ file is opened THE SYSTEM SHALL skip its 128-byte header and embedded command blocks.
5. WHEN a Windows Cardfile (MGC or RRG) is opened THE SYSTEM SHALL list every card's title, text and monochrome picture.

### Requirement 3: Databases and their ghosts

**User Story:** As a small-business owner or researcher with a 1980s database, I want a spreadsheet-ready table.

#### Acceptance Criteria

1. WHEN a dBase/FoxPro table is opened THE SYSTEM SHALL decode C, N, F, L, D, I, B, Y, M and G fields.
2. THE SYSTEM SHALL keep deleted records and mark them as ghosts.
3. THE SYSTEM SHALL decode text with CP437 or Windows-1252 according to the language-driver byte.
4. IF the header promises more records than the file holds THEN THE SYSTEM SHALL decode the records present and warn.

### Requirement 4: BBS art, Usenet and Mac archives

**User Story:** As a retro-computing fan, I want the art and attachments of the dial-up era back.

#### Acceptance Criteria

1. WHEN an ANSI file is opened THE SYSTEM SHALL emulate ANSI.SYS cursor movement and SGR colours on a CP437 grid, honouring SAUCE width and iCE colours.
2. WHEN a text file contains `begin <mode> <name>` or `begin-base64` blocks THE SYSTEM SHALL extract every buried file.
3. WHEN a BinHex 4.0 file is opened THE SYSTEM SHALL decode the 6-bit text, undo 0x90 run-length encoding, verify all three CRCs and return both forks with their Mac type code.

### Requirement 5: Text in lost encodings

**User Story:** As an archivist with mainframe tapes or classic Mac text, I want readable Unicode.

#### Acceptance Criteria

1. WHEN EBCDIC text is detected THE SYSTEM SHALL decode it with CP037.
2. WHEN EBCDIC data has no line terminators and is a multiple of 80 bytes THE SYSTEM SHALL split it into punched-card records.
3. WHEN text uses CR-only line endings THE SYSTEM SHALL decode it as Mac OS Roman.
