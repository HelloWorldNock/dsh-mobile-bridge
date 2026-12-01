# 升级、迁移与回滚

> 对应实施计划 §7.2。安装与首次配对见 [INSTALL.md](INSTALL.md)；安全模型见 [SECURITY.md](SECURITY.md)。
> 本文只写"已经在代码里实现的行为"，未验证的步骤会明确标出来。

## 1. 升级前必做：备份运行状态

插件的全部持久状态只有一个文件：

```
%USERPROFILE%\.dsh\storages\mobile-bridge\state.json
```

```powershell
# 备份到仓库之外，文件名带时间戳
$src = "$env:USERPROFILE\.dsh\storages\mobile-bridge\state.json"
$dst = "F:\backup\mobile-bridge-$(Get-Date -Format yyyyMMdd-HHmmss).json"
Copy-Item $src $dst
(Get-FileHash $dst -Algorithm SHA256).Hash      # 记下来，恢复时对账
```

这个文件里有：`deviceId`、已配对设备（只存 token 的 SHA-256）、绑定组（本机成员凭据 + 各成员摘要）、
协作设置、Tailscale 节点配置。**它不进 Git，也不要放进共享盘或漫游目录。**

## 2. 升级 Host 插件

```powershell
# 1) 打包（版本号取自 host/package.json）
powershell -NoProfile -File tools/pack-plugin.ps1

# 2) 装到 profile（会同时写 dsh.profile.bundles）
dsh plugin --profile <profile> add file:<repo-root>\dist\dsh-mobile-bridge-<v>.tgz

# 3) 完整重启 DSH（托盘退出后重新打开；F5 不会重载 host bundle）
# 4) 验证
curl.exe -s http://127.0.0.1:48123/health
```

`/health` 返回的 `version` 必须等于 `host/package.json` 的版本；面板顶部不应出现兼容性横幅。

## 3. 升级 App

直接覆盖安装即可（同一签名）。配对 token 在 Android Keystore 加密存储里，不需要重新配对。

- **从 ≤0.9.0 升到 0.9.x**：首次启动会把明文 SharedPreferences 迁到加密存储。迁完再装回 0.8.x，
  那一版读不到新文件，会显示「未配对」——重新配对即可，数据不会丢。
- **卸载重装**：应用数据被清空，所有主机都要重新配对；组内成员身份由 Host 侧撤销。

## 4. 0.9.21 → 0.9.22：组凭据迁移（一次性的）

0.9.22 把"一把共享组密钥"换成"一成员一凭据 + 摘要存储"。迁移在**插件启动时自动执行一次**：

| 步骤 | 会发生什么 |
|---|---|
| 读到旧 `group.secret` | 换成 `legacySecretHash`（摘要），立刻删除原文 |
| 生成本机成员凭据 | `group.selfToken`（`dshp_…`）+ 摘要；本机握手要用到它，所以原文留在这里 |
| 落盘 | 迁移后立即 `saveState`；失败会记 error 日志并保留内存态 |
| 旧成员还能连吗 | 能——入站请求用它原来的密钥，按摘要比对仍通过 |

**升级后可能要重新加入一次组**：新主机出站握手带的是自己的 `dshp_` 凭据，而迁移出来的
`peers[].tokenHash` 是空的。两台机器**都**升级到 0.9.22 及以上时，双方都认不出对方的新凭据，
而交换摘要的 `/api/group/hello` 本身要鉴权——互相 401，重启不会自愈。

处置：在面板里重新生成邀请码，另一台用 `加入` 重新握一次手即可（不需要解散组）。0.9.24 起的行为同上，
本版没有在磁盘上保留旧密钥副本（那会推翻"只存摘要"）。

回滚到 0.9.21 之前，请先确认这一点：0.9.21 读不懂 `selfToken`，会把组当成不存在，
需要重新建组——所以回滚前务必保留第 1 节的备份。

## 5. 回滚

```powershell
# 1) 停 DSH（完整退出）
# 2) 恢复状态文件
Copy-Item "F:\backup\mobile-bridge-<时间戳>.json" "$env:USERPROFILE\.dsh\storages\mobile-bridge\state.json" -Force
# 3) 装回旧版插件（同一个 profile），完整重启
dsh plugin --profile <profile> add file:<repo-root>\dist\dsh-mobile-bridge-<旧版本>.tgz
```

手机端：装回旧 APK 前先确认它是否需要重新配对（见第 3 节）。

## 6. Keystore 不可用时（Android）

0.9.22 起不再静默退回明文：

- 读：还能读老明文文件（迁移/排障用），但 `SecureStorage.isEncrypted` 为 `false`；
- 写：**拒绝落盘**，配对记录只留在内存里，进程退出就没了；
- 表现：设置页「安全」区块显示「⚠ 本机凭据未加密保存：<原因>」，`RunLog` 里有同名记录。

处置：解锁设备 → 重新打开 App；仍不行就重装 App 并重新配对。**不要**为了让它能用而去 root 或关掉
锁屏密码——那等于把 token 交给任何人。

## 7. 已知的升级边界

- **组内混版本**：见第 4 节，建议同批升级。
- **协作工作区没配置**：0.9.22 起组内成员会被拒绝（`collab/no-workspace`），升级后先在面板选一次目录。
- **面板端口改过**：面板默认连 `127.0.0.1:48123`；改过 `cordis.patch.yml` 的 `port` 后，
  要在「桥接设置 → 桥接地址」里填一次新地址（面板拿不到宿主配置，这是目前唯一的办法）。
- **签名**：0.9.20 起 release 三包已签名（`CN=TS7 DSH Remote`）。换签名就装不上旧版覆盖包，
  只能卸载重装并重新配对。
