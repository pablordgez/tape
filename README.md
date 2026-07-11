# Tape

Tape is a tactile, local-first desktop music player that turns a folder-based digital library into a shelf of cassette cases. Albums are allocated across real cassette capacities without splitting songs, then handled through a physical case-and-deck ritual before playback.

> Development status: active pre-1.0. The Windows package is field-tested; macOS and Linux build jobs are configured but still need results from native CI runners and real audio hardware before the public 1.0 gate.

## What works today

- Recursive, watched music folders with SQLite/WAL persistence, stable file identity, incremental metadata reuse, cancel-safe progress, forced-shutdown recovery, missing-track repair, and no placeholder albums.
- Edition-aware album grouping with a persistent ambiguity review queue and folder-proximity fallback for partially tagged mixed-format releases.
- Native streaming for MP3, AAC/M4A, Ogg Vorbis, Opus, FLAC, ALAC, WAV, and AIFF, including 24-bit/96 kHz PCM. A bundled libopus adapter covers Ogg Opus without changing source files.
- C46, C60, C74, C90, C100, C110, and C120 allocation at track boundaries, including multi-cassette albums.
- Rotatable 3D cases with persistent free orbit plus front/back/spine shortcuts, constrained hinge motion, removable cassettes, a physical deck door, lightweight cassette physics, tactile keys, and optional mechanical Foley.
- Hi-fi and portable deck models, manual/auto-reverse behavior, volume, balance, counter reset, seeking, track navigation, output-device selection, and recoverable device changes.
- Optional native Type I/II/IV-inspired cassette DSP. Clean playback is the default; source files are never rewritten.
- Persistent case/cassette colors, typography, cropped/fit/behind-text/full-bleed/bordered image layouts, wear, custom copied artwork, and deck finish/trim/illumination/decal/wear cosmetics with curated and user-saved presets.
- SQLite-backed mixtapes with exact A/B-side capacity checks, positional drag/drop, atomic multi-select auto-flow, durable undo/redo, stable missing-source repair, editable J-card and Side A/B label layers, complete-song Record + Play semantics, and high-speed dubbing.
- Live oscilloscope, analog VU meters, spectrum, waterfall, vectorscope, and an original classic shader visualizer with palette, intensity, static-background, frame-rate, photosensitivity, Canvas fallback, and detached-window controls.
- A persistent footer mini-player, first-run guidance, reduced motion, keyboard-only operation, screen-reader announcements, WCAG AA automated checks at 200% minimum-window zoom, English/Spanish priority-flow catalogs with English fallback, remappable transport shortcuts, and a 50,000-album virtualized shelf stress test.
- Opt-in, review-first MusicBrainz and Cover Art Archive enrichment. No provider request occurs before opt-in.
- Local, user-triggered diagnostic export with personal paths and music metadata omitted.

The post-1.0 craft bench is now implemented for albums and mixtapes: marker/fine-pen drawing, movable plain/lined/grid/kraft paper scraps, and movable image stickers with die-cut, round, or square borders. Editable layers render on cases, cassette labels, 3D inspection, and library spines without touching source audio or embedded art.

## Using Tape

1. Start Tape and choose one or more music folders. Scanning is recursive and continues without changing the files.
2. Select a cassette spine to inspect its case. Rotate it freely, open the hinged lid, and take out the tape.
3. Send the held tape to the player, open the deck door, place the cassette, close the door, and press Play.
4. Use Settings to choose the hi-fi or portable deck, mechanical sound level, audio output, visualizer safety mode, and keyboard bindings.
5. Open Mixtape Studio to create a blank tape, select a real capacity, arrange complete tracks across both sides, and draw/import its artwork.

Default transport shortcuts are `J` (previous), `K` (play/pause), `L` (next), and `0` (reset counter). Hardware media keys remain active when shortcuts are remapped.

## Privacy and source-file safety

Tape is single-user and local-first. The Electron renderer is sandboxed and has no direct filesystem or Node access. Folder and file operations are brokered through validated IPC; selected roots are canonicalized before persistence. Album appearance documents, copied images, the bounded enrichment cache, grouping decisions, and versioned mixtapes live in Tape's application-data directory.

Online artwork is disabled by default. When enabled, searches are manual, candidates are shown with confidence/provenance, and nothing is applied without approval.

Diagnostic reports contain runtime versions, aggregate library counts/formats, native-service health, and redacted recent errors. They intentionally omit library paths, titles, artists, album names, and artwork.

## Development

Requirements:

- Node.js 22
- pnpm 11.7.0
- Rust 1.97.0
- CMake 3.20+ (builds the bundled libopus adapter)

Install and run:

```sh
pnpm install --frozen-lockfile
pnpm dev
```

The important verification commands are:

```sh
pnpm test          # Vitest unit/component/stress coverage
pnpm native:test   # Rust allocation, decode, DSP, and protocol tests
pnpm verify        # TypeScript, Rust, codec smoke, fixtures, and production build
pnpm field-test    # Muted Electron user flows with screenshots
pnpm soak          # Two-hour muted audio/render/repeated-scan endurance gate
pnpm package       # Unpacked host-platform application
pnpm dist          # Host-platform installer/image
pnpm dist:release  # Signed-channel build; requires a protected HTTPS update URL
```

Automated playback fixtures are either true silence or near-Nyquist/ultrasonic, and field tests mute the master output and mechanical sounds, so routine verification does not interrupt normal computer use. The development-only `ffmpeg-static` package generates the codec corpus; FFmpeg is not shipped with Tape or used for playback.

## Architecture

```text
React renderer (sandboxed UI, 3D, drawing, visualizers)
        │ validated preload API
Electron main (dialogs, canonical roots, protocols, SQLite library, enrichment)
        │ versioned length-prefixed MessagePack
Rust media service (streaming decode/output, cassette DSP, analysis)
```

The Rust service owns decode, gapless queueing, seeking, the authoritative playback clock, output-device negotiation/recovery, clean/DSP processing, master gain/balance, and bounded post-DSP analysis. The renderer receives only typed transport state and compact waveform/spectrum/meter frames; PCM audio never crosses into Chromium.

Key locations:

- `src/main/` — privileged Electron broker, library catalog, enrichment, diagnostics, native-service supervisor
- `src/preload/` — narrow renderer API
- `src/renderer/src/` — collection, case/deck, audio graph, visualizers, mixtape editor, state, accessibility
- `native/tape-media-service/` — Rust protocol, cassette allocator, decoder, and DSP
- `scripts/` — fixtures, native staging/smoke checks, icons, release metadata, and field tests
- `.agent_specs/` — requirements, architecture, UI/UX direction, remediation notes, and test evidence

## Packaging and release evidence

`pnpm dist` generates platform-native icons, an unsigned host package, third-party notices, and a CycloneDX inventory covering production JavaScript and Rust dependencies. Linux produces AppImage and Flatpak targets. The cross-platform workflow verifies and packages Windows, Linux, macOS Apple Silicon, and macOS Intel on native runners, then smoke-tests the packaged navigation and folder-selection flow.

Manual signed-channel updates are split into check, download, and install/restart actions; local and unsigned builds never contact an update endpoint. The signing, immutable publishing, SQLite backup, and recovery process is documented in [`docs/RELEASE.md`](docs/RELEASE.md).

Public distribution still requires platform signing/notarization credentials, native-runner CI results, and broader real-device audio testing.
