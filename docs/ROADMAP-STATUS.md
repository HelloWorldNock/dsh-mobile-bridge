# 整改路线状态总览（R01–R27）

> 这份表是「路线走到哪」的唯一索引：每一项给出**证据位置**与**层级口径**
> （L1 已实现 / L2 已单测 / L3 已集成 / L4 已真机 / L5 已交付，定义见 [`TESTING.md`](TESTING.md)）。
> 最近更新：0.9.21。

## 阶段一：交付收口（R01–R10）

| 编号 | 事项 | 状态 | 证据 |
|---|---|---|---|
| R01 | 修 `.gitignore`，测试入库 | ✅ | `git ls-files host/test` = 12 个（0.8.9 时的口径），`node --test` 可复跑 |
| R02 | 打包一致性门禁 | ✅ | `tools/verify-package.mjs`（递归比 `lib/**` SHA-256 + 三处版本号 + SHA256SUMS 对账） |
| R03 | 重打包并逐项核对 | ✅ | 0.8.9 起每版都跑；抓到过 0.8.8 的 7 文件漂移 |
| R04 | 统一超时 + 清理死提示 | ✅ | `state.js` 的 `TIMEOUT_DEFAULTS`（120/120/180），`index.js` 引用；启动日志改指侧栏面板 |
| R05 | 手机端取消归档 | ✅ L1+L2 | `BridgeRepository.unarchiveActiveSession()` + 菜单切换 + 已归档提示条；Kotlin 侧可搜到该字符串 |
| R06 | README + contrib | ✅ | 7 条路由、0.8.6–0.9.x 能力、删 `resync`、Windows 权限描述、五级口径；`contrib/` 跟到最新发布版 |
| R07 | 三处升版 + Note | ✅ | 每版 `package.json` / `index.js` / `build.gradle.kts` 一致，`docs/RELEASE-*.md` 齐 |
| R08 | 正式发布 | ✅ | v0.8.9 → v0.9.8 共 10 个 Release，资产含 tgz / 三包 APK / tsnode / SHA256SUMS |
| R09 | 真机主链路验收 | ✅（A18 弃置） | API 层 **15 项自动**（含 A5 允许 / A5b 拒绝 / A7 计划审阅，需 `--approvals`）+ 真机 8 项全部实测通过（A9 图片全屏、A10 断线重连、A11/A12 局域网↔tailnet、A15 归档就地取消、A19 前台通知）；A18 NAT 虚拟机发现按用户决定**弃置**。明细见 [`ACCEPTANCE-DEVICE.md`](ACCEPTANCE-DEVICE.md) 与 [`ACCEPTANCE-RESULT-2026-11-18.md`](ACCEPTANCE-RESULT-2026-11-18.md) |
| R10 | 最小 CI | ✅ | `.github/workflows/ci.yml`：`check.mjs` + `node --test` + 打包后过门禁 + `build-client --check` |

## 阶段二：可靠性强化（R11–R18）

| 编号 | 事项 | 状态 | 证据 |
|---|---|---|---|
| R11 | 启动兼容性探针 | ✅ | `lib/compatibility-check.js`（必需/可选分级、签名用 `Function.length`），面板横幅 + `/api/setup/state.compatibility` |
| R12 | Android P0 数据层测试 | ✅ L2 | `app/src/test` 55 例（配对记录/选路/待办合并/重连节奏/明文白名单/迁移/时间线折叠） |
| R13 | 真实 DSH 契约用例 | ✅ L3 | `host/test/integration/prompt.test.js`（真 prompt → 历史落盘 → 归档），默认跳过 |
| R14 | Android Keystore | ✅ L1+L2 | `SecureStorage`（EncryptedSharedPreferences + 迁移），**真机落盘待 R09** |
| R15 | 网络安全配置 | ✅ L1 | `NetworkPolicy` + `network_security_config.xml`（公网明文即拒） |
| R16 | 鉴权审计 | ✅ | `/api/group/hello` 只认组密钥；29 条设备路由的 401 矩阵 |
| R17 | 协作组角色权限设计 | ✅ 设计 | [`SECURITY.md`](SECURITY.md)：四角色、凭据映射、逐路由守卫表、落地顺序 |
| R18 | 构建可复现 | ✅ | `android/gradlew*` + `gradle/wrapper`（8.9）；`tools/test-android.ps1` 绕开中文路径坑 |

## 阶段三：结构优化（R19–R27）

