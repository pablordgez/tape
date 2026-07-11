# Tape — UI/UX Specification 1

## Design intent

Tape should feel like a cherished collection of objects rather than a themed file browser. The visual language is tactile semi-realism: believable translucent plastic, printed paper, small imperfections, soft shadows, mechanical travel, and restrained wear, presented within a clean interface that never competes with the collection.

The ritual matters, but it is not a gate. Physical handling is the default path; fast and accessible equivalents are always present.

## Audience and context

- Primary: a single listener using a personal local collection at a desk or living-room computer.
- Secondary: collectors with large libraries and users who enjoy crafting mixtapes and artwork.
- Typical contexts: relaxed browsing, focused album listening, background playback, and longer creative sessions.

## Navigation and layout

- Primary destinations: Collection, Player, Mixtape Studio, and Settings.
- The persistent now-playing area shows the loaded cassette, side, counter, output device, and a direct route back to the deck.
- Collection defaults to side-on cases with a shelf option and a compact virtualized grid. Search, artist/album filters, and unresolved grouping are one action away.
- Selecting a spine smoothly isolates the case and opens the focused detail view; it does not unexpectedly start playback.
- The player view centers the chosen deck and keeps visualizers in a dock, separate window, or fullscreen layer.
- Mixtape Studio uses a capacity timeline for Side A and Side B beside the artwork workspace.

## Physical interaction model

- Pointer drag uses a stable grab point, mild inertia, constrained rotation, collision, and magnetic snap zones.
- Valid targets preview alignment before release. Invalid drops return the object gently and explain why without punitive animation.
- Case hinges and deck doors have stops and latches. Cassettes cannot pass through geometry or enter a deck backward unless the model supports that orientation.
- Buttons show hover/focus, depress under pointer/key input, latch where appropriate, and emit sound at the moment their state changes.
- Physics is cosmetic around a canonical state machine: it communicates weight without making operation unreliable.
- The accessible action menu exposes Open case, Remove tape, Flip, Insert, Eject, and Return to case as deterministic commands.

## Sound and motion

- Layered Foley covers case plastic, paper movement, cassette handling, hinge/latch, button travel, motor, reels, and fast wind.
- Mechanical audio has its own master control and a Quiet mode. Repeated actions vary samples subtly without becoming noisy.
- Motion durations stay brisk for routine actions; the first-run demonstration may linger slightly to teach the ritual.
- Reduced Motion replaces free physics and sweeping camera moves with short fades, direct snaps, and state announcements.
- Tape DSP is a clearly separate music option. Clean is the default; selecting a tape type may suggest but never silently enable coloration.

## Collection and case design

- Spine labels prioritize album title, then artist; small collection metadata appears only at larger density.
- Background images may sit behind legible text with an automatic contrast treatment or replace the full label.
- Case detail supports rotate, front/back shortcuts, open/close, remove/return tape, customize, and send to player.
- Album art adapts through user-selectable fit, crop, full-bleed, bordered, and J-card layouts rather than arbitrary forced cropping.
- Missing or uncertain artwork uses typographic paper designs, not generic gradient placeholders.

## Deck design

- Curated models fall into hi-fi and portable families, each with its own silhouette, control layout, transport sounds, and supported behavior.
- Cosmetics include shell/faceplate, metal/plastic finish, trim, display illumination, decals, and wear intensity.
- Controls retain familiar spatial grouping and readable labels. Decoration never reduces contrast or hides state.
- Manual decks visibly stop at the leader and present Flip tape. Auto-reverse models animate direction change and update the direction indicator.
- Convenience track navigation and keyboard shortcuts live in an optional secondary panel so they do not falsify the physical deck.

## Mixtape Studio

