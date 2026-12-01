# v0.9.22 → v0.9.23 任务台账

> **2026-12-01 23:15 已发布 v0.9.23**（commit `d971220`，tag `v0.9.23`，GitHub Release 9 个资产）。
> 本台账记录的 v0.9.22 阶段任务与 v0.9.23 验收结果都在这一版里；发布后工作树干净。

> 状态取值：未开始 / 进行中 / 待验证 / 通过 / 阻塞 / 延期 / 不适用（实施计划 §11.2）。
> 证据列指向代码位置、测试名或本目录下的报告文件。

## 阶段 0：开发准备与基线冻结

| ID | 优先级 | 任务 | 状态 | 证据 |
|---|---|---|---|---|
| PRE-01 | P0 | 确认基线提交与工作区状态 | 通过 | `BASELINE.md` §1（HEAD `a874ed6`，工作区干净） |
| PRE-02 | P0 | 备份 Host 状态文件 | 通过 | `BASELINE.md` §2（`backups\TS7-DSH-Remote\20261201-193158\state.json`） |
| PRE-03 | P0 | 盘点凭据与敏感残留 | 通过 | `BASELINE.md` §3 |
| PRE-04 | P1 | 建立任务追踪表 | 通过 | 本文件 |
| PRE-05 | P1 | 冻结 v0.9.21 基线数据 | 通过 | `BASELINE.md` §4 |
| PRE-06 | P1 | 明确产品决策项 | 通过（待用户确认） | `DECISIONS.md` |

## 阶段 1：v0.9.22 安全加固与发布收口

| ID | 优先级 | 任务 | 状态 | 证据 |
|---|---|---|---|---|
| SEC-01 | P0 | 组密钥哈希存储与旧状态迁移 | **通过** | `host/lib/group.js`（`hashToken` / `tokenMatches` / `members`）、`host/lib/state.js`（`migrateGroupAuth`）、`host/lib/index.js:69-78`；测试 `host/test/group.test.js`（新增 2 例）、`host/test/state-migration.test.js`（3 例）；`SECURITY-RESULT.md` §SEC-01 |
| SEC-02 | P0 | Peer 会话与资源权限隔离 | **通过** | `host/lib/server.js`（`peerScopeRoot` / `peerInScope` / `peerVisible` / `assertOwnerOnly`）、`host/lib/routes/sessions.js`（统一前置断言 + 待办/代答/订阅 403）、`host/lib/routes/workspaces.js`、`host/lib/routes/connections.js`；测试 `host/test/server.test.js` 新增 2 条矩阵用例；`SECURITY-RESULT.md` §SEC-02 |
| SEC-03 | P1 | Android 网络策略统一与明文旁路修复 | **通过（代码 + 编译 + 策略单测；真机待验）** | `android/.../data/DirectRequest.kt`（新增）、`notify/ApprovalActionReceiver.kt`（改走 DirectRequest）、`AndroidManifest.xml:25-29`（去掉 `usesCleartextTraffic`）；`NetworkPolicyTest` 7 例 + `testDebugUnitTest` 93 例全过 |
| SEC-04 | P1 | Keystore 降级行为与敏感残留清理 | **通过（代码 + 单测；真机待验）** | `data/SecureStorage.kt`（`writer()` / `reportBlocked()` / 迁移先写后删）、`data/HostStore.kt`（`save`/`setActive` 返回 false）、`data/RunLog.kt`（logcat 包 runCatching）、`ui/screens/SettingsScreen.kt`（警告条）；测试 `SecureStorageTest` 新增 1 例；`.tmp/` 残留已移到仓库外备份目录；卫生断言新增 2 条 |
| REL-01 | P1 | Release 三包签名门禁 | **通过** | `tools/verify-release.mjs`（新增，19 项检查）、`tools/gates.mjs` G16、`tools/release.mjs` gates 步骤；v0.9.22 实测：三包同一证书 `77fb15ff…`、`versionCode 43` |
| REL-02 | P1 | SHA256SUMS 强一致 | **通过** | `tools/verify-release.mjs` R03/R04：`SHA256SUMS-0.9.22.txt` 8 行、覆盖全部必需产物、哈希逐个一致；0.9.21 的缺行问题被同一门禁当场抓到 |
| DOC-01 | P1 | 文档状态与测试计数校正 | 进行中 | `README.md`、`docs/TESTING.md`、`docs/ROADMAP-STATUS.md`、`docs/HANDOFF.md`、`docs/API.md`、`docs/releases/v0.9.22/TEST-RESULT.md` |
| REL-03 | P1 | 形成 v0.9.22 候选包与验证记录 | **通过（产物就绪，未提交/未发布）** | `dist/dsh-mobile-bridge-0.9.22.tgz`、六个 APK、`dist/SHA256SUMS-0.9.22.txt`；`node tools/verify-release.mjs` → PASS 19 项；`docs/releases/v0.9.22/RELEASE-VERIFY.md` |

