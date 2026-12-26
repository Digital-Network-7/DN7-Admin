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

| Role            | Access                                                                                          |
| --------------- | ----------------------------------------------------------------------------------------------- |
| Observer        | Account totals, terminal and Relay control state, Agent availability and read-only node budgets |
| Account support | Overview, masked account records, suspension and restoration                                    |
| Auditor         | Overview and audit history                                                                      |
| Administrator   | All views, node admission, personal memberships and changes to other operators' access          |

The overview shows terminal and file Relay control links separately. Agent control can stay available after new pairing closes. Pairing needs an unused installation slot with valid enrollment and control credentials. The online count describes existing connections. These observations do not guarantee admission for a particular request.

Forward both `X-DN7-Overview-Services: 1` and `X-DN7-Overview-Health: 1` through the private proxy for `GET /admin/v1/overview`. Older reports keep their original layout. With a legacy report, file Relay, Agent control and new pairing show **Unknown** because older builds used the Agent flag inconsistently.

The optional **Relay admission** panel shows whether each connected Relay reports accepting new tasks. A connection can stay up after admission stops or the signal expires. A connection without negotiated reporting shows **Unknown**. Each request still requires authorization.

**Local time checks** cover Agent history timestamps and metering date assignment only. A pass does not establish service availability, UTC accuracy, billing or backup health. If either is paused, verify server UTC against an independent trusted source and follow the [Server time checks](https://github.com/Digital-Network-7/DN7-Server/blob/main/docs/agents.md). Refresh to read the current state.

The read-only [Standby](https://github.com/Digital-Network-7/DN7-Server/blob/main/docs/admin.md#standby-counts) page separates connected Relays and confirmed devices from persisted assignments. It shows handovers, missing successors, retired nodes and the next switch in Beijing time. It exposes no device, owner, IP address or connection identifiers.

All operator roles have a read-only [Networks](https://github.com/Digital-Network-7/DN7-Server/blob/main/docs/networks.md) view. Counts distinguish plan eligibility, freezes by region or quota, account suspension and outstanding Relay updates. This view exposes no network names or device details. Forwarding is disabled.

To manage [personal access](https://github.com/Digital-Network-7/DN7-Server/blob/main/docs/membership.md), choose the plan in an active account's row. Verify the masked account and current UTC dates. Select Pro or Ultra and an end time within one calendar year, or end an existing paid term by choosing Free. Replacing a plan takes effect immediately and discards the unused term. Select a reason and confirm the decision. These actions involve no payment or automatic renewal.

Each decision uses the current membership revision and its own idempotency key. If a term expires while saving, wait for the response. A late response cannot close another account's editor. The console never automatically repeats a write. If a change fails or another tab has updated the membership, review the refreshed account and audit history before making another decision.

**Suspending a user ends their logins, terminal sessions and file transfers, and permanently retires all existing Agent installations.** Restoring access preserves saved hosts. The user must sign in again and enroll fresh Agent installations. Changing an operator's access ends that operator's sessions. Each edit needs a reason and confirmation. Refresh before retrying an interrupted edit.

Audit entries, membership terms and last-checked times use `YYYY-MM-DD HH:mm:ss UTC` in both languages, regardless of browser time zone. The next standby switch remains explicitly labeled in Beijing time.

Server enforces roles, revisions and atomic audit writes. The console keeps SSH credentials, host details and terminal content out of operator views. This local integration build follows the system light or dark scheme. Multi-factor authentication, external audit retention, payments, orders and support workflows remain planned.

## Review the node budget

Open **Node budget** to check the last reported admission state and a provider snapshot. The estimate describes physical bytes billed to one Relay node. Personal usage measures a different quantity and cannot supply these counters. When Server has no budget configured, the console shows that it is off.

1. Verify the Relay ID, provider billing interval and aggregate billing rate. Convert the provider’s timestamps to UTC, including milliseconds where available. Billing periods can cross calendar-month boundaries.
2. Choose **Update snapshot**. Supply the confirmed byte total, a conservative upper bound for unreported traffic and outstanding commitments. Enter unsigned whole bytes with no separators. The observation must be later than the latest accepted observation and any lock or restart. Within one billing period, reported coverage and confirmed bytes cannot move backwards.
3. Check the submitted values on the review screen. Available capacity at observation subtracts the reported and outstanding amounts and the safety reserve from the limit, floored at zero. It is a point-in-time estimate. Verify the provider figures before selecting a reason and confirming.
4. The last lock reason describes the original event. Check the current snapshot separately. If it qualifies, the node remains locked until an administrator chooses **Resume admission**. Refresh an expired reading before acting. **Start draining** blocks new admissions. Existing traffic can stop before the displayed cutoff, and a later reading cannot extend the drain. **Lock node** may interrupt active terminals and file transfers.

Only administrators can change the budget. Each decision uses the current version, a fresh idempotency key, a reason and explicit confirmation. The console checks the latest state after submitting. A confirmed save remains accepted if this check fails. Use **Refresh** to read the current state. If Server rejected the decision, review the reason. If the write response is missing or invalid, verify the latest snapshot and audit records before acting again. Writes are never automatically repeated.

## Verification

Build the matching Server with `cargo build --locked --bin dn7-server --example admin_budget`. The [budget suite](tests/budget.spec.mjs) starts an additional temporary role with no authorized SSH targets. Set `DN7_BUDGET_FIXTURE` if the example binary is outside the `examples` directory next to Server. It verifies operator permissions, conflicts, drain cutoffs, malformed responses and a dropped write response in both browsers. These checks cover the management plane only.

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
