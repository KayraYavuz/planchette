# Requirements: Planchette engine

## Introduction

The engine is the format-agnostic heart of Planchette. It receives raw bytes (and optional hints), asks
every format handler ("spirit") how confident it is, decodes with the most confident one, falls back
to the next on failure, and returns a structured resurrection that the UI can render and export.
Everything runs in the browser; no byte ever leaves the device.

## Requirements

### Requirement 1: Identify a file by its content

**User Story:** As someone who found an old file, I want Planchette to work out what it is from its bytes,
so that I do not need to know the format or trust a missing or wrong file extension.

#### Acceptance Criteria

1. WHEN a file is opened THE SYSTEM SHALL ask every registered handler for a confidence between 0 and 1.
2. WHEN a handler's sniffer throws or returns a non-finite value THE SYSTEM SHALL treat its confidence as 0.
3. THE SYSTEM SHALL rank candidates from most to least confident.
4. WHEN a file name is available THE SYSTEM SHALL use its extension only as a tie-breaker, never as the sole evidence for a format with a magic number.
5. WHEN a file was unwrapped from a Mac container (BinHex, MacBinary) THE SYSTEM SHALL pass the classic Mac type code to the sniffers.

### Requirement 2: Decode with graceful fallback

**User Story:** As a user, I want the best interpretation of my file without errors I cannot act on.

#### Acceptance Criteria

1. WHEN candidates with confidence ≥ 0.3 exist THE SYSTEM SHALL try to decode with each, in ranked order, until one succeeds.
2. WHEN a decoder fails THE SYSTEM SHALL record the failure message and continue with the next candidate.
3. WHEN no candidate succeeds THE SYSTEM SHALL return a failure outcome with a human-readable reason, the candidate list and byte statistics.
4. WHEN the user explicitly picks a handler THE SYSTEM SHALL decode with that handler regardless of its confidence.
5. IF the file is empty THEN THE SYSTEM SHALL return a failure outcome explaining that there is nothing to decode.

### Requirement 3: Never crash on a corpse

**User Story:** As a user opening damaged files from decaying media, I want Planchette to stay responsive.

#### Acceptance Criteria

1. THE SYSTEM SHALL only let decoders throw `CorruptFileError`, whose message is shown to the user.
2. THE SYSTEM SHALL bounds-check every binary read through a shared `ByteReader`.
3. IF a file claims an image larger than 16,777,216 pixels THEN THE SYSTEM SHALL refuse it with a `CorruptFileError` before allocating memory.
4. WHEN given arbitrary bytes THE SYSTEM SHALL return an outcome and never throw.

### Requirement 4: Explain the resurrection

**User Story:** As a curious user or archivist, I want to know what the file was and why it could be read.

#### Acceptance Criteria

1. WHEN a decode succeeds THE SYSTEM SHALL return user-facing metadata pairs (dimensions, colours, records, encoding…).
2. WHEN a decode succeeds THE SYSTEM SHALL return labelled byte regions (header, palette, body, index, metadata, text, trailer).
3. THE SYSTEM SHALL compute byte statistics: size, Shannon entropy, printable ratio and a 16-bin histogram.
4. Each handler SHALL carry history for its death certificate: birth year, death year, origin, cause of death and an epitaph.

### Requirement 5: Export to living formats

**User Story:** As a user, I want to take the resurrected content into today's tools.

#### Acceptance Criteria

1. WHEN the result is a table THE SYSTEM SHALL export RFC 4180 CSV and JSON, including deleted records flagged as `_deleted`.
2. WHEN the result is a formatted document THE SYSTEM SHALL export plain text, standalone HTML and Markdown that preserve bold, italic, underline and strike-through.
3. WHEN the result is ANSI art THE SYSTEM SHALL export UTF-8 text and colour HTML.
4. THE SYSTEM SHALL escape all decoded text in HTML exports.
