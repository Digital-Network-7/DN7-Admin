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

| 角色       | 权限                                                              |
| ---------- | ----------------------------------------------------------------- |
| 观察员     | 账户统计、终端与 Relay 控制状态、Agent 在线情况及节点额度只读查询 |
| 账户支持   | 概览、脱敏账户、暂停与恢复                                        |
| 审计员     | 概览和审计历史                                                    |
| 系统管理员 | 全部页面、节点准入、个人会员授权及其他管理员的权限管理            |

概览分别显示终端和文件传输的 Relay 控制连接。新设备配对需要空闲安装位，且注册与控制凭据均有效。即使无法开始新配对，Agent 控制服务仍可能可用。在线数只统计已有连接。这些状态不保证具体操作能够获准。

私有反向代理应为 `GET /admin/v1/overview` 同时透传 `X-DN7-Overview-Services: 1` 和 `X-DN7-Overview-Health: 1`。旧格式保留原布局。部分早期 Server 赋予 Agent 标志不同含义，收到最早的概览格式时，文件 Relay、Agent 控制及新设备配对显示为**未知**。

**Relay 接单状态**分别显示终端和文件控制连接上报的接单情况。停止接单或信号过期时，控制连接仍可能在线。未协商状态上报的连接显示为**未知**。每次请求仍需单独授权。

**本地时间校验**只反映 Agent 历史写入和计量日期归属的时间保护。校验通过不能证明服务已启用、UTC 准确、计费或备份正常。任一项暂停时，请用独立可信来源核准服务器 UTC 时间，参照 [Server 核时步骤](https://github.com/Digital-Network-7/DN7-Server/blob/main/docs/agents.zh-CN.md)检查，再刷新查看最新状态。

[节点待命](https://github.com/Digital-Network-7/DN7-Server/blob/main/docs/admin.zh-CN.md#待命统计)只读页分别展示已连接的 Relay、确认就绪的设备及持久化绑定状态。可查看待确认、缺少接替节点、已退役的设备数量和以北京时间显示的下次切换时间。页面不展示设备、用户、IP 或连接标识。

所有角色均可查看[私网概览](https://github.com/Digital-Network-7/DN7-Server/blob/main/docs/networks.zh-CN.md)。各分区分别统计套餐内、超额冻结、分区冻结和账户暂停的配置，另列 Relay 回执和待重试的变更。只读页面不展示私网名或设备详情。流量转发尚未开放。

在正常账户所在行点击套餐，管理[个人会员](https://github.com/Digital-Network-7/DN7-Server/blob/main/docs/membership.zh-CN.md)。核对脱敏账户和当前会员的 UTC 起止时间。选择 Pro 或 Ultra 时，须指定一个日历年内的到期时间。选择 Free 可立即结束当前会员。更换套餐立即生效，原套餐剩余时间不保留。选择原因并确认后提交。以上操作不扣款，也不自动续费。

每次操作都携带当前会员版本和独立的幂等键。保存期间原会员到期时，请等待提交结果。迟到响应不会关闭其他账户的编辑窗口。后台不会自动重试写请求。如果提交失败或其他标签页已修改会员，请先核对刷新后的账户和审计历史，再决定是否继续。

**暂停用户账户将结束登录、终端和文件传输，并永久撤销已有的全部 Agent 安装。** 恢复后保留已保存的主机，用户需要重新登录并重新配对新安装的 Agent。调整管理员权限会结束该管理员的登录。每次修改均需选择原因并确认。遇到中断，先刷新确认结果。

中英文界面的审计时间、会员起止时间和最近检查时间均使用 `YYYY-MM-DD HH:mm:ss UTC`，不受浏览器时区影响。节点待命页的下次切换时间仍明确标注为北京时间。

Server 校验角色与版本，将修改与审计记录放在同一事务内。后台不展示 SSH 凭据、主机详情或终端内容。当前构建用于本机联调，跟随系统切换浅色与深色。后续计划包括多因素认证、外部审计留存、支付处理、订单与客服反馈。

## 核对节点额度

打开 **节点额度**，查看最近读取的准入状态和供应商快照。估算对象是供应商向单个 Relay 节点计费的物理字节。个人用量的统计口径不同，不能用作这里的读数。Server 没有配置节点额度时，页面会提示未启用。

1. 核对中继 ID、供应商账期和聚合计费速率。将时间转换为 UTC，有毫秒读数时保留毫秒。账期可以跨自然月。
2. 选择 **更新快照**。填写已确认字节数、未上报流量的保守上限和未结清承诺量。使用无符号十进制整数字节，不加分隔符。观测时间必须晚于上次已接受的观测和最近一次锁停或重启。同一账期的覆盖时间和确认量不可回退。
3. 在复核页核对全部数值。观测时可新增额度从上限中扣除已确认、未上报上限、未结清量和安全预留，最低为零。该值仅反映观测时的估算。核对供应商数据后再选择原因并确认。
4. 上次锁停原因仅记录当时的情况，请另行核对当前快照。快照符合条件后，仍需管理员单独选择 **恢复准入**。读数过期时请先刷新。**开始排空** 会拒绝新任务，现有流量可能早于排空截止时间停止，后续快照不能延后截止时间。**锁停节点** 可能中断正在运行的终端和文件传输。

只有系统管理员可修改节点额度。每次决策都使用当前版本、独立幂等键、枚举原因并要求显式确认。提交后控制台复查最新状态。若写入已获确认但后续查询失败，请点击 **刷新** 核对当前状态。若服务端明确拒绝变更，请查看拒绝原因。若写入回执缺失或无效，请先检查节点快照和审计记录，再决定下一步。写操作不会自动重发。

## 验证

在匹配版本的 Server 中执行 `cargo build --locked --bin dn7-server --example admin_budget`。[节点额度测试](tests/budget.spec.mjs)额外启动一个没有获准 SSH 目标的临时角色。示例程序若不在 Server 二进制旁的 `examples` 目录中，可用 `DN7_BUDGET_FIXTURE` 指定路径。两个浏览器均核验权限、冲突、排空截止、异常响应和写入回包丢失。此测试仅覆盖管理面。

```sh
npm run check
npm test
npm run build
npx playwright install chromium firefox
DN7_SERVER_BIN=/absolute/path/to/dn7-server npm run e2e
DN7_SERVER_BIN=/absolute/path/to/dn7-server DN7_BROWSER=firefox npm run e2e
```

[浏览器测试](tests/operator.spec.mjs)会创建独立的临时 Server 数据库、管理员、用户和 HTTPS 监听。覆盖双语切换、权限变更、暂停和恢复后的用户登录、会员授予与替换、到期设置、并发编辑、审计记录、窄屏与无障碍检查。[CI](.github/workflows/ci.yml) 固定 Server 提交构建验证。

## 相关项目

[DN7 Server](https://github.com/Digital-Network-7/DN7-Server/blob/main/README.zh-CN.md) · [DN7 Relay](https://github.com/Digital-Network-7/DN7-Relay/blob/main/README.zh-CN.md)

[查看全部项目](https://github.com/Digital-Network-7/.github/blob/main/profile/README.zh-CN.md) · [提交问题或建议](https://github.com/Digital-Network-7/DN7-Admin/issues)
