# 文档归档索引（docs/archive/INDEX.md）

> 状态：**Phase 1 已执行（2026-12-06）**。本目录用于存放已归档的历史验收、旧设计、旧审计、旧计划与已被取代文档。
> **已按用户授权/队长执行移动 5 个 Phase 1 零引用文档到 `acceptance/`；其余候选尚未移动**；后续阶段按 [DOC_GOVERNANCE_AUDIT.md](../DOC_GOVERNANCE_AUDIT.md) 执行。
> 当前活动索引见 [README.md](../README.md)；盘点数字、分类、入链影响与执行顺序见 [DOC_GOVERNANCE_AUDIT.md](../DOC_GOVERNANCE_AUDIT.md)。

## 1. 用途

- **保留历史证据**：验收记录、验证证据、旧设计/旧计划不删除；归档只改变存放位置，不改变内容与结论。
- **降低现行索引噪音**：`README.md` 只列 ACTIVE 文档；历史文档统一由本索引追溯。
- **明确替代关系**：SUPERSEDED 文档必须写「被谁取代」；读者不应再按旧文档实现。
- **可审计移动**：每次移动登记原路径、归档路径、时间、执行人、替代文档、批准人与链接更新情况。

## 2. 状态标记

| 标记 | 含义 | 处理 |
|---|---|---|
| **ARCHIVE** | 历史验收/验证/回归、已完成批次设计、旧计划/旧审计/旧设计 | 可迁入本目录；内容只读，不追改结论 |
| **SUPERSEDED** | 整份已被明确取代（如 `UI_SPEC`、`UI_DESIGN_PLAN`） | 迁入 `superseded/`；必须写替代文档；保留历史 |
| **ORPHAN** | ARCHIVE 中无 ACTIVE 入链/提及的候选 | 优先迁移；移动前仍要查归档内互链 |
| **REFERENCE** | `docs/references/` 旧项目/旧设计只读参考 | **不迁入本目录**，保持只读原位 |
| **ACTIVE** | 现行权威/当前批次 | **不迁入**；仍留在 `docs/` 并由 README 索引 |

> 归档不等于废弃：ARCHIVE 文档的结论在其历史时点有效；是否仍约束当前行为，只看 ACTIVE 规格与 `DECISION_LOG` 的「生效」行。

## 3. 当前候选统计（详见审计）

- ARCHIVE 候选：**124**（历史验收 103、历史验证 1、历史回归 1、旧设计/旧计划/旧审计 19）；**Phase 1 已归档 5，其余 119 待处理**。
- SUPERSEDED：**2**（`UI_SPEC.md`、`UI_DESIGN_PLAN.md`）。
- 合计候选：**126**；其中 ORPHAN 9（Phase 1 已归档 5 个全库零引用；余 4 个仅归档内引用）。
- **Phase 1 移动：5**（全库零引用 ORPHAN）；其余 121 个候选尚未移动。

## 4. 目录结构（建议，待批准）

```text
docs/archive/
  INDEX.md                 # 本文件
  acceptance/              # 历史验收/验证/回归
  design/                  # 已完成批次设计、旧设计草稿
  plans/                   # 旧计划、旧审计
  superseded/              # 整份被取代文档（UI_SPEC/UI_DESIGN_PLAN）
```

> 目录名与分组需用户确认；**Phase 1 已建 `acceptance/` 并移动 5 个文件**；`design/`、`plans/`、`superseded/` 尚未建立。

## 5. 已归档清单

