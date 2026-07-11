# Tape — 1.0 Specification Remediation 2

## Review basis

- Requirements: `.agent_specs/tape_1_requirements_draft.md`
- Architecture: `.agent_specs/tape_1_architecture.yaml`
- UI/UX: `.agent_specs/tape_1_UIUX.md`
- Prior review: `.agent_specs/tape_1_spec_remediation.md`
- Runtime evidence: Vitest, Cargo tests, native decode/transport smoke tests, Electron field suites, Windows packaged field suites
- Review date: 2026-07-10

This review supersedes Remediation 1. It records the current codebase after native transport ownership, SQLite media identity, constrained 3D handling, enrichment, accessibility presets, visualizer controls, output-device recovery, and the multi-cassette correction. A passing Windows build is not treated as evidence for another operating system or for an unrun endurance gate.

Implementation update: the grouping, scan durability, and mixtape P0 sections below have since been completed in the working tree. Album ambiguities now have a SQLite-backed review decision; scans reuse unchanged metadata, expose cancelable phases, and recover after forced termination; mixtapes and durable edit history now live in schema version 4 SQLite with legacy-local-storage import, complete-song recording semantics, stable-reference repair, and separate layered J-card/Side A/Side B label surfaces. Development unit/build/field coverage passes; the next consolidated packaged regression is still required.

Release-candidate update: the consolidated Windows packaged matrix now passes core physical playback, a visually reviewed sticky 3D case viewport with clear tray/spine/latch geometry, freely persistent rotation and deterministic front/back/spine views, cassette edge allocation, grouping decisions, forced-shutdown scan recovery, SQLite mixtape restart/history, atomic multi-select auto-flow, stable missing-source repair, persistent finish/trim/illumination/decal/wear deck presets, cache deletion, localized onboarding/collection/case/Settings priority flows, 200% minimum-window WCAG A/AA checks, and native release-sidecar decode/streaming for all nine silent codec fixtures. The SQLite migration path now checkpoints WAL and creates a prior-schema backup. The same packaged candidate passed the final 120-minute audio/render/scan soak with 239 rescans, three forced sidecar recoveries, zero renderer errors, stable process topology and memory, and unchanged source hashes/timestamps. Linux AppImage/Flatpak plus separate macOS Apple Silicon and Intel lanes, packaged launch/navigation/folder smoke, manual signed-channel updater plumbing, and a release/rollback runbook are configured. Native macOS/Linux results, real-device audio/accessibility evidence, trusted signing/notarization credentials, and a real immutable update endpoint remain external 1.0 gates.

The user's later decision moves direct marker/paper/sticker customization of album cases to post-1.0. Existing color, artwork, typography, wear, image-layout, and layered mixtape artwork remain in the 1.0 scope.

## Confirmed implementation and evidence

| Area | Status | Evidence |
|---|---|---|
| Folder selection, recursive watch/rescan, stable missing-file identity and repair | Implemented baseline | `src/main/library.ts`, `src/main/libraryCatalog.ts`, integrity field suite |
| SQLite/WAL roots, media identities, album appearances, grouping decisions, mixtapes, and migrations | Implemented baseline | schema version 4 and catalog tests |
| Read-only source handling | Implemented and field-tested | pre/post source hash and timestamp checks |
| Standard tape allocation and track-boundary splits | Implemented | cassette unit suite |
| Minimum sequential multi-cassette allocation and physical volume identity | Implemented and packaged-field-tested | `domain/cassette.ts`, volume-aware store/case/deck, cassette edge suite |
| Over-60-minute track handling | Implemented and packaged-field-tested | cassette-incompatible case state and native direct-library controls |
| Physical case → hand → open deck → insert → close → Play workflow | Implemented | store tests and core field suite |
| Constrained 3D case handling and deterministic reduced-motion path | Implemented baseline | Rapier scene and hinge field assertions |
| Hi-fi/portable decks, auto-reverse modes, seek/counter, volume/balance, remappable keys | Implemented | component/store tests and field suite |
| Native transport, output ownership, DSP, analysis, device recovery, and sidecar recovery | Implemented on Windows | Rust tests, native transport smoke, restart field assertion |
| Required visualizer families, controls, fullscreen, FPS, palettes, safe and low-GPU modes | Implemented baseline | core and accessibility field suites |
| Opt-in MusicBrainz/Cover Art Archive review-before-apply enrichment | Implemented | enrichment unit and field coverage |
| Mixtape arrangement, legal capacity, drag/drop, undo/redo, layered drawing/images/text, 3D preview | Implemented baseline | domain/store/component tests and mixtape field suite |
| 50,000-item bounded collection rendering | Implemented baseline | virtual-window tests and stress field fixture |
| Local diagnostics, CSP/IPC boundary, app icons, notices and CycloneDX SBOM | Implemented baseline | packaged output and security assertions |
| Windows unpacked application | Builds and passes consolidated packaged regression | `release/win-unpacked/Tape.exe` |

## Remaining 1.0 gates

### P0 — Album grouping correctness and review

Traceability: Library 4–5; acceptance 1.

Current grouping uses normalized Album Artist + Album and sorts by disc/track. It does not preserve distinct editions with colliding metadata, use folder proximity as an ambiguity signal, or expose an unresolved-group review queue.