## 阶段 2：v0.9.23（真实环境验收）

| ID | 优先级 | 任务 | 状态 | 阻塞条件 |
|---|---|---|---|---|
| AND-01 | P1 | Android 构建与单测复跑 | **通过（提前完成）** | 已跑 `:app:assembleDebug` + `:app:assembleRelease` + `testDebugUnitTest` → 93 例全过（见 `TEST-RESULT.md`） |
| DEV-01 | P1 | 目标版本真机验收矩阵 | **部分（API 层全绿）** | 0.9.22 宿主上跑 `tools/acceptance.mjs`：**13 通过 / 0 失败 / 10 跳过**（跳过项全是需真机）；`--only A7 --approvals` 另测通过（plan-review 卡 + 代答，计划 1449 字）。报告：`docs/ACCEPTANCE-RESULT-2026-12-01.md`、`-A7.md`。**真机已补 3 项**：A15（归档就地取消）、A19（锁屏通知）、A10（断线重连 4 秒恢复）在 0.9.22 APK 上实测通过，记录见 `docs/releases/v0.9.23/DEVICE-ACCEPTANCE.md`；同时验证了"App 覆盖升级不需要重新配对"。**同批补测 A9**（240×160 图片全屏查看器，截图 `docs/evidence/a9-viewer-0.9.22.png`）。**A11/A12 也通过**（关 Wi-Fi 4 秒切 tailnet、恢复 6 秒切回 LAN，两台主机都是）。**A5/A5b 也通过**（临时切 `workspace-write` 后脚本代答：allow-once 文件落地、reject 未落地；预设已还原）。**A6 也通过**（桌面先答 → 卡片 44 秒后消失、越界写被拒；脚本全程未调用 `/api/approvals`）。至此设备侧 7/7 全过，A18 记 NOT_APPLICABLE |
| HOST-01 | P1 | DSH 宿主真实加载与兼容性验证 | **通过（G00 + 探针）** | 重启后 `/health` = 0.9.22；`/api/setup/state.compatibility` → `ok=true`、`宿主接口齐全`；面板目视未复核（`BRIDGE_PORT` 修复后没再截图）；完整记录见 `docs/releases/v0.9.23/HOST-ACCEPTANCE.md` |
| COL-01 | P1 | 双 PC 协作组端到端测试 | **通过（HTTP 层）** | 2026-12-01 22:05 两机实测：建组/成员凭据握手/派活（会话在协作工作区里跑出「收到」）/产物写入与取回（`collab-e2e-*.txt` 16 字节）；负向 5 项全 403（协作根外建会话 `collab/forbidden`，待办/邀请码/建工作区/事件流 `auth/forbidden`）。记录见 `docs/releases/v0.9.23/COLLAB-ACCEPTANCE.md`。agent 侧工具链在重启后也通过：`collab peers/delegate/files/fetch` 四步闭环（delegate 8 s、取回 22 字节并本机复核） |
| NET-01 | P1 | 历史分页 / SSE / Tailscale 首授权 | **部分** | SSE 鉴权已验（A21：无 token/伪造 token 均 401）；事件流在真实宿主上可用（A4 一轮 6188 ms 落盘）。**分页已验**：真实宿主上 `maxMessages=5&beforeSeq=…` 翻页不重不漏、`maxMessages` 夹到 200（`docs/releases/v0.9.23/NETWORK-ACCEPTANCE.md`，另有 4 例单测）。**未验**：断线重连、Tailscale 首授权与跨 tailnet 协作 |

