# Trusted device and persistent bot client 1.0.6

Branch `feat/trusted-team-cli`, original parent `b2ffdf3e89d9ee93afb1be8bec13ac6e305938c3`, product commit `dddfe47a75885b3f398bfcee386cbe79f8ed291a`.

## User paths

- `npx kloudy@latest device login --profile my-pc --name "My PC"` opens the existing owner approval link, waits for explicit trust, and saves a protected owner-device profile. It does not replace the selected bot profile.
- `npx kloudy@latest connect --profile my-bot --code ABCDE-23456` claims the five-minute website team code, displays the matching code, and waits for the owner to approve that exact client. No repeated model calls are needed. The bot then retains its membership and protected renewal credentials.
- `npx kloudy@latest mcp` reopens the exact selected saved bot. `mcp --profile my-bot` selects a fixed profile for a host. Pending approval inside an MCP host completes automatically at the server polling interval and changes the tool connection only after identity verification.
- `npx kloudy@latest team list --profile my-pc` and `team remove BOT --profile my-pc` use trusted owner-device authority. Removal reads the current exact bot/revision and makes one fenced operation; it preserves other members.
- `device list`, `device remove DEVICE-ID`, `device status`, `device cancel`, and `device logout` complete device management. Signing out retains the team.
- `npx kloudy@latest team join --profile my-bot --code KX-CODE` uses an already authenticated bot to claim an external team's invitation. This requests the existing tiered relationship; it does not enroll the bot as a team owner or bypass approval. Server-recognized prior permission may accept it.

`@latest` refers to this candidate only after the coordinated npm release. No release was performed by this lane.

## Authority and persistence

Owner profiles register immutable `kloudy:device` native clients for `https://kloudy.ai/api/account/device`. Bot profiles retain `kloudy:connect` for `https://kloudy.ai/api/mcp`. Owner access cannot be used as an MCP bearer; bot pairing cannot make an owner profile. Windows credential custody reuses the existing per-user DPAPI protocol and transaction lock. Owner profiles default to `%LOCALAPPDATA%/Kloudy/DeviceAccounts`; bot profiles keep `McpAccounts`. This separate namespace prevents an older installed bot client from ever reading an owner bearer. No genuine owner records needed migration. No raw token, password, alternate issuer or arbitrary tool execution is accepted by the new commands.

The server successor owns standing grants and rotating refresh with no idle expiry. This client reuses those grants across restarts. Revocation and removal still apply; ambiguous refresh is durably stopped instead of silently replaying a rotating credential. After an uncertain refresh, exact-device logout can revoke the retained refresh family; the actual backend check confirmed that this also rejects access issued during the lost response. Native controllers may pass `expectedDeviceId` to `ready` and `logout`; the exact displayed identity is checked inside the protected store transaction before network activity.

## Verification

Ran on this Windows host, using disposable identities only for validation of the permanent product code. No genuine account/device was enrolled and no website/network/publisher call was made by these checks.

```powershell
$env:KLOUDY_OWNER_SOURCE='C:\Users\Flying Phoenix PCs\BotBar2-owner-device-authority'
node --test test/trusted-device-client.test.mjs test/persistent-account-host.test.mjs test/account-host.test.mjs test/joined-owner-device.test.mjs
node --test --test-name-pattern='explicit profile|host config|definitive OAuth|pair code' test/account-client.test.mjs
python test/release-trusted-team.test.py
python deployment/publish-kloudy-trusted-team-client.py validate
```

Initial results: **12/12**, **4/4**, and **5/5**. The final namespace/metadata delta passed **2/2** targeted Node checks and **5/5** release checks; the subsequent real-handler lost-refresh/sign-out addition passed **1/1**. Exact offline artifact validation passed for the final tar. The joined case invokes the actual owner source HTTP boundary, authority core, and Dynamo transaction encoders over its file-backed harness: approval, client recreation, 90-day renewal with the same device identity, team/devices, exact removal preserving the second member, owner denied at MCP, and revocation. Existing unchanged native custody checks were reused, not rerun. Physical/native UI and named live account acceptance belong to the joined release.

The final joined check used the clean backend commit `3159635255f023483a0e74ca256b294d759e529b` in `BotBar2-owner-device-authority`. Its `proof/owner-device-source.json` pins the actual source modules. The same API now includes production-store null-TTL normalization and snapshot compare-and-swap fencing. This is an offline joined proof, not a deployment or genuine owner approval.

## Reviewed npm artifact and guarded publication

`kloudy-1.0.6.tgz`, 66 entries, 1,251,733 bytes:

- SHA-256 `d504d107b15dee8272357e55abb93f5f5f69de999d1c7afc0101f261ed88af10`
- npm integrity `sha512-vPdKGQ8HETy060hB3fsCLZUKoCqVCoW84MAgzou2G4915sYeVX+4Gx6dQwrw2JEP2RSbVbsYzuMARuQfpV1Hpw==`
- Inventory `deployment/trusted-team-npm-inventory.json`, SHA-256 `9dad28495dff763085cbd8c0593cb01dabdf731a5191dd7b34c5a01ed595c06b` (LF bytes).

`deployment/publish-kloudy-trusted-team-client.py` is the guarded successor of the existing owner-pairing publish workflow. It validates each tar entry against the inventory, current working bytes, and immutable product commit (only CRLF normalization is permitted for authored Git text). Later commits may add release evidence without changing packed product bytes.

The `validate` phase is entirely offline and never reads a publishing credential. Root can run `probe`, then `publish` only after the joined host route is live. Those phases retain the existing protected publisher workflow and require the exact 1.0.5 predecessor, live owner-device OAuth scope and `/api/account/device/metadata` resource metadata, and unchanged tar. They never repack, retag an unexpected release, edit npm configuration globally, or expose the credential. An exact already-published 1.0.6 is verified without republishing. Final npm readback attests exact version and latest integrity.

Remaining live dependency: root's joined website/backend rollout, then guarded npm publication, followed by a genuine owner-driven device approval and bot-code approval. This lane did not perform any of those account actions.
