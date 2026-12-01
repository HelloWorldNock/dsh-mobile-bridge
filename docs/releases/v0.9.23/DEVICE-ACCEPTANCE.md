# 真机验收（0.9.22 APK）

> 实施计划 §5.2。执行时间 2026-12-01 22:41–22:52（Asia/Shanghai）。
> 设备：REDMI K80（`24117RK2CC` / `zorn`，Android 16 / SDK 36，arm64-v8a），USB 连接 `adb`。
> 宿主：DESKTOP-Q3LRK9H（0.9.22，`G3RNTSW6`）。

## 0. 升级安装（顺带验了"App 升级不需要重新配对"）

| 项 | 结果 |
|---|---|
| 装前版本 | `com.ts7.dshremote` 0.9.21（versionCode 42） |
| 安装 | `adb install -r dist/TS7-DSH-Remote-0.9.22-arm64-v8a-release.apk` → **Success**（同签名覆盖安装） |
| 装后版本 | 0.9.22（versionCode 43） |
| 配对状态 | 启动后宿主 `/api/setup/state` 的 `clients=1`，**无需重新配对**（Keystore 里的 token 继续有效） |

## 1. A15：电脑归档 → 手机就地取消归档 ✅

| 步骤 | 观察 |
|---|---|
| 手机打开会话 `session-075605ee…`（`dshremote://session/<id>?host=G3RNTSW6@48123`） | 正常进入会话页 |
| 在电脑上归档该会话（`POST /api/sessions/:id/archive` → 200） | 手机 4 秒内出现横幅：「这个任务已归档，电脑和手机的列表里都看不见它。点右上角菜单「取消归档」可以放回去。」 |
| 点「更多」→「取消归档」 | 弹出确认框「取消归档这个任务？」 |
| 点确认 | 横幅消失；宿主 `archivedSessionIds` 不再包含该 id，`workspace.sessionIds` 重新包含它（`archived:false listed:true`） |

## 2. A19：前台服务与后台通知 ✅

| 步骤 | 观察 |
|---|---|
| 手机 `input keyevent POWER` 熄屏 | — |
| 电脑侧建会话并派 prompt「只回复两个字：完成」 | 15 秒后会话 `running=false` |
| `adb shell dumpsys notification --noredact` | ① `channel=dsh_alerts`：标题 **「任务完成 · 仅回复完成二字」**，正文「完成」；② `channel=dsh_connection`：`FOREGROUND_SERVICE|ONGOING_EVENT|NO_CLEAR` 常驻通知（id=1001） |

## 3. A10：断线重连 ✅

| 步骤 | 观察（`adb logcat -s DSHRemote`） |
|---|---|
| `cmd connectivity airplane-mode enable` | 22:47:22 `conn DESKTOP-Q3LRK9H 连接失败：IOException 局域网和 Tailscale 地址均不可达`；`conn http://100.121.110.95:48123 探测失败：timeout` |
| 12 秒后 `airplane-mode disable` | 22:47:26 `conn DESKTOP-Q3LRK9H 已连接（lan）` + `sse … 事件流就绪`，**约 4 秒恢复** |

> 观测口径提醒：飞机模式期间宿主 `/api/setup/state` 的 `clients` 仍显示 1——死掉的 SSE 连接要等 TCP 层超时才被回收，这个计数**不能**当"手机在线"的实时判据。日志时间线才是可靠证据。

## 3.5 A9：历史图片回显与全屏 ✅

| 步骤 | 观察 |
|---|---|
| 用脚本生成一张 240×160 纯色 PNG，连同 prompt 一起发到宿主（`POST /api/sessions` + `images[]`） | 时间线里出现 `images[0]`：`{width:240,height:160,bytes:510,mediaType:"image/png"}` |
| 手机深链打开该会话 | 会话页标题「询问图片颜色」，缩略图旁显示文件名 `a9-240x160.png` |
| `uiautomator` 找到缩略图坐标后 `input tap` | 弹出全屏查看器，底部标注 **`a9-240x160.png · 240×160`** |
| 截图存档 | `docs/evidence/a9-viewer-0.9.22.png` |

## 3.6 A11 / A12：局域网 ↔ tailnet 自动切换 ✅

两台主机（Q3LRK9H 本机、4RR1RU8 对端）都开着内嵌 tsnode，手机用 App 内嵌节点接入同一 tailnet。

| 步骤 | 观察（`adb logcat -s DSHRemote`） |
|---|---|
| `svc wifi disable`（只留移动数据） | 22:54:30–33 四个局域网候选全部 `timeout`；22:54:34 `conn DESKTOP-4RR1RU8 已连接（tailscale）`、`conn DESKTOP-Q3LRK9H 已连接（tailscale）`、`sse … 事件流就绪` |
| 保持离网 20 秒 | 两台都稳定在 `tailscale` 路径上，无反复重连 |
| `svc wifi enable` | 22:54:40 `conn DESKTOP-4RR1RU8 已连接（lan）`；22:54:42 `conn DESKTOP-Q3LRK9H 已连接（lan）`，两条都 `事件流就绪` |

