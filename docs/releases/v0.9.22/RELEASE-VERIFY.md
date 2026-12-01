# v0.9.22 发布物验证记录

> 生成时间：2026-12-01 21:31:28（Asia/Shanghai）。数据由命令输出生成，未手工转录。
> 环境：Windows 11 / JDK 17（`.toolchain/jdk-17`）/ Android SDK build-tools 35.0.0 / Gradle 8.9。

## 1. 产物清单与哈希

`dist/SHA256SUMS-0.9.22.txt` 共 8 行，覆盖全部必需产物：

| 文件 | 字节 | SHA-256（前 16 位） |
|---|---:|---|
| `dsh-mobile-bridge-0.9.22.tgz` | 9018356 | `d091a599f9ff37af…` |
| `TS7-DSH-Remote-0.9.22-debug.apk` | 64725254 | `5f4b14e78ff86bec…` |
| `TS7-DSH-Remote-0.9.22-arm64-v8a-debug.apk` | 41312833 | `742836f3252e3341…` |
| `TS7-DSH-Remote-0.9.22-x86_64-debug.apk` | 42852283 | `86e4043cc81fc3bf…` |
| `tsnode-windows-amd64.exe` | 22360576 | `5b67efa17da2926f…` |
| `TS7-DSH-Remote-0.9.22-arm64-v8a-release.apk` | 34707147 | `16c21416c339daf5…` |
| `TS7-DSH-Remote-0.9.22-x86_64-release.apk` | 36246597 | `bd8cdf6b04a044e4…` |
| `TS7-DSH-Remote-0.9.22-release.apk` | 58119568 | `304739480f2a6267…` |

## 2. 三个 release 包签名

| APK | 证书 DN | 证书 SHA-256（前 16 位） |
|---|---|---|
| `TS7-DSH-Remote-0.9.22-arm64-v8a-release.apk` | CN=TS7 DSH Remote, OU=Personal, O=TS7, L=Local, ST=Local, C=CN | `77fb15ff676b8196…` |
| `TS7-DSH-Remote-0.9.22-x86_64-release.apk` | CN=TS7 DSH Remote, OU=Personal, O=TS7, L=Local, ST=Local, C=CN | `77fb15ff676b8196…` |
| `TS7-DSH-Remote-0.9.22-release.apk` | CN=TS7 DSH Remote, OU=Personal, O=TS7, L=Local, ST=Local, C=CN | `77fb15ff676b8196…` |

- 三包证书一致：是（同一 DN、同一指纹；与 0.9.20 / 0.9.21 相同）
- 签名方案：v2（minSdk 26 下可安装）
- 应用 ID / 版本：`com.ts7.dshremote` / `0.9.22` / `versionCode 43`

## 3. 门禁结果

`
门禁总账：12 通过 / 0 失败 / 6 需人工
PASS · v0.9.22 的 19 项发布物检查全部通过
`

## 4. 复跑

`powershell
node tools/verify-release.mjs     # 19 项发布物检查
node tools/gates.mjs              # 12 通过 / 0 失败 / 6 需人工
node tools/verify-package.mjs     # 源码 ↔ tgz ↔ 版本号
node tools/check-doc-counts.mjs   # G17 文档计数
node tools/check-imports.mjs      # G18 导入解析
node tools/check-doc-links.mjs    # G19 文档站内链接
`

## 5. 未覆盖项

- 真机安装与升级：未执行（无设备连接）。
- 面板在宿主内的目视渲染（G00）：未执行（需完整重启 DSH）。
- GitHub Release 上传 / 打 tag / 提交：本阶段只产出候选包，未做任何 git 写操作。