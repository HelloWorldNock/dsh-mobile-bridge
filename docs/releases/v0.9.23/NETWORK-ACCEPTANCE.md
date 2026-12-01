# 网络与历史分页验收（NET-01 部分）

> 实施计划 §5.5 / §5.6 中能在单机 + 真实宿主上验证的部分。执行时间 2026-12-01 22:40（Asia/Shanghai）。
> 宿主：0.9.22（`G3RNTSW6`），走 loopback；真机相关项不在本文范围。

## 1. 历史分页（`beforeSeq`）

评审遗留过一个"待确认"：手机端发 `beforeSeq`，宿主是否真的按游标翻页。实测：

| 请求 | 结果 |
|---|---|
| `GET /api/sessions/<id>/history?maxMessages=5` | 200，5 条，`seq=[2753,2756,2764,2765,2769]`，`hasMore=true` |
| `GET …/history?maxMessages=5&beforeSeq=2753` | 200，5 条，`seq=[2736,2740,2743,2747,2750]`，`hasMore=true` |
| 重叠检查 | **无重叠**，且第二页每条 `seq` 都 `< beforeSeq` |
| `maxMessages=9999` | 200，**夹到 200 条**（宿主上限） |

**结论：`beforeSeq` 生效，翻页不重不漏；`maxMessages` 上限 200 与文档一致。**

复跑：见 `tools/acceptance.mjs` 的历史用例，或直接对运行中的桥接发上面两条请求（需要设备 token）。

### 单测覆盖

`host/test/history.test.js` 新增 4 例，覆盖：
- `beforeSeq=42.6` → 透传成 `43`；`maxMessages=9999` → 夹到 200；
- `beforeSeq` 为 `undefined / 0 / -5 / NaN` 时不带这个字段（不会把"没有游标"误传成 0）；
- `page` 不可用时回退 `events`；全都没有时报出可读错误；
- 子代理会话先收到 durable-parent 拒绝、换地址后重试成功。

## 2. SSE 与鉴权

| 项 | 结果 | 来源 |
|---|---|---|
| 事件流鉴权：无 token / 伪造 token | 401 / 401 | A21（`docs/ACCEPTANCE-RESULT-2026-12-01.md`） |
| 一轮对话的流式：从派 prompt 到落盘 | 6188 ms、3 条记录 | A4 |
| 手机 75 s 静默判死链、断线重连 | 未验（需真机） | — |
| `assistant.delta` 乱序/补齐 | 单测覆盖（`SessionEvents` 只累积 `phase=delta/kind=text`，末尾 12000 字） | `SessionEventsTest` |

## 3. Tailscale

| 项 | 结果 |
|---|---|
| 内嵌 tsnode 启动、状态上报、退避重启 | 单测覆盖（`tailscale.test.js` 9 例） |
| 双机跨 tailnet 协作 | 未验（本次走局域网） |
| 手机首次授权（浏览器登录 / authkey） | 未验（需真机 + tailnet 账号） |
| LAN ↔ tailnet 选路切换 | 未验（需设备离网/回网，A11/A12 记录停在 0.9.18） |

## 4. 仍然需要真机或跨网络的项

- A9–A12、A15、A19（图片全屏、断线重连、切网、归档就地取消、锁屏通知）
- 历史分页在手机 UI 上的滚动加载（本次只验了 HTTP 层）
- Tailscale 首次授权与跨网段协作
