# Native owner-started pairing candidate

Branch `feat/owner-started-pairing`, based on published `e8bab2a6133a14c4ff94fdfc00481dd9e4b62ed2`. Sole writer in `C:\Users\Flying Phoenix PCs\kloudy-open-owner-pairing`. Version **1.0.5 candidate**, not published.

## Usable source change

The existing native stdio `kloudy_account` tool accepts `pair` with an explicit saved-profile name and the short code issued by the authenticated website. The client generates its private device nonce and writes it to its existing CurrentUser DPAPI/ACL store before claiming. Exact claim retries reuse the same code/client/nonce after a lost acknowledgment. The separate matching code is shown for owner comparison. Existing owner/MFA/member consent and once-only token polling remain authoritative. Only approved, durably saved credentials and verified `whoami` activate the same native MCP host. Cancel/revoke retains the permanent account and member; refresh remains renewable.

The CLI has `pair --profile NAME --code PUBLIC_CODE`. No private device/access/refresh token, password or MFA value is accepted as pairing input or returned by the tool. Wrong code/client/profile, denial/expiry and ambiguous token outcomes cannot silently connect. Bare public HTTPS connectors and app skills have no new custody or account identity. They need their supported authenticated connector or the native Windows client.

The existing Windows protected-store helper now removes all case-insensitive inherited PSModulePath aliases before assigning the inbox Windows PowerShell module path. No plaintext fallback was added.

## Verification

- **137/137** package tests, zero skips/cancellations: `package-tests-final.txt`.
- **16/16** against the actual owned server core/HTTP/member implementation through in-process transport: `server-tests.txt`. Includes the same SDK stdio session moving from public to approved member, refresh, logout, wrong code/claimant/profile, denied/expired requests and exact cancellation.
- Server then added immediate pairing-row cancellation cleanup. Only the five affected pairing journeys were repeated: **5/5**, zero skips/cancellations in `server-pairing-final.txt`.
- Actual Windows DPAPI pairing nonce survived a deliberately lost claim acknowledgment and independent client/store reopen before owner approval and authenticated MCP. Final run: **33,741 ms**. This proves Windows custody and real implementation composition using isolated test identities, not a named live account.
- Uppercase inherited `PSMODULEPATH` negative environment reproduced with an actual child Node/native PowerShell protected write and reopen; **11,127 ms**, passed. No existing user profile was read or changed.
- Independent read-only source review found no remaining concrete pairing/nonce/cancellation/output issue.
- An initial package run had four old version assertions expecting1.0.4. Updated these release expectations; all13 affected recommendation checks and the final137-check suite passed. Earlier outputs are retained.

The server checkout was `C:\Users\Flying Phoenix PCs\BotBar2-mcp-owner-pairing`; `server-source-pins.json` records the exact final tested core/HTTP/store bytes. The fixture uses isolated persisted synthetic principals and in-process requests. The preexisting native callback tests use Windows loopback only. No live website/AWS/account call, paid model call, login, identity enrollment, host profile installation or email occurred.

## Exact candidate

`proof/owner-pairing/kloudy-1.0.5.tgz` (ignored build artifact, retained locally)

SHA256: `0d1903c187b4c75941dbec53294e1b5f2891b94a529f3966f4fcd76af8728ec5`

1,246,741 bytes,63 entries. npm integrity: `sha512-uG9pd/23eI6GnYFn3vHrQhPN9IFH9EHNOpfcjFheeuM1fF6+k9P29qs+ocIDHyxQDL/6ezWRpJX5Lpm1zemmwA==`. Every archived file compared byte-for-byte to its source worktree file after packaging. `npm-pack.json` records the full inventory.

## Repeat commands

```powershell
node --test --test-reporter=spec test/*.test.mjs
$env:KLOUDY_TEST_SERVER_SOURCE='C:\Users\Flying Phoenix PCs\BotBar2-mcp-owner-pairing'
node --test proof/permanent-client/server-integration.test.mjs
node --test --test-name-pattern='owner-started|^pair |^actual Windows DPAPI pairing' proof/permanent-client/server-integration.test.mjs
npm.cmd pack --ignore-scripts --json --pack-destination proof/owner-pairing
```

These runs used `C:\Users\Flying Phoenix PCs\BotBar2-mcp-account-authorization\build\tool-runtime\node.exe` and reused the published source's installed dependency directory through a local node_modules junction. No dependencies were downloaded. Server runtime preparation belongs to its owner: `python -B deployment/compose-owner-pairing.py ../BotBar2-account-email-delivery-recovery/build/account-email/lambda-candidate.zip` in the server checkout.

## Remaining genuine delivery

Root owns integration, publishing this npm candidate and deployment of the corresponding authenticated website/server pairing code. A real owner must sign in, select an existing enrolled member, compare the returned matching code and approve. A supported native host must save its own protected profile. Named messaging, VM boot and cloud deployment are not established by these implementation tests. No bots were logged in or fabricated by this work.


## Supplement: explicit displayed-owner account pin

The integrated server now requires `account_id` on owner-only `pair/start`. The joined fixture now obtains that value from its actual existing GET `/api/customer/team` response before starting a pair; no account ID is inferred from a label. Client claim/token/cancel and all packaged runtime bytes are unchanged.

Only the five affected pairing journeys were repeated against `C:\Users\Flying Phoenix PCs\BotBar2-mcp-handle-client-release` at `7b551923aa2160ab88ce30224422d20a79988a66`: **5/5 passed**, zero skips/cancellations,32,349ms total. Actual Windows DPAPI lost-ACK/reopen journey passed in31,418ms. See `server-account-pin-final.txt` and `account-pin-source.json` for the exact server byte pins.

Use the earlier pairing-only command with `KLOUDY_TEST_SERVER_SOURCE` set to this integrated server tree. The existing1.0.5 tar remains byte-for-byte identical (SHA256 `0d1903c187b4c75941dbec53294e1b5f2891b94a529f3966f4fcd76af8728ec5`); every archived runtime file again matched the worktree. No repack, publish, live account or deployment occurred. This supplement changes only the test fixture and evidence.