| 编号 | 事项 | 状态 | 证据 |
|---|---|---|---|
| R19 | 拆 `BridgeRepository.kt` | ✅ | 抽出 `KeyValueStore` / `PendingMerge` / `ReconnectPolicy` / `ConnectionRouter` / `SessionSyncManager`，仓库只剩副作用 |
| R20 | 拆 `SessionScreen.kt` | ✅ | 1,084 → 585 行；`TimelineFormat`（纯逻辑）+ `SessionTimeline.kt` + `SessionDialogs.kt` |
| R21 | 拆 `server.js` | ✅ | 1,438 → 738 行；`routes/{setup,workspaces,connections,sessions}.js` + `services/{prompt,format}.js` + `adapters/dsh/` |
| R22 | 拆 `client.js` | ✅ | `client-src/{styles,helpers,components}.mjs` + 生成器 `--check` + 渲染冒烟测试（`test/client-render.test.js`）+ 九个区块全部组件化（`DevicesCard` / `LogCard` / `UpdateCard` / `BridgeSettingsCard` / `GroupCard` / `TailscaleCard` 等），`panel.mjs` 1,160 → **626 行**；`client-src/` + 生成器 + 渲染测试（`client-bundle` / `client-render` / `client-tailscale`） |
| R23 | `adapters/dsh/` 落地 | ✅ | 会话/工作区适配层，`server.js` 里 0 处直接摸宿主接口 |
| R24 | API 契约文档 | ✅ | [`API.md`](API.md)：四层鉴权、路由表（含每个 body 的字段）、形状、12 类 SSE、60 个错误码；**G13/G14 守卫**保证「代码里读到的字段一定在文档里」且「代码里的路由与文档路由表双向一致」（`tools/check-api-doc.mjs` / `check-api-routes.mjs` + 两个测试） |
| R25 | 文档单一事实源 | ✅ | [`API.md`](API.md) / [`INSTALL.md`](INSTALL.md) / [`TESTING.md`](TESTING.md) / [`SECURITY.md`](SECURITY.md) + README 文档地图 |
| R26 | 签名 + ABI 拆分 | ◐（链路齐、密钥待你生成） | 拆分已生效（单包 65 → 34 MB）；签名链路 + `tools/make-keystore.ps1`（一条命令生成密钥与 properties）+ `tools/verify-apk-signature.ps1`（G05 门禁，已在 debug 包上证到 v1–v4 与 `CN=Android Debug`）。**私钥仍需你本地生成**：执行环境的安全策略把 `.jks` 与 `.p12` 都列为敏感路径，无法代生成。release 构建链路已实测：`assembleRelease` 成功产出三个**未签名**包（arm64 33.1 MB / x86_64 34.6 MB / universal 55.4 MB，versionCode 40），`aapt2` 确认 arm64 包只含 `arm64-v8a`、universal 含四 ABI，`apksigner` 报 `DOES NOT VERIFY / Missing META-INF/MANIFEST.MF`（证明确实未签，不是假签）|
| R27 | always-allow / 模型切换 / fork / 子代理控制 | ⏸ | 路线本身标为低优先，等范围决策 |

## 发版方式（0.9.15 起）

`node tools/release.mjs --version <v> --notes docs/RELEASE-<v>.md` 一条命令跑完
bump → 打包 → 构建 → 哈希 → 四道门禁 → 提交/打 tag/推送 → GitHub Release；
`--dry-run` 只看计划，`--from <step>` 断点续跑；流程里含 `pointers` 一步（把 README/contrib/ROADMAP 的版本引用一并改掉）。v0.9.15 本身就是用它发的。

## 为什么停在这里（两条硬阻塞 + 一条范围决策）

三项都不是「还能再改改代码」能推进的：

| 阻塞 | 具体条件 | 已持续 | 需要你做什么 |
|---|---|---|---|
| R26 发布签名 | 本机执行环境禁止创建 `.jks`（安全策略命中 `secret.ext.jks`） | 从 R26 起 | 跑一次 `tools/make-keystore.ps1` |
| R09 真机矩阵 | 本机没有 Android 设备/模拟器（`adb` 不存在，MuMu 未安装） | 从 R09 起 | 连一台真机，按下面清单逐项点按 |
| R27 功能范围 | 路线本身标为低优先，需要你来定要不要做 | 从读路线起 | 一句话决定范围 |

## 需要仓库主人做的两件事

### 1. 生成发布私钥（R26 最后一步）

