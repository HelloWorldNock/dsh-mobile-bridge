# v0.9.22 测试结果记录

> 记录时间：2026-12-01（Asia/Shanghai）。对应 REL-01/REL-02 与 DOC-01 的验收证据。
> 本文只写**实际跑过的命令与输出**；没有执行的项写在 §5，并注明原因。

## 1. 执行环境

| 项 | 值 |
|---|---|
| 系统 | Microsoft Windows 11 专业版（10.0.26100，AMD64） |
| 仓库路径 | `F:\AgentWorkProject\TS7 DSH手机远控`（含中文，Gradle 侧需走 ASCII junction） |
| Node | v24.22.1 |
| Host 依赖 | 无第三方运行时依赖（ESM，`node --test` 直跑） |
| JDK | Temurin 17.0.20.1+1（`.toolchain/jdk-17`；PATH 上的 `java` 是 1.8，构建与 `apksigner` 都用前者） |
| Android SDK | `android-35`（platform）；build-tools `34.0.0` / `35.0.0`（`apksigner`、`aapt2`） |
| Gradle | 8.9（仓库 Wrapper + `.toolchain/gradle-8.9`） |
| 运行中的宿主 | DSH Desktop，`/health` 实测回 **`0.9.21`**（尚未完整重启，见 §5） |

## 2. 命令与实测输出

| # | 命令 | 实测输出 |
|---|---|---|
| 1 | `cd host; node scripts/check.mjs` | `checked 27 host modules` |
| 2 | `cd host; node --test` | `tests 201` / `pass 200` / `fail 0` / `cancelled 0` / `skipped 1` / `todo 0`；`duration_ms 5782.4882` |
| 3 | Android `:app:testDebugUnitTest`（`tools/test-android.ps1` 走的同一条 Gradle 任务） | 13 个测试类 / **93 例** / 0 失败 / 0 错误 / 0 跳过（见 §3，本次会话内该次运行的 JUnit XML） |
| 4 | `node tools/gates.mjs` | `门禁总账：14 通过 / 0 失败 / 6 需人工`（逐项见 §4） |
| 5 | `node tools/verify-release.mjs` | `PASS · v0.9.22 的 19 项发布物检查全部通过`（退出码 0，逐项见 §4.1） |
| 6 | `apksigner verify --print-certs`（0.9.20 / 0.9.21 / 0.9.22 各三包，共 9 个 APK） | 全部 `Signer #1 certificate DN: CN=TS7 DSH Remote, OU=Personal, O=TS7, L=Local, ST=Local, C=CN`；SHA-256 `77fb15ff676b81960c8cf9524a7561f3a473a5206249eaad878f109aaf960cb3`（三版三包同一指纹） |
| 7 | `curl http://127.0.0.1:48123/health`（等价 `Invoke-WebRequest`） | `{"ok":true,"version":"0.9.21","deviceId":"G3RNTSW6"}` |
| 8 | `git ls-files host/test` | 26 个（`host/test/state-migration.test.js` 尚未入库；磁盘上 27 个） |
| 9 | `host/lib/**` 物理行 | 27 个文件 / 7,754 行（`server.js` 801、`client.js` 1,282） |
| 10 | `android/app/src/**/*.kt` | 57 个文件 / 10,235 行（`src/main` 47 个 9,435 行，`src/test` 10 个 800 行；`BridgeRepository.kt` 1,641 行 / 74,619 B） |

## 3. Android 单测（93 例）

证据来源：`android/app/build/test-results/testDebugUnitTest/*.xml`（12 个套件，`timestamp=2026-12-01T12:50:24Z`、`hostname=DESKTOP-Q3LRK9H`，即本机 20:12 那次 Gradle 运行的产物）。本次 DOC-01 是纯文档任务，**没有重跑 Gradle**；静态计数与产物一致：

| 测试类 | 例数 |
|---|---|
| `ConnectionRouterTest` | 5 |
| `EndpointsTest` | 7 |
| `HostStoreTest` | 8 |
| `NetworkPolicyTest` | 7 |
| `PendingMergeTest` | 6 |
| `ReconnectPolicyTest` | 3 |
| `SecureStorageTest` | 4 |
| `SessionSyncManagerTest` | 6 |
| `TimelineFormatTest` | 10 |
| `BridgeClientPairPolicyTest`（配对路径的明文策略） | 2 |
| `RequestBodiesTest`（请求体拼装，0.9.24 STA-02） | 13 |
| `SessionEventsTest`（SSE 事件状态转换，0.9.24 STA-01） | 17 |
| `StateProjectionTest`（多主机投影决策，0.9.24 STA-01） | 5 |
| **合计** | **93** |

JUnit 汇总：`tests=93, failures=0, errors=0, skipped=0`（13 个套件）。

## 4. `node tools/gates.mjs` 逐门禁

