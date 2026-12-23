<p align="center">
  <a href="https://github.com/Digital-Network-7"><img src="https://raw.githubusercontent.com/Digital-Network-7/.github/main/profile/assets/DN7.svg" alt="DN7" width="72" height="72"></a>
</p>
<h1 align="center">DN7 Admin</h1>
<p align="center">
  <strong>English</strong> · <a href="README.zh-CN.md">简体中文</a>
</p>

The administration console for DN7 operators. Its source repository is public. Access to a running console will require an authorized operator account.

> We are planning the first release. No runnable build is available yet.

## Planned features

- Manage accounts, personal subscriptions, orders, and support requests.
- Monitor relay health, active sessions, and traffic usage. Schedule maintenance and drain nodes.
- Manage operator roles and review an audit trail of administrative actions.

## Taking a node offline

An operator requests a drain through DN7 Server, watches the active session count fall, and retires the node when the count reaches zero. This workflow needs node metrics only. The console will not expose SSH passwords, private keys, or terminal contents.

## Related projects

[DN7 Server](https://github.com/Digital-Network-7/DN7-Server) · [DN7 Relay](https://github.com/Digital-Network-7/DN7-Relay)

[All DN7 projects](https://github.com/Digital-Network-7) · [Questions and suggestions](https://github.com/Digital-Network-7/DN7-Admin/issues)