我这边的执行环境禁止创建 `.jks`（安全策略命中 `secret.ext.jks`），所以只能把链路和门禁做到「一条命令可用」。
在仓库根目录跑一次即可：

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File tools/make-keystore.ps1
# 生成 .toolchain\keystore\release.jks + android\keystore.properties（两者都已 gitignore）
cd android; .\gradlew.bat :app:assembleRelease --no-daemon
powershell -NoProfile -File tools/verify-apk-signature.ps1 -Apk android\app\build\outputs\apk\release\app-arm64-v8a-release.apk -ExpectCommonName "CN=TS7 DSH Remote"
```

密钥与口令请离线备份：丢了就再也发不出「同签名」的升级包。

### 2. 跑一轮真机矩阵（R09 的设备项）

API 层已经脚本化（`node tools/acceptance.mjs`，13 项自动）。剩下这些必须真机点按，逐项记录在
[`ACCEPTANCE-0.8.9.md`](ACCEPTANCE-0.8.9.md) 里即可：

| 项 | 为什么只能真机 |
|---|---|
| ~~A5 审批点按~~ | 脚本已能建会话 → 设 `read-only` 预设（body 是 `{preset}`）→ 派 shell 请求 → 轮询审批卡；但**本机宿主审批策略是 never**，`read-only` 下也直接执行，拿不到卡片。要验得换一台会问审批的宿主 |
| ~~A7 plan-review~~ | **已自动化**：`--approvals` 下走「建会话 → `POST plan {active:true}` → prompt」能稳定拿到卡并代答；仍建议真机点一次确认 UI 呈现 |
| A9 历史图片回显与全屏 | 要在手机上点开图片 |
| A10 断线重连 | 需要设备侧断网/恢复 |
| A11 / A12 LAN ↔ tailnet 切换 | 需要设备离网/回网 |
| A15 电脑归档 → 手机就地取消 | 需要手机上正开着该会话 |
| A18 NAT 虚拟机自动发现 | 需要宿主机 discovery-relay 与设备 |
| A19 前台服务与后台通知 | 需要设备锁屏观察 |

另外两件本机可验证、但依赖「重启 DSH 载入 0.9.x」的事：
- `node tools/acceptance.mjs` 里的 **A8** 现在仍是失败（运行中的宿主是 0.8.8），重启宿主后应变绿；
- 面板顶部的「宿主兼容性」横幅、`/api/setup/state.compatibility` 也只有在重启后才反映当前代码。

### A7 的实测历程（已解决）

第一版探路用 `POST /api/sessions {plan:true, prompt}`，结果模型直接开始执行工具、没有 plan-review 卡；
改用「先建会话 → `POST /api/sessions/:id/plan` → 再 prompt」仍然没有卡片，原因是**字段写错**：
该路由要的是 `{active:boolean}`，我传了 `{plan:true}`，得到 400 `plan/bad-request`「active 必须是布尔值」。
改对之后一次就拿到 `planReview:true` 的卡（计划正文 2945 字），并成功用 `POST /api/questions/:id` 代答。
已把这条写进 `API.md`（会话动作的 body 契约）与 `tools/acceptance.mjs`（A7，`--approvals` 下跑）。

顺带又抓到第二处契约错误：`POST /api/sessions/:id/permission` 要的是 `{preset:string}`，我在上一轮 API.md 里写成了 `{value}`；
实测传 `{value}` 会得到 400 `permission/bad-request`「缺少 preset」。两处都已在 `API.md` 里改正，A5 也改成先设预设再派 prompt。

## 还没做完的三件事

1. **R09 真机矩阵**：`tools/acceptance.mjs` 覆盖了 API 层（A7 计划审阅已自动化通过，A5 审批链路受宿主审批策略限制），剩下的 A9–A12/A15/A18/A19 需要一台真机
   （审批点按、图片全屏、断网/切网、锁屏通知、NAT 发现、彻底删除）。
2. **R26 发布私钥**：跑一次 `tools/make-keystore.ps1` 即可（密钥与口令由它生成并写进已 gitignore 的位置）；我这边的执行环境禁止创建 `.jks`，所以只能把链路和门禁做到「一条命令可用」。
3. ~~R22 剩余~~：已完成（九个区块组件化）。

## 当前质量基线（0.9.16）

### 宿主升级踩过的坑（DSH 0.2.2-rc.3，2026-11-17）

宿主把「没写进 `inject` 的服务」改成了**严格代理**：读 `ctx.slots` 这类未声明服务会直接抛
`cannot get property "slots" without inject`，而不是返回 `undefined`。我们的启动兼容性探针会对
`slots` / `attachments` 做属性探测，于是**探针自己把 `apply()` 打崩**，插件在设置里显示
`fiberPhase: failed`、PC 侧 48123 根本没起来（面板还在，但一直报「桥接未运行」）。

修法：探针逐级 `try/catch`（抛错按「不可读」处理并注明是严格模式）、`logger` 接受 function、
签名可疑降级为警告；重启思路：`plugin_manager` 里禁用再启用一次即可（HMR 不会自动重试失败的条目）。
修完后 `/health` → 0.9.16，`node tools/acceptance.mjs` → **13 通过 / 0 失败 / 9 跳过**（A8 也转绿）。

### 路由拆分留下的两个坑（0.9.17 / 0.9.18 修）

- **0.9.17**：`TailscaleCard` 把业务字段命名成了 React 保留字 `key`，被 `createElement` 剥掉 →
  渲染时 `key.trim()` 抛错、整个面板报「Cannot read properties of undefined」。
  测试里的假 React 也顺手改成会剥 `key`/`ref`，否则这类 bug 永远抓不到。
- **0.9.18**：`/api/events` 的 hello 帧引用了拆分时没注入的 `version`（ReferenceError），
  且 `routes/sessions.js` 有 **10 处**分支写成裸 `return` 而不是 `return true`，
  调度器当成「没处理」继续走到 404、在响应头已发出的情况下 `res.end()` →
  **SSE 一连上就被掐断**，手机端表现为「已连接 / 连接中」反复跳。
  `if (res.headersSent)` 的兜底以前静默 end，现在会打 error 日志——这次就是靠它定位的。
  新增回归用例 `event stream delivers hello and stays open`。

### 计划待审在手机上凭空消失（0.9.21 修）

真实现场：电脑上弹着 plan-review 卡片，手机上既没有通知也没有卡片。查运行中的桥接确认两件事：
那台手机最后一次请求是 14 小时前（`bridge.log` 里 `phone stream detached` 之后就再没连上），
而卡片也不在 `/api/pending` 里了。

- 断点：手机侧的响应窗口从**建卡时刻**起算，`planReviewTimeoutMs` 默认 180 秒，到点 `expirePhone`
  就把卡片从待办里删掉；桌面分支还开着，所以只有手机这一侧静悄悄地丢了。手机晚 3 分钟回来也拿不到。
- 修法：条目带 `delivered`；没送达过的卡片在窗口走完时**不作废**，改用 60 秒复查继续等；
  `GET /api/pending` 调 `markDelivered()`，从这一刻起才算送达并重新计时（`expiresAt` 一并推后）。
  已送达的卡片行为不变。
- 手机端顺带把计划标题带进通知正文（取计划正文第一个 `# 标题`），锁屏也能看出是哪一份计划。
- 同一条链上还有第二个断点：那台手机**根本连不上这台电脑**（`48123` 只有 LISTEN、设备最后在线停在 04:14）。
  `adb` 查到的真因是三层叠加——候选地址里混进了同网段另一台电脑（108）和手机自己的地址（107）；
  `openEndpoint` 遇到第一个候选回 401 就整台主机放弃；而那台主机存下来的 token 是空的（`IllegalStateException 尚未配对`），
  UI 只写「连接失败」。修法：401 只跳过该候选（全部 401 才算配对失效）、候选失败原因写进 `RunLog` 并同时输出到 logcat。
  真机重新配对后 `已连接（lan）`，主机 `paired 24117RK2CC app 0.9.21`。
- 回归：`approvals.test.js` 新增两条（未送达不超时 / 已送达照旧超时）；同文件那条超时用例的
  `approvalTimeoutMs` 从 40 改成 1000（`timeoutOf` 下限就是 1s，旧值实际等 120 秒），套件 124s → 5s。
- 端到端：`node tools/acceptance.mjs --only A7 --approvals --keep` 通过（planReview 卡、计划 1692 字），
  同一秒手机 logcat 出现 `notify … 计划待审阅`，`dumpsys notification` 里通知确实在。

```
host      : 27 模块 / 192 例（191 过 + 1 集成用例默认跳过）
android   : 55 例
门禁      : `node tools/gates.mjs` → **8 通过 / 0 失败 / 6 需人工**
            （G01 包一致 · G02 测试含 G07/G08 · G03 语法 · G05 签名 · G13 字段契约 ·
             G14 路由契约 · G15 凭据契约 · G12 发布信息；
             需人工：G06/G09/G10/G11 真机 + G04b Release 构建待私钥）
构建      : assembleDebug 成功（versionCode 42，ABI 三包）
发布      : 最新 v0.9.21（GitHub Release 含 tgz / 三包 APK / tsnode / SHA256SUMS）
```
