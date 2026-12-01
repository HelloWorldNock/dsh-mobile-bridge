# v0.9.22 — 安全收口：组凭据不再明文落盘、Peer 资源边界、发布物硬门禁

这一版不加功能，只把三条已经证实的安全/发布问题关闭。按《TS7 DSH Remote 开发实施计划》v0.9.22 阶段执行。

## 一、SEC-01：组凭据改为摘要存储

**问题**：`state.json` 里存着 `dshg_` 共享组密钥原文，而 README 与 SECURITY 都写"只存 SHA-256"。
拿到这个文件就等于拿到整台机器的会话接口。

**改法**：

- 组不再有"一份密钥通行全组"的共享主密钥。每台机器一把成员凭据（`dshp_` + 32 字节随机）：
  - 本机只保存**自己那把的原文**（出站握手要用，它只代表这一台机器）与**所有成员凭据的 SHA-256 摘要**；
  - 入站校验把请求里的 token 算摘要后与已知摘要做定时安全比较；
  - 移出成员＝删掉那条摘要，凭据立刻失效，不需要重建整个组。
- 0.9.21 及更早的状态在启动时**一次性迁移**：旧共享密钥换成 `legacySecretHash`（老成员的入站请求仍可通过），生成 `selfToken`，删除原文；迁移后立刻落盘，幂等。
- `state.js` 新增 `migrateGroupAuth()`；`group.js` 新增 `tokenMatches()` / `members()`；`secretMatches()` 保留为兼容别名。

**升级注意**：新旧版本混用时，新主机出站握手的凭据老主机还不认识（对端显示离线）。建议整组同批升级；旧组的内站兼容不影响本机被调用。

## 二、SEC-02：Peer 协作工作区权限隔离

**问题**：协作根只约束"建会话/续跑"，`prompt`、`cancel`、详情、历史、图片、归档、删除全都不校验。

**改法**：

- 统一断言：Peer 的每个 `sessionId` 动作都走 `assertPeerSession()`（协作根内才放行，没有可判定 `cwd` 的会话一律拒绝）。
- 列表按每条会话的 `cwd` 过滤；`/api/workspaces` 只返回协作根内的工作区，且不返回默认根目录。
- `/api/pending`、审批与提问代答、`/api/subscribe`、`/api/group/invite`、`/api/group/link`、`POST /api/workspaces` 对 Peer 一律 403。
- **没配置协作工作区时 Peer 一律拒绝**（新错误码 `collab/no-workspace`）——"没设白名单"不再等于"全部放行"。
- Owner（手机 / 本机面板）权限不变。

## 三、SEC-03 / SEC-04：Android 网络策略与凭据保护

- 通知上的审批动作改走 `DirectRequest`，与 `BridgeClient` 共用 `NetworkPolicy`；公网 http 直接拒绝，不再把设备 token 明文发出去。
- 移除 `AndroidManifest` 的 `usesCleartextTraffic`（有 `networkSecurityConfig` 时它本就被忽略，留着只会造成"平台允许一切明文"的误读）。
- `SecureStorage`：Keystore 不可用时**不再静默退回明文写**——`HostStore.save/setActive` 拒绝落盘并返回 false，原因进 `SecureStorage.lastError`，设置页「安全」区块显示警告。
- 迁移修正：先确认加密侧写入成功再删明文（旧实现无论写没写成功都删，Keystore 抖动时会丢配对记录）。
- 仓库清洁：`.tmp/` 的调试残留（含一把设备 token）已移出仓库到备份目录；新增两条卫生断言（跟踪文件里不得出现真实凭据、运行期残留不得入库）。
- `RunLog` 的 logcat 写入包进 `runCatching`，JVM 单测与异常 ROM 下不再因日志失败炸业务路径。

## 四、REL-01 / REL-02：发布物硬门禁

新增 `tools/verify-release.mjs`（门禁 G16，`release.mjs` 的 gates 步骤也会跑）：

