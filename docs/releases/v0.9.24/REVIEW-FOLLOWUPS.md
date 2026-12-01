# 评审跟进清单（v0.9.23 之后）

来源：`diff-review` 对 v0.9.23 改动的独立评审。P0/P1 已在 **v0.9.24** 修掉；下面是剩下的 P2。

| # | 位置 | 问题 | 建议 | 状态 |
|---|---|---|---|---|
| 1 | `android/.../SecureStorage.kt`（`migrate` 的 `continue` 与 `migrateIfNeeded` 早退） | `KEY_HOSTS` 写成功后若 `KEY_ACTIVE` 写失败，下次启动会因早退条件命中而**永不重试**剩余键；明文残留且读路径优先加密存储，等于丢配置 | 早退改成"所有 `MIGRATED_KEYS` 都满足 secure 有值且 plain 无值" | 待修 |
| 2 | `SecureStorage.writer()` | 成功即清 `lastError`；`HostStore.load()` → `store()` → `writer()` 成功一次就把"未加密保存"的告警擦掉 | 只在真正写入成功后清；读路径不动 | 待修 |
| 3 | `tools/check-imports.mjs` 的 `SPECIFIER` | 只匹配同一行的 `from '…'`，仓库里 3 处多行 import 从未被解析（`tailscale.test.js`、`client-render.test.js`、`services.test.js`） | 改成跨行匹配 `import[\s\S]*?from\s+['"]…` | 待修 |
| 4 | `tools/diagnose.mjs --check` | 把已脱敏的同一段文本再喂同一批正则，等于自证；新增凭据前缀时它照样 PASS | 加一段含假凭据的 fixture 跑 `redact()` 并断言被替换 | 待修 |
| 5 | `tools/verify-release.mjs` | 只要求三包证书"互相一致"，debug 证书也能 PASS；无 `keystore.properties` 的机器上必然红（release 包不构建） | 把期望 DN/指纹写进脚本；无密钥时按 manual 记录 | 待修 |
| 6 | `host/lib/client-src/panel.mjs` 的 `api()` | 非 2xx 也继续试下一个候选，最后一次网络错误会盖掉真实 HTTP message；地址框每敲一个字符就重连 + 写 localStorage | 仅网络异常才换候选；地址框改 `onBlur`/保存时提交 | 待修 |
| 7 | `host/lib/state.js` 的 `legacySecretHash` | 永不过期、也没有删除入口（`SECURITY.md` 写"删除该摘要"但没有任何 action 能做到） | 加 `/api/setup/group {action:'forget-legacy'}`，文档写清有效期 | 待修 |
| 8 | `host/lib/group.js` 的 gossip 分支 | `payload.peers[].tokenHash` 没透传（`upsertPeer` 只在显式传时覆盖）；三机以上的组成员之间要靠"互相直接握手"才拿到摘要 | 若要支持星型之外的全互连，由组主在 `acceptJoin` 时单向下发摘要 | 设计待定 |

## 复跑

```powershell
cd host; node --test          # 210 例
node tools/gates.mjs          # 14 通过 / 0 失败 / 6 需人工
```