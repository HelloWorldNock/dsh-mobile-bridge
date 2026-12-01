# v0.9.22 阶段 0：基线冻结记录

> 对应实施计划 §3（阶段 0）。记录时间 2026-12-01（Asia/Shanghai）。
> 本文只记录**类别与处置**，不记录任何 token、组密钥、口令或私钥内容。

## 1. 基线状态（PRE-01）

| 项 | 值 |
|---|---|
| 仓库根 | `F:\AgentWorkProject\TS7 DSH手机远控` |
| 分支 | `main` |
| HEAD | `a874ed6`（`release: v0.9.21`，2026-11-29） |
| 最新 tag | `v0.9.21` |
| 工作区 | 干净（`git status --porcelain` 为空） |
| 受版本控制文件 | 255 |
| 远端 | `https://github.com/HelloWorldNock/dsh-mobile-bridge.git` |

## 2. 运行数据备份（PRE-02）

| 项 | 值 |
|---|---|
| 源文件 | `%USERPROFILE%\.dsh\storages\mobile-bridge\state.json` |
| 源文件大小 | 23,608 B |
| 备份目录 | `F:\AgentWorkProject\0-规划及命令\backups\TS7-DSH-Remote\20261201-193158\` |
| 备份文件 | `state.json` |
| 源文件 SHA-256 | `128FDB9AFD16BE68A1C996E0D47B385122E7A86BF25A513BDF50F31EFF7EC5BD` |
| 是否进入 Git | 否（备份目录在仓库之外） |

**恢复步骤**（仅在迁移失败时执行）：

1. 停止 DSH Desktop（完全退出，不是关闭窗口）。
2. 把备份目录里的 `state.json` 覆盖回 `%USERPROFILE%\.dsh\storages\mobile-bridge\state.json`。
3. 启动 DSH Desktop，检查 `/health` 与面板的设备列表数量是否与备份前一致。

## 3. 凭据与敏感残留盘点（PRE-03）

| 位置 | 类别 | 是否入库 | 处置 |
|---|---|---|---|
| `%USERPROFILE%\.dsh\storages\mobile-bridge\state.json` | 设备 token 哈希、组密钥（原文，属待修缺陷）、Tailscale auth key 字段、60 条历史设备记录 | 否 | 已备份；组密钥在 v0.9.22 改为摘要存储（见 4.1） |
| `android/keystore.properties` | 发布签名路径与口令 | 否（`.gitignore:18`） | 保留，文档不复制内容；由仓库主人决定是否迁到环境变量 |
| `.tmp/devtest-token.txt` | 设备 token 明文残留 | 否（`.gitignore:39`） | 待清理并加入仓库卫生断言（见 4.4） |
| `.tmp/adb-serial.txt`、`.tmp/a9-image.b64`、`.tmp/*-session.txt` | 设备序列号与调试载荷 | 否 | 待清理 |
| `.tmp/goprobe/probe.exe` | 2.2 MB 编译产物 | 否 | 待清理 |
| `host/.tsnet-state/` | tailnet 节点状态（含 machinekey 字样） | 否（`.gitignore:38`） | 待迁移到运行数据目录（见 4.4） |
| `android/*.log`（11 份） | Gradle 构建日志 | 否（`*.log`） | 待归档到 `.tmp/logs/` |
| `host/bin/tsnode-windows-amd64.exe` | 22.4 MB 预编译二进制 | 否（`.gitignore:43`） | 保留（打包清单必需） |

## 4. 基线数据冻结（PRE-05）

| 指标 | 基线值 | 统计方式 |
|---|---:|---|
| Host 单测 | 192 例（191 通过 / 1 跳过 / 0 失败） | `cd host; node --test` |
| Host 模块 | 27 个 | `node scripts/check.mjs` |
| Android Kotlin 文件 | 55 个（main 46 / test 9） | 文件计数 |
| Android 单元测试（静态计数） | 55 个 `@Test` | `^\s*@Test` 计数；**未执行** |
| 自动门禁 | 8 通过 / 0 失败 / 6 需人工 | `node tools/gates.mjs` |
| 发布版本 | 0.9.21（versionCode 42） | `host/package.json`、`app/build.gradle.kts` |
| Release APK 签名 | 0.9.20 / 0.9.21 的 arm64 release 均通过 `apksigner`（v2，`CN=TS7 DSH Remote`） | 本次实测；三包一致性未验证 |

## 5. 产品决策落档（PRE-06）

| 决策项 | 结论 | 依据 | 状态 |
|---|---|---|---|
| R17 角色模型 | **短期按 Owner/Peer 边界收口**：Peer 只能访问协作工作区内的资源；不实现完整四角色与 `dshp_` scope | 实施计划 §10.1 建议 | 待用户确认（已按此执行） |
| A18 NAT 虚拟机发现 | **标记为实验功能，不纳入 v1.0 承诺**；保留 `tools/discovery-relay.*` 与 `README` 说明，验收矩阵记 `NOT_APPLICABLE` | 实施计划 §10.2 选项二 | 待用户确认 |
| R27 always-allow / 模型切换 / fork / 子代理控制 | **延期到 v1.0 之后**，本阶段不投入 | 实施计划 §10.3 | 待用户确认 |

## 6. 任务台账

见同目录 [`TRACKING.md`](TRACKING.md)。