| # | 原路径 | 归档路径 | 类别 | 替代文档/说明 | 移动时间 | 执行人 | 批准 | 链接已更新 |
|---:|---|---|---|---|---|---|---|---|
| 1 | `docs/B6D_2_ACCEPTANCE.md` | `docs/archive/acceptance/B6D_2_ACCEPTANCE.md` | ARCHIVE / ORPHAN | 无（历史验收证据，保留原结论） | 2026-12-06 | spec | 用户授权 / 队长 T12 | 不适用（零引用） |
| 2 | `docs/B6I_4_ACCEPTANCE.md` | `docs/archive/acceptance/B6I_4_ACCEPTANCE.md` | ARCHIVE / ORPHAN | 无（历史验收证据，保留原结论） | 2026-12-06 | spec | 用户授权 / 队长 T12 | 不适用（零引用） |
| 3 | `docs/INBOUND_VEHICLE_FOUR_CARDS_ACCEPTANCE.md` | `docs/archive/acceptance/INBOUND_VEHICLE_FOUR_CARDS_ACCEPTANCE.md` | ARCHIVE / ORPHAN | 无（历史验收证据，保留原结论） | 2026-12-06 | spec | 用户授权 / 队长 T12 | 不适用（零引用） |
| 4 | `docs/LIST_UX_A_ACCEPTANCE.md` | `docs/archive/acceptance/LIST_UX_A_ACCEPTANCE.md` | ARCHIVE / ORPHAN | 无（历史验收证据，保留原结论） | 2026-12-06 | spec | 用户授权 / 队长 T12 | 不适用（零引用） |
| 5 | `docs/WEB_ACCEPTANCE_CHECKLIST.md` | `docs/archive/acceptance/WEB_ACCEPTANCE_CHECKLIST.md` | ARCHIVE / ORPHAN | 无（历史验收证据，保留原结论） | 2026-12-06 | spec | 用户授权 / 队长 T12 | 不适用（零引用） |

## 6. 执行规则

1. **先批准、后移动**：每个阶段（Phase 1–4）开始前由用户/队长确认名单与目标目录；未批准不得移动。
2. **先改链接、后移动**：移动前按 [DOC_GOVERNANCE_AUDIT.md](../DOC_GOVERNANCE_AUDIT.md) §4 的入链清单更新 ACTIVE 与 ARCHIVE 内引用；移动后重跑链接检查。
3. **不删除历史证据**：验收记录、验证记录、flaky/审计证据不得删除；删除必须单独审计并用户批准。
4. **不改写历史结论**：归档文档只允许加「已归档/替代文档」元信息；不得改原验收数字、结论与证据路径。
5. **SUPERSEDED 必须写替代**：`superseded/` 文档顶部标注「已废弃，被 X 取代」，并链接替代文档。
6. **每次移动一个可回退批次**：按 Phase 分批提交；每批更新本索引与 README/审计中的路径，禁止一次移动全部。
7. **不移动 `docs/references/`**：旧项目资料只读；不复制、不归档、不删除。
8. **不移动 `docs/api/` 生成物**：如未来改为不跟踪生成物，另立审计与用户批准。

## 7. Phase 1 结果与后续

Phase 1（5 个全库零引用 ORPHAN）**已完成**：
`B6D_2_ACCEPTANCE.md`、`B6I_4_ACCEPTANCE.md`、`INBOUND_VEHICLE_FOUR_CARDS_ACCEPTANCE.md`、`LIST_UX_A_ACCEPTANCE.md`、`WEB_ACCEPTANCE_CHECKLIST.md` → `docs/archive/acceptance/`；无链接需要更新。

> Phase 2（4 个仅归档内引用）、Phase 3（8 个文本提及）、Phase 4（109 个有 ACTIVE 入链）见审计 §5；**尚未执行**。

## 8. 维护

- 本索引是归档的**唯一目录**；新增归档必须在此登记，不得只在 README 或审计中写。
- 每次归档后更新：本索引 §5、README 的 archive 指针、审计 §5 的阶段状态。
- 发现断链时先回滚该批移动或补链接，不得以删除源文档掩盖。
- 本文件只登记归档结构与状态，不重复业务规格；业务规则以 ACTIVE 文档为准。

## 9. 修订记录

- 2026-12-06：建立骨架；定义状态标记、建议目录、执行规则与 Phase 1 名单；**未移动/删除任何文件**。
- 2026-12-06（T12）：执行 Phase 1，建 `acceptance/` 并移动 5 个零引用文档；登记 §5；未改文档内容、未删除文件、未移动其他文档。