- 必需产物清单一个都不能少（tgz / 三个 debug / 三个 release / tsnode / SHA256SUMS）；
- `SHA256SUMS` **恰好**覆盖必需产物，多一个少一个、哈希不符都失败；
- 三个 release APK 逐一 `apksigner verify`，证书 DN 与 SHA-256 指纹必须一致；
- 三个 release APK 的 package / versionName / versionCode 必须等于本次版本；
- `apksigner` 走 `java -jar`，绕开中文路径下 `cmd /c *.bat` 的截断问题。

**这条门禁当场抓到了 0.9.21 的老问题**：`dist/SHA256SUMS-0.9.21.txt` 少了 tsnode 一行（7 行 vs 0.9.20 的 8 行）。

## 四点半、SSE 事件状态转换（STA-01）

`BridgeRepository.handleEvent` 里 7 处内联状态变更抽成 `data/SessionEvents.kt` 的纯函数（会话增删改、状态翻转、activity 重排、归档 vs 删除、流式正文累积与截断、快照助手正文、notice 分类），`SessionEventsTest` 用 14 例覆盖「重复/乱序/异常形态不会把状态搞坏」。Repository 只保留编排与上屏。

## 四点七五、修掉面板的 `BRIDGE_PORT is not defined`

UI-01 换掉硬编码端口时删了 `BRIDGE_PORT` 的声明，却漏了状态栏那一处引用：离线分支不会求值那一行，
所以单测全绿，真机一点「手机远控」就报 `BRIDGE_PORT is not defined`。

- 修法：`bridgePort()` 从当前 `BASE` 解析端口（https 缺省 443、http 缺省 80、兜底默认 48123）。
- 回归测试：`client-render.test.js` 新增「渲染已连接状态」一例——喂一份 `/api/setup/state`、把 effect 跑完，
  逼它走到求值那一行。**已验证这条测试对旧代码会失败**（`ReferenceError: BRIDGE_PORT is not defined`），
  修好后通过。

## 五、文档

- `docs/API.md`：组接口（join/hello）字段、Peer 资源边界、`collab/no-workspace`。
- `docs/SECURITY.md`：凭据表改为"一成员一凭据 + 摘要校验"，写明 0.9.22 起的边界。
- `README.md`：安全模型段落重写；测试计数、版本引用同步。
- `docs/TESTING.md`、`docs/ROADMAP-STATUS.md`、`docs/HANDOFF.md`：测试计数、R26 状态、模块数、面板测试描述校正。
- 新增 `tools/check-doc-counts.mjs`（门禁 G17）：静态统计用例数与模块数，核对五份文档的 10 处声明——0.9.21 时那四个互相矛盾的用例数不会再出现。

## 四点五、面板端口（UI-01）

- 面板默认连 `127.0.0.1:48123`；成功连过一次的地址记进 `localStorage`，启动时优先试它，失败再回退默认。
- 「桥接设置」新增「桥接地址」输入：改过 `cordis.patch.yml` 的 `port` 后填一次即可（面板在 DSH 渲染进程里，拿不到宿主配置，这是目前唯一可行的办法）。
- 该输入只在面板传了 `bridgeBase` 时渲染，旧调用方渲染结果不变。

## 六、验证

| 项 | 结果 |
|---|---|
| `cd host && node --test` | **207 例 / 206 过 / 1 跳过 / 0 失败** |
| Android `:app:testDebugUnitTest` | **93 例全过**（新增 38 例：加密降级 1、配对明文策略 2、请求体拼装 13、SSE 事件状态转换 17、多主机投影 5） |
| `node tools/gates.mjs` | 见 `docs/releases/v0.9.22/TEST-RESULT.md` |
| `node tools/verify-release.mjs` | 见 `docs/releases/v0.9.22/RELEASE-VERIFY.md` |

## 七、升级注意

- 手机装 0.9.22 APK；电脑端重装插件包并**完整重启 DSH**（组凭据迁移在启动时执行一次）。
- 迁移前请备份 `%USERPROFILE%\.dsh\storages\mobile-bridge\state.json`（备份路径与恢复步骤见 `docs/releases/v0.9.22/BASELINE.md`）。
- 协作组：如果之前没配协作工作区，升级后组内成员会被拒绝（`collab/no-workspace`），需要先在面板里选一个协作目录。
- Keystore 不可用的机型：配对记录不再落盘，设置页会显示原因；修复后重新配对即可。
