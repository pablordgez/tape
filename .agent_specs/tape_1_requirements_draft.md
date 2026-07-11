# Tape — Requirements Draft 1

## Metadata

- Product: Tape
- Type: Greenfield cross-platform desktop application
- Status: Draft with product decisions resolved
- Primary user: A single listener managing a personal, local music library
- Target platforms: Windows, macOS, and Linux

## Background and problem

Digital libraries are convenient but flatten albums into rows, thumbnails, and queues. Tape restores ownership, ritual, and creative expression by turning folder-based music into a collection of virtual cassette cases and requiring the listener to handle a cassette and a deck to play it.

## Goals

- Represent albums as believable, customizable physical cassette objects.
- Make inserting, playing, flipping, rewinding, and ejecting a tape the default playback workflow.
- Preserve real cassette side limits without ever cutting a song.
- Support common lossy and high-resolution lossless audio without forced lossy conversion.
- Provide both a fast mixtape editor and a non-destructive live recording workflow.
- Deliver tactile semi-realism through mechanical sound, motion, and lightweight object physics.
- Remain fully usable with keyboard, screen reader, reduced motion, and lower graphics quality.

## Non-goals

- Streaming-service playback, cloud sync, accounts, social sharing, or mobile apps.
- Modifying, moving, deleting, or retagging source audio files.
- Native DSD playback in the first release.
- Loading proprietary Windows Media Player visualizer binaries or copying protected designs.
- Simulating lighting physics; “light physics” means subtle, inexpensive object physics.

## Functional requirements

### Library and album organization

1. Users can add and remove any number of library folders. Scans are recursive and run in the background.
2. Tape watches selected folders, reconciles them at startup and on demand, and preserves local customization when a file can be confidently identified after a move.
3. Source files are always read-only. Corrections, artwork, drawings, and presentation settings live in Tape's database and cache.
4. Tracks are grouped first by embedded Album Artist, Album, disc number, and track number; folder proximity and filename ordering provide fallbacks. Ambiguous groups appear in a review queue.
5. Multi-disc releases remain one album unless the user explicitly separates them. Distinct editions with conflicting album metadata remain separate.
6. Missing files remain visible with a repair action; they are not silently removed with their custom artwork.
7. Launch formats are MP3, AAC/M4A, Ogg Vorbis, Opus, FLAC, ALAC, WAV, and AIFF, including high-resolution PCM supported by the output device.

### Cassette construction and capacity

1. Standard tape profiles are C46, C60, C74, C90, C100, C110, and C120, with equal side limits of 23, 30, 37, 45, 50, 55, and 60 minutes.
2. Album conversion preserves track order and chooses the smallest standard profile for which a track-boundary split fits both sides.
3. If an album cannot fit one standard cassette, Tape creates the minimum sequential multi-cassette set and labels its volumes consistently.
4. A song is never split or truncated. A song longer than 60 minutes is marked cassette-incompatible and remains playable from the accessible library controls.
5. Each side shows used time, remaining time, and track sequence. Silence may be added as leader/padding but does not alter source audio.

### Physical library and inspection

1. The main library presents side-on cases on shelves or in a collection grid, with readable spine labels and scalable density.
2. A case can use text, embedded/selected artwork, a background image behind text, or full-bleed imagery.
3. Opening an album enters a focused real-time 3D view. Users can rotate the case, inspect front/back/spine, open it, remove the cassette, flip it, and return it.
4. Case, J-card, label, and cassette customization includes colors, materials, fonts, stickers/decals, image placement, paper/plastic wear, and saved presets.
5. User-created visuals never overwrite embedded source artwork.

### Decks and playback

1. Launch includes multiple curated hi-fi and portable/Walkman-style deck models. Models expose meaningful hardware differences such as manual flip versus auto-reverse.
2. Customization covers shell color/material, trim, decals, display style, wear, and saved presets without allowing arbitrary control rearrangement.
3. A cassette must be removed from its case, the deck opened, the cassette inserted in a valid orientation, and the door closed before physical Play works.
4. Deck controls include Play, Pause, Stop/Eject, Fast Forward, Rewind, Record, direction/auto-reverse where supported, counter/reset, volume, and balance. Keyboard-accessible track navigation is available as an optional convenience.
5. Manual decks stop at a side end and request a flip. Auto-reverse models continue according to their direction mode.
6. Reels, counter, seek position, button latches, motor state, and transport sounds stay synchronized with actual playback.
7. Clean mode is the default and performs no lossy transcode. Optional cassette DSP provides Type I/II/IV-inspired presets and adjustable hiss, saturation, wow/flutter, head/transport character, and stereo imperfections.
8. Mechanical Foley has a separate volume/mute control from music and remains available when cassette DSP is disabled.

### Lightweight physics and feedback

