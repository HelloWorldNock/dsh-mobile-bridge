# 双 PC 协作组端到端验收（COL-01）

> 实施计划 §5.4。执行时间 2026-12-01 22:05–22:15（Asia/Shanghai）。
> 两台机器都跑 **0.9.22**，走局域网直连（`192.168.1.106:48123`），未经过 Tailscale。

## 环境

| 项 | PC-A（本机） | PC-B（对端） |
|---|---|---|
| 主机名 | DESKTOP-Q3LRK9H | DESKTOP-4RR1RU8 |
| deviceId | `G3RNTSW6` | `PFVK46WL` |
| 桥接地址 | `127.0.0.1:48123` | `http://192.168.1.106:48123` |
| 版本 | 0.9.22 | 0.9.22 |
| 协作工作区 | `F:\AgentWorkProject\TS0-1 协作目录` | `E:\AgentWorkPlace\TS0-1 协作工作区` |
| 组 | `grp_73a4ff7a6b`（迁移后的成员凭据模型） | 同组 |

## 结果

| # | 项 | 结果 | 证据 |
|---|---|---|---|
| 1 | 建组与加入 | **通过** | 两机 `state.json` 里同一 `groupId`；PC-A 侧 `peers[0] = PFVK46WL`，`lastSeenAt` 随心跳刷新 |
| 2 | 0.9.22 成员凭据握手 | **通过** | 双方 `peers[].tokenHash` 已就位；PC-A 用 `selfToken` 调 PC-B 的 `/api/group/hello`（心跳）持续刷新 `lastSeenAt` |
| 3 | 跨机身份认证（内容接口） | **通过** | PC-A 用成员凭据 `GET /api/info` → 200，`bridge.version = 0.9.22` |
| 4 | 派活（建会话 + prompt） | **通过** | 在 PC-B 的协作工作区建会话 `session-3c4ecde4…`，prompt「只回复两个字：收到」；拉历史得到 `user:只回复两个字：收到` / `assistant:收到` |
| 5 | 状态同步 | **通过** | `GET /api/sessions/<id>` → `running=false`；`GET /api/sessions` 在 PC-A 视角只返回协作工作区内的会话 |
| 6 | 产物写入与取回 | **通过** | 让 PC-B 在协作工作区写 `collab-e2e-1796134094088.txt`；`GET /api/collab/files` 列出该文件；`GET /api/collab/file` 取回 16 字节，内容 `hello from PC-A` |
| 7 | 协作根之外建会话 | **通过（拒绝）** | 带 `cwd=C:\Windows` 建会话 → **403 `collab/forbidden`** |
| 8 | Peer 读待办 | **通过（拒绝）** | `GET /api/pending` → **403 `auth/forbidden`** |
| 9 | Peer 发邀请码 | **通过（拒绝）** | `POST /api/group/invite` → **403 `auth/forbidden`** |
| 10 | Peer 建工作区 | **通过（拒绝）** | `POST /api/workspaces` → **403 `auth/forbidden`** |
| 11 | Peer 读事件流 | **通过（拒绝）** | `GET /api/events` → **403 `auth/forbidden`** |
| 12 | Peer 看不到本机默认工作区根 | **通过** | `GET /api/workspaces` → `root=null` |

## 复跑命令

```powershell
# 需要两机已组队，且本机 state.json 里有 group.selfToken 与 peers[0]
$env:NO_PROXY='192.168.1.106,127.0.0.1,localhost'   # 本机走代理，局域网地址必须绕过
node $env:TEMP\collab-e2e.mjs
```

## 过程中发现的问题

**`collab.js` 仍在读 `group.secret`**：SEC-01 把共享组密钥换成了"一成员一凭据"，
`collab.delegate` 的出站请求却还取 `group.group?.secret`（迁移后是 `null`），于是每条协作请求都报
「本机还没有加入绑定组」。单测没抓到，是因为 `collab.test.js` 的假 group 还带着 `secret` 字段。

- 修法：出站改用 `group.group.selfToken`（旧内存态兜底 `secret`）。
- 测试：`collab.test.js` 的假 group 同时给 `selfToken` 与 `secret`，断言请求头是 **成员凭据**——
  已确认修复前后行为不同。
- 影响面：只有"agent 通过 `collab` 工具派活"这条路；HTTP 直连（本验收用的方式）一直正常。

## 补测：agent 侧 `collab` 工具（重启宿主后）

22:33 完整重启 DSH（加载修好的 `collab.js`）后，由 PC-A 的 agent 走工具链路：

| # | 动作 | 结果 |
|---|---|---|
| 13 | `collab peers` | 列出 1 台在线：DESKTOP-4RR1RU8（PFVK46WL） |
| 14 | `collab delegate` | 对端会话 `session-cadcf5b1…` **done，8 s**；工作区 `E:\AgentWorkPlace\TS0-1 协作工作区`；回传新增产物 1 个 |
| 15 | `collab files` | 列出 2 个文件（含本次 `agent-collab-20261201.txt`、上一轮的 `collab-e2e-1796134094088.txt`） |
| 16 | `collab fetch` | 拉回本机 `F:\AgentWorkProject\TS0-1 协作目录\agent-collab-20261201.txt`，22 字节，内容 `hello from PC-A agent`（本机复核） |

至此 agent 侧的"派活 → 产物清单 → 取产物"闭环打通。

## G00：宿主内真实加载

| 项 | 结果 |
|---|---|
| `/health` | `{"ok":true,"version":"0.9.22","deviceId":"G3RNTSW6"}` |
| `/api/setup/state.compatibility` | `ok=true`，`summary=宿主接口齐全`（启动探针在真实宿主上跑通） |
| 面板目视 | 修完 `BRIDGE_PORT` 后未再截图复核（用户重启后未回报） |

## 仍未覆盖

- 面板修好后的目视复核（`BRIDGE_PORT` 那处已加回归测试，但真实渲染没再看一眼）。
- Tailscale 跨网段：本次走局域网；跨 tailnet 的路径未验。
- 节点离线/恢复、重复消息、异常断网：未构造。

- 通过 `collab` 工具（agent 侧）派活：需要宿主重启一次以加载修好的 `collab.js`，重启后再跑一轮。
- Tailscale 跨网段：本次走局域网；跨 tailnet 的路径未验。
- 节点离线/恢复、重复消息、异常断网：未构造。
