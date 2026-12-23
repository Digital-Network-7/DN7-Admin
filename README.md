<p align="center">
  <a href="https://github.com/Digital-Network-7"><img src="https://raw.githubusercontent.com/Digital-Network-7/.github/main/profile/assets/DN7.svg" alt="DN7" width="72" height="72"></a>
</p>
<h1 align="center">DN7 Admin</h1>
<p align="center">
  <strong>English</strong> · <a href="README.zh-CN.md">简体中文</a>
</p>

DN7 Admin is the operator console for DN7 Server. It runs locally with a dedicated HTTPS origin, a separate operator login and real account, Relay and Agent data. The management listener is disabled by default.

## Local setup

Use Node.js 24.17 or later in the 24.x series, npm, OpenSSL and a local [DN7 Server](https://github.com/Digital-Network-7/DN7-Server). Keep both processes on a trusted test machine.

1. Follow [Server operator setup](https://github.com/Digital-Network-7/DN7-Server/blob/main/docs/admin.md) to provision the first administrator offline and create a private `admin.json`. Use the example `127.0.0.1:18701` listener and `https://admin.localhost:5174` origin. Launch the Server with `--admin-dir`.
2. In this repository, run the commands below. The local certificate lasts one day. The script refuses to overwrite an existing directory and leaves the system trust store unchanged. For an existing trusted certificate, skip `cert:local` and set `DN7_ADMIN_TLS_DIR` to a private directory containing `server.pem` and a private `server.key` for `admin.localhost`.
3. Open [the local console](https://admin.localhost:5174) with an isolated browser profile. Verify the local certificate before using test credentials. For dedicated ports, match `DN7_ADMIN_PORT` and `DN7_ADMIN_UPSTREAM_PORT` to the configured origin and listener.

```sh
npm ci --ignore-scripts
npm run cert:local
npm run build
npm run preview
```

Use `npm run dev` for local editing. The [Vite proxy](vite.config.ts) accepts only the configured Host and forwards `/admin/v1/` to loopback. Keep it private. Browser sessions use a dedicated HttpOnly cookie. No credentials are written to browser storage by this app.

## Operating the console

| Role            | Access                                                                 |
| --------------- | ---------------------------------------------------------------------- |
| Observer        | Account totals, terminal and Relay control state, Agent availability   |
| Account support | Overview, masked account records, suspension and restoration           |
| Auditor         | Overview and audit history                                             |
| Administrator   | All views, personal memberships and changes to other operators' access |

To manage [personal access](https://github.com/Digital-Network-7/DN7-Server/blob/main/docs/membership.md), choose the plan in an active account's row. Verify the masked account and current UTC dates. Select Pro or Ultra and an end time within one calendar year, or end an existing paid term by choosing Free. Replacing a plan takes effect immediately and discards the unused term. Select a reason and confirm the decision. These actions involve no payment or automatic renewal.

Each decision uses the current membership revision and its own idempotency key. The console never automatically repeats a write. If a change fails or another tab has updated the membership, review the refreshed account and audit history before making another decision.

**Suspending a user ends their logins, terminal sessions and file transfers, and permanently retires all existing Agent installations.** Restoring access preserves saved hosts. The user must sign in again and enroll fresh Agent installations. Changing an operator's access ends that operator's sessions. Each edit needs a reason and confirmation. Refresh before retrying an interrupted edit.

The console does not display SSH credentials, host details or terminal contents. Server enforces roles, versions and atomic audit writes. This is a local integration build. Multi-factor authentication, external audit retention, payment processing, orders, support requests, traffic accounting and node maintenance remain planned. The future drain workflow will wait for the active session count to reach zero before retiring a node.

## Verification

```sh
npm run check
npm test
npm run build
npx playwright install chromium firefox
DN7_SERVER_BIN=/absolute/path/to/dn7-server npm run e2e
DN7_SERVER_BIN=/absolute/path/to/dn7-server DN7_BROWSER=firefox npm run e2e
```

[Browser tests](tests/operator.spec.mjs) create a disposable Server database, operator accounts, a user and an isolated HTTPS listener. They exercise both languages, role changes, ordinary login after suspension and restoration, membership grants, replacements, expiration settings, concurrent edits, audit records, narrow layouts and accessibility. [CI](.github/workflows/ci.yml) builds an exact Server revision.

## Related projects

[DN7 Server](https://github.com/Digital-Network-7/DN7-Server) · [DN7 Relay](https://github.com/Digital-Network-7/DN7-Relay)

[All DN7 projects](https://github.com/Digital-Network-7) · [Questions and suggestions](https://github.com/Digital-Network-7/DN7-Admin/issues)
