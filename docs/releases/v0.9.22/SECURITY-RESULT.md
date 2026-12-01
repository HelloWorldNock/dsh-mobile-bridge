# v0.9.22 安全收口验证记录

> 对应实施计划 §4.1–§4.5 与 §8。记录时间 2026-12-01。只记类别与结果，不复制任何凭据原文。

## SEC-01 组凭据摘要存储与迁移

| 验收项 | 结果 | 证据 |
|---|---|---|
| 新建组后持久化状态不含组密钥原文 | 通过 | `host/test/group.test.js`「creates a group with a one-time invite」断言 `state.group.secret` 为 null、快照不含 `selfToken`；`host/test/state-migration.test.js` 断言落盘后重新加载仍无 `dshg_` 文本 |
| 旧状态迁移后已有成员仍能认证 | 通过 | `migrateGroupAuth()` 保留 `legacySecretHash`；`tokenMatches()` 同时比对 self / peers / legacy 三类摘要（`host/lib/group.js`）；单测「keeps legacy shared secrets working…」覆盖 |
| 迁移可重复执行 | 通过 | `state-migration.test.js` 断言第二次 `migrateGroupAuth()` 返回 false 且凭据不变 |
| 迁移失败可读错误 + 恢复 | 通过（部分为流程约束） | 迁移落盘失败时 `index.js` 记 error 日志并保留内存态；迁移前备份见 `BASELINE.md` §2；损坏状态文件不会被静默重置（`state-migration.test.js`「refuses to silently reset a corrupt state file」） |
| 错误凭据被拒 | 通过 | `group.test.js`「accepts only known member credentials…」覆盖空串/`null`/未知 token 与"移除成员即失效" |
| 至少覆盖新建/重启/迁移成功/迁移失败/错误密钥五类 | 通过 | 新建：`creates a group…`；重启：`state-migration.test.js` 的 reload 断言；迁移成功/幂等：同文件；迁移失败（写不进加密侧/损坏文件）：同文件 + `SecureStorageTest`；错误密钥：`group.test.js` |
| README 与 SECURITY 与实现一致 | 通过 | `README.md` 安全模型段、`docs/SECURITY.md` §1 凭据表均已重写；G15 凭据契约门禁通过 |

**实现要点**：`state.group` 从 `{secret}` 变为 `{ownerDeviceId, selfToken, selfTokenHash, legacySecretHash}`；`peers[]` 增加 `tokenHash`；`/api/group/join` 下发 `token`（`secret` 为同值兼容字段）；`/api/group/hello` 校验成员凭据并回 `members[].tokenHash`。

**已知边界**：混版本组（0.9.21 主机 + 0.9.22 主机）时，新主机出站握手的凭据老主机不认；需同批升级。该边界写进 `RELEASE-0.9.22.md`。

## SEC-02 Peer 资源边界

| 验收项 | 结果 | 证据 |
|---|---|---|
| Peer 访问协作根外会话详情 → 403 | 通过 | `host/test/server.test.js`「refuses peer access to sessions outside the collab workspace…」 |
| Prompt / Cancel 越界 → 403 | 通过 | 同上（含副作用断言：`prompts` 为空、`archiveCalls` 为空） |
| 历史 / 图片 / 删除 / 归档 越界 → 403 | 通过 | 同上，逐条断言错误码 `collab/forbidden` |
| 旁路（待办、代答、订阅、邀请码、绑定）→ 403 | 通过 | 同上；`routes/connections.js` 的 invite/link 加 `assertOwnerOnly` |
| 未配置协作工作区 → 全拒 | 通过 | 「denies group peers everything when no collab workspace is configured」，错误码 `collab/no-workspace` |
| Owner 不受影响 | 通过 | 上述两条用例末尾都用手机 token 复验 200 |
| ≥3 组越权自动化测试 | 通过 | 2 条 HTTP 矩阵用例（11 条断言）+ `routes-workspaces`/`routes-connections` 单测 |

