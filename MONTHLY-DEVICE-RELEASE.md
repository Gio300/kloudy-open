# Same-device monthly renewal candidate

Product `6989034d00e88fcc61a40b9bd1806e38b8478b72`, parent `9091a46cc1f1348c469c218e68072ed0fc776d1a`; npm 1.0.7. This is the shared owner client packaged by Windows product `4296d12ddc069108f0ee1c39fc5cb1b86299c308`.

`device renew --profile my-pc` starts fresh human approval for the exact retained owner client/grant. `device login` also recognizes a definitive monthly expiry and takes that renewal path. Device codes, refresh and access credentials remain in the existing owner-only DPAPI store. Cancellation does not claim signout. Uncertain token delivery uses exact previous-device evidence and a new human review, without replaying the old refresh. Bot profiles and owner resource isolation remain unchanged.

Proof: six actual shared-client/backend/native-controller functional and CLI cases in the neighboring Windows branch, actual Windows DPAPI lifecycle pass, 4/4 native controller regression, 6/6 trusted-device client regression, and independent bounded code review. No genuine identity or production credential accessed. The terminal backend integration is owned by root; fixture evidence is not a named sign-in.

Artifact `kloudy-1.0.7.tgz`: 66 files, 1,252,890 bytes; SHA-256 `321e17ccc40d4b2b0133f27da6fb5bc438f09e755f2c193191e7d6c11a467871`. Inventory SHA-256 `c58c7507c9930e1c86924cbe38491eef2bf202022fd60649a1e5bfae8a0d5d5d`.

```powershell
python deployment/publish-kloudy-monthly-reauth.py validate
# Root only, after compatible host activation:
python deployment/publish-kloudy-monthly-reauth.py probe
python deployment/publish-kloudy-monthly-reauth.py publish
```

The successor retains the prior protected npm workflow, exact publisher, and token-redaction behavior. It requires exact reviewed 1.0.6 as predecessor and actual owner metadata advertising the 2,592,000-second human window plus same-device renewal. It verifies exact authored tar bytes and rejects a changed existing version. No credential was read and no npm probe/publication was executed in this workstream. The earlier 1.0.6 registry propagation delay must not cause a republish: an unconfirmed readback stops the guard.
