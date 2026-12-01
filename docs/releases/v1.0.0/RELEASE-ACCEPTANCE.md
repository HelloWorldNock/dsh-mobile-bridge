# v1.0.0 发布准入清单（v0.9.22 基线上的现状）

> 对应实施计划 §7.6。**这是 checklist，不是"已通过"声明**：每项都标了当前证据与状态。
> 状态取值：通过 / 部分 / 未验证 / 阻塞（与计划 §11.2 一致）。
> 本文件随每轮更新；当前基线：v0.9.22（`versionCode 43`）。

## 1. 安全

| 项 | 状态 | 证据 |
|---|---|---|
| 所有 P0 安全问题关闭 | **通过** | 组凭据摘要存储（SEC-01）、Peer 资源边界（SEC-02）：`docs/releases/v0.9.22/SECURITY-RESULT.md` |
| 凭据不以可用形式落盘（组密钥） | **通过** | `state.json` 只有本机 `selfToken` 与各成员摘要；迁移测试 `state-migration.test.js` |
| 审批/提问只能由机主回答 | **通过** | Peer 调 `/api/pending`、`/api/approvals/:id`、`/api/questions/:id` 一律 403（`server.test.js`） |
| 明文策略统一入口 | **通过（代码）** | `NetworkPolicy` 覆盖 RPC / SSE / 通知动作 / 配对四条路径；`BridgeClientPairPolicyTest` |
| `.gitignore` 覆盖敏感文件 | **部分** | 覆盖 `.jks/.keystore/.p12/keystore.properties`；`*.pfx` 因本机策略未能加入，由 `repo-hygiene` 兜底 |
| 真机读 `shared_prefs` 无明文（G06） | **未验证** | 需真机；代码侧 `SecureStorage` 已加密 + 迁移 |

## 2. 发布物

| 项 | 状态 | 证据 |
|---|---|---|
| 三包签名（apksigner） | **通过** | G16 / `RELEASE-VERIFY.md`：三包同一证书 `CN=TS7 DSH Remote` |
| 三包证书一致 | **通过** | 同上（同一 SHA-256 指纹） |
| `SHA256SUMS` 覆盖全部必需产物 | **通过** | `verify-release.mjs` R03/R04；8/8 |
| 应用 ID / versionName / versionCode | **通过** | R07 逐个 `aapt2 dump badging` |
| Release 产物与 commit 可追溯 | **部分** | 产物在 `dist/`（未入库）；commit 未打 tag（本轮无提交权限），发布时由 `release.mjs` 绑定 |
| Release 说明 / 兼容性 / 已知限制 | **通过** | `docs/RELEASE-0.9.22.md`、`docs/KNOWN-LIMITATIONS.md` |

## 3. 测试

| 项 | 状态 | 证据 |
|---|---|---|
| Host 单测通过，跳过项有原因 | **通过** | 202 例 / 201 过 / 1 跳过（`test/integration/prompt.test.js` 需真实宿主） |
| Android 单测通过 | **通过（JVM）** | 93 例 / 13 类 / 0 失败 |
| 契约漂移门禁 | **通过** | G13/G14/G15 |
| 文档计数与链接 | **通过** | G17 / G19 |
| 导入解析 | **通过** | G18 |
| 真机矩阵 A0–A21 | **大部分** | 0.9.22 APK 上实测：A10（断线重连 4 s）、A15（归档就地取消）、A19（锁屏通知）、A9（图片全屏）；API 层 14 项（含 A5/A5b/A7 脚本）；**已验**：A9/A10/A11/A12/A15/A19（0.9.22 APK，含 LAN↔tailnet 双向切换）；**A5/A5b 已补测**（临时切 `workspace-write`，脚本代答 allow-once / reject，预设自动还原）；**A6 也已补测**（桌面先答 → 卡片消失、越界写被拒）；A18 记 NOT_APPLICABLE。**设备侧矩阵 7/7 通过。**记录：`docs/releases/v0.9.23/DEVICE-ACCEPTANCE.md` |
| 0.9.22 版本的真机复测 | **已补** | 手机已升级到 0.9.22（versionCode 43），A9/A10/A15/A19 复测通过 |

## 4. 真实环境

| 项 | 状态 | 缺什么 |
|---|---|---|
| 宿主内加载（G00，`fiberPhase=active`） | **未验证** | 需完整重启 DSH（当前 `/health` 仍是 0.9.21） |
| 面板目视渲染 | **未验证** | 同上 |
| 双 PC 协作组端到端 | **阻塞** | 需两台 PC + 同一 tailnet |
| 历史分页 / SSE 重连 / Tailscale 首授权 | **阻塞** | 需真机与运行中的宿主 |

## 5. 交付材料

| 项 | 状态 | 文件 |
|---|---|---|
| 安装与配对 | **通过** | [INSTALL.md](../../INSTALL.md) |
| 升级 / 迁移 / 回滚 | **通过** | [UPGRADE.md](../../UPGRADE.md) |
| 安全与权限说明 | **通过** | [SECURITY.md](../../SECURITY.md) |
| 故障诊断 | **部分** | [DIAGNOSTICS.md](../../DIAGNOSTICS.md)（一键诊断包未做） |
| 已知限制 | **通过** | [KNOWN-LIMITATIONS.md](../../KNOWN-LIMITATIONS.md) |
| 接口契约 | **通过** | [API.md](../../API.md) |
| 交付物清单（tgz / 三包 APK / SUMS） | **通过** | `dist/`，记录见 [RELEASE-VERIFY](../v0.9.22/RELEASE-VERIFY.md) |

## 6. 结论

**当前不具备 v1.0.0 准入条件**，卡在两类事上：

1. **真实环境验证**（G00、真机矩阵、双 PC 协作、Tailscale 首授权）——需要设备、第二台机器和一次完整重启，代码侧无法替代。
2. **发布动作**（打 tag、传 Release、把产物与 commit 绑定）——需要明确授权后由 `tools/release.mjs` 执行。

代码与文档层面已具备条件：安全边界收口、发布物可验证、测试与门禁全绿（12 通过 / 0 失败 / 6 需人工）。