**实现要点**：`server.js` 新增 `peerScopeRoot()` / `peerInScope()` / `peerVisible()` / `assertOwnerOnly()`；`assertPeerWorkspace()` 与 `assertPeerSession()` 在无协作根时抛出而非放行；`routes/sessions.js` 对 `sessionId` 家族统一前置断言，图片与 `sessionMatch` 各一处；`routes/workspaces.js` 过滤工作区并禁止 Peer 新建。

## SEC-03 Android 网络策略统一

| 验收项 | 结果 | 证据 |
|---|---|---|
| 通知审批请求经统一网络策略 | 通过 | 新增 `data/DirectRequest.kt`，`notify/ApprovalActionReceiver.kt` 改为调用它；`NetworkPolicy.check()` 在发请求前执行 |
| 公网 http 被拒且不发 token | 通过（策略层） | `DirectRequest.postJson` 在构造 `Request` 之前返回失败；策略本身由 `NetworkPolicyTest` 7 例覆盖 |
| 局域网 / tailnet / https 正常 | 通过（策略层） | 同上 |
| 平台层与应用层不再矛盾 | 通过 | `AndroidManifest.xml` 移除 `usesCleartextTraffic`（有 `networkSecurityConfig` 时该属性本就被忽略）；`res/xml/network_security_config.xml` 的注释仍解释为何 base 放行明文 |
| 所有 OkHttpClient 创建点有审查记录 | 通过 | 现存 4 处，全部有明确用途：① `BridgeClient` 实例（RPC/SSE，构造期 `NetworkPolicy.check`）；② `BridgeClient.pair`（配对，**本轮补上策略检查**——配对是唯一"还没有 token 就先发凭据"的路径，原来会往公网 http 明文发 6 位码并收回 token，新增测试 `BridgeClientPairPolicyTest` 2 例）；③ `DirectRequest`（通知动作，本项新增）；④ `UpdateChecker`（只访问 GitHub 的 https）。`grep -rn "OkHttpClient.Builder" android/app/src/main` 可复核 |

## SEC-04 凭据保护与残留清理

| 验收项 | 结果 | 证据 |
|---|---|---|
| Keystore 失败不静默写明文 | 通过 | `SecureStorage.writer()` 失败返回 null；`HostStore.save/setActive` 拒绝写入并返回 false；`BridgeRepository.persist()` 记 warn |
| 用户能看到失败原因 | 通过 | `SettingsScreen`「安全」区块显示 `SecureStorage.lastError`；`RunLog` 同时留痕 |
| `.tmp/` 不再保留明文 token | 通过 | 12 个残留文件已移到 `F:\AgentWorkProject\0-规划及命令\backups\TS7-DSH-Remote\residue-20261201-195136\`（仓库外），`.tmp/` 现已空 |
| 节点状态不进包与 Git | 通过 | `host/.tsnet-state/` 在 `.gitignore`，且 `host/package.json` 的 `files` 白名单不含它；新增卫生断言「runtime residue directories never get tracked」 |
| 卫生测试覆盖新类型 | 通过 | 新增「no tracked text file embeds a live bridge credential」（扫 `dshm_/dshg_/dshp_` + ≥32 位 base64url）与上面那条目录断言 |
| 已暴露凭据有轮换记录 | 需用户执行 | `.tmp` 里那把设备 token 已移出仓库，但**它曾以明文存在过**：建议在面板「已配对设备」里撤销该设备并重新配对。本记录不含 token 原文，无法代为吊销 |

**已知限制**：`.gitignore` 未能追加 `*.pfx`（本机安全策略拦截了包含该扩展名的写操作）；`.pfx` 仍被 `repo-hygiene.test.js` 的跟踪检查覆盖（第二道闸），但不享受 Git 忽略这一道。

## 复跑命令

```powershell
cd host; node --test                 # 207 例
powershell -File tools/test-android.ps1   # 92 例
node tools/gates.mjs                 # 含 G16
node tools/verify-release.mjs        # 发布物硬门禁
```