## 阶段 3：v0.9.24（工程质量）

| ID | 优先级 | 任务 | 状态 | 备注 |
|---|---|---|---|---|
| STA-01 | P2 | `BridgeRepository` 状态机测试 | **部分完成（14/15 事件族 + 投影决策层）** | `data/SessionEvents.kt`：会话增删改、status 翻转、activity 重排、归档 vs 删除、delta 准入/截断、快照助手正文、pending 关闭、error 保留、notice 分类；`data/StateProjection.kt`：当前主机解析、归档横幅判定。测试 `SessionEventsTest` 17 例 + `StateProjectionTest` 5 例。**唯一缺口**：`hello`（连接状态机，牵 `ConnectivityManager`，不是纯函数，留给真机/人工）。`sync()` 的字段搬运本身仍留在 Repository（无分支可测） |
| STA-02 | P2 | `BridgeClient` 序列化测试 | **通过** | 新增 `data/RequestBodies.kt`（11 个 body 拼装函数，全部字段过编码器）+ `RequestBodiesTest` 13 例；`BridgeClient` 里不再有内联 `buildString` |
| CI-01 | P2 | Android 构建与单测进入 CI | **待验证** | `.github/workflows/ci.yml` 新增 `android` job（temurin 17 + setup-android + `testDebugUnitTest` + `assembleDebug` + 上传报告）；本机无法执行 GitHub Actions，需首次 push 后看运行结果 |
| DOC-02 | P2 | 文档数字自动化 | **通过** | 新增 `tools/check-doc-counts.mjs`（静态统计 host/Android 用例数与模块数，核对 5 份文档的 10 处声明）+ 门禁 G17 + CI step；接入后立刻发现 5 处漂移并已修 |
| UI-01 | P2 | 面板端口配置修复 | **通过（客户端逻辑 + 渲染测试；需重启宿主后目视）** | `client-src/panel.mjs`：默认端口 + localStorage 记住上次地址 + 候选地址回退；`components.mjs` 的「桥接地址」输入（`bridgeBase` 未传时不渲染，保持旧调用方兼容）；测试 `client-render.test.js` 新增 1 例 |
| LINT-01 | P2 | 静态检查与异常可观测性 | **部分完成** | 新增门禁 **G18** `tools/check-imports.mjs`：264 条导入逐个解析（相对路径必须存在，host 侧不许出现非 `node:` 裸模块——零依赖是硬约束，`node --check` 查不出来）；`RunLog` 的 logcat 写入已包 `runCatching`；静默失败改成带码的 `RunLog.error`。**新增 G21 House rules**（`tools/check-house-rules.mjs`，零依赖）：host/lib 不许 `console`、松散相等（`== null` 除外）、`var`、`process.exit`，空 `catch` 必须写注释；已验证它对四种违规都会失败。**未做**：真正的 ESLint / ktlint（需新增依赖与存量清理，收益递减） |
| DOC-03 | P3 | v1.0 交付文档（安装/升级/诊断/限制/准入） | **通过** | 新增 `docs/UPGRADE.md`（含 0.9.21→0.9.22 组凭据迁移与回滚）、`docs/DIAGNOSTICS.md`（三分钟定位 + 错误码速查 + 提问模板）、`docs/KNOWN-LIMITATIONS.md`（按"设计内/待决策/缺陷/未验证"分类）、`docs/releases/v1.0.0/RELEASE-ACCEPTANCE.md`（准入清单，如实标注阻塞项）；README 文档地图已指向全部四份 |
| DOC-04 | P3 | 文档站内链接门禁 | **通过** | 新增 `tools/check-doc-links.mjs`（G19，64 篇文档 / 51 条链接 + 锚点校验），已进 `gates.mjs` 与 CI |
| OBS-01 | — | 观测：host 套件出现过一次偶发失败 | 待观察 | 2026-12-01 20:43 那次运行 202 例中 1 例失败，随后连续 3 次运行 201 过 / 0 失败；没捕获到用例名。若再复现，优先看 `server.test.js` 的端口取用与 `tailscale.test.js` 的子进程计时 |
