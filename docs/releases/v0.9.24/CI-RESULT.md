# CI 记录（CI-01）

> 实施计划 §6.3。**诚实前提：GitHub Actions 从未在这个仓库上跑过**——本仓库没有 push 权限动作，
> 本轮只做两件事：把 Android 纳入 CI 配置，并在本机逐条跑等价命令。

## 1. CI 配置（`.github/workflows/ci.yml`）

| job | 步骤 | 对应门禁 |
|---|---|---|
| `host`（ubuntu, node 22） | `node scripts/check.mjs` | G03 语法 |
| | `node --test` | G02 测试（含 G07 鉴权矩阵、G08 兼容性） |
| | `node tools/check-api-doc.mjs` | G13 字段契约 |
| | `node tools/check-api-routes.mjs` | G14 路由契约 |
| | `node tools/check-security-doc.mjs` | G15 凭据契约 |
| | `node tools/build-client.mjs --check` | 面板 bundle 新鲜度 |
| | `node tools/check-doc-counts.mjs` | G17 文档计数 |
| | `node tools/check-imports.mjs` | G18 导入解析 |
| | `node tools/check-doc-links.mjs` | G19 文档链接 |
| | `node tools/check-house-rules.mjs` | G21 house rules |
| `android`（ubuntu, Temurin 17 + setup-android） | `./gradlew :app:testDebugUnitTest` | 93 例 JVM 单测 |
| | `./gradlew :app:assembleDebug` | G04 构建 |
| | 上传 `reports/tests/…` | 失败时能看报告 |
| `package`（ubuntu） | `npm pack` + `node tools/verify-package.mjs --tarball …` | G01 包一致性 |

设计取舍：CI 只跑 **debug** 变体，不碰发布签名（私钥不进 CI）；`verify-release`（G16）与真机项留给受控环境。

## 2. 本机对等验证（2026-12-01）

| CI 步骤 | 本机等价命令 | 结果 |
|---|---|---|
| 语法 | `cd host && node scripts/check.mjs` | `checked 27 host modules` |
| 单测 | `cd host && node --test` | **207 例 / 206 过 / 1 跳过 / 0 失败** |
| 字段/路由/凭据契约 | 三个 `check-*.mjs` | 全 PASS |
| bundle 新鲜度 | `node tools/build-client.mjs --check` | 最新 |
| 文档计数 / 导入 / 链接 / house rules | 四个 `check-*.mjs` | 全 PASS |
| Android 单测 | `powershell -File tools/test-android.ps1` | **93 例 / 13 类 / 0 失败** |
| Android 构建 | `:app:assembleDebug` + `:app:assembleRelease` | BUILD SUCCESSFUL |
| 打包一致性 | `tools/pack-plugin.ps1` + `verify-package.mjs` | PASS（38 文件 / 9 MB 级） |

## 3. 与本地门禁的差异

| 项 | 本地 `gates.mjs` | CI |
|---|---|---|
| G16 发布物硬门禁 | 有（需要 `dist/`） | 无（CI 不产发布物） |
| G20 诊断包脱敏 | 有 | 无（未加入；本地跑即可） |
| G04b Release 构建 | 有（人工） | 无（不碰签名） |
| 真机项 G06/G09/G10/G11 | 标 manual | 无 |

## 4. 状态

- **配置就绪**：job / 步骤 / 缓存与 JDK-SDK 版本都写死了，不依赖本机 `.toolchain`。
- **未验证**：首次 push 后的真实运行结果；Android job 在 GitHub runner 上的首次 Gradle 依赖下载时长未知。
- 一旦跑过一次，应把运行链接与本文件对齐，并把 `TRACKING.md` 的 CI-01 从"待验证"改成"通过"。
