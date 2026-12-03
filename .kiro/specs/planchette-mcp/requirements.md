# Requirements: Planchette for agents and terminals (MCP server + CLI)

## Introduction

The browser app helps one person with one file. Archivists have whole folders, and coding agents
(including Kiro itself) need to read legacy files while they work. This feature exposes the same
engine through a command-line tool and a Model Context Protocol (MCP) server. Kiro can then
identify, resurrect, X-ray and possess dead files on its own, for example while the
format-archaeologist agent adds a new spirit.

## Requirements

### Requirement 1: Command-line séance

**User Story:** As an archivist with a folder of disk dumps, I want to identify and convert everything in one command.

#### Acceptance Criteria

1. WHEN `planchette identify <paths…>` runs THE SYSTEM SHALL print, per file, the best spirit, its confidence, the size and the SHA-256.
2. WHEN `planchette resurrect <paths…> --out <dir>` runs THE SYSTEM SHALL write modern exports for each file (PNG, CSV, JSON, TXT, HTML, Markdown, buried entries), plus `manifest.json` describing every input and output with checksums.
3. WHEN a path is a directory THE SYSTEM SHALL walk it recursively.
4. WHEN `planchette possess <file> --to <targets> --out <dir>` runs THE SYSTEM SHALL possess PNG images, text and CSV files into the requested dead formats and verify each by decoding it.
5. IF a file cannot be read or decoded THEN THE SYSTEM SHALL report it in the manifest and continue with the rest.

### Requirement 2: MCP server

**User Story:** As a developer using Kiro, I want my agent to understand legacy files directly.

#### Acceptance Criteria

1. THE SYSTEM SHALL run as a stdio MCP server started with `npx tsx tools/mcp-server.ts`.
2. THE SYSTEM SHALL offer the tools `list_spirits`, `identify_file`, `xray_file`, `resurrect_file` and `possess_file`.
3. WHEN `resurrect_file` is called THE SYSTEM SHALL return the metadata, warnings and written export paths, and for text results the first 4,000 characters inline so the agent can read the document.
4. THE read-only tools SHALL be annotated as read-only so clients can auto-approve them.
5. THE SYSTEM SHALL never make network requests.

### Requirement 3: Node image codec

#### Acceptance Criteria

1. THE SYSTEM SHALL encode RGBA images to PNG with zlib, without third-party packages.
2. THE SYSTEM SHALL decode 8-bit non-interlaced PNGs (greyscale, RGB, palette, grey+alpha, RGBA) with all five filter types for possession.
