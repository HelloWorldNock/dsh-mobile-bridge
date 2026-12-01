# v0.9.23 — 真实环境验收通过，工程质量门禁补齐

这一版没有再改协议，主要是把 0.9.22 的安全收口放到**真实宿主、真实设备、两台 PC** 上验一遍，
并把过程中发现的两个回归修掉；顺带补齐工程门禁与交付文档。

> 版本口径：本版同时包含实施计划里 v0.9.24 的工程质量项（状态机测试、文档自动化、静态检查），
> 因为它们和验收补测是同一批改动，分开发版没有意义。

## 一、修掉的两个回归（都是自己上一版引入的）

| 回归 | 现象 | 修法 |
|---|---|---|
| `collab.js` 仍读旧字段 | 组凭据改成"一成员一凭据"后，`collab` 出站还在取 `group.group.secret`（迁移后为 `null`），agent 派活直接报「本机还没有加入绑定组」 | 改用 `group.group.selfToken`，旧内存态兜底；错误文案区分"没组"与"有组但缺凭据"；单测改成假 group 同时给两个字段，断言用的是成员凭据 |
| 面板 `BRIDGE_PORT is not defined` | UI-01 删掉硬编码常量却漏了一处引用；离线分支不求值那行，所以单测全绿、真机一点「手机远控」就报错 | `bridgePort()` 从当前 `BASE` 解析；新增"渲染已连接状态"的回归测试，**已验证它对旧代码会失败** |

## 二、真实环境验收（0.9.22 宿主 + 0.9.22 APK）

- **API 层**：`tools/acceptance.mjs` → **13 通过 / 0 失败 / 10 跳过**；`--only A7 --approvals` → plan-review 卡与代答通过（计划 1449 字）。
- **真机（REDMI K80）**：A9 图片全屏、A10 断线重连（4 s）、**A11/A12 局域网↔tailnet（关 Wi-Fi 4 秒切 tailnet、恢复 6 秒切回 LAN）**、A15 归档就地取消、A19 锁屏通知，全部通过。
- **双 PC 协作**：两台 0.9.22 主机经成员凭据握手；`collab peers/delegate/files/fetch` 四步闭环（delegate 8 s，取回 22 字节并本机复核）；HTTP 层负向 5 项全 403。
- **宿主加载**：`/health` = 0.9.22；`/api/setup/state.compatibility` → `ok=true`、`宿主接口齐全`。
- **历史分页**：`maxMessages=5&beforeSeq=…` 翻页不重不漏，`maxMessages` 夹到 200。

记录：`docs/releases/v0.9.23/` 下的 `DEVICE-ACCEPTANCE.md`、`HOST-ACCEPTANCE.md`、`COLLAB-ACCEPTANCE.md`、`NETWORK-ACCEPTANCE.md`。

## 三、工程质量

| 项 | 内容 |
|---|---|
| 请求体拼装（STA-02） | 抽出 `data/RequestBodies.kt`（11 个函数，全部字段过编码器）+ 13 例测试；`BridgeClient` 里不再有内联 `buildString` |
| SSE 状态转换（STA-01） | 抽出 `data/SessionEvents.kt`（会话增删改、status、activity、归档 vs 删除、delta 截断、pending 关闭、error 保留、notice 分类）+ `StateProjection.kt`；17 + 5 例测试；`handleEvent` 的 7 处内联逻辑改为调用它们 |
| 文档计数门禁 G17 | `tools/check-doc-counts.mjs`：静态统计用例数与模块数，核对五份文档的 10 处声明（0.9.21 时曾有 185/189/192/182 四个版本） |
| 导入解析门禁 G18 | `tools/check-imports.mjs`：264 条导入逐个解析；host 侧不许出现非 `node:` 裸模块 |
| 文档链接门禁 G19 | `tools/check-doc-links.mjs`：65 篇文档 / 61 条站内链接 + 锚点 |
| 诊断包门禁 G20 | `tools/diagnose.mjs`：一键生成脱敏诊断包，`--check` 自检不含凭据样式与用户目录 |
| House rules 门禁 G21 | `tools/check-house-rules.mjs`：不许 `console` / 松散相等 / `var` / `process.exit`，空 `catch` 必须写注释 |
| Android CI | `.github/workflows/ci.yml` 新增 `android` job（Temurin 17 + `testDebugUnitTest` + `assembleDebug` + 上传报告） |
| 面板端口（UI-01） | 默认 48123 + `localStorage` 记住上次地址 + 「桥接设置 → 桥接地址」手填 |

## 四、交付文档

新增 `docs/UPGRADE.md`（升级/迁移/回滚）、`docs/DIAGNOSTICS.md`（三分钟定位 + 错误码速查 + 提问模板）、
`docs/KNOWN-LIMITATIONS.md`（按设计内 / 待决策 / 缺陷 / 未验证分类），以及
`docs/releases/v1.0.0/RELEASE-ACCEPTANCE.md`（准入清单，如实标注仍缺的项）。

## 五、验证

| 项 | 结果 |
|---|---|
| `cd host && node --test` | **207 例 / 206 过 / 1 跳过 / 0 失败** |
| `powershell -File tools/test-android.ps1` | **93 例 / 13 类 / 0 失败** |
| `node tools/gates.mjs` | **14 通过 / 0 失败 / 6 需人工** |
| `node tools/verify-release.mjs` | 19 项全过（三包同一证书、`SHA256SUMS` 覆盖 8 个必需产物） |
| 真机矩阵 | 6/7 通过（A5/A6 与审批策略相关，见下） |

## 六、升级注意

- 组凭据模型与 0.9.22 相同（一成员一凭据）；从 0.9.21 升级会执行一次迁移，详见 `docs/UPGRADE.md` §4。
- `collab.js` 的修复需要**完整重启 DSH** 才生效（host 侧代码）。
- 面板端口改过的话，在「桥接设置 → 桥接地址」填一次。

## 七、已知未完成

- ~~A5/A5b 审批点按~~：已补测通过。用 `tools/a5-approval.ps1` 临时把 `defaultPreset` 切成 `workspace-write`，
  跑完自动还原：A5 代答 `allow-once` 后文件落地、A5b 代答 `reject` 后未落地。
- ~~A6 桌面先答~~：已补测通过。`tools/a6-desktop-first.mjs` 只布景不代答，在桌面点拒绝后卡片 44 秒消失、越界写被拒。
- 面板修复后的目视复核、Tailscale 跨网段长时间稳定性：未做。
