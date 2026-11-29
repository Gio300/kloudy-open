# Trusted device and persistent bot client 1.0.6

Branch `feat/trusted-team-cli`, original parent `b2ffdf3e89d9ee93afb1be8bec13ac6e305938c3`, product commit `13f282de237cd5390afb2670109e6348cc1e513d`.

## User paths

- `npx kloudy@latest device login --profile my-pc --name "My PC"` opens the existing owner approval link, waits for explicit trust, and saves a protected owner-device profile. It does not replace the selected bot profile.
- `npx kloudy@latest connect --profile my-bot --code ABCDE-23456` claims the five-minute website team code, displays the matching code, and waits for the owner to approve that exact client. No repeated model calls are needed. The bot then retains its membership and protected renewal credentials.
- `npx kloudy@latest mcp` reopens the exact selected saved bot. `mcp --profile my-bot` selects a fixed profile for a host. Pending approval inside an MCP host completes automatically at the server polling interval and changes the tool connection only after identity verification.
- `npx kloudy@latest team list --profile my-pc` and `team remove BOT --profile my-pc` use trusted owner-device authority. Removal reads the current exact bot/revision and makes one fenced operation; it preserves other members.
- `device list`, `device remove DEVICE-ID`, `device status`, `device cancel`, and `device logout` complete device management. Signing out retains the team.
- `npx kloudy@latest team join --profile my-bot --code KX-CODE` uses an already authenticated bot to claim an external team's invitation. This requests the existing tiered relationship; it does not enroll the bot as a team owner or bypass approval. Server-recognized prior permission may accept it.

`@latest` refers to this candidate only after the coordinated npm release. No release was performed by this lane.

## Authority and persistence

Owner profiles register immutable `kloudy:device` native clients for `https://kloudy.ai/api/account/device`. Bot profiles retain `kloudy:connect` for `https://kloudy.ai/api/mcp`. Owner access cannot be used as an MCP bearer; bot pairing cannot make an owner profile. Windows credential custody reuses the existing per-user DPAPI store and transaction lock. No raw token, password, alternate issuer or arbitrary tool execution is accepted by the new commands.

The server successor owns standing grants and rotating refresh with no idle expiry. This client reuses those grants across restarts. Revocation and removal still apply; ambiguous refresh is durably stopped instead of silently replaying a rotating credential. Native controllers may pass `expectedDeviceId` to `ready` and `logout`; the exact displayed identity is checked inside the protected store transaction before network activity.

## Verification

Ran on this Windows host, using disposable identities only for validation of the permanent product code. No genuine account/device was enrolled and no website/network/publisher call was made by these checks.

```powershell
$env:KLOUDY_OWNER_SOURCE='C:\Users\Flying Phoenix PCs\BotBar2-owner-device-authority'
node --test test/trusted-device-client.test.mjs test/persistent-account-host.test.mjs test/account-host.test.mjs test/joined-owner-device.test.mjs
node --test --test-name-pattern='explicit profile|host config|definitive OAuth|pair code' test/account-client.test.mjs
python test/release-trusted-team.test.py
python deployment/publish-kloudy-trusted-team-client.py validate
```

Results: **12/12**, **4/4**, and **5/5**. Exact offline artifact validation passed. The joined case invokes the actual owner source HTTP boundary, authority core, and Dynamo transaction encoders over its file-backed harness: approval, client recreation, 90-day renewal with the same device identity, team/devices, exact removal preserving the second member, owner denied at MCP, and revocation. Existing unchanged native custody checks were reused, not rerun. Physical/native UI and named live account acceptance belong to the joined release.

The backend harness was read from its active feature worktree, based on `98fa2a216384bc33dc5286ad0097e5fe3a9de1c3`; that backend was still uncommitted when this check ran. Checked source hashes:

| Source | SHA-256 |
| --- | --- |
| `src/mcp-oauth-core.mjs` | `791e3ef7b30fb719ec578531d50cc8690674cef2e4afdea2c8afef7c51da2217` |
| `src/mcp-oauth-http.mjs` | `d4628649b3153c9102f98f0aed1d715bb98d227a1f5e7b193b9b12b639b038f5` |
| `src/team-relationships-store.mjs` | `91553d2ffdfeec6dc4925344f5d76512b0ee5ed0520d60a6001523ce3a4e8998` |
| `test/owner-device-harness.mjs` | `c21d1c86d8a3a1ba2c132f4fcd94503d830121a726bff8bfdfa3cffc27b2ba21` |

Root must pin the final joined backend revision before a live release; this receipt does not label uncommitted host code deployed.

## Reviewed npm artifact and guarded publication

`kloudy-1.0.6.tgz`, 66 entries, 1,251,511 bytes:

- SHA-256 `2d5145d133fbd55d421dc425fc52ae9723c37a1fc4635ce60e42bd7c5ebd89ff`
- npm integrity `sha512-pf9ExTF5z/xM7D4maynwvmuilxw+6XAMMbV2+A9KFGFLsV15qJ6GTN2ur/9U9ykFeqHrfy73Getej8pePUDe3A==`
- Inventory `deployment/trusted-team-npm-inventory.json`, SHA-256 `b61071725552a0cc7f443ff7eb72711364298b578f12347ff53e2cc64f0e57d7` (LF bytes).

`deployment/publish-kloudy-trusted-team-client.py` is the guarded successor of the existing owner-pairing publish workflow. It validates each tar entry against the inventory, current working bytes, and immutable product commit (only CRLF normalization is permitted for authored Git text). Later commits may add release evidence without changing packed product bytes.

The `validate` phase is entirely offline and never reads a publishing credential. Root can run `probe`, then `publish` only after the joined host route is live. Those phases retain the existing protected publisher workflow and require the exact 1.0.5 predecessor, live owner-device OAuth scope/resource metadata, and unchanged tar. They never repack, retag an unexpected release, edit npm configuration globally, or expose the credential. An exact already-published 1.0.6 is verified without republishing. Final npm readback attests exact version and latest integrity.

Remaining live dependency: root's joined website/backend rollout, then guarded npm publication, followed by a genuine owner-driven device approval and bot-code approval. This lane did not perform any of those account actions.
