# Terminal and MCP account entry: final client candidate

Parent checkpoint26dc43a97c685a766776ed3f9476dabab3599200 adds protected PKCE profiles. This continuation adds the requested signup/login from terminal OR MCP, using the existing owned authority's RFC8628 device flow. Version remains1.0.4 because neither candidate has been published. Exact npm1.0.3 baseline and authored-source limitation remain recorded in published-source.json; no speculative alternate authority was introduced.

Usable client commands:
- `npx kloudy@1.0.4 signup --profile my-bot`
- `npx kloudy@1.0.4 login --device --profile my-bot`, then `status --profile my-bot`
- Same-computer PKCE: `login --profile my-bot`
- `profiles`, `use NAME`, `config --profile NAME`, `logout --profile NAME`, `cancel --profile NAME`
- `mcp` exposes local `kloudy_account` signup/login/status/use/logout/cancel plus public discovery. Owner completion switches the same session to the exact verified member's tools. Configured `mcp --profile NAME` also exposes local recovery and automatically reconnects that saved profile.

The device code stays in encrypted DPAPI storage and HTTPS POST bodies. Only the first-party verification link and matching user code leave through the tool/terminal. Account/password/MFA/owner/member choice stay in the actual website. Starting approval does not connect a member. The protected client verifies whoami and saves custody before reporting connected. A new account's website creation/team/member workflow remains the server owner's responsibility; the client does not invent those records.

Permanent lifecycle: reusable DCR, pinned team/member IDs, optional exact saved profile, independent owner choices, renewable access, and logout that leaves permanent membership intact. Device state survives restarts. Polling writes uncertainty before network; definitive HTTP400 pending/slow_down alone permits a later poll. Unknown/lost response cannot replay a potentially consumed device code: cancel the exact request (also revokes any associated issued grant), then request fresh consent. Expiry, denial and wrong-member selection stay disabled. No automatic bots, host edits, model tasks or loops.

Same-host switching drains earlier actions and never replays them under the next identity. It clears the old inert website-selection attachment and presentation state. A fast host's list-changed notification observes the new tools after the switch fence lowers. Failed upstream tool listing still exposes local account recovery. Existing legacy credential/public behavior and opt-in404 recovery retain their tests.

Restart choice is explicit: bare MCP starts public; `kloudy_account use` resumes a saved member without a new login. For automatic exact-profile restart, use the emitted `mcp --profile NAME` config. This avoids silently applying another host's selected account to preexisting bare public installations. Only current-user Windows protected storage is supported; no plaintext fallback on other OSes.

Exact artifact: device-artifact.json; tarball SHA25679b740552b8545a4cf15fb941dff8d57de4d28d5004fddba6b6b04d40308ba77,1,245,198 bytes,63 files. Every packed byte matches source; no state, token or npmrc packed. Scratch offline install with scripts disabled proved packaged entry version/help, rejected invalid signup profile before network, and retained offline recommendation. Earlier checkpoint tar remains in its separate directory.

Verification using official Node22.23.5:
1. `node --test --test-reporter=tap test/*.test.mjs`:133/133 before final notification-order and HTTP400-only guards. Log device-package-tests.txt.
2. `$env:KLOUDY_TEST_SERVER_SOURCE='C:\Users\Flying Phoenix PCs\BotBar2-mcp-handle-client-release'; node --test --test-reporter=tap proof/permanent-client/server-integration.test.mjs`:11/11. Actual owned server source now91e9fcb0193ddb62b8df52529a0713e4b7e4c46c; individual source hashes pinned. Tests include actual Windows DPAPI pending/reopen/approval/token/SDK authentication/logout. Synthetic owner/member fixtures exercise real composed handlers, not named live accounts. Protocol initialize/public-discovery frames are explicit fixtures; private auth/owner decisions/team tools use production handlers.
3. Final affected check: `node --test --test-reporter=tap --test-name-pattern='only a definitive|terminal signup|explicit local|account recovery|resource|upstream|ambiguous|established-session' test/account-client.test.mjs test/account-host.test.mjs test/remote-resources.test.mjs`:19/19. Covers new HTTP400 guard, immediate notification list, action-drain/no replay, local recovery discovery and original resource/error/reconnect behavior.

Independent read-only reviewer found one local-tool-discovery fallback defect, fixed and reproduced; no remaining concrete authority/journal defect found. No real owner login, bot/member enrollment, device registration, npm credential access/publication, host profile writes, deployment or external calls in this lane (only loopback test callback). Root owns real owner/client approval, verified live device endpoint rollout, and authorized npm publication. This is the complete package candidate for that genuine handoff, not a claim of named bots already connected.
