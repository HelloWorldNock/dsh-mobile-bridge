# DSH 0.3.0-rc.5 兼容性复测（host 0.9.25）

日期：2026-12-25。范围仅限 `host/` 插件在运行中的 DSH Desktop 上的兼容性复测，不是发布说明，也不改 Android、版本号或发布物。

## 结论

**没有发现 rc.5 带来的不兼容或代码缺陷。** 0.9.25 的已发布代码与版本号保持不变：宿主健康、23 项启动兼容性探针全部通过、宿主与客户端注册都在、现有测试全绿（1 条真实宿主集成用例按设计跳过）。`engines.dsh = "^0.3.0-rc.1"` 仍然覆盖 rc.5，无需改范围或升版本。

## 实测证据（本机运行中的 DSH Desktop）

- **宿主版本**：`cordis_inspect` 的 host `Runtime.getVersion` → `0.3.0-rc.5`；安装包 `@deepseek-ai/dsh/package.json` 的 `version` 同为 `0.3.0-rc.5`。
- **桥接健康**：`GET http://127.0.0.1:48123/health` → HTTP 200，`{"ok":true,"version":"0.9.25"}`；桥接日志显示进程为 `v0.9.25 · win32/x64 · node v24.22.3`。
- **启动兼容性探针**：`GET http://127.0.0.1:48123/api/setup/state`（仅本机回环、只读）→ `version: 0.9.25`，`compatibility.ok: true`，`summary: "宿主接口齐全"`，`problems: []`，`warnings: []`；23 项检查全部 `ok`（9 项必需 + 14 项可选服务），其中 `sessionController` 的 `list`/`prompt`/`cancel`/`rename`/`create`/`resolveAgent`/`follow`、`workspaceRegistry` 各接口、`on`/`get`/`effect`/`logger`、`attachments`/`typertGateway`/`commands`/`permissionPresets`/`sessions` 均为 `ok`。同一响应里 `logs.dropped: 0`、`logs.error: null`。
- **宿主注册**：`cordis_inspect` host `Config.listConfigs(name="dsh-mobile-bridge")` 有 `include:mobile-bridge` 行（包名 `dsh-mobile-bridge`；`status: absent` 是「未声明 Config schema」的状态，插件本身在运行）。`host/` 的 bundle row 与 `GET /health` 由该进程实际提供服务，说明插件已被加载。
- **客户端注册**：`cordis_inspect` client `Slots.listSubTree` 显示
  - `settings.section` 的 occupants 含 `id: "dsh-mobile-bridge"`、`order: 50`、`active: true`；
  - `sidebar.footer.action` 的 occupants 含 `id: "dsh-mobile-bridge-sidebar"`、`order: 20`、`active: true`。
  两侧槽位都仍存在，注册参数（`id`/`order`/`label`）与 rc.5 的 slot catalog 一致。
- **启动后的运行日志**（`GET /api/setup/logs?lines=400`，只解析级别与消息，未落盘原始内容）：当前 rc.5 进程内的桥接存续日志从 `2026-12-24T20:05:36Z` 开始，共 14 行（5 INFO / 6 DEBUG / 3 WARN / 0 ERROR）。3 条 WARN 是 2 次更新检查超时和 1 次 `closing slow SSE client 3`；DEBUG 里有 3 次 `forwarded user-questions/request already left the registry` 和 2 次 `phone stream detached; pending cards kept until timeout`，说明 rc.5 上提问 waterfall 已被真实触发、SSE 客户端曾连上，未出现适配器、follow、审批或事件订阅相关报错。

## 与 rc.5 源码契约的核对

在安装目录的 `app.asar` 中只读查看 `@deepseek-ai/dsh` 0.3.0-rc.5 源码与升级指南（解到系统临时目录查看，未写入仓库）：

