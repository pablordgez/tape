# Tape release and recovery runbook

Native hardware and accessibility handoff steps are in [`docs/NATIVE_RELEASE_EVIDENCE.md`](NATIVE_RELEASE_EVIDENCE.md).

Tape remains pre-1.0 until the native Windows, macOS, and Linux matrix, real-device audio checks, trusted signing, notarization, and the two-hour packaged soak all have archived evidence.

## Build outputs

- Windows: signed NSIS installer and blockmap.
- macOS: signed/notarized DMG plus ZIP update artifact for both supported architectures.
- Linux: AppImage plus a single-file Flatpak bundle. The Flatpak receives read-only host filesystem access for user-selected libraries, audio output access, and DRI for the 3D/visualizer surfaces.
- Every platform artifact ships with `THIRD_PARTY_NOTICES.md` and `tape.cdx.json`.
- Every `pnpm dist` run also places standalone copies of those files beside the installers, writes `tape-release-manifest.json`, and verifies every listed byte count and SHA-256 hash before succeeding.
- Normal `pnpm dist` always passes `--publish never`; CI environment detection cannot publish a local or verification build. Only the protected release workflow may upload the already-verified immutable set in a separate promotion step.

The normal CI matrix deliberately disables signing identity discovery. Public release jobs must inject signing credentials from protected CI secrets and must never place certificate material in the repository or build artifacts.

The manually dispatched `Protected signed release candidates` workflow prepares that boundary without publishing anything. Configure the private repository environments `tape-release` and `tape-release-promotion`, require reviewers on both, and add these environment secrets:

- Shared: `TAPE_UPDATE_URL`
- Windows: `WINDOWS_CSC_LINK`, `WINDOWS_CSC_KEY_PASSWORD`
- macOS: `MACOS_CSC_LINK`, `MACOS_CSC_KEY_PASSWORD`, `APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD`, `APPLE_TEAM_ID`

The workflow checks that its requested version exactly matches `package.json`, validates the secret structure without printing values, builds both macOS architectures plus Windows and Linux, performs strict signature/notarization verification, and archives candidates. Its final promotion job is deliberately only a human gate: it does not upload to the update server. This keeps artifact creation separate from the endpoint-specific, reversible promotion procedure.

Use `TAPE_UPDATE_URL=https://updates.example.org/tape/ pnpm dist:release` only inside the protected release job. The command rejects missing, non-HTTPS, credential-bearing, query, or fragment URLs before electron-builder runs. Platform signing environment variables must be provided by the same protected job.

`dist:release` is deliberately stricter than a local package build. It requires update metadata in the immutable manifest and then verifies Authenticode on Windows or the signed and stapled DMG on macOS. An unsigned build cannot accidentally pass the protected release command.

For a local integrity-only check, run `pnpm release:verify`. To recheck protected release bytes without rebuilding, run:

```text
node scripts/verify-artifact-manifest.mjs --require-release-channel --require-signatures
```

## Update policy

The application does not check automatically. A release build only enables its manual update controls when electron-builder embeds a signed update-channel configuration. Check, download, and install/restart are separate user actions. macOS updates are never published without a valid signature and notarization result.

Publish installers, update metadata (`latest*.yml`), blockmaps, SBOMs, notices, and `tape-release-manifest.json` as one immutable release set. Verify the uploaded objects against that manifest before making the channel visible. Never replace files under an existing version.

## Data migration and rollback

Before every SQLite schema migration, Tape checkpoints WAL and preserves `library.sqlite3.schema-N.bak` beside the live catalog. Source music is never part of a migration and remains read-only.

If a release must be rolled back:

1. Disable its update metadata so no more clients receive it.
2. Publish a higher patch version containing the prior application code; do not ask users to downgrade an installed binary in place.
3. If the failed release advanced the catalog schema incompatibly, close Tape and restore the matching `library.sqlite3.schema-N.bak` before launching the recovery build.
4. Preserve appearance-cache files and the failed database until the user has verified library roots, stable media identities, grouping decisions, and mixtapes.
5. Run a rescan only after the recovered catalog opens successfully. Never repair a migration by rewriting source media.

## Promotion checklist

1. Run `pnpm verify` and the full packaged field matrix from a clean checkout. The final 120-minute 1.0 endurance report is archived at `.artifacts/soak/soak-120m.json` (SHA-256 `63D9DEC55F9458B38A38F8765BEA418D049B50F10EF9F036D032F257E4BFDE42`) and is not rerun after this candidate unless the user explicitly requests another two-hour test.
2. Install and launch every installer format on reference devices; test output disconnect/reconnect and sidecar recovery.
3. Validate the standalone SBOM and notices, then malware-scan final immutable artifacts.
4. Run the strict manifest verifier; verify Windows signatures, Apple notarization/stapling, update metadata, and artifact hashes.
5. Exercise update from the previous stable version and the rollback procedure above.
6. Promote the update metadata only after all artifacts and recovery evidence are archived.
