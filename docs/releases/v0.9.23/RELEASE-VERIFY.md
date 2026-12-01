# v0.9.23 发布物验证记录

> 生成时间：2026-12-01 23:22:34（Asia/Shanghai）。数据由命令输出生成。
> 发布：commit d971220 · tag 0.9.23 · GitHub Release 含 9 个资产。

## 1. 产物清单与哈希

`dist/SHA256SUMS-0.9.23.txt` 共 8 行：

| 文件 | 字节 | SHA-256（前 16 位） |
|---|---:|---|
| `TS7-DSH-Remote-0.9.23-debug.apk` | 64472482 | `5e0c71ed6242033c…` |
| `TS7-DSH-Remote-0.9.23-arm64-v8a-debug.apk` | 41060061 | `e6817f7e60f829ee…` |
| `TS7-DSH-Remote-0.9.23-x86_64-debug.apk` | 42599511 | `12b8c711f20442ec…` |
| `dsh-mobile-bridge-0.9.23.tgz` | 9018637 | `4efd5558546dc83e…` |
| `tsnode-windows-amd64.exe` | 22360576 | `5b67efa17da2926f…` |
| `TS7-DSH-Remote-0.9.23-arm64-v8a-release.apk` | 34707147 | `2cfa129654b27075…` |
| `TS7-DSH-Remote-0.9.23-x86_64-release.apk` | 36246597 | `0b5cb568cc3ee5a0…` |
| `TS7-DSH-Remote-0.9.23-release.apk` | 58119568 | `fc736cd32f9d0536…` |

## 2. 三个 release 包签名

| APK | 证书 DN | 证书 SHA-256（前 16 位） |
|---|---|---|
| `TS7-DSH-Remote-0.9.23-arm64-v8a-release.apk` | CN=TS7 DSH Remote, OU=Personal, O=TS7, L=Local, ST=Local, C=CN | `77fb15ff676b8196…` |
| `TS7-DSH-Remote-0.9.23-x86_64-release.apk` | CN=TS7 DSH Remote, OU=Personal, O=TS7, L=Local, ST=Local, C=CN | `77fb15ff676b8196…` |
| `TS7-DSH-Remote-0.9.23-release.apk` | CN=TS7 DSH Remote, OU=Personal, O=TS7, L=Local, ST=Local, C=CN | `77fb15ff676b8196…` |

- 三包同一证书（与 0.9.20/0.9.21/0.9.22 相同，仍是同一把发布密钥）
- 应用 ID / 版本：`com.ts7.dshremote` / `0.9.23` / `versionCode 44`

## 3. 门禁

```
门禁总账：14 通过 / 0 失败 / 6 需人工
G16 发布物硬门禁：PASS · v0.9.23 的 19 项发布物检查全部通过
G12 发布信息一致：v0.9.23 · 三处一致 · Note 在 · contrib 已指
```

## 4. 远端核对

| 项 | 结果 |
|---|---|
| git ls-remote --tags origin | `refs/tags/v0.9.23` → `f0cca0c…`（annotated） |
| gh release view v0.9.23 | 9 个资产：tgz / SHA256SUMS / 6 个 APK / tsnode |
| 本地工作树 | 干净（`git status --porcelain` 为空） |