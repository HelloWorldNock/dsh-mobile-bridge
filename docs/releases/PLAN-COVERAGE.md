# 实施计划覆盖表

> 把 `0-规划及命令/TS7_DSH_Remote_开发实施计划.md` 里的每个任务 ID 对照到当前状态与证据。
> 状态口径同计划 §11.2：未开始 / 进行中 / 待验证 / 通过 / 阻塞 / 延期 / 不适用。
> 更新时间：2026-12-01（基线 v0.9.22，工作树含 v0.9.23 / v0.9.24 的改动）。

## 阶段 0：开发准备

| ID | 任务 | 状态 | 证据 |
|---|---|---|---|
| PRE-01 | 基线提交与工作区状态 | 通过 | `v0.9.22/BASELINE.md` §1 |
| PRE-02 | 备份 Host 状态文件 | 通过 | 同文件 §2（备份在仓库外，含 SHA-256 与恢复步骤） |
| PRE-03 | 盘点凭据与敏感残留 | 通过 | 同文件 §3；残留已移到 `backups/TS7-DSH-Remote/residue-*` |
| PRE-04 | 任务追踪表 | 通过 | `v0.9.22/TRACKING.md`（每轮更新） |
| PRE-05 | 冻结基线数据 | 通过 | 同文件 §4 |
| PRE-06 | 明确产品决策项 | 通过（待用户确认） | `v0.9.22/DECISIONS.md`（R17 短期边界 / A18 实验 / R27 延后） |

## 阶段 1：v0.9.22 安全与发布

| ID | 任务 | 状态 | 证据 |
|---|---|---|---|
| SEC-01 | 组凭据摘要存储与迁移 | 通过 | `group.js`（`tokenMatches`/`members`）+ `state.js`（`migrateGroupAuth`）；`group.test.js`、`state-migration.test.js`；`v0.9.22/SECURITY-RESULT.md` |
| SEC-02 | Peer 资源边界 | 通过 | `server.js`（`peerScopeRoot`/`peerInScope`/`assertOwnerOnly`）+ 三处路由；`server.test.js` 新增 2 条矩阵用例 |
| SEC-03 | Android 网络策略统一 | 通过 | `DirectRequest.kt`、`ApprovalActionReceiver`、`BridgeClient.pair` 均过 `NetworkPolicy`；`BridgeClientPairPolicyTest` |
| SEC-04 | Keystore 降级与残留清理 | 通过 | `SecureStorage.writer()` 拒绝明文写；设置页警告；`/tmp` 残留迁出；卫生断言 |
| REL-01 | Release 三包签名门禁 | 通过 | `tools/verify-release.mjs`（G16，19 项） |
| REL-02 | SHA256SUMS 强一致 | 通过 | 同上门禁 R03/R04；0.9.21 缺 tsnode 的问题被它当场抓到 |
| REL-03 | v0.9.22 候选包与验证记录 | 通过 | `dist/` + `v0.9.22/RELEASE-VERIFY.md` |
| DOC-01 | 文档状态与计数校正 | 通过 | 见下方 DOC-02；`v0.9.24/DOCS-CONSISTENCY.md` |

## 阶段 2：v0.9.23 真实环境验收

| ID | 任务 | 状态 | 证据 |
|---|---|---|---|
| AND-01 | Android 构建与单测 | 通过 | `testDebugUnitTest` 93 例；`assembleDebug`/`assembleRelease` 成功 |
| DEV-01 | 真机矩阵 A0–A21 | **通过（A6 除外）** | A5/A5b（`ACCEPTANCE-RESULT-2026-12-01-A5.md`）、A9/A10/A11/A12/A15/A19（`v0.9.23/DEVICE-ACCEPTANCE.md`）；A6 无脚本；A18 NOT_APPLICABLE |
| HOST-01 | 宿主真实加载与兼容性 | 通过 | `v0.9.23/HOST-ACCEPTANCE.md`（`/health` 0.9.22、`compatibility ok`） |
| COL-01 | 双 PC 协作组 | 通过 | `v0.9.23/COLLAB-ACCEPTANCE.md`（HTTP 12 项 + agent 侧 4 步） |
| NET-01 | 分页 / SSE / Tailscale | **部分** | 分页实测 + 单测、SSE 鉴权（`v0.9.23/NETWORK-ACCEPTANCE.md`）；Tailscale 跨网段未验（A11/A12 已验同 tailnet 切换） |

## 阶段 3：v0.9.24 工程质量

| ID | 任务 | 状态 | 证据 |
|---|---|---|---|
| STA-01 | `BridgeRepository` 状态机测试 | **通过（14/15 事件族 + 投影决策）** | `v0.9.24/STATE-MACHINE-TESTS.md`；`SessionEventsTest` 17 例、`StateProjectionTest` 5 例 |
| STA-02 | `BridgeClient` 序列化测试 | 通过 | `RequestBodies.kt` + `RequestBodiesTest` 13 例 |
| CI-01 | Android 进 CI | **待验证** | `.github/workflows/ci.yml` 已加 `android` job；`v0.9.24/CI-RESULT.md` 记录本机等价验证，等待首次 push |
| DOC-02 | 文档数字自动化 | 通过 | `check-doc-counts.mjs`（G17） |
| UI-01 | 面板端口 | 通过 | `panel.mjs` 的 `bridgePort()` + localStorage + 「桥接地址」输入；`client-render.test.js` 回归例 |
| LINT-01 | 静态检查与可观测性 | **通过（零依赖版）** | `check-imports.mjs`（G18）、`check-house-rules.mjs`（G21）；`RunLog` 与静默 catch 已处理 |

## 阶段 4：v1.0.0 交付

| 项 | 状态 | 证据 |
|---|---|---|
| 安装与首次使用（§7.1） | 通过 | `docs/INSTALL.md` |
| 升级 / 迁移 / 回滚（§7.2） | 通过 | `docs/UPGRADE.md` |
| 安全与凭据管理（§7.3） | 通过 | `docs/SECURITY.md`、README 安全模型 |
| 故障诊断（§7.4） | 通过 | `docs/DIAGNOSTICS.md` + `tools/diagnose.mjs`（G20） |
| 正式交付物（§7.5） | 通过 | `dist/`（tgz + 三包 release + SHA256SUMS） |
| 准入条件（§7.6） | **部分** | `v1.0.0/RELEASE-ACCEPTANCE.md`：代码/文档就绪，缺 A6 与"打 tag / 发 Release"动作 |

## 跨阶段要求（§8）

| 要求 | 状态 | 证据 |
|---|---|---|
| 资源访问同时校验身份与归属 | 通过 | SEC-02；`server.test.js` 负向矩阵 |
| Peer 权限在 API 层强制 | 通过 | 同上（不依赖 UI 隐藏） |
| 文件路径规范化、防穿越 | 通过 | `assertInCollabRoot` / `resolveWorkspaceFile`；协作文件用例 |
| 组密钥只存摘要 | 通过 | SEC-01 |
| 修复安全问题时同步加负向测试 | 通过 | SEC-01/02 各自带负向用例 |
| 未执行项标"未验证" | 通过 | 各验收文档的"未覆盖"小节 |

## 结论

- **计划里能在这台机器上完成的任务，已经全部完成或到"待验证"**（仅 CI 首次运行、A6、打 tag 三类需要外部动作）。
- 尚未完成的都是**需要外部条件或授权**：GitHub Actions 首次运行、A6（桌面点按）、发布动作（commit/tag/Release）、以及 Tailscale 跨网段的长时观察。
