# 文档一致性记录（DOC-02 / DOC-03 / DOC-04）

> 实施计划 §6.4、§7.1–§7.4。基线：0.9.21 时同一件事在 5 处有 5 个数字。

## 1. 问题回顾

0.9.21 的基线里，host 用例数在 4 个文件里各不相同：

| 文件 | 基线写的 | 实际 |
|---|---|---|
| `README.md` | 185 例 | 192 |
| `docs/TESTING.md` | 189 例 | 192 |
| `docs/ROADMAP-STATUS.md` | 192 例 | 192 |
| `.github/workflows/ci.yml`（注释） | 182 个 | 192 |
| `docs/HANDOFF.md` | 101 例 | 192 |

同类问题还有：`docs/TESTING.md` 有 4 处被写成字面量 `` `n| `` 的破损表格、一处命令缺首字母（`ode tools/...`）、
`client.js` 被写成"没有任何测试"（实际有 19 例），`HANDOFF.md` 停留在 0.8.8 时代。

## 2. 现在怎么防

`tools/check-doc-counts.mjs`（门禁 **G17**）**静态**统计：

- `host/test/**/*.test.js` 里 `test(` 的个数（当前 **207**，含 1 条默认跳过的集成用例）；
- `android/app/src/test/**/*.kt` 里 `@Test` 的个数（当前 **93**）；
- `host/lib/**/*.js` 的模块数（当前 **27**）。

然后逐条核对文档里的 10 处声明：

| 文件 | 核对点 |
|---|---|
| `README.md` | `node --test` 注释里的例数、`test-android` 注释里的例数 |
| `docs/TESTING.md` | 「N 例（M 过 + K 跳过），T 个模块」、Android 行 |
| `docs/ROADMAP-STATUS.md` | 质量基线代码块里的 `host` / `android` 两行 |
| `docs/API.md` | 「实测基准」引言的模块数、用例数、Android 例数 |
| `docs/HANDOFF.md` | 模块数、`.kt` 文件数、`host/test` 文件数与例数 |

`tools/check-doc-links.mjs`（门禁 **G19**）再管住 73 篇文档之间的 62 条相对链接与锚点。

两者都已进 `gates.mjs` 与 CI。这次改文档时它们**当场抓到过 5 处漂移**（Android 58→71→85→92→93 的连续迭代），
不是摆设。

## 3. 交付文档（计划 §7.1–§7.4）

| 计划条目 | 文件 | 状态 |
|---|---|---|
| §7.1 安装与首次使用 | `docs/INSTALL.md` | ✅（含明文策略、NAT 虚拟机、构建与签名） |
| §7.2 升级、迁移与回滚 | `docs/UPGRADE.md` | ✅（含 0.9.21→0.9.22 组凭据迁移、混版本边界、回滚步骤） |
| §7.3 安全与凭据管理 | `docs/SECURITY.md` + `README.md` 安全模型 | ✅（一成员一凭据、Peer 边界、Keystore 降级行为） |
| §7.4 故障诊断 | `docs/DIAGNOSTICS.md` + `tools/diagnose.mjs`（G20） | ✅（三分钟定位、错误码速查、脱敏诊断包） |
| 已知限制 | `docs/KNOWN-LIMITATIONS.md` | ✅（按设计内 / 待决策 / 缺陷 / 未验证分类） |
| 接口契约 | `docs/API.md`（G13/G14/G15 三重漂移门禁） | ✅ |
| 准入清单 | `docs/releases/v1.0.0/RELEASE-ACCEPTANCE.md` | ✅（如实标注仍缺项） |

## 4. 复跑

```powershell
node tools/check-doc-counts.mjs   # G17
node tools/check-doc-links.mjs    # G19
node tools/gates.mjs              # 14 通过 / 0 失败 / 6 需人工
```

## 5. 仍未做

- Android 文档（`README` 里的截图 / 界面描述）没有自动比对，靠人工。
- `docs/ROADMAP-STATUS.md` 的 R 编号状态仍是手工维护；只保证其中的**数字**与代码一致。
