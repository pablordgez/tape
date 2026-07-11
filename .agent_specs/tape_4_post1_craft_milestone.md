# Tape post-1.0 craft milestone

Date: 2026-07-11

## Outcome

The previously deferred physical craft customization is implemented for both scanned albums and mixtapes. The existing color, typography, wear, photo-layout, text, brush, eraser, and undo/redo controls remain available.

New editable, persisted layers include:

- broad marker and fine-pen strokes across the complete wraparound back/spine/front template and Side A/B labels;
- movable plain, lined, grid, and kraft paper scraps with rotation, scale, opacity, shadow, and layer ordering;
- local-image stickers with movable transforms, opacity, border thickness, and die-cut, round, or square shapes;
- direct move-tool manipulation on the canvas plus numeric slider refinement;
- version-two artwork documents that retain compatibility with version-one mixtape art;
- rendering on the folded preview, album 3D case, cassette Side A label, and physical collection spine.

Album craft data is stored in Tape's SQLite appearance document. Mixtape craft data remains in its SQLite mixtape document. Imported sticker bytes are private app data and source audio, timestamps, embedded artwork, and tags are never changed.

## Release-blocker preparation

- Added a fail-closed release credential/update-channel preflight that never prints secret values.
- Added a manually dispatched, environment-protected workflow for Windows x64, macOS Apple Silicon, macOS Intel, and Linux x64 signed candidates.
- Candidate jobs perform strict manifest/signature/notarization verification and archive artifacts without publishing.
- Added a separate reviewer-protected promotion gate with no automatic endpoint upload.
- Added native macOS, physical Linux, VoiceOver, Orca, removable-audio, update, and rollback handoff instructions in `docs/NATIVE_RELEASE_EVIDENCE.md`.
- No GitHub repository, release, tag, upload, or other external mutation was created.

## Validation

- TypeScript typecheck and production Electron/Vite build: passed.
- Vitest: 44 tests across 12 files passed.
- Rust: 8 tests passed.
- Windows album craft field test: paper + marker + image sticker creation, sticker movement, save, restart, library-spine rendering, and source byte/size/mtime immutability passed.
- Existing Windows mixtape field test: capacity, drag/drop, artwork, Side A label, recording, high-speed dub, SQLite persistence, undo/redo, and restart passed.
- Exact packaged Windows x64 craft field test: passed against `release/win-unpacked/Tape.exe`; the immutable four-artifact manifest verified.
- Current installer: 124,179,283 bytes, SHA-256 `15CD009104EECF43C0FCA04322C1F0E1B86D5B0F9EF25F558566853717BCB3F6`.
- Current Windows manifest SHA-256: `8D41D14458534960DD6B0DB70B809C79B1596D7B7BC64A45251B5820E531FAF9`.
- The current local installer is intentionally unsigned; the protected workflow now fails closed until real signing credentials are supplied.
- Release preflight: valid Linux HTTPS configuration passed; absent Windows signing inputs failed closed as intended.
- No additional 120-minute soak was run.

Evidence screenshots are stored in `.agent_specs/tape_7_test_screenshots/`. Existing mixtape regression evidence remains in `.agent_specs/tape_3_test_screenshots/`.

## External gates still requiring real infrastructure or hardware

- Actual signing identities, Apple credentials, notarization, and endpoint staging secrets.
- Native Apple Silicon and Intel hardware runs with VoiceOver and real CoreAudio devices.
- Physical Linux PipeWire/Orca/removable-device runs.
- Signed previous-version update, staged promotion, and rollback exercise.

These gates are prepared but cannot be honestly marked passed on the current Windows host.