- The tape selector shows exact per-side limits before editing.
- The track browser supports search, album expansion, multi-select, drag/drop, and keyboard insertion.
- Side timelines show track blocks, duration, cumulative time, remaining capacity, and leader/padding. Overflow is blocked before save.
- Auto-arrange preserves selected order and only chooses a legal track-boundary split; manual placement remains authoritative when legal.
- Record + Play on a blank cassette opens a compact recording overlay with armed/recording states, elapsed/remaining side time, source track, Stop, and high-speed dubbing.
- The visual editor uses a flat printable-style template for cassette labels and all J-card/case faces. It supports layers, brushes, text, images, transforms, eraser, opacity, undo/redo, and safe-area guides.
- A synchronized 3D preview can be rotated while editing; editable layers remain intact after texture generation.

## Visualizers

- Oscilloscope: crisp phosphor-inspired trace with persistence and scale controls.
- VU: mechanically damped needles, peak lamp, calibration, and stereo/mono modes.
- Spectrum and waterfall: readable frequency scales with optional retro palettes.
- Vectorscope/Lissajous: stereo width and phase display.
- Classic mode: original audio-reactive WebGL shader presets with preset cycling and user color/intensity controls; no proprietary WMP binaries or copied artwork.
- All visualizers support frame-rate caps, reduced flashes, static-background options, and a photosensitivity-safe preset category.

## Accessibility

- Meet WCAG 2.2 AA for conventional controls, text, focus, contrast, scaling, and input behavior.
- Every 3D manipulation has a named button/menu equivalent and clear screen-reader state output.
- All functions are keyboard reachable with logical focus order and remappable shortcuts; dragging is never the sole input.
- Provide Reduced Motion, Photosensitivity Safe, High Contrast, Large UI, Quiet Foley, and Low Graphics presets independently.
- Do not rely only on color, reel motion, or sound to communicate play, record, direction, missing media, or capacity errors.
- Preserve music while accessibility and graphics settings change.

## Content and onboarding

- Tone is warm, concise, and knowledgeable rather than kitschy.
- Use cassette terminology with plain-language clarification: “Side A is full — 02:14 does not fit.”
- First run has three skippable steps: choose folders, review the first generated album tape, and move it from case to deck.
- Explain online enrichment before opt-in, including providers, data sent, review behavior, and how to disable/delete cached results.

## Responsive desktop behavior

- Minimum usable window supports a single-column accessible view; focused 3D may switch to a simplified presentation.
- Normal windows use a two-pane collection/detail layout; wide windows may show collection, detail, and now-playing simultaneously.
- Detached/fullscreen visualizers and a compact mini-player are supported without duplicating playback state.
- Shelf density, texture resolution, antialiasing, shadows, physics rate, and visualizer frame rate scale independently.

## Anti-patterns to avoid

- A conventional streaming-app layout with a cassette skin layered on top.
- Long unskippable animations for routine actions.
- Physics that causes dropped tapes, missed buttons, or uncertain state.
- Excessive fake scratches, neon, gradients, or nostalgic decoration applied uniformly.
- Hiding basic accessibility or clean-audio controls behind the metaphor.
- Automatically applying uncertain online metadata or artwork.

## Priority flows

1. First launch → add folders → scan progress → review generated collection.
2. Shelf → inspect/open case → remove tape → insert into deck → Play → flip or auto-reverse → eject and return.
3. New mixtape → select capacity → arrange sides → create artwork/drawing → save → play.
4. Blank tape → insert → arm Record + Play → record or high-speed dub → stop/flip → label and save.
5. Missing artwork → opt-in search → compare candidates → approve → customize locally.
6. Keyboard/reduced-motion equivalents for every step above.

## Assumptions

- The product name is Tape pending later branding.
- Tactile semi-realism is preferred over photorealism or exaggerated retro styling.
- True 3D is required for case detail and player views; collection browsing remains efficient 2D/2.5D.
- Deck customization uses curated models and skins rather than a freeform hardware builder.
- Physical feedback includes lightweight object physics and mechanical Foley; full lighting simulation is not required.
