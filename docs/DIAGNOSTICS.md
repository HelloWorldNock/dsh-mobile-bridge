# 故障诊断与支持材料

> 对应实施计划 §7.4。目标是：不看源码也能判断"卡在哪一层"，并且拿到的东西能直接贴给维护者。

## 1. 两端各有一份日志，先确定看哪份

| 位置 | 内容 | 怎么拿 |
|---|---|---|
| **Host** `%DSH_HOME%\storages\mobile-bridge\logs\bridge.log` | 插件启动、路由、审批、SSE、Tailscale 节点、错误 | 面板「运行日志」→ 导出；或手机「设置 → 排查与日志 → 导出运行日志」；或 `GET /api/logs` |
| **Android** `RunLog`（内存 400 行） | 连接、选路、SSE 事件、通知、配对 | 设置 →「导出运行日志」（会拼上每个主机的日志段） |
| **Android logcat** | 同上，实时 | `adb logcat -s DSHRemote` |

导出的是纯文本 `.log`，文件名带时间戳。**导出前请自己扫一眼**：里面有主机名、工作区绝对路径、
会话标题；token 与组密钥只以摘要形式出现，不会出现原文。

## 2. 三分钟定位法

```
手机能连上吗？
├─ 不能
│  ├─ curl http://127.0.0.1:48123/health 通？ ── 不通 → 插件没加载（见 §3 A）
│  │                                          └─ 通   → 手机侧连不上（见 §3 B）
│  └─ health 通但手机报错 → 看错误码（见 §4）
└─ 能连上，但功能不对
   ├─ 列表空 → 归档/过滤问题（§3 C）
   ├─ 审批不弹 → 预设策略与回答者在线（§3 D）
   └─ 事件流反复"已连接/连接中"→ SSE 被掐断（§3 E）
```

## 3. 常见症状与处置

### A. 插件好像没加载

1. DSH 侧栏有没有「手机远控」按钮；设置 → 插件里 `mobile-bridge` 的 `fiberPhase` 是不是 `active`。
2. `curl http://127.0.0.1:48123/health`：连接被拒 = 没监听；返回版本号 = 正常。
3. 面板顶部的兼容性横幅：`ok=false` 说明宿主接口缺失（换回匹配的 DSH 版本，或升级插件）。
4. 改过 host 代码后必须**完整重启**（F5 只重载面板，不重载 host bundle）。

### B. 手机连不上

| 检查 | 做法 |
|---|---|
| 地址对不对 | 面板会显示局域网与 tailnet 两类地址；手填时带上端口（`192.168.x.x:48123`） |
| 明文策略拒绝 | 日志里 `network/cleartext-blocked`：公网 IP/域名必须 https，内网才允许 http |
| 配对失效 | 手机提示重新配对：token 被面板撤销，或换了装置（`deviceId` 变了） |
| 候选地址串台 | 同网段多台桥接时，App 会逐个试并在 `RunLog` 记每个候选的失败原因 |
| 防火墙 | Windows 首次监听会弹授权；没放行时手机侧表现为超时 |

### C. 列表为空或不全

- 归档会话不显示（PC 与手机共用同一份归档集合）；被归档的会话在手机详情页有横幅和「取消归档」。
- 桥接只返回"仍属于某工作区"的会话；DSH 里被移出工作区的会话不会出现。

### D. 审批/提问不弹

1. 会话的权限预设是不是 `ask`：`read-only` / `workspace-write` 才会问；`danger-full-access` 直接执行。
2. 有没有"回答者"在线：桌面端审批 UI 或手机前台服务，至少一个。
3. 操作是不是敏感动作：工作区内新建文件、`echo` 这类本来就不会问。

### E. 事件流反复"已连接 / 连接中"

- 历史故障：宿主 0.2.2 严格代理把插件打崩（0.9.16 修）、`/api/events` 裸 `return` 让响应被提前结束（0.9.18 修）。
- 现在的判据：手机 75 秒收不到任何数据（含 20 秒心跳）即判死链并重连；`bridge.log` 里能看到 `phone stream detached`。

## 4. 错误码速查

手机按 `code` 分支、不解析 message；完整表见 [API.md](API.md) §6。常用的这些：

| 错误码 | 含义 | 通常怎么处理 |
|---|---|---|
| `auth/unauthorized` | token 无效/已撤销 | 重新配对 |
| `auth/forbidden` | 凭据类型不允许该操作（如组内成员调审批） | 换机主手机操作 |
| `collab/forbidden` | 组内成员碰了协作工作区之外的资源 | 正常拒绝；把任务放进协作工作区 |
| `collab/no-workspace` | 本机没配协作工作区 | 面板里选一个协作目录 |
| `network/cleartext-blocked` | 公网地址走 http 被策略拒绝 | 用内网/tailnet 地址，或 https |
| `session/active` / `session/loaded` | 会话运行中 / 仍驻留内存 | 等这轮结束；后者重启 DSH 再删 |
| `prompt/too-long` | 超过 20000 字 | 拆分 |
| `prompt/too-many-images` / `image-too-large` | 超过 4 张 / 单张超限 | 减少张数或换图 |
| `permission/bad-request` | 少了 `preset` 字段 | 客户端 bug，附日志报告 |
| `plan/bad-request` | `active` 不是布尔 | 同上 |
| `setup/csrf` | 面板 CSRF 失效 | 刷新页面（面板每次启动会取新 token） |

## 5. 提问时请带上这些

```text
版本：Host <x.y.z> · App <x.y.z>（面板「关于」/ 设置「关于」）
宿主：DSH <版本>，平台 <Windows 版本>
网络：局域网 / 系统 Tailscale / 内嵌 tsnode（三选一，说明是哪种）
症状：一句话 + 复现步骤
证据：bridge.log（导出的 .log）+ 手机导出的日志；截图可选
错误码：界面或日志里的 `xxx/yyy`
```

**不要**附：`state.json` 原文、`keystore.properties`、任何 `.jks`、tailscaled 状态目录。

先生成一份脱敏诊断包再贴，能省掉来回：

```powershell
node tools/diagnose.mjs --out "$env:TEMP\ts7-diagnose.txt"
# 内含：版本 / git HEAD / /health / 兼容性探针 / 组与设备数量 / 设置（路径已换成 <HOME>）/ 最近 60 行日志
# --check 会自检：输出里出现 dshm_/dshp_/dshg_/tskey- 或本机用户目录就判失败
```

## 6. 诊断能力现状

| 能力 | 状态 |
|---|---|
| 双端日志导出（`.log`） | 已有：面板「运行日志」、手机「导出运行日志」 |
| 宿主兼容性自检（必需/可选接口） | 已有：启动时跑一次，结果进面板横幅与日志 |
| 一键诊断包（脱敏、含环境+状态+日志） | **已有**：`node tools/diagnose.mjs --out <文件>`（门禁 G20 会跑一次 `--check` 自检，确认输出里没有凭据样式与本机用户目录） |
| 错误码到处置的映射 | 本文 §4（按需继续补） |
