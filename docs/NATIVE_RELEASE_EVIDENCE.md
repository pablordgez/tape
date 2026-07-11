# Native release evidence handoff

This checklist covers release gates that cannot be completed from a Windows development host. It lets a trusted tester or protected private-repository runner finish them without redesigning the process.

## Protected candidate builds

1. Keep the repository private.
2. Configure reviewer-protected environments named `tape-release` and `tape-release-promotion` using the secrets listed in `docs/RELEASE.md`.
3. Dispatch `.github/workflows/protected-release.yml` with the exact version already present in `package.json`.
4. Download all four archived candidates. Do not promote them yet.
5. On each native operating system, run `node scripts/verify-artifact-manifest.mjs --require-release-channel --require-signatures` against its candidate.

The workflow never creates a release, pushes a tag, or uploads to the update endpoint. Promotion remains a separate human-approved operation.

## macOS Apple Silicon and Intel

Run the following on both a native Apple Silicon machine and a native Intel machine:

```sh
pnpm install --frozen-lockfile
pnpm verify
pnpm smoke:packaged
pnpm field-test:packaged:full
codesign --verify --deep --strict --verbose=2 "release/Tape.app"
xcrun stapler validate "release/Tape.dmg"
```

Then manually verify:

- Add and remove a library folder from the native file picker.
- Play clean and DSP audio through the built-in output, then a USB or Bluetooth output.
- While paused, unplug the selected output; confirm a plain-language device error and successful recovery after reconnecting.
- With VoiceOver enabled, complete collection → case → take tape → player → open door → insert → close → Play using keyboard navigation.
- Confirm every visualizer reacts to real audio.
- Confirm source-library hashes and modification times are unchanged.

Archive the DMG/ZIP manifest, command logs, screen recording or screenshots, hardware model, macOS version, output-device names, and each result.

## Physical Linux desktop

Use a native PipeWire desktop rather than WSL or a container:

```sh
pnpm install --frozen-lockfile
pnpm verify
xvfb-run --auto-servernum pnpm smoke:packaged
TAPE_FLATPAK_ORCA=1 node scripts/flatpak-field-test.mjs
```

Repeat playback outside Xvfb. Test the built-in output plus one removable USB or Bluetooth device, including pause → unplug → reconnect → resume. Complete the physical loading flow with Orca and keyboard only. Record the distribution, desktop environment, PipeWire/WirePlumber versions, Orca version, GPU, output devices, and artifact hashes.

## Previous-version update and rollback

1. Install the last stable signed version with disposable user data and import a copied test library.
2. Create one mixtape and one album craft document containing marker, paper, and sticker layers.
3. Point that signed build at a private staging HTTPS channel containing the new immutable artifact set.
4. Use the app's separate Check → Download → Install/restart controls.
5. Verify the upgraded catalog, playback, mixtape, and editable craft layers.
6. Disable staging metadata, reinstall the previous stable build, and exercise the database-backup rollback procedure in `docs/RELEASE.md`.
7. Archive both versions and manifests, staging object listing, database schema versions, logs, and results before approving production promotion.

## Evidence record

Every native run should identify the exact Tape version and artifact SHA-256; OS, architecture, hardware, display scale, GPU, and audio devices; timestamps and tester; commands and exit codes; mouse, keyboard, reduced-motion, screen-reader, audio reconnect, visualizer, source-immutability, signature, and notarization results; evidence paths; and unresolved promotion blockers.