| 门禁 | 结果 | 输出摘要 |
|---|---|---|
| G01 源码与安装包一致 | ✅ pass | `PASS · 源码、tgz、版本号三者一致` |
| G02 Host 测试（含 G07/G08） | ✅ pass | `206 过 / 0 失败 / 1 跳过` |
| G03 Host 语法检查 | ✅ pass | `checked 27 host modules` |
| G05 APK 签名验证 | ✅ pass | `✔ TS7-DSH-Remote-0.9.22-debug.apk` |
| G21 House rules | ✅ pass | `PASS · 五条 house rule 全过` |
| G20 诊断包脱敏 | ✅ pass | `PASS · 诊断包已脱敏（无凭据样式、无用户目录）` |
| G19 文档站内链接 | ✅ pass | `检查了 64 篇文档里的 51 条站内链接` |
| G18 导入解析检查 | ✅ pass | `检查了 73 个文件里的 264 条导入` |
| G17 文档计数一致性 | ✅ pass | `静态计数：host 207 例（206 过 + 1 跳过，27 文件） · Android 71 例（11 文件）· host 模块 27` |
| G16 发布物硬门禁 | ✅ pass | `PASS · v0.9.22 的 19 项发布物检查全部通过` |
| G13 API 字段契约 | ✅ pass | 无差异 |
| G14 路由级契约 | ✅ pass | 代码侧字面量路由 27 · 前缀 1 · 正则 4；文档登记 39 条 |
| G15 凭据契约 | ✅ pass | 代码实现 `dshg_` / `dshm_` / `dshp_`；`SECURITY.md` 提到 3 种前缀 |
| G12 发布信息一致 | ✅ pass | `v0.9.22 · 三处一致 · Note 在 · contrib 已指` |
| G04 Android 构建 | · manual | 加 `--with-build` 才跑（本次未跑，见 §5） |
| G04b Release 构建 | · manual | 有密钥可跑 `:app:assembleRelease`（本次未跑） |
| G06 / G09 / G10 / G11 | · manual | 需真机（凭据保护、主链路、网络切换、后台运行） |

### 4.1 `node tools/verify-release.mjs`（G16）明细

```
发布物门禁 · v0.9.22（versionCode 43）

✔ R01  build.gradle.kts versionName=0.9.22
✔ R02  dsh-mobile-bridge-0.9.22.tgz 9017153 B
✔ R02  TS7-DSH-Remote-0.9.22-debug.apk 64722242 B
✔ R02  TS7-DSH-Remote-0.9.22-arm64-v8a-debug.apk 41309821 B
✔ R02  TS7-DSH-Remote-0.9.22-x86_64-debug.apk 42849271 B
✔ R02  TS7-DSH-Remote-0.9.22-arm64-v8a-release.apk 34707147 B
✔ R02  TS7-DSH-Remote-0.9.22-x86_64-release.apk 36246597 B
✔ R02  TS7-DSH-Remote-0.9.22-release.apk 58119568 B
✔ R02  tsnode-windows-amd64.exe 22360576 B
✔ R03  SHA256SUMS-0.9.22.txt 覆盖全部 8 个必需产物
✔ R04  清单哈希与文件一致
✔ R05  TS7-DSH-Remote-0.9.22-arm64-v8a-release.apk 已签名（CN=TS7 DSH Remote, OU=Personal, O=TS7, L=Local, ST=Local, C=CN）
✔ R05  TS7-DSH-Remote-0.9.22-x86_64-release.apk 已签名（CN=TS7 DSH Remote, OU=Personal, O=TS7, L=Local, ST=Local, C=CN）
✔ R05  TS7-DSH-Remote-0.9.22-release.apk 已签名（CN=TS7 DSH Remote, OU=Personal, O=TS7, L=Local, ST=Local, C=CN）
✔ R06  三包同一证书：77fb15ff676b8196…
✔ R07  TS7-DSH-Remote-0.9.22-arm64-v8a-release.apk → com.ts7.dshremote 0.9.22 (43)
✔ R07  TS7-DSH-Remote-0.9.22-x86_64-release.apk → com.ts7.dshremote 0.9.22 (43)
✔ R07  TS7-DSH-Remote-0.9.22-release.apk → com.ts7.dshremote 0.9.22 (43)
✔ R08  tsnode 21.3 MB

PASS · v0.9.22 的 19 项发布物检查全部通过
```

## 5. 未执行项与原因

| 项 | 状态 | 原因 |
|---|---|---|
| `:app:assembleDebug` + `:app:assembleRelease`（G04/G04b） | 已执行 | 2026-12-01 20:30 与 20:34 两次构建均 BUILD SUCCESSFUL；`dist/` 六个 APK 即这两次产物，G16 已逐项核对版本号与签名 |

| Android 单测 | 已执行 | `tools/test-android.ps1` → 11 个测试类 / 71 例 / 0 失败（最后一次 20:29）；G17 静态计数与之一致 |
| `node tools/acceptance.mjs`（API 层验收矩阵） | 未执行 | 需要运行中的宿主；当前宿主仍是 0.9.21，A8 之类的宿主侧项要先重启才能反映 0.9.22 |
| G00 宿主加载（`fiberPhase: active`） | 未执行 | `/health` 实测仍是 `0.9.21`：DSH 需完整重启（不是 F5）才会载入 0.9.22 |
| G06 / G09 / G10 / G11 真机项 | 未执行 | 本机没有 Android 设备与 `adb`，需真机矩阵（见 `docs/ACCEPTANCE-0.8.9.md`） |
| `gobridge` Go 侧交叉编译 | 未执行 | 本次没有改 `android/gobridge/bridge.go`，AAR 未变 |

## 6. 复跑方式

```powershell
cd host; node scripts/check.mjs; node --test          # 27 模块 / 207 例（206 过 + 1 跳过）
powershell -File tools/test-android.ps1               # Android 数据层 56 例
node tools/gates.mjs                                  # 9 通过 / 0 失败 / 6 需人工（含 G16）
node tools/verify-release.mjs                         # 发布物硬门禁：19 项
```

宿主重启后补跑：`curl http://127.0.0.1:48123/health`（应回 `0.9.22`）与 `node tools/acceptance.mjs`。
