# v0.9.24 — 修 v0.9.23 引入的三个组凭据问题（安全补丁）

v0.9.23 发布后做了一轮独立代码评审，发现 SEC-01 的"一成员一凭据"实现里有三个口子，
外加一处升级路径的死锁。这一版只修这些，不动别的。

## 一、P0：迁移后的老组会失去互信

`migrateGroupAuth` 给本机生成了新的 `selfToken`，但 `peers[].tokenHash` 是空的；而
`refresh()` 出站只用 `selfToken`。两台 0.9.21 时代建的机器都升级后：A 用新凭据敲 B，B 不认识；
B 反向也一样——而唯一的摘要交换通道 `/api/group/hello` 本身要鉴权，于是**互相 401、重启也不自愈**。

**修法与边界**：这一版不在磁盘上留任何旧密钥副本（那会推翻 SEC-01）。发生这种状态的组，
**需要重新加入一次组**（面板里重新生成邀请码 / 重新加入），之后摘要交换恢复正常。
`docs/UPGRADE.md` §4 已改写：原来写"旧成员还能连、建议整批升级"，那句话只对"尚未升级的老成员入站"
成立，对"双方都已升级"是反的，现已更正并给出重新加入的步骤。

> 今天本机与对端之所以没遇到这个问题，是因为对端在 14:01 重新 join 过一次（`bridge.log` 有记录），
> 摘要就是那次握手换进去的。

## 二、P1：本机凭据被当成了入站凭据

`tokenMatches()` 的候选集里包含 `selfTokenHash`，而心跳会把 `selfToken` 明文发给每个 peer。
结果：任何 peer（以及同网段抓包的人）都握着一把本机永久接受的凭据，`removePeer()` 只删对方
自己那条摘要，撤不掉它手里的这一把——"移出成员即失效"不成立。

**修法**：入站候选集去掉 `selfTokenHash`（本机从不给自己发请求）。现在移出成员 = 那条摘要消失 = 立即失效。

## 三、P1：成员可以替第三方预埋摘要

`refresh()` 合并 `members` 时只检查 `deviceId` 是不是已知 peer，没检查"这条声明是不是它自己的"。
任何成员都能在响应里给另一个成员写一把自己掌握的摘要：被移出后仍可认证，或把任意机器"提"进组。

**修法**：只接受两种声明——对方说自己（`member.deviceId === peer.deviceId`），或**组主**说别人
（`ownerDeviceId === peer.deviceId`）。第三方声明一律忽略。

## 四、P1：Peer 能读到未使用的邀请码

`GET /api/group` 直接把 `snapshot().invite` 返回给任何已鉴权身份，于是刚给
`POST /api/group/invite` 加的 `assertOwnerOnly` 被绕过：成员读一次接口就拿到机主刚生成的码，
可以直接 `POST /api/group/join` 把新机器塞进组。

**修法**：`identity.kind === 'peer'` 时返回 `invite: null`；机主（手机 / 面板）照旧能看。

## 五、测试

- 三处修复各配了会失败于旧实现的用例：邀请码对 Peer 为 `null`、本机 `selfToken` 调
  `/api/group/hello` 与 `/api/sessions` 均 401、非组主替第三方声明摘要被忽略。
- `server.test.js` 的 Peer 用例从"内存明文 secret"迁到**哈希路径**（`peers[].tokenHash`），
  这批用例原本根本覆盖不到新逻辑。
- host 套件：**210 例 / 209 过 / 1 跳过 / 0 失败**。

## 六、升级注意

- 从 0.9.23 升上来：无需操作。
- 从 0.9.21 或更早升上来、且组里有两台以上机器：**升级后重新加入一次组**（见 `docs/UPGRADE.md` §4）。
- 本版未改动 API 字段与错误码；`docs/API.md` 的 Peer 段已补"邀请码对 Peer 不可见"。

## 七、仍未处理（评审里的 P2，留到下个版本）

`SecureStorage` 半迁移早退、`writer()` 成功会擦掉写失败告警、`check-imports` 看不到多行 import、
`verify-release` 不钉证书身份、面板 `api()` 把 HTTP 错误吞成"未响应"——这些已记在
`docs/releases/v0.9.24/REVIEW-FOLLOWUPS.md`。
