# IDE account onboarding — 1.0.8 candidate

Product source: `338e342e76262ec0860c5d9d86ef7fe5c00e2c71`, based on clean `a6a89ac6f139e992381f99b00967314a5f0d4039` (owned npm 1.0.7 source/evidence). Branch `feat/ide-account-onboarding`; sole-writer checkout `kloudy-open-ide-account-onboarding`.

The existing native client already provided actual signup/login/pair approval and selected saved-bot restoration. The missing entry was the installer: five editors received the public catalog endpoint, so they did not reach that native account tool. New Windows installs now use `npx -y kloudy@latest mcp` with the correct JSON/TOML stdio shape for all six supported editor configurations. Other-platform discovery and legacy key handling remain available. Existing custom connections and commands containing a selected profile are preserved.

`kloudy setup [--json]` and native `kloudy_account {action:"setup"}` return first-party account creation/sign-in, Add bot and optional BotBar/Android-preview links without OAuth, registration, profile mutation or browser launch. Native initialize instructions direct initial setup to this entry while preserving an already selected saved bot. Signup/login/pair still require an explicit profile and the existing owner approval. Pending approval is checked by the native client, not repeated model tool calls. Normal tool results receive no recommendation content.

For an existing public-only Windows configuration, `kloudy install --account` offers a reviewed per-editor migration. Only the exact installer-owned public endpoint shape is eligible. Decline, extra headers/options, another endpoint, custom/profile commands, concurrent edits, non-Windows custody, or legacy credential settings prevent an unsafe replacement. No installed IDE or user profile was changed in this work.

## Evidence

- 15/15 focused source checks: installer consent and preservation across six editors and three OS layouts; exact migration; CLI guidance; actual MCP initialize/setup; explicit signup boundary; selected-profile reconnect; owner/bot separation; switch draining and pending approval completion.
- 7/7 focused checks against the exact extracted npm tar: changed installer/setup workflow plus saved-profile restart and pending approval behavior.
- Real SDK transports and protocol handlers with disposable test identities were used. This is product implementation and package verification, not a real account/login or editor installation claim.
- All 67 packed files match working source bytes and immutable product source after line-ending normalization. Inventory: `deployment/ide-account-npm-inventory.json`.
- Account session/store, DPAPI helper, owner device client, existing account CLI and team CLI remain unchanged from 1.0.7.

```
node --test test/ide-account-setup.test.mjs test/editor-install.test.mjs test/account-host.test.mjs test/persistent-account-host.test.mjs
python deployment/pack-ide-account.py
python deployment/publish-kloudy-ide-account.py validate
python test/release-ide-account.test.py
```

The pack helper is offline, ignores lifecycle scripts, uses empty temporary npm configuration, and does not read publishing credentials. Exact tar: `.cache/ide-account-onboarding/kloudy-1.0.8.tgz`, **1,255,221 bytes**, SHA-256 `1b61fffc4613c6326d0d1db361ff12dcc2ee5e51a83167d480482fe3b8eabd55`. Integrity `sha512-7vzBRjls/GkNXnab75Sl2lLDgHWn/mfc2bCDHJifkvlEdQFmFa5idnQI3215qCJt8H9qNeWYYoQG7AYL2r/6sQ==`. Canonical inventory SHA-256 `6d0c183fc968c6103250aaa54e4333cacc5b594a49638f6a533f736fbc63a57c`.

## Root publication boundary

Root owns joined acceptance, source publication and npm publication. This branch has not probed credentials, contacted npm, published, changed live hosts, logged in or enrolled any identity.

The narrow successor guard is derived from the established `deployment/publish-kloudy-monthly-reauth.py`. The historical `proof/monthly-device-publication.json` attests exact/latest/tar HTTP200 for 1.0.7 at 2026-11-30 01:11:29 UTC, with tar SHA-256 `321e17ccc40d4b2b0133f27da6fb5bc438f09e755f2c193191e7d6c11a467871`. The guard requires that exact predecessor, the exact reviewed candidate and unchanged current source; it rechecks live device/renewal metadata and rejects an invalid pairing request before publisher verification. Any version/integrity drift stops without retagging or republishing.

Existing publisher is `patternaftererror`. The protected credential location is referenced by the owned prior publishing script: `%USERPROFILE%\Documents\keys_boi\npm_kloudy_publish_token_2026-10-04.txt`. It was not read, inspected or copied in this task. The guard alone reads it during root's explicit probe/publication, keeps npm configuration temporary, suppresses credential diagnostics and never writes global npm configuration.

After source publication and root's joined checks, run from this checkout:

```
python deployment/publish-kloudy-ide-account.py probe
python deployment/publish-kloudy-ide-account.py publish
```

These commands publish the pinned tar only; they do not repack. The local 1.0.7 evidence does not itself attest a public Git commit for that entire source. The older `proof/permanent-client/SOURCE-PUBLICATION.md` proves 1.0.4 only. Root should publish the exact current source to a separate `Gio300/kloudy-open` feature branch and record its file/tree mapping before the npm action.
