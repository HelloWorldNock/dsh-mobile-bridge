# v0.9.25 — 适配 DSH 0.3.0-rc.1（宿主插件 + 面板设置页）

这一版只做一件事：让插件在 **DSH 0.3.0-rc.1** 上重新装得上、起得来、设置在正确的位置。桥接协议和 Android 功能没有改动。

## 一、为什么必须发这一版

0.9.24 的 `engines.dsh` 是 `>=0.2.1-rc.2 <0.3.0-0`。宿主升到 0.3.0-rc.1 之后，插件管理器把整条 bundle 判成 `incompatible-version` 并**直接跳过**——插件包还装在 profile 里，但面板、侧栏按钮和桥接服务都不会出现。

现象上很容易误判成"手机连不上/网络问题"，实际是宿主根本没加载插件。这一版把范围改到 `^0.3.0-rc.1` 并补掉 0.3 里换掉的两处接口。

## 二、改了什么

- **`engines.dsh`**：`>=0.2.1-rc.2 <0.3.0-0` → `^0.3.0-rc.1`（接受 0.3.0-rc.1 / 0.3.0 / 0.3.x，拒绝 0.4.0）。
- **设置卡片入口**：`settings.plugins.tab` 在 0.2.2-rc.3 就被删除，0.3.0-rc.1 里没有这个 slot。改为注册 `settings.section`（`id` 仍是 `dsh-mobile-bridge`、`order` 50）：
  - 设置导航里有一页「手机远控」；
  - 插件页本插件那一行的「配置」打开同一页；
  - 组件不再需要按旧 slot 的 `only` 过滤。
- **客户端 bundle 重建**：`lib/client.js` 是 `client-src/` 的生成物，本次按新插槽重新生成（`tools/build-client.mjs`），`build-client --check` 通过。
- **测试同步**：`client-bundle` / `client-render` 两个用例改为断言 `settings.section`。
- **`docs/HANDOFF.md`**：宿主基线从 0.2.x 更新到 0.3.0-rc.1。

## 三、Android 端

- `versionCode` 45 → **46**，`versionName` 0.9.24 → **0.9.25**。
- 签名密钥不变（release 包可直接覆盖安装 0.9.24，配对记录与状态保留）。
- Android 代码本版无功能改动；升版本只是为了让手机端和宿主端版本号一致。

## 四、升级须知

- **从 0.9.24 升上来**：换新 tgz（或重新装插件）+ 覆盖安装新 APK 即可，无需清状态。
- **宿主必须是 DSH 0.3.0-rc.1 或更高的 0.3.x**：本版不再接受 0.2.x 宿主。还在 0.2.x 上的机器请先升宿主，否则继续用 0.9.24。
- 组凭据、配对与状态目录的迁移规则与 0.9.24 相同，见 `docs/UPGRADE.md`。

## 五、验证

- 本机 **DSH 0.3.0-rc.1** 实测：插件 bundle 重新组合 `application: applied`、无 restart 要求，面板注册到 `settings.section`，桥接启动后 `GET /health` 返回 `{"ok":true,"version":"0.9.25"}`；宿主重启后插件依旧自动加载。
- 真机（Redmi K80，arm64-v8a）：`adb install -r` 覆盖安装成功，`dumpsys` 确认 `versionCode=46 / versionName=0.9.25`，应用正常启动。
- host 套件 **210 例 / 209 过 / 1 跳过 / 0 失败**（跳过的是需要真宿主的集成用例）；`npm run check` 27 个模块；`build-client --check` 最新。
- 发布门禁：`verify-package`（tgz 逐文件比对源码）、`verify-apk-signature`（debug + 3 个 release 包签名与证书一致）、`verify-release`（资产覆盖 + SHA256SUMS 齐全）全部通过。

## 六、已知问题（与本次改动无关，0.9.23/0.9.24 起就存在）

- GitHub Actions 的两个 job 目前仍是红的：
  - `android build & unit tests`：在 `android-actions/setup-android` 步骤就失败，runner 镜像里 `sdkmanager` 报 `Failed to find package 'tools'`，还没走到构建与测试；
  - `package consistency`：`npm pack --pack-destination "$RUNNER_TEMP/pack"` 因目标目录不存在报 ENOENT。
- 两处都是工作流/runner 环境问题，本地同一套检查是绿的；修 CI 留作后续独立改动。
