# Requirements: Mass séance (many files at once)

## Introduction

People rarely find one old file. They find a box of floppies. The mass séance accepts many files or
whole folders at once, triages them, and lets the user take everything home in one ZIP.

## Requirements

### Requirement 1: Triage

**User Story:** As someone rescuing a folder of old files, I want to see at a glance what each one is.

#### Acceptance Criteria

1. WHEN more than one file, or a folder, is dropped or chosen THE SYSTEM SHALL hold a séance for every file without the per-file spelling ritual, and spell the number of files on the board instead.
2. THE SYSTEM SHALL list every file with its verdict (spirit name, ALIVE, or silent), confidence, size and SHA-256.
3. WHEN the user picks a row THE SYSTEM SHALL open that file in a normal séance.
4. WHILE files are being processed THE SYSTEM SHALL show progress and keep the page responsive.

### Requirement 2: Take everything home

#### Acceptance Criteria

1. THE SYSTEM SHALL offer one ZIP holding the modern exports of every resurrected file, the extracted contents of containers, and a `manifest.json` and `manifest.csv` with checksums.
2. THE ZIP SHALL be built in the browser with no upload.
