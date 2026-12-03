# Requirements: Lotus 1-2-3 resurrection (next spirit)

## Introduction

Add the Lotus 1-2-3 WK1 worksheet format (Release 2, 1985) as the sixteenth spirit. Spreadsheets
from the 1980s still surface in company archives and research data sets, and no browser opens them.
This spec is intentionally left unimplemented so the next feature is built spec-first in Kiro.

## Requirements

### Requirement 1: Identify WK1 worksheets

**User Story:** As an accountant with an old 5¼-inch backup, I want Planchette to recognise my worksheets.

#### Acceptance Criteria

1. WHEN a file starts with a BOF record (opcode 0x0000, length 2, version 0x0404–0x0406) THE SYSTEM SHALL report confidence ≥ 0.95.
2. IF a record length runs past the end of the file THEN THE SYSTEM SHALL throw `CorruptFileError` with the record offset.

### Requirement 2: Recover cell values

**User Story:** As a user, I want the numbers and labels back as a table.

#### Acceptance Criteria

1. WHEN INTEGER (0x0D), NUMBER (0x0E), LABEL (0x0F) and FORMULA (0x10) records are present THE SYSTEM SHALL place their values in a sparse grid by column and row.
2. WHEN a FORMULA record is decoded THE SYSTEM SHALL show its cached numeric result.
3. WHEN a LABEL starts with a prefix character (', ", ^, \) THE SYSTEM SHALL strip it and record the alignment.
4. THE SYSTEM SHALL return a `table` resurrection with column names A, B, C… and export CSV.

### Requirement 3: Explain the bytes

#### Acceptance Criteria

1. THE SYSTEM SHALL return one region per record type group (BOF, dimensions, cells, EOF).
2. THE SYSTEM SHALL add a spirit card (born 1983, died 2013, epitaph) and an original sample worksheet.
