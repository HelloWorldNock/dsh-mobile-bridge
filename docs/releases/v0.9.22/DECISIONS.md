# v0.9.22 产品决策记录

> 对应实施计划 §10。三项决策需要产品方确认；在确认前按下表执行已选方案，并在文档中标注"待确认"。

## D-01：R17 协作组角色模型

| 项 | 内容 |
|---|---|
| 背景 | `docs/SECURITY.md` 定义了 Owner/Operator/Reader/Restricted 四角色与 `scope` 过滤，但代码零落地；当前拿到组凭据即全权 |
| 计划建议 | 短期先做 Owner 与 Peer 的明确边界并修复越权；中期再评估完整四角色 |
| 采用方案 | **短期边界收口**：Peer（组内成员）只能访问协作工作区内的会话与文件；未配置协作工作区时 Peer 一律拒绝（`collab/no-workspace`）。Owner（手机与本机面板）权限不变 |
| 不做 | 四角色、`dshp_` 成员凭据、`scope.workspaceIds/cwdPrefixes` |
| 影响 | 已配置协作工作区的组不受影响；未配置的组会从"完全开放"变为"拒绝"，需要在面板补一次配置 |
| 状态 | 已按此实现，待用户确认 |

## D-02：A18 NAT 虚拟机自动发现

| 项 | 内容 |
|---|---|
| 背景 | 需要宿主机常驻 `discovery-relay` 与 NAT 虚拟机环境，历史上被弃置（`ROADMAP-STATUS.md:19`） |
| 计划建议 | 保留 / 标为实验 / 删除，三选一 |
| 采用方案 | **标记为实验功能，不纳入 v1.0 承诺**；保留 `tools/discovery-relay.*` 与 `tools/install-discovery-relay.ps1`；验收矩阵记 `NOT_APPLICABLE` |
| 需要的后续动作 | README 与 ROADMAP 的措辞统一为"实验"，验收矩阵该行标注依据 |
| 状态 | 待用户确认（文档改动随 DOC-01 落地） |

## D-03：R27 功能范围（always-allow / 模型切换 / fork / 子代理控制）

| 项 | 内容 |
|---|---|
| 背景 | 路线标为低优先；`POST /api/approvals/:id` 传 `allow-always` 显式返回 400 |
| 计划建议 | v0.9.22 / v0.9.23 完成前不投入 |
| 采用方案 | **延期到 v1.0 之后**，本阶段不改协议、不加功能 |
| 影响 | 手机端审批只有 `allow-once` / `reject`，README 已如实声明 |
| 状态 | 待用户确认 |

## 决策变更流程

任何一项若有不同结论，改动范围如下：

- D-01 改为完整四角色：新增 `dshp_` 凭据、`ROLE_MIN` 守卫表、`scope` 过滤，涉及 `server.js` 全部路由与 `state.devices[].role`，属于 v0.9.24 之后的独立立项。
- D-02 改为删除：移除 `tools/discovery-relay.*`、`install-discovery-relay.ps1`、`README` 的自动发现段落、`acceptance.mjs` 的 A18 行。
- D-03 改为提前：需要先补 `allow-always` 的宿主侧语义（宿主 `user-approval` 是否支持持久允许），否则只会在 API 层造出一个假能力。