1. Case hinges, doors, tapes, and buttons use constrained, lightweight physics with weight, inertia, collision, snap points, and spring/latch feedback.
2. Physics may enrich valid actions but may not create random playback failures or require pixel-perfect manipulation.
3. Actions produce synchronized layered sounds: plastic handling, hinge and latch movement, button travel, motor start/stop, reel wind, and case closure.
4. Reduced-motion and accessible controls use deterministic transitions while producing the same application state.

### Mixtapes and live recording

1. The visual creator supports choosing a standard tape, searching the local library, drag/drop ordering, manual A/B placement, automatic reflow, undo/redo, and live capacity validation.
2. Tracks crossing a side limit are rejected or moved intact; they are never cut. The creator explains the required tape size or split.
3. A blank tape inserted into a record-capable deck can be armed with Record + Play. Library playback is appended as track references until Stop or side end.
4. Live recording offers real-time and clearly labeled high-speed dubbing. It does not copy, re-encode, or change source files.
5. The artwork editor provides layered images, text, freehand brushes, eraser, colors, opacity, transforms, undo/redo, and a flattened 3D preview across cassette labels and the complete J-card/case template.

### Artwork and metadata enrichment

1. Embedded artwork is preferred, followed by local folder artwork and user-selected files.
2. MusicBrainz and Cover Art Archive are the initial optional providers. Network access is off until the user enables enrichment.
3. Matches show source, confidence, and preview. The user explicitly approves each applied result, which is cached locally with attribution/provenance.
4. Failed requests, rate limits, or offline use never block scanning or playback.

### Visualizers

1. Required visualizers are oscilloscope, analog VU meters, spectrum analyzer, spectrogram/waterfall, stereo vectorscope/Lissajous, and an original GPU shader preset system inspired by classic media-player visualizers.
2. Visualizers consume analysis data from the native audio pipeline so they reflect clean or DSP-processed output as selected.
3. Users can select presets, intensity, colors, fullscreen mode, frame-rate cap, and photosensitivity-safe mode.
4. A Canvas/low-GPU fallback is available when WebGL2 is unavailable or disabled.

## UX and accessibility requirements

- The physical workflow is the default; every action also has a labeled 2D and keyboard equivalent.
- Full keyboard navigation, visible focus, screen-reader names/states, scalable UI, contrast-safe text, reduced motion, photosensitivity controls, and remappable shortcuts are required.
- Onboarding demonstrates adding a folder and taking the first cassette from case to deck, with a skip option.
- Error messages use the physical metaphor only when it remains unambiguous; file and device failures use plain language.
- The interface is localizable and does not bake text into 3D textures that must remain readable.

## Non-functional requirements

- Audio playback remains responsive while scanning, rendering, or generating thumbnails; no audible underruns during a two-hour stress run on supported reference hardware.
- A 50,000-track library remains searchable and scrollable without loading all covers or 3D assets at once.
- Focused 3D targets 60 fps on mainstream hardware and a stable 30 fps in low-quality mode. Physics and visualizers degrade independently.
- Scan, cache, and enrichment tasks are resumable and do not corrupt the library after forced shutdown.
- No telemetry is enabled by default. Diagnostics are local and user-exported only.
- Installers and automatic-update artifacts are signed where each platform supports signing.

## Acceptance criteria

1. The same test library imports and groups consistently on Windows, macOS, and Linux without modifying any source file hash or timestamp.
2. Capacity tests across every standard profile never place a full song beyond a side limit and produce the minimum valid tape set.
3. A user can take an album from shelf to playing audio using mouse, keyboard only, and reduced-motion accessible mode.
4. Manual and auto-reverse decks handle side ends differently and correctly; reel position and counter remain synchronized after seek, pause, and resume.
5. Clean playback and optional tape DSP can be switched without restarting; bypass introduces no intentional coloration or lossy encoding.
6. A mixtape can be produced through both drag/drop and Record + Play, reopened after restart, and repaired if a referenced file moves.
7. Drawn or imported artwork wraps into the 3D preview without losing editable layers.
8. Every required visualizer responds to the actual output and respects reduced-motion/photosensitivity settings.
9. Enrichment performs no request before opt-in and applies no remote result without approval.

## Assumptions and resolved decisions

- Everything described above is required before the first public release, although development will proceed in internal milestones.
- The product is single-user and local-first with no account requirement.
- The experience uses tactile semi-realism, focused 3D detail/player views, and efficient 2D/2.5D collection views.
- Source files are immutable from Tape.
- Cassette DSP is optional and off by default.
- “Record” is an authentic, non-destructive alternative to the fast mixtape editor.
- Project and product name default to “Tape” until branding changes.

## Risks

- The all-features launch scope is large; internal vertical-slice milestones and a feature-complete release gate are necessary.
- Codec distribution and patent/license review must occur before shipping packaged decoder binaries.
- WebGL and audio-device behavior require a real hardware/platform test matrix.
- Artwork matching may be incorrect; review-before-apply and provenance are mandatory.

