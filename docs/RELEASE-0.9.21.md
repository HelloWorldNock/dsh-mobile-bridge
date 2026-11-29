# v0.9.21 — 手机没连上时，计划待审不会再在后台悄悄作废

这一版只修一件事：电脑上弹着「计划待审」，手机上没有任何通知、也打不开那张卡——因为手机整段时间不在线，卡在响应窗口走完时被主机侧删掉了。

## 现象与证据

真实现场（2026-11-29）：DSH 桌面侧 18:02 弹出一张 plan-review 卡片（FFF-CAE 0.1.1 后续开发实施计划），手机端既没有通知，也没有卡片。

对着运行中的桥接查到的两个事实：

- `state.json` 里那台已配对手机最后一次请求是当天 04:14，`bridge.log` 里 04:15 记了一条 `phone stream detached`。此后 14 小时手机没有再连上来——推送通道本身没有对象可推。
- 卡片本身也不在 `/api/pending` 里了。手机没连上时 `handleQuestion` 仍然建卡（0.8.7 修的），但手机侧的响应窗口是从**建卡时刻**起算的；`planReviewTimeoutMs` 默认 180 秒，到点 `expirePhone` 直接把卡片从待办里删掉、广播一条 `question.closed`。桌面那张还开着（`entry.desktop !== null`），所以用户看到的是「电脑上有卡、手机什么都没有」。

也就是说：手机哪怕晚 3 分钟回来，也永远拿不到这张卡。

## 修法：没送达过的卡片不按窗口作废

- `approvals.js`：条目新增 `delivered`（建卡瞬间是否有手机挂着事件流）。`expirePhone` 收到 `timeout` 时，若卡片**从未送达**且桌面分支还在等，就不作废，改用 60 秒一次复查继续等（`UNDELIVERED_RETRY_MS`）。
- `GET /api/pending` 会调用新增的 `approvals.markDelivered()`：这才是「送达」——从这一刻起计响应窗口，`expiresAt` 一并推后，手机端倒计时才是真的。手机端前台服务每分钟的 `reconcile()` 就会走到这个端点，所以它一上线就自动完成交接。
- 已送达的卡片行为不变：窗口走完照旧作废（用户看见了没答就是没答）。
- 桌面作答、请求 abort、手机长连后再断开这些收尾路径都没动，卡片不会在没人看的时候无限堆积——桌面那张一结算就 `closePhone`。

手机端顺带一处：计划待审通知的正文以前固定是「计划待审阅，点按查看并批准」，看不出是哪份计划；现在取计划正文第一个 `# 标题`（DSH 要求计划必须以一级标题开头），通知栏直接显示计划名。

## 二、手机根本连不上这台电脑（同一条链上的第二个断点）

查上面那条时顺着看下去，发现手机侧其实一直显示「连接失败」：`48123` 上只有 LISTEN，`state.json` 里那台设备最后在线停在 04:14。`adb` 连上手机后拿到真实原因，三层叠在一起：

1. **候选地址里混进了别的电脑**。`DESKTOP-Q3LRK9H` 的备用地址列表里排着 `192.168.1.108 / .110 / .107`——108 是同网段的另一台电脑（也在跑桥接），107 是手机自己，110 根本不通。
2. **一次 401 就让整台主机放弃**。`openEndpoint` 以前遇到 `ApiException(401)` 直接 `throw`，于是第一个候选是别人的电脑时，App 连自己的电脑都不会再试一次：主机侧连一条 TCP 都收不到。
3. **那台主机的 token 是空的**。`logcat` 里是 `conn DESKTOP-Q3LRK9H 连接失败：IllegalStateException 尚未配对` —— `openEndpoint` 第一行就因为 token 为空退出，而 UI 只显示「连接失败」，没有任何地方告诉用户「配对信息没了，重新配对」。

现在：

