# New bot profile / retained 1.0.5 client

One focused cross-version case passed, **1/1**, 170 ms, against owned backend `3159635255f023483a0e74ca256b294d759e529b`. Runtime source and npm artifact remain unchanged from `dddfe47a75885b3f398bfcee386cbe79f8ed291a` / reviewed 1.0.6 tar.

The actual 1.0.6 session registered and claimed a pairing through the real account HTTP/core harness, received separate owner approval, and saved the bot profile. The exact original 1.0.5 session then restored that serialized record and selection, verified its current access, renewed after a simulated 90 days, and preserved the same team/bot identity. Finally 1.0.6 reopened the old client's refreshed record without another exchange.

The saved bot schema remains exactly:

`version, client_id, client_device, access_token, refresh_token, expires_at, status, identity`

Identity remains `team_id, bot_id, handle`; selection remains the same profile string. There is **no `kind` field in saved bot records**. The new `kind: bot` field is a public summary only. Owner records live in the separate protected DeviceAccounts namespace.

Old session SHA-256: `f79e2ebcd09f3ca68afcf8e7048563af2d9ae2a48d15a3ca60fd81ae8b9d1d53` from original `kloudy-open-owner-pairing` at `b2ffdf3e89d9ee93afb1be8bec13ac6e305938c3`.

Both versions retain byte-identical `account-store.mjs` (`5be546f4ed876198b533a25b1907a74159599ee206eda24e0d0affbde0f38970`) and `account-protected-state.ps1` (`75bd1365505603eb68ac46c9d21867646ef0ec79b3755267212202cf08f76da4`). Inspection confirms the native helper protects opaque bounded JSON bytes; it has no extra strict profile-kind parser. Existing native custody evidence is reused.

This case used serialized in-memory store snapshots and disposable identities with the real authority handler. It did not rerun DPAPI, access a genuine profile, contact the live service, or modify a kit/runtime.

```powershell
$env:KLOUDY_OWNER_SOURCE='C:\Users\Flying Phoenix PCs\BotBar2-owner-device-authority'
$env:KLOUDY_LEGACY_CLIENT='C:\Users\Flying Phoenix PCs\kloudy-open-owner-pairing'
node --test test/cross-version-bot-profile.test.mjs
```

The legacy module's exact SHA-256 is checked before import. A different retained kit module requires its own source match; this receipt does not silently substitute another version.
