# 状态机测试记录（STA-01 / STA-02）

> 实施计划 §6.1、§6.2。基线 0.9.22 → 本轮 0.9.23 候选。

## 1. 抽出了什么

`BridgeRepository` 里的状态逻辑被拆成两层纯函数（不碰 `Context`、不写日志、不发事件）：

| 文件 | 内容 |
|---|---|
| `data/SessionEvents.kt` | `applyUpserted` / `applyStatus` / `applyActivity` / `applyRemoved` / `isStreamingText` / `applyDelta` / `snapshotAssistantText` / `withoutApproval` / `withoutQuestion` / `applyError` / `noticeAction` |
| `data/StateProjection.kt` | `resolveActiveId`（当前主机解析）、`isActiveArchived`（归档横幅判定） |
| `data/RequestBodies.kt` | 11 个请求体拼装函数（全部字段过编码器，含 `mode` / `action`） |

`BridgeRepository.handleEvent` 的 7 处内联逻辑与 `sync()` 的两处判断改为调用它们；`BridgeClient` 里不再有内联 `buildString`。对外方法签名未变。

## 2. 覆盖情况（15 类 SSE 事件）

| 事件 | 覆盖 | 用例 |
|---|---|---|
| `session.added` / `session.updated` | ✅ | `SessionEventsTest`「session updated clears the archived flag…」「session added appends…」 |
| `session.status` | ✅ | 「status without a replacement only flips running」「status with a replacement upserts…」「unknown session … changes nothing」 |
| `session.activity` | ✅ | 「activity moves the session to the top by recency」「activity with no timestamp still re-sorts…」 |
| `session.removed` | ✅ | 「archived removal …」「real removal drops the session…」 |
| `assistant.delta` | ✅ | 「only delta text frames are accumulated」「delta accumulates and keeps only the tail」 |
| `session.snapshot` | ✅ | 「snapshot keeps the last assistant text and truncates it」「snapshot without assistant text yields null」 |
| `session.event` | ✅ | `SessionSyncManagerTest`（6 例：去重、乱序 seq、turn 起止） |
| `session.error` | ✅ | 「session error keeps the previous reason when the frame carries none」 |
| `approval.requested` | ✅ | `SessionSyncManagerTest`（upsertApproval） |
| `approval.closed` | ✅ | 「closing an approval drops only that card and is idempotent」 |
| `question.requested` | ✅ | `SessionSyncManagerTest`（upsertQuestion） |
| `question.closed` | ✅ | 「closing a question keeps approvals and other questions」 |
| `notice` | ✅ | 「notice frames are classified」 |
| `hello` | ⚠️ 未覆盖 | 连接状态机，牵 `ConnectivityManager`，不是纯函数；真机侧由 A10（断线重连 4 s）覆盖 |
| `session.removed`（归档后取消） | ✅ | 与 A15 真机路径一致 |

投影决策（计划要求的「`sync()` 至少 3 个测试」）：

| 用例 | 断言 |
|---|---|
| 当前主机仍在就保留 | `resolveActiveId('b', [a,b,c]) === 'b'` |
| 当前主机没了退回最后加入 | `resolveActiveId('gone', [a,b,c]) === 'c'` |
| 没有主机 | `resolveActiveId(*, []) === null` |
| 归档横幅只对当前会话 | `isActiveArchived(s1, {s1,s2}) === true` |
| 切换主机不串线 | 主机 B 没归档任何东西时，同一 id 判定为 false |

## 3. 数字

| 套件 | 例数 |
|---|---|
| `SessionEventsTest` | 17 |
| `StateProjectionTest` | 5 |
| `RequestBodiesTest` | 13 |
| `SessionSyncManagerTest`（既有，本次未改） | 6 |
| Android 合计 | **93 例 / 13 类 / 0 失败** |

复跑：`powershell -File tools/test-android.ps1`。

## 4. 仍未做

- `hello` 事件的纯化：它改的是连接状态机（`ConnectionState`、`eventFailures`、重连触发），抽纯函数需要把整条连接生命周期一起搬，收益不抵风险；真机 A10 已覆盖行为。
- `sync()` 的**字段搬运**部分（约 30 行赋值）没有单独测试——没有分支可断言。
- UI 层（Compose 屏幕）没有 instrumentation 测试，仍是 JVM 纯逻辑测试。