- 升级指南最高只有 `v0.3.0-rc.1`（Computer use 并入内置设置）和 `v0.3.0-rc.2`（内置 Chat 预设工具与电脑操作技能/默认开启相关）的条目，没有涉及本插件使用的 `sessionController`、`workspaceRegistry`、`api-session/*`、`approval/request`、`user-questions/request` 或两个客户端 slot。
- `dsh-api-session-controller`：`list(_request, signal)` 返回 `{ items }`；`prompt(request, signal)` 接受 `{ requestId, sessionId, mode: 'queue'|'steer', content, clientTimeZone? }`；`cancel({ sessionId })`、`rename({ sessionId, title })`、`create({ workspaceId|cwd, agentPreset?, sessionId? }) → { sessionId, agentPreset? }`、`resolveAgent(sessionId) → { agent } | { error }` 均与 `host/lib/adapters/dsh/session-adapter.js`、`routes/sessions.js`、`server.js` 的调用形状一致；`follow({ address, maxMessages, assistantStream })` 仍接受这两个选项，输出仍为 `snapshot` / `event` / `assistant-stream` 帧（`header`、`cursor`、`records`、`hasMore`、`projections` 字段不变）。
- `api-session/added|removed|status|activity|error` 仍由 `SessionController` 发出；summary 形状含 `sessionId`、`updatedAt`、`running`、`blank`、`agentAvailable`、`projections`、`cwd`、`parentSessionId`、`origin`，与 `dto.serializeSummary` 的读取一致。
- `dsh-workspace`：`archivedSessionIds` 仍是同步 getter；`list()`、`create(path, title)`、async `resolveByPath(path)`、`archiveSession`/`unarchiveSession`、`workspace.detachSession` 都在。
- `dsh-user-approval`：`approval/request` waterfall 仍存在，结果值仍为 `allowed-once`/`rejected`/`cancelled`/`unavailable`。`dsh-user-questions`：`user-questions/request` 的 `wait.timed`、`intent.kind === 'plan-review'`、`agent`、`signal` 仍存在，与 `approvals.js` 的判断一致。
- `dsh-api-gateway` 的 `typertGateway` 仍提供 `hasLiveClient()`、`pendingRemoteEvents`、`finishRemoteEvent(pending)`；pending 项仍带 `frame.event`、`frame.request`、`source.resolve`，与 `approvals.js` 撤桌面卡片的逻辑一致。
- 一处非阻塞差异：rc.5 的 `permissionPresets.catalog()` 返回 `{ options, defaultOptions }`，不再带 `defaultPreset`。桥接只把目录原样转给手机，Android 的 `PresetCatalog` 仅读 `options`（空列表时回退到内置三项），没有代码读取 `defaultPreset`，因此不构成功能缺陷，本次不改。

## 测试

在 `host/` 下执行：

| 命令 | 结果 |
| --- | --- |
| `node scripts/check.mjs` | 通过：`checked 27 host modules` |
| `node --test --test-reporter=tap` | 210 例：209 过，1 跳过，0 失败（约 5.1 s） |

跳过的 1 例是 `test/integration/prompt.test.js` 的「真实宿主：配对 → 建会话 → prompt → 历史落盘 → 归档」，仅在 `DSH_BRIDGE_INTEGRATION=1` 时运行。它会对正在运行的宿主 `POST /api/pair` 新增一台设备，并新建、发 prompt、归档一个真实会话；本次审计按约束不调用会改状态/配对数据的接口，因此**没有运行它**，也没有把它计为通过。

## 本轮未验证

- 没有做真实 UI 交互（本轮未使用 Computer Use/浏览器；未点开侧栏按钮或设置页，只确认了 slot 与宿主行的注册状态）。面板实际渲染与按钮点击未验证。
- 没有 Android 真机/模拟器与 APK 验证，Android 侧本轮未改。
- 未用已配对设备 token 调 `/api/sessions`、prompt、follow、审批作答等需要鉴权的接口；上面那条真实宿主集成用例也保持跳过，所以「配对→建会话→prompt→历史→归档」整条链路本轮没有在 rc.5 上端到端重跑（运行日志里的提问 waterfall 与 SSE 连接活动是运行时旁证，不是完整链路证明）。

## 版本与发布元数据

未改 `host/package.json` 的 `version`（0.9.25）与 `engines.dsh`（`^0.3.0-rc.1`），未改 `host/lib/index.js` 的 `VERSION`、Android `versionCode`/`versionName`、`dist/`、签名、release notes 或 changelog。本次只更新了 `docs/HANDOFF.md` 的宿主基线并新增本记录。
