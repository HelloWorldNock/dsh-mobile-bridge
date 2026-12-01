# 宿主真实加载验收（HOST-ACCEPTANCE）

> 实施计划 §5.3。执行时间 2026-12-01 22:32–23:05（Asia/Shanghai）。
> 宿主：DSH Desktop（`0.2.x`，本机），插件：`dsh-mobile-bridge` **0.9.22**，加载方式：`profiles\desktop\node_modules\dsh-mobile-bridge` → 仓库 `host/` 的目录联接。

## 1. 加载与自检

| 项 | 结果 |
|---|---|
| 完整重启 DSH 后加载 | `GET /health` → `{"ok":true,"version":"0.9.22","deviceId":"G3RNTSW6"}` |
| 启动兼容性探针 | `/api/setup/state.compatibility` → `ok=true`，`summary="宿主接口齐全"`（必需接口 `sessionController` / `workspaceRegistry` / `ctx.get` 全部命中） |
| 端口 | `0.0.0.0:48123` LISTEN；局域网地址 `192.168.1.109`、tailnet `100.121.110.95` 同时广播 |
| 内嵌 tsnode | `phase=running`、`state=Running`、`ip4=100.121.110.95`、peer 2 台、`health=[]` |

## 2. 业务链路（真实宿主 + 真模型）

| 链路 | 证据 |
|---|---|
| 会话列表 | A2：84–87 个会话 / 15 个工作区，归档 72 条被正确剔除 |
| 建会话 + 流式 | A3/A4：一轮 6188 ms、3 条记录落盘 |
| 审批双端下发 / 计划审阅 | A7：plan-review 卡 `planReview=true`，代答「Keep planning」，计划正文 1449 字 |
| 归档 / 取消归档 | A13/A14 + 真机 A15（电脑归档 → 手机就地取消） |
| 历史图片 | A9：素材 240×160 PNG，手机全屏查看器标注 `240×160` |
| SSE | 事件流在手机与 PC 面板同时在线；A21 鉴权（无 token / 伪造 token 均 401） |
| 协作组 | 两台 0.9.22 主机（Q3LRK9H / 4RR1RU8）经成员凭据握手，派活 8 s 完成并取回产物 |
| 面板 | 用户已在宿主内打开过「手机远控」面板；**修完 `BRIDGE_PORT` 后未再目视复核**（回归测试已覆盖该行） |

## 3. 与 0.9.21 的回归对照

| 风险点 | 0.9.22 实测 |
|---|---|
| 组凭据从共享密钥换成成员凭据 | 迁移后两机心跳正常；`peers[].tokenHash` 就位；心跳 `lastSeenAt` 持续刷新 |
| Peer 资源边界收紧会不会误伤机主 | 手机端全部功能正常（A0–A21 中机主路径零失败） |
| 面板引用被删变量（`BRIDGE_PORT`） | 已修 + 回归测试；真实渲染待目视 |
| `collab.js` 仍读旧 `secret` | 已修；重启后 `collab peers/delegate/files/fetch` 四步闭环 |

## 4. 未覆盖

- 面板在宿主内的目视渲染（G00 的"肉眼确认"部分）——需要你打开面板看一眼。
- 宿主版本升级路径（0.2.x 内跨小版本）本身没有重跑；本次只验当前这个版本。
- 多 profile 安装（`dsh plugin add file:...tgz`）未重跑；用的是目录联接的开发态。