- `openEndpoint` / `pickReachable` 遇到 401 只记一笔并继续试下一个地址，只有**所有**候选都 401 才判定配对失效（`revokeToken` 那条路径不变）。
- 每个候选的失败原因写进 `RunLog`，`RunLog` 同时输出到 logcat（`adb logcat -s DSHRemote` 就能看），不必先点开设置导出日志。
- 实测：手机重新配对 `192.168.1.103:48123` 后立刻 `已连接（lan）` + `事件流就绪`，主机侧 `paired 24117RK2CC (dev-18ae696c50a21985) app 0.9.21`、`lastSeenAt` 同步更新。

## 三、端到端验证（真机 + 真模型）

手机连着 103 的状态下跑 `node tools/acceptance.mjs --only A7 --approvals --keep`：

```
✔ A7  plan-review 卡与代答（只答「继续规划」） — 卡片 q_d3677b6c… planReview=true · 已答「Keep planning」· 计划 1692 字
```

同时 `adb logcat -s DSHRemote`：

```
pending 推送计划审阅 q_d3677b6c-… · DESKTOP-Q3LRK9H
notify DESKTOP-Q3LRK9H 计划待审阅 q_d3677b6c-…
```

`dumpsys notification` 里同一秒出现「计划待审阅」通知。也就是说：卡到手机、通知弹出、代答后关闭，这条链路这次是真跑通的。

## 变更清单

主机（`host/`）：

- `lib/approvals.js`：`delivered` / `timeoutMs` 字段、`armTimer()`、`expirePhone` 未送达分支、`markDelivered()`，并导出它。
- `lib/routes/sessions.js`：`GET /api/pending` 先 `approvals.markDelivered()` 再出快照。
- `package.json` / `lib/index.js`：0.9.21。

手机（`android/`）：

- `data/BridgeRepository.kt`：`openEndpoint` / `pickReachable` 的 401 不再中断整轮探测，逐个记日志后继续。
- `data/RunLog.kt`：同一行同时写 logcat（`DSHRemote`）。
- `notify/Alerts.kt`：计划待审通知带计划标题（`PendingQuestion.planTitle()`）。
- `app/build.gradle.kts`：0.9.21 (versionCode 42)。

文档：

- `docs/API.md`：`/api/pending` 标注「取一次即视为已送达，此后才开始计 `expiresAt`」。
- `docs/ROADMAP-STATUS.md`：本次修复登记。

## 测试

- `host/test/approvals.test.js` 新增两条：
  - `keeps a plan review the phone never received past its window`：手机全程不在线 → 窗口走完卡片仍在、没有 `question.closed`；`markDelivered()` 后窗口重启、`expiresAt` 推后；再走完才作废。
  - `still expires a plan review the phone already received`：手机在线时行为不变。
- 同文件里那条超时 fail-closed 用例的 `approvalTimeoutMs` 从 40 改成 1000（`timeoutOf` 的合法下限就是 1s，旧值实际走的是 120s 兜底），套件从 124 秒降到 5 秒。
- `node --test`（host）：192 例，191 过 / 1 集成用例默认跳过。
- `tools/test-android.ps1`：55 例全过，`compileDebugKotlin` 通过。
- 真机验收：A7 通过（见上节），手机端通知栏实测出现「计划待审阅」。

## 升级注意

- 手机装新 APK；电脑端重装插件包并**重启 DSH**，主机侧改动才生效：
  `dsh plugin --profile <profile> add file:dist/dsh-mobile-bridge-0.9.21.tgz`
- 这次修复解决的是「卡被提前删掉」。手机如果长时间没有连上（进程被系统清理、没网、tailnet 断了），通知仍然送不到——那是设备侧保活的问题，不是卡片生命周期的问题：

  设置 → 排查与日志 里能看到连接状态；同时确认「通知权限」「电池优化白名单」和厂商自启动（vivo/iQOO：电池 → 后台耗电管理允许后台高耗电；小米：省电策略「无限制」+ 自启动）。

  手机重新连上后，主机侧保留下来的卡片会被 `reconcile()` 立刻拉回，通知在同一轮弹出。

## 附件

- `TS7-DSH-Remote-0.9.21-*-debug.apk`
- `dsh-mobile-bridge-0.9.21.tgz`
- `SHA256SUMS-0.9.21.txt`
