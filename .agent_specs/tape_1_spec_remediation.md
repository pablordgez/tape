# Tape — 1.0 Specification Remediation 1

## Review basis

- Requirements: `.agent_specs/tape_1_requirements_draft.md`
- Architecture: `.agent_specs/tape_1_architecture.yaml`
- UI/UX: `.agent_specs/tape_1_UIUX.md`
- Runtime evidence: Vitest, Cargo tests, native decode smoke test, Electron field tests, packaged Electron field test
- Review date: 2026-07-10

This review treats the public 1.0 gate as feature-complete. Passing milestone tests is evidence for the covered workflows only, not proof that untested requirements are complete.

## Current milestone evidence

| Area | Status | Evidence |
|---|---|---|
| Folder selection, recursive scan, watch, rescan, embedded/folder art | Implemented | `src/main/library.ts`; Electron field tests |
| No placeholder collection | Implemented | Fresh-profile field assertion |
| Physical case-to-deck workflow | Implemented for album tapes | `CaseInspector`, `CassetteScene`, `useTapeStore`; field test |
| Unrestricted 3D inspection rotation | Implemented | Persistent drag-rotation field assertion |
| Real audio scope/VU and five visualizer modes | Implemented using Web Audio analysis | Distinct-frame and live-signal field assertions |
| Hi-fi and portable deck behavior | Implemented baseline models | Auto-reverse and model-switch field assertions |
| Standard cassette allocation | Implemented | TypeScript and Rust capacity suites |
| Mixtape editor, persistence, art layers, Record + Play, high-speed dub | Implemented baseline workflow | Mixtape restart field suite |
| High-resolution decoder fallback | Implemented for Symphonia-supported sources | 96 kHz/24-bit source immutability test, native smoke, packaged field test |
| Windows unpacked package | Implemented as an internal artifact | Packaged app plus bundled sidecar field test |

## Architecture drift requiring remediation

1. **Native transport authority — partially implemented, off-spec.** Rust now performs lossless fallback decoding, but Chromium/Web Audio still owns playback, seeking, DSP, and analysis. The architecture requires Rust/CPAL transport ownership and native analysis frames.
2. **Persistent data — partially implemented, off-spec.** Library roots use JSON and mixtapes/artwork use renderer local storage. The architecture calls for versioned SQLite/WAL entities and migrations.
3. **State machines — partially implemented, off-spec.** Physical state is centralized in Zustand but is not represented by explicit transport/deck state machines.
4. **Artwork canvas — implemented with a serializable native Canvas model rather than Konva.** This is acceptable if transform, accessibility, persistence, and rendering acceptance tests remain satisfied; the library choice itself is not a product requirement.
5. **Physics — not started beyond deterministic animation.** Rapier is installed but case hinges, doors, tape handling, collision, inertia, and spring/latch constraints are not implemented.

## Remaining 1.0 gaps and sequence

### P0 — Data integrity and library scale

Traceability: Library 1–6; NFR 50,000 tracks; acceptance 1 and 6.

- Add SQLite/WAL schema and migrations for roots, media identity, tracks, albums, cassettes, artwork, overrides, provider provenance, and missing-file state.
- Fingerprint files independently of paths; reconcile moves without losing local customization.
- Preserve missing tracks and provide locate/repair actions.
- Add ambiguous grouping review and distinct-edition handling.
- Move scans to resumable/incremental jobs with progress and cancellation.
- Add collection search, sort, and virtualization before claiming 50,000-track support.

### P0 — Native transport and audio-device ownership

Traceability: Deck 4–8; Visualizers 2; NFR audio responsiveness; acceptance 4, 5, and 8.

- Add bounded decode queues, CPAL output, device selection/change recovery, transport clock, seeking, and gapless transitions to the Rust service.
- Send capped waveform/FFT/RMS/peak/phase frames to the renderer; remove browser analysis as the authoritative source.
- Move cassette DSP to the native graph with clean bypass, Type I/II/IV presets, hiss, saturation, wow/flutter, head character, and stereo imperfections.
- Add volume, balance, counter reset, direction modes, and keyboard track navigation.
- Add real AAC, ALAC, AIFF, FLAC, MP3, Ogg Vorbis, Opus, WAV, and high-resolution corpus tests on every target platform. Opus needs a supported native adapter or an explicitly audited direct path.

### P0 — External artwork enrichment

Traceability: Artwork and metadata enrichment 1–4; acceptance 9.

- Add a default-off network preference and domain-allowlisted main-process adapters.
- Implement MusicBrainz album search with an identifiable user agent, throttling, cancellation, and caching.
- Fetch Cover Art Archive candidates only after a match.
- Show source, confidence, preview, and provenance; never apply without explicit approval.
- Cache approved art locally and retain embedded/source files unchanged.

### P1 — Physical fidelity and customization

Traceability: Physical library 2–5; Deck 1–3; Lightweight physics 1–4.

- Add editable album case/J-card/cassette appearance documents and reusable presets.
- Add shell/material/trim/display/wear presets for each curated deck without rearranging controls.
- Introduce constrained lightweight hinge, door, cassette, and button physics with deterministic accessible alternatives.
- Expand layered Foley to hinges, latches, case closure, insertion, winding, and motor transitions; add independent Foley volume.
- Require explicit deck-door open, orientation-valid insert, and close states before Play.

### P1 — Mixtape completeness

Traceability: Mixtapes 1–5; acceptance 6 and 7.

- Add cross-side positional drag/drop rather than side-end-only dropping.
- Add searchable library selection and full edit-history persistence where appropriate.
- Represent interrupted live recordings explicitly without implying a complete referenced song was captured.
- Add missing-reference repair using the library identity layer.
- Add cassette-label templates alongside the implemented full J-card surface.

### P1 — Visualizer controls and fallbacks

Traceability: Visualizers 1–4; acceptance 8.

- Add preset cycling, color, intensity, and frame-rate controls.
- Add explicit Canvas/low-GPU fallback for the classic WebGL mode and test WebGL2 absence.
- Define whether analysis taps clean or DSP output and expose the choice.
- Add persistent photosensitivity-safe behavior tests for every animated mode.

### P1 — Accessibility and onboarding

Traceability: all UX/accessibility requirements; acceptance 3.

- Test the complete add-folder → case → insert → play workflow using keyboard only and reduced motion.
- Add visible focus auditing, live regions/states, scalable text/layout tests, shortcut discovery/remapping, and screen-reader checks.
- Add first-run onboarding with skip and replay.
- Externalize user-facing strings for localization.

### P1 — Release and security hardening

Traceability: all NFR and deployment requirements.

- Add strict CSP, IPC payload schemas, canonical-root/symlink enforcement, rotating redacted logs, and an explicit diagnostic export.
- Add application icons and license/notices/SBOM output; review decoder licensing before distribution.
- Add signed installer/update manifests and rollback-safe migrations.
- Build and field-test Windows, macOS Intel/Apple Silicon, and Linux AppImage/Flatpak artifacts on native CI runners.
- Run two-hour audio/render/scan stress tests and forced-shutdown recovery tests.

## Recommended next implementation slice

Implement **opt-in MusicBrainz + Cover Art Archive enrichment** next. It is a contained end-to-end acceptance gate, directly matches a user-requested feature, and can establish the provider/provenance/cache model needed by the later SQLite migration. Keep all network access disabled until the user opts in and require explicit approval before changing an album’s local presentation.

After enrichment, prioritize the SQLite identity layer before expanding customization or physics; missing-file repair, move reconciliation, artwork provenance, and large-library behavior all depend on it.
