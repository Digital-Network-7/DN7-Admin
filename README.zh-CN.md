<p align="center">
  <a href="https://github.com/Digital-Network-7/.github/blob/main/profile/README.zh-CN.md"><img src="https://raw.githubusercontent.com/Digital-Network-7/.github/main/profile/assets/DN7.svg" alt="DN7" width="72" height="72"></a>
</p>
<h1 align="center">DN7 Admin · 运营管理后台</h1>
<p align="center">
  <a href="README.md">English</a> · <strong>简体中文</strong>
</p>

DN7 Admin 是 DN7 Server 的运营管理后台。当前版本使用独立的 HTTPS 来源和管理员身份，可在本机查看真实账户、Relay 与 Agent 状态。管理监听默认关闭。

## 本地启动

准备 Node.js 24.17 及以上的 24.x 版本、npm、OpenSSL 和本机 [DN7 Server](https://github.com/Digital-Network-7/DN7-Server)。两个进程应放在可信测试机上。

1. 按照 [Server 管理员配置](https://github.com/Digital-Network-7/DN7-Server/blob/main/docs/admin.zh-CN.md)离线创建首位系统管理员，将 `admin.json` 放入私有目录。使用示例监听地址 `127.0.0.1:18701` 和来源 `https://admin.localhost:5174`。启动 Server 时传入 `--admin-dir`。
2. 在本仓库执行下方命令。本机证书有效期为一天，脚本拒绝覆盖已有目录，保留系统信任设置。已有受信任证书时可跳过 `cert:local`，将 `DN7_ADMIN_TLS_DIR` 指向私有目录，其中包含适用于 `admin.localhost` 的 `server.pem` 和仅所有者可读的 `server.key`。
3. 使用隔离的浏览器配置打开[本机后台](https://admin.localhost:5174)，核对证书后再输入测试账户。自定义端口时，分别将 `DN7_ADMIN_PORT` 和 `DN7_ADMIN_UPSTREAM_PORT` 与来源和管理监听端口对齐。

```sh
npm ci --ignore-scripts
npm run cert:local
npm run build
npm run preview
```

日常开发使用 `npm run dev`。[Vite 代理](vite.config.ts) 仅接受指定 Host，将 `/admin/v1/` 转发到本机回环地址。不要对外开放。管理登录使用独立的 HttpOnly Cookie，应用不向浏览器存储写入凭据。

## 权限和操作

| 角色       | 权限                                            |
| ---------- | ----------------------------------------------- |
| 观察员     | 账户统计、终端与 Relay 控制状态、Agent 在线情况 |
| 账户支持   | 概览、脱敏账户、暂停与恢复                      |
| 审计员     | 概览和审计历史                                  |
| 系统管理员 | 全部页面和其他管理员的权限管理                  |

**暂停用户账户将结束登录和终端访问，并永久撤销已有的全部 Agent 安装。** 恢复后保留已保存的主机，用户需要重新登录并重新配对新安装的 Agent。调整管理员权限会结束该管理员的登录。每次修改均需选择原因并确认。遇到中断，先刷新确认结果。

后台不展示 SSH 凭据、主机详情或终端内容。Server 校验角色与版本，将修改和审计记录放在同一事务内。当前仅用于本机联调。后续计划包括多因素认证、外部审计留存、订阅、订单、客服反馈、流量核算和节点维护。节点排空流程将在在线会话数归零后允许下线。

## 验证

```sh
npm run check
npm test
npm run build
npx playwright install chromium firefox
DN7_SERVER_BIN=/absolute/path/to/dn7-server npm run e2e
DN7_SERVER_BIN=/absolute/path/to/dn7-server DN7_BROWSER=firefox npm run e2e
```

[浏览器测试](tests/operator.spec.mjs)会创建独立的临时 Server 数据库、管理员、用户和 HTTPS 监听。覆盖双语切换、权限变更、暂停和恢复后的用户登录、审计记录、窄屏与无障碍检查。[CI](.github/workflows/ci.yml) 固定 Server 提交构建验证。

## 相关项目

[DN7 Server](https://github.com/Digital-Network-7/DN7-Server/blob/main/README.zh-CN.md) · [DN7 Relay](https://github.com/Digital-Network-7/DN7-Relay/blob/main/README.zh-CN.md)

[查看全部项目](https://github.com/Digital-Network-7/.github/blob/main/profile/README.zh-CN.md) · [提交问题或建议](https://github.com/Digital-Network-7/DN7-Admin/issues)