- Add a stable release/edition discriminator using disc totals, year, folder ancestry, and embedded release identifiers where available.
- Detect ambiguous fallback groups and expose merge/separate overrides in a review surface.
- Persist grouping overrides in SQLite and prove rescan/move stability.
- Run the same deterministic grouping corpus on Windows, macOS, and Linux.

### P0 — Resumable scan and forced-shutdown integrity

Traceability: Library 1–3; NFR scan/cache resumability.

Scanning is backgrounded, concurrent, watched, reconciled transactionally, and coalesces duplicate full scans. It has no item/phase progress, cancellation, resumable checkpoints, or forced-shutdown recovery test.

- Model scans as incremental jobs with phase/count progress and cancellation.
- Reuse unchanged metadata by size/mtime/fingerprint policy instead of reparsing every discovered file.
- Commit bounded batches/checkpoints while never marking unvisited files missing after cancellation.
- Add forced-termination and restart tests during discovery, metadata parsing, and reconciliation.

### P0 — Mixtape durability and authentic recording semantics

Traceability: Mixtapes 1–5; acceptance 6–7.

Mixtapes and edit history persist in renderer local storage rather than the versioned database. Record + Play appends a full track reference when playback enters the track, so stopping part-way can imply a complete capture. Missing references can use stable track IDs and repair actions, but the complete move/repair/restart acceptance flow is not proven. Artwork covers a complete J-card but not separate cassette-label faces.

- Migrate mixtape entities, track references, artwork documents, and durable history to SQLite with an import migration from `tape-mixtapes-v1`.
- Represent live recording segments explicitly, or only commit a full referenced song after it finishes; never imply a complete captured song after an interrupted stop.
- Add cassette-label front/back surfaces and verify editable layers survive flattened 3D preview generation.
- Add restart + moved-source repair field coverage for both editor-created and recorded tapes.

### P0 — Codec, endurance, and cross-platform evidence

Traceability: Library 7; audio NFR; acceptance 1, 4, 5, and 8.

The native decoder is configured for the required formats, but the deterministic corpus currently exercises generated WAV sources rather than real MP3, AAC/M4A, Ogg Vorbis, Opus, FLAC, ALAC, and AIFF files. Windows native/device and packaged suites pass; macOS/Linux workflow and real-device results are not available in this workspace. The required two-hour combined audio/render/scan run has not been completed.

- Add small licensed/generated fixtures for every launch codec plus 24/96 PCM and validate duration, seek, gapless transition, clean bypass, DSP, and immutable source hashes.
- Execute native audio and packaged field suites on Windows, macOS Intel/Apple Silicon, and Linux reference devices.
- Add and run the two-hour playback + visualizer + repeated scan soak with underrun, memory, CPU, transport-clock, and source-integrity assertions.
- Add output disconnect/reconnect and forced sidecar termination coverage on each platform.

### P0 — Accessibility and localization proof

Traceability: UX/accessibility requirements; acceptance 3 and 8.

Named controls, keyboard transport, reduced motion, high contrast, large UI, low graphics, safe visualizers, onboarding, and semantic field checks exist. User-facing strings remain inline, no localization catalog exists, and there is no recorded screen-reader/WCAG audit of every priority flow.

- Externalize renderer and main-process user-facing strings and provide a locale fallback architecture.
- Run keyboard-only priority flows and screen-reader checks on platform accessibility APIs.
- Add automated axe/contrast/focus-order checks and test 200% scaling at the minimum window size.
- Verify status announcements for physical state, scan progress, recording, side end, missing media, and device loss.

### P1 — UI/UX completeness

Traceability: UI/UX Navigation, Collection, Deck, Visualizers, and responsive behavior.

- Expand the persistent now-playing surface to include counter and output device with a direct route to the deck.
- Add collection artist/album filters and the unresolved-grouping entry point.
- Add explicit front/back/spine view shortcuts and fit/crop/full-bleed/bordered J-card layouts.
- Add static-background visualizer behavior, detached visualizer window, and compact mini-player backed by the same native transport state.
- Expand deck cosmetic presets for finish, trim, display illumination, wear, and saved presets.

### P1 — Release engineering and storage lifecycle

Traceability: deployment architecture and all release NFRs.

- Produce and test macOS universal or paired-architecture packages and Linux AppImage plus Flatpak.
- Configure real signing/notarization identities, signed update manifests, migration rollback policy, and an update recovery test.
- Add cache size accounting, quotas, deduplication, thumbnail policy, and user-visible cleanup controls for enrichment/appearance/diagnostics data.
- Run installer malware/license review and archive platform-specific SBOM/notices with each release.
- Bump the product version to 1.0.0 only after every P0 gate has evidence.

## Recommended execution order

1. Complete and field-test multi-cassette/incompatible-track behavior already under implementation.
2. Fix grouping/edition identity before adding incremental scan checkpoints, because both share persistent album identity and override rules.
3. Move mixtapes into SQLite and correct interrupted-recording semantics.
4. Build the real codec corpus and endurance harness; use both as mandatory CI/release gates.
5. Complete localization/accessibility audits and remaining persistent UI surfaces.
6. Run and archive the native platform matrix, then finish signed packaging/update/storage-lifecycle work.

Post-1.0, implement the newly clarified direct case craft system: marker-like freehand painting, optional paper overlays, image-derived stickers, sticker transforms/layering, and physical application/removal feedback while preserving source files.
