# Development

Comments in the code are in Spanish.

## Layout

```text
desktop/    Electron: window, tape:// protocol, scanning in a separate thread, SQLite
room/src/
  world/    stage, light groups, materials, camera, sky, dust
  tape/     cassette rules, J-card printing and the 3D object
  shelf/  hifi/  tv/  bench/     each corner of the room
  audio/    decoder (worker), tape head (worklet), mechanical noises and ambience
  house.ts  who holds each tape and what happens when you touch it
  ui/       floating controls
shared/     common types
workshop/   the room's models, as Python for Blender, and light baking
tools/      screenshots, end-to-end run, test music, icon
```

If pnpm did not download Electron, run `node node_modules/electron/install.js`.

## How it works

**Sound is a tape.** The playback head reads PCM at a position that moves at the speed of the motor. The rising pitch on start, the slowdown on pause and the squeal of fast-forward all come from that. With Monitor on CLEAN and an output that matches the file's sample rate, the head passes the samples through untouched; volume and tone are applied afterwards.

**Noises are recordings.** Real decks, cases, switches and paper, trimmed and levelled by `workshop/sounds.mjs`. Each one has several takes and never plays the same take twice in a row.

**Light is baked in groups.** Cycles computes the bounce of each lamp separately and stores it in its own channel. The app mixes and tints them live, with real-time shadows on top.

**Recording stores references.** A mixtape is a list of whole songs from your library.

## Tests

```sh
pnpm test                      # rules, grouping, database, decoders and tape head
node tools/make-library.mjs    # made-up music and covers in .work/musica (needs ffmpeg)
pnpm build && pnpm e2e         # full run with real mouse and keyboard, off-screen and muted
```

Set `TAPE_EXE` to the path of a packaged `Tape.exe` to run the same end-to-end test on it.

## Rebuilding the room

The generated models are in the repository. To change them you need Blender 5.3 (with `blender` in the PATH) and ffmpeg:

```sh
pnpm assets:fetch     # CC0 materials from Poly Haven
pnpm assets:build     # model, bake and pack
pnpm assets:sounds    # download, trim and level the noises
```

## Releasing

`pnpm notices` updates `THIRD_PARTY_NOTICES.txt` after changing dependencies. `pnpm dist` leaves the installer and the portable version in `release/room`.