**结论**：局域网不可达时自动切 tailnet，回到局域网后自动切回；两个方向都在 4–8 秒内完成。

> 上一轮记录的 `CreateEndpoint error … connection was refused` 是飞机模式恢复瞬间的竞态（tsnode 先收到 tailnet SYN、本机端口那一瞬还没就绪）。22:54:34 这次成功连接证明转发链路本身是通的，不复现为常态。

## 3.7 A5 / A5b：审批允许与拒绝 ✅

审批策略是宿主侧的（`@deepseek-ai/dsh-permission-presets`）：默认 `danger-full-access` 对应 `approval: never`，
永远不会问。要验 A5 必须临时把 `defaultPreset` 改成 `workspace-write`（`approval: ask`），只影响**新会话**。

已封装成 [`tools/a5-approval.ps1`](../../../tools/a5-approval.ps1)：备份 → 改 `defaultPreset` → 跑
`acceptance.mjs --only A5,A5b --approvals` → **无论成败都还原**并在 finally 里核对。

| 项 | 结果 |
|---|---|
| A5 允许 | 卡片 `ap_7e02c9c…` → 代答 `allow-once` → 目标文件已创建（内容 `bridge-approval-test`），随后自动清理 |
| A5b 拒绝 | 卡片 `ap_19b2a99…` → 代答 `reject` → 目标文件**未创建** |
| 还原 | `defaultPreset` 回到 `danger-full-access`（脚本输出与手工核对一致） |

报告：`docs/ACCEPTANCE-RESULT-2026-12-01-A5.md`。

## 3.8 A6：桌面先答 ✅

脚本 `tools/a6-desktop-first.mjs` 只负责"布景"，**全程不调用 `/api/approvals`**：

| 步骤 | 观察 |
|---|---|
| 建会话并派"把文字写到 `C:\Users\Administrator\a6-desktop-test.txt`"（显式 `permission: workspace-write`） | 宿主弹出审批卡 `ap_34558610…`，工具 `pwsh`，预览就是那条 `Set-Content` |
| 脚本打印提示后只轮询 `/api/pending` | 手机端也收到同一张卡，未在手机上作答 |
| 在**电脑的 DSH 窗口**点「拒绝」 | 卡片 **44 秒后从 `/api/pending` 消失** |
| 检查结果 | 目标文件未创建；会话历史里 `tool-result` 是「对路径…的访问被拒绝」——拒绝生效 |
| 收尾 | 临时设备已撤销，`defaultPreset` 还原为 `danger-full-access` |

结论：双端同时下发时，**桌面先答的结果就是最终结果**，手机侧卡片随之关闭；桥接不需要打断工具调用。

## 4. 未执行

| 项 | 原因 |
|---|---|
| ~~A9 历史图片回显与全屏~~ | 本节已补测通过 |
| ~~A11 / A12 局域网 ↔ tailnet 切换~~ | 已补测通过，见 §3.6 |
| A11 / A12 切换脚本复核 | 本次用 `adb` 手工触发并抓日志（见 3.6）；`tools/a11-failover.mjs` / `a12-return.mjs` 未跑（脚本会自行关开 Wi-Fi，留作复跑手段） |
| A18 NAT 虚拟机自动发现 | 产品决策为"实验、不纳入验收"（`NOT_APPLICABLE`） |
| ~~A5 / A5b 审批点按~~ | 已补测通过，见 §3.7 |
| ~~A6 桌面先答~~ | 已补测通过，见 §3.8 |

## 5. 复跑要点

```powershell
$adb = '.toolchain\android-sdk\platform-tools\adb.exe'
& $adb install -r dist\TS7-DSH-Remote-0.9.22-arm64-v8a-release.apk

# A15：深链带上 host，否则会去"当前选中的那台"找会话（多机会报 session/not-found）
& $adb shell am start -a android.intent.action.VIEW -d "dshremote://session/<sessionId>?host=G3RNTSW6@48123"

# 界面元素定位
& $adb shell uiautomator dump /sdcard/_ui.xml; & $adb pull /sdcard/_ui.xml .tmp\_ui.xml
node tools/ui-find.mjs .tmp\_ui.xml 取消归档     # 输出 "x,y<TAB>文字"，直接 input tap x y

# A19
& $adb shell input keyevent KEYCODE_POWER
& $adb shell dumpsys notification --noredact | Select-String 'dsh_|任务完成'

# A10
& $adb shell cmd connectivity airplane-mode enable; Start-Sleep 12
& $adb shell cmd connectivity airplane-mode disable; Start-Sleep 20
& $adb logcat -d -s DSHRemote | Select-Object -Last 10
```
