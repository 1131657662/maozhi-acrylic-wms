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

- ARCHIVE 候选：**123**（历史验收 102、历史验证 1、历史回归 1、旧设计/旧计划/旧审计 19；`TEST_PREFLIGHT_ACCEPTANCE` 经 T17 复核改归 ACTIVE）；**Phase 1–4d 已归档 123，余 0**。
- SUPERSEDED：**2**（`UI_SPEC.md`、`UI_DESIGN_PLAN.md`）；**均已归档**。
- 合计候选：**125**；**Phase 1–4d 已归档 125（含 2 SUPERSEDED），余 0**；ORPHAN 9 已全部归档。
- **Phase 1–4d 移动：125**；`TEST_PREFLIGHT_ACCEPTANCE` 保留 ACTIVE；**归档候选清零**。

## 4. 目录结构（建议，待批准）

```text
docs/archive/
  INDEX.md                 # 本文件
  acceptance/              # 历史验收/验证/回归
  design/                  # 已完成批次设计、旧设计草稿
  plans/                   # 旧计划、旧审计
  superseded/              # 整份被取代文档（UI_SPEC/UI_DESIGN_PLAN）
```

> 目录名与分组需用户确认；**Phase 1–4d 已建 `acceptance/`、`design/`、`plans/`、`superseded/` 并移动 125 个文件**。

## 5. 已归档清单

| # | 原路径 | 归档路径 | 类别 | 替代文档/说明 | 移动时间 | 执行人 | 批准 | 链接已更新 |
|---:|---|---|---|---|---|---|---|---|
| 1 | `docs/B6D_2_ACCEPTANCE.md` | `docs/archive/acceptance/B6D_2_ACCEPTANCE.md` | ARCHIVE / ORPHAN | 无（历史验收证据，保留原结论） | 2026-12-06 | spec | 用户授权 / 队长 T12 | 不适用（零引用） |
| 2 | `docs/B6I_4_ACCEPTANCE.md` | `docs/archive/acceptance/B6I_4_ACCEPTANCE.md` | ARCHIVE / ORPHAN | 无（历史验收证据，保留原结论） | 2026-12-06 | spec | 用户授权 / 队长 T12 | 不适用（零引用） |
| 3 | `docs/INBOUND_VEHICLE_FOUR_CARDS_ACCEPTANCE.md` | `docs/archive/acceptance/INBOUND_VEHICLE_FOUR_CARDS_ACCEPTANCE.md` | ARCHIVE / ORPHAN | 无（历史验收证据，保留原结论） | 2026-12-06 | spec | 用户授权 / 队长 T12 | 不适用（零引用） |
| 4 | `docs/LIST_UX_A_ACCEPTANCE.md` | `docs/archive/acceptance/LIST_UX_A_ACCEPTANCE.md` | ARCHIVE / ORPHAN | 无（历史验收证据，保留原结论） | 2026-12-06 | spec | 用户授权 / 队长 T12 | 不适用（零引用） |
| 5 | `docs/WEB_ACCEPTANCE_CHECKLIST.md` | `docs/archive/acceptance/WEB_ACCEPTANCE_CHECKLIST.md` | ARCHIVE / ORPHAN | 无（历史验收证据，保留原结论） | 2026-12-06 | spec | 用户授权 / 队长 T12 | 不适用（零引用） |
| 6 | `docs/B6I_2_ACCEPTANCE.md` | `docs/archive/acceptance/B6I_2_ACCEPTANCE.md` | ARCHIVE / ORPHAN | 无（历史验收证据，保留原结论） | 2026-12-06 | spec | 用户授权 / 队长 T13 | `B6I_2B_ACCEPTANCE` 入链已改 |
| 7 | `docs/HOVER_TOOLTIP_INVENTORY.md` | `docs/archive/design/HOVER_TOOLTIP_INVENTORY.md` | ARCHIVE / ORPHAN | 无（旧设计清单，保留历史） | 2026-12-06 | spec | 用户授权 / 队长 T13 | `HOVER_TOOLTIP_ACCEPTANCE` 入链已改 |
| 8 | `docs/INBOUND_DETAIL_DESIGN_REVIEW.md` | `docs/archive/design/INBOUND_DETAIL_DESIGN_REVIEW.md` | ARCHIVE / ORPHAN | 无（旧设计评审，保留历史） | 2026-12-06 | spec | 用户授权 / 队长 T13 | `INBOUND_READING_ORDER_ACCEPTANCE` 入链已改 |
| 9 | `docs/WEB_UX_B_COPY_CHANGES.md` | `docs/archive/acceptance/WEB_UX_B_COPY_CHANGES.md` | ARCHIVE / ORPHAN | 无（历史文案清单，保留原结论） | 2026-12-06 | spec | 用户授权 / 队长 T13 | `ACCEPTANCE` 入链与 `WEB_UX_B_ACCEPTANCE` 文字路径已改 |
| 10 | `docs/B4A_VALIDATION.md` | `docs/archive/acceptance/B4A_VALIDATION.md` | ARCHIVE | 无（历史验证证据，保留原结论） | 2026-12-06 | spec | 用户授权 / 队长 T13 | `ACCEPTANCE` 入链已改 |
| 11 | `docs/B5A_ACCEPTANCE.md` | `docs/archive/acceptance/B5A_ACCEPTANCE.md` | ARCHIVE | 无（历史验收证据，保留原结论） | 2026-12-06 | spec | 用户授权 / 队长 T13 | `PARITY_MATRIX` 入链已改；DOMAIN/IMPLEMENTATION/MIGRATION 文字引用未改（out of T13 scope） |
| 12 | `docs/B7A_3_ACCEPTANCE.md` | `docs/archive/acceptance/B7A_3_ACCEPTANCE.md` | ARCHIVE | 无（历史验收证据，保留原结论） | 2026-12-06 | spec | 用户授权 / 队长 T13 | 无 markdown 入链；IMPLEMENTATION_PLAN 文字引用未改（out of T13 scope） |
| 13 | `docs/DESIGN_DECISIONS.md` | `docs/archive/design/DESIGN_DECISIONS.md` | ARCHIVE | 无（旧设计决策，保留历史） | 2026-12-06 | spec | 用户授权 / 队长 T13 | 无 markdown 入链；B1C1 文字引用未改（out of T13 scope） |
| 14 | `docs/FOUNDATION_MIGRATION.md` | `docs/archive/plans/FOUNDATION_MIGRATION.md` | ARCHIVE | 无（旧迁移记录，保留历史） | 2026-12-06 | spec | 用户授权 / 队长 T13 | `ACCEPTANCE` 文字路径已改；IMPLEMENTATION_PLAN/B1C1 文字引用未改（out of T13 scope） |
| 15 | `docs/PARITY_MATRIX.md` | `docs/archive/design/PARITY_MATRIX.md` | ARCHIVE | 无（旧审计矩阵，保留历史） | 2026-12-06 | spec | 用户授权 / 队长 T13 | 文档内相对链接已按归档位置改写 |
| 16 | `docs/UI_SPEC.md` | `docs/archive/superseded/UI_SPEC.md` | SUPERSEDED | `UX_STANDARDS.md`/`WEB_UX_SPEC.md`/页面规格 | 2026-12-06 | spec | 用户授权 / 队长 T13 | `README` 示例路径已改；B1C1/DOC_REVIEW 文字引用未改（out of T13 scope） |
| 17 | `docs/UPGRADE_PROPOSALS.md` | `docs/archive/plans/UPGRADE_PROPOSALS.md` | ARCHIVE | 无（旧升级提案，保留历史） | 2026-12-06 | spec | 用户授权 / 队长 T13 | 无 markdown 入链；越界文字引用见审计 |
| 18 | `docs/B6D_3A_ACCEPTANCE.md` | `docs/archive/acceptance/B6D_3A_ACCEPTANCE.md` | ARCHIVE / ACCEPTANCE | 无（历史验收证据，保留原结论） | 2026-12-06 | spec | 用户授权 / 队长 T14 | `CATALOG_PAGE_SPEC` 入链已改 |
| 19 | `docs/B6D_3B_ACCEPTANCE.md` | `docs/archive/acceptance/B6D_3B_ACCEPTANCE.md` | ARCHIVE / ACCEPTANCE | 无（历史验收证据，保留原结论） | 2026-12-06 | spec | 用户授权 / 队长 T14 | `CATALOG_PAGE_SPEC` 入链已改 |
| 20 | `docs/B6F_1_ACCEPTANCE.md` | `docs/archive/acceptance/B6F_1_ACCEPTANCE.md` | ARCHIVE / ACCEPTANCE | 无（历史验收证据，保留原结论） | 2026-12-06 | spec | 用户授权 / 队长 T14 | `STOCK_PAGE_SPEC` 入链已改 |
| 21 | `docs/B6F_2A_ACCEPTANCE.md` | `docs/archive/acceptance/B6F_2A_ACCEPTANCE.md` | ARCHIVE / ACCEPTANCE | 无（历史验收证据，保留原结论） | 2026-12-06 | spec | 用户授权 / 队长 T14 | `STOCK_PAGE_SPEC` 入链已改 |
| 22 | `docs/B6F_2B_ACCEPTANCE.md` | `docs/archive/acceptance/B6F_2B_ACCEPTANCE.md` | ARCHIVE / ACCEPTANCE | 无（历史验收证据，保留原结论） | 2026-12-06 | spec | 用户授权 / 队长 T14 | `STOCK_PAGE_SPEC` 入链已改 |
| 23 | `docs/B6F_2C_ACCEPTANCE.md` | `docs/archive/acceptance/B6F_2C_ACCEPTANCE.md` | ARCHIVE / ACCEPTANCE | 无（历史验收证据，保留原结论） | 2026-12-06 | spec | 用户授权 / 队长 T14 | `STOCK_PAGE_SPEC` 入链已改 |
| 24 | `docs/B6G_ACCEPTANCE.md` | `docs/archive/acceptance/B6G_ACCEPTANCE.md` | ARCHIVE / ACCEPTANCE | 无（历史验收证据，保留原结论） | 2026-12-06 | spec | 用户授权 / 队长 T14 | `IMPLEMENTATION_PLAN` 入链已改 |
| 25 | `docs/B6I_1_ACCEPTANCE.md` | `docs/archive/acceptance/B6I_1_ACCEPTANCE.md` | ARCHIVE / ACCEPTANCE | 无（历史验收证据，保留原结论） | 2026-12-06 | spec | 用户授权 / 队长 T14 | `PAGE_REDESIGN_SPEC` 入链已改 |
| 26 | `docs/B6I_3_ACCEPTANCE.md` | `docs/archive/acceptance/B6I_3_ACCEPTANCE.md` | ARCHIVE / ACCEPTANCE | 无（历史验收证据，保留原结论） | 2026-12-06 | spec | 用户授权 / 队长 T14 | `PAGE_REDESIGN_SPEC` 入链已改 |
| 27 | `docs/B7A_2_ACCEPTANCE.md` | `docs/archive/acceptance/B7A_2_ACCEPTANCE.md` | ARCHIVE / ACCEPTANCE | 无（历史验收证据，保留原结论） | 2026-12-06 | spec | 用户授权 / 队长 T14 | `IMPLEMENTATION_PLAN` 入链已改 |
| 28 | `docs/LAYOUT_C_INBOUND_PILOT_ACCEPTANCE.md` | `docs/archive/acceptance/LAYOUT_C_INBOUND_PILOT_ACCEPTANCE.md` | ARCHIVE / ACCEPTANCE | 无（历史验收证据，保留原结论） | 2026-12-06 | spec | 用户授权 / 队长 T14 | `IMPLEMENTATION_PLAN` 入链已改 |
| 29 | `docs/LAYOUT_D_1_ACCEPTANCE.md` | `docs/archive/acceptance/LAYOUT_D_1_ACCEPTANCE.md` | ARCHIVE / ACCEPTANCE | 无（历史验收证据，保留原结论） | 2026-12-06 | spec | 用户授权 / 队长 T14 | `IMPLEMENTATION_PLAN` 入链已改 |
| 30 | `docs/SHELL_MIX_ACCEPTANCE.md` | `docs/archive/acceptance/SHELL_MIX_ACCEPTANCE.md` | ARCHIVE / ACCEPTANCE | 无（历史验收证据，保留原结论） | 2026-12-06 | spec | 用户授权 / 队长 T14 | `IMPLEMENTATION_PLAN` 入链已改 |
| 31 | `docs/B7B_2_ACCEPTANCE.md` | `docs/archive/acceptance/B7B_2_ACCEPTANCE.md` | ARCHIVE / ACCEPTANCE | 无（历史验收证据，保留原结论） | 2026-12-06 | spec | 用户授权 / 队长 T14 | `IMPLEMENTATION_PLAN`/`PAGE_REDESIGN_SPEC` 入链已改 |
| 32 | `docs/B7D_ACCEPTANCE.md` | `docs/archive/acceptance/B7D_ACCEPTANCE.md` | ARCHIVE / ACCEPTANCE | 无（历史验收证据，保留原结论） | 2026-12-06 | spec | 用户授权 / 队长 T14 | `AUDIT_FINDINGS`/`IMPLEMENTATION_PLAN` 入链已改 |
| 33 | `docs/B6I_2B_ACCEPTANCE.md` | `docs/archive/acceptance/B6I_2B_ACCEPTANCE.md` | ARCHIVE / ACCEPTANCE | 无（历史验收证据，保留原结论） | 2026-12-06 | spec | 用户授权 / 队长 T14 | `B6I_2_PERFORMANCE_SPEC`/`PAGE_REDESIGN_SPEC` 入链已改 |
| 34 | `docs/B7C_2_T1_ACCEPTANCE.md` | `docs/archive/acceptance/B7C_2_T1_ACCEPTANCE.md` | ARCHIVE / ACCEPTANCE | 无（历史验收证据，保留原结论） | 2026-12-06 | spec | 用户授权 / 队长 T14 | `DECISION_LOG`/`IMPLEMENTATION_PLAN` 入链已改 |
| 35 | `docs/F11_PASTE_BATCH_ACCEPTANCE.md` | `docs/archive/acceptance/F11_PASTE_BATCH_ACCEPTANCE.md` | ARCHIVE / ACCEPTANCE | 无（历史验收证据，保留原结论） | 2026-12-06 | spec | 用户授权 / 队长 T14 | `AUDIT_FINDINGS`/`IMPLEMENTATION_PLAN` 入链已改 |
| 36 | `docs/HEADER_BREADCRUMB_PIN_ACCEPTANCE.md` | `docs/archive/acceptance/HEADER_BREADCRUMB_PIN_ACCEPTANCE.md` | ARCHIVE / ACCEPTANCE | 无（历史验收证据，保留原结论） | 2026-12-06 | spec | 用户授权 / 队长 T14 | `AUDIT_FINDINGS`/`IMPLEMENTATION_PLAN` 入链已改 |
| 37 | `docs/HOVER_TOOLTIP_ACCEPTANCE.md` | `docs/archive/acceptance/HOVER_TOOLTIP_ACCEPTANCE.md` | ARCHIVE / ACCEPTANCE | 无（历史验收证据，保留原结论） | 2026-12-06 | spec | 用户授权 / 队长 T14 | `AUDIT_FINDINGS`/`IMPLEMENTATION_PLAN` 入链已改 |
| 38 | `docs/INBOUND_LIST_B_ACCEPTANCE.md` | `docs/archive/acceptance/INBOUND_LIST_B_ACCEPTANCE.md` | ARCHIVE / ACCEPTANCE | 无（历史验收证据，保留原结论） | 2026-12-06 | spec | 用户授权 / 队长 T14 | `AUDIT_FINDINGS`/`IMPLEMENTATION_PLAN` 入链已改 |
| 39 | `docs/INBOUND_LIST_HEADER_ACCEPTANCE.md` | `docs/archive/acceptance/INBOUND_LIST_HEADER_ACCEPTANCE.md` | ARCHIVE / ACCEPTANCE | 无（历史验收证据，保留原结论） | 2026-12-06 | spec | 用户授权 / 队长 T14 | `AUDIT_FINDINGS`/`IMPLEMENTATION_PLAN` 入链已改 |
| 40 | `docs/LIST_FILTERS_ACCEPTANCE.md` | `docs/archive/acceptance/LIST_FILTERS_ACCEPTANCE.md` | ARCHIVE / ACCEPTANCE | 无（历史验收证据，保留原结论） | 2026-12-06 | spec | 用户授权 / 队长 T14 | `AUDIT_FINDINGS`/`IMPLEMENTATION_PLAN` 入链已改 |
| 41 | `docs/LIST_ROW_NUMBER_ACCEPTANCE.md` | `docs/archive/acceptance/LIST_ROW_NUMBER_ACCEPTANCE.md` | ARCHIVE / ACCEPTANCE | 无（历史验收证据，保留原结论） | 2026-12-06 | spec | 用户授权 / 队长 T14 | `AUDIT_FINDINGS`/`IMPLEMENTATION_PLAN` 入链已改 |
| 42 | `docs/OUTBOUND_LIST_B_ACCEPTANCE.md` | `docs/archive/acceptance/OUTBOUND_LIST_B_ACCEPTANCE.md` | ARCHIVE / ACCEPTANCE | 无（历史验收证据，保留原结论） | 2026-12-06 | spec | 用户授权 / 队长 T14 | `AUDIT_FINDINGS`/`IMPLEMENTATION_PLAN` 入链已改 |
| 43 | `docs/B8B_ACCEPTANCE.md` | `docs/archive/acceptance/B8B_ACCEPTANCE.md` | ARCHIVE / ACCEPTANCE | 无（历史验收证据，保留原结论） | 2026-12-06 | spec | 用户授权 / 队长 T15 | `IMPLEMENTATION_PLAN` 入链已改 |
| 44 | `docs/B8C_ACCEPTANCE.md` | `docs/archive/acceptance/B8C_ACCEPTANCE.md` | ARCHIVE / ACCEPTANCE | 无（历史验收证据，保留原结论） | 2026-12-06 | spec | 用户授权 / 队长 T15 | `IMPLEMENTATION_PLAN` 入链已改 |
| 45 | `docs/P1_1_ACCEPTANCE.md` | `docs/archive/acceptance/P1_1_ACCEPTANCE.md` | ARCHIVE / ACCEPTANCE | 无（历史验收证据，保留原结论） | 2026-12-06 | spec | 用户授权 / 队长 T15 | `IMPLEMENTATION_PLAN` 入链已改 |
| 46 | `docs/P3_1_ACCEPTANCE.md` | `docs/archive/acceptance/P3_1_ACCEPTANCE.md` | ARCHIVE / ACCEPTANCE | 无（历史验收证据，保留原结论） | 2026-12-06 | spec | 用户授权 / 队长 T15 | `IMPLEMENTATION_PLAN` 入链已改 |
| 47 | `docs/P3_3B2B3_ACCEPTANCE.md` | `docs/archive/acceptance/P3_3B2B3_ACCEPTANCE.md` | ARCHIVE / ACCEPTANCE | 无（历史验收证据，保留原结论） | 2026-12-06 | spec | 用户授权 / 队长 T15 | `PRODUCT_MASTER` 入链已改；P3_3B2C 同目录互链已保留 |
| 48 | `docs/P3_3B2C_ACCEPTANCE.md` | `docs/archive/acceptance/P3_3B2C_ACCEPTANCE.md` | ARCHIVE / ACCEPTANCE | 无（历史验收证据，保留原结论） | 2026-12-06 | spec | 用户授权 / 队长 T15 | `PRODUCT_MASTER` 入链已改；同目录 B3 互链已修正 |
| 49 | `docs/AF_062_063_ACCEPTANCE.md` | `docs/archive/acceptance/AF_062_063_ACCEPTANCE.md` | ARCHIVE / ACCEPTANCE | 无（历史验收证据，保留原结论） | 2026-12-06 | spec | 用户授权 / 队长 T15 | `AUDIT_FINDINGS`/`IMPLEMENTATION_PLAN` 入链已改 |
| 50 | `docs/APP_HEADER_DETAIL_FIXES_ACCEPTANCE.md` | `docs/archive/acceptance/APP_HEADER_DETAIL_FIXES_ACCEPTANCE.md` | ARCHIVE / ACCEPTANCE | 无（历史验收证据，保留原结论） | 2026-12-06 | spec | 用户授权 / 队长 T15 | `AUDIT_FINDINGS`/`IMPLEMENTATION_PLAN` 入链已改 |
| 51 | `docs/INBOUND_COMPACT_TABLE_ACCEPTANCE.md` | `docs/archive/acceptance/INBOUND_COMPACT_TABLE_ACCEPTANCE.md` | ARCHIVE / ACCEPTANCE | 无（历史验收证据，保留原结论） | 2026-12-06 | spec | 用户授权 / 队长 T15 | `AUDIT_FINDINGS`/`IMPLEMENTATION_PLAN` 入链已改 |
| 52 | `docs/INBOUND_DETAIL_C_ACCEPTANCE.md` | `docs/archive/acceptance/INBOUND_DETAIL_C_ACCEPTANCE.md` | ARCHIVE / ACCEPTANCE | 无（历史验收证据，保留原结论） | 2026-12-06 | spec | 用户授权 / 队长 T15 | `AUDIT_FINDINGS`/`IMPLEMENTATION_PLAN` 入链已改 |
| 53 | `docs/INBOUND_DETAIL_FINISH_ACCEPTANCE.md` | `docs/archive/acceptance/INBOUND_DETAIL_FINISH_ACCEPTANCE.md` | ARCHIVE / ACCEPTANCE | 无（历史验收证据，保留原结论） | 2026-12-06 | spec | 用户授权 / 队长 T15 | `AUDIT_FINDINGS`/`IMPLEMENTATION_PLAN` 入链已改 |
| 54 | `docs/INBOUND_LIST_CHIPS_ACCEPTANCE.md` | `docs/archive/acceptance/INBOUND_LIST_CHIPS_ACCEPTANCE.md` | ARCHIVE / ACCEPTANCE | 无（历史验收证据，保留原结论） | 2026-12-06 | spec | 用户授权 / 队长 T15 | `AUDIT_FINDINGS`/`IMPLEMENTATION_PLAN` 入链已改 |
| 55 | `docs/INBOUND_LIST_TOOLBAR_ACCEPTANCE.md` | `docs/archive/acceptance/INBOUND_LIST_TOOLBAR_ACCEPTANCE.md` | ARCHIVE / ACCEPTANCE | 无（历史验收证据，保留原结论） | 2026-12-06 | spec | 用户授权 / 队长 T15 | `AUDIT_FINDINGS`/`IMPLEMENTATION_PLAN` 入链已改 |
| 56 | `docs/INBOUND_OBJECT_PAGE_ACCEPTANCE.md` | `docs/archive/acceptance/INBOUND_OBJECT_PAGE_ACCEPTANCE.md` | ARCHIVE / ACCEPTANCE | 无（历史验收证据，保留原结论） | 2026-12-06 | spec | 用户授权 / 队长 T15 | `AUDIT_FINDINGS`/`IMPLEMENTATION_PLAN` 入链已改；archive/design 旧链已修正 |
| 57 | `docs/INBOUND_PER_LINE_ACCEPTANCE.md` | `docs/archive/acceptance/INBOUND_PER_LINE_ACCEPTANCE.md` | ARCHIVE / ACCEPTANCE | 无（历史验收证据，保留原结论） | 2026-12-06 | spec | 用户授权 / 队长 T15 | `IMPLEMENTATION_PLAN`/`PRODUCT_MASTER` 入链已改 |
| 58 | `docs/INBOUND_READING_ORDER_ACCEPTANCE.md` | `docs/archive/acceptance/INBOUND_READING_ORDER_ACCEPTANCE.md` | ARCHIVE / ACCEPTANCE | 无（历史验收证据，保留原结论） | 2026-12-06 | spec | 用户授权 / 队长 T15 | `AUDIT_FINDINGS`/`IMPLEMENTATION_PLAN` 入链已改 |
| 59 | `docs/INBOUND_STATUS_SHADOWS_ACCEPTANCE.md` | `docs/archive/acceptance/INBOUND_STATUS_SHADOWS_ACCEPTANCE.md` | ARCHIVE / ACCEPTANCE | 无（历史验收证据，保留原结论） | 2026-12-06 | spec | 用户授权 / 队长 T15 | `AUDIT_FINDINGS`/`IMPLEMENTATION_PLAN` 入链已改 |
| 60 | `docs/LIST_COLUMN_FIXING_ACCEPTANCE.md` | `docs/archive/acceptance/LIST_COLUMN_FIXING_ACCEPTANCE.md` | ARCHIVE / ACCEPTANCE | 无（历史验收证据，保留原结论） | 2026-12-06 | spec | 用户授权 / 队长 T15 | `AUDIT_FINDINGS`/`IMPLEMENTATION_PLAN` 入链已改 |
| 61 | `docs/MASTER_OPTION_COLUMNS_ACCEPTANCE.md` | `docs/archive/acceptance/MASTER_OPTION_COLUMNS_ACCEPTANCE.md` | ARCHIVE / ACCEPTANCE | 无（历史验收证据，保留原结论） | 2026-12-06 | spec | 用户授权 / 队长 T15 | `AUDIT_FINDINGS`/`IMPLEMENTATION_PLAN` 入链已改 |
| 62 | `docs/MULTI_USER_ACCEPTANCE.md` | `docs/archive/acceptance/MULTI_USER_ACCEPTANCE.md` | ARCHIVE / ACCEPTANCE | 无（历史验收证据，保留原结论） | 2026-12-06 | spec | 用户授权 / 队长 T15 | `AUDIT_FINDINGS`/`IMPLEMENTATION_PLAN` 入链已改 |
| 63 | `docs/OUTBOUND_DETAIL_C_ACCEPTANCE.md` | `docs/archive/acceptance/OUTBOUND_DETAIL_C_ACCEPTANCE.md` | ARCHIVE / ACCEPTANCE | 无（历史验收证据，保留原结论） | 2026-12-06 | spec | 用户授权 / 队长 T15 | `AUDIT_FINDINGS`/`IMPLEMENTATION_PLAN` 入链已改 |
| 64 | `docs/OUTBOUND_DETAIL_OBJECT_ACCEPTANCE.md` | `docs/archive/acceptance/OUTBOUND_DETAIL_OBJECT_ACCEPTANCE.md` | ARCHIVE / ACCEPTANCE | 无（历史验收证据，保留原结论） | 2026-12-06 | spec | 用户授权 / 队长 T15 | `AUDIT_FINDINGS`/`IMPLEMENTATION_PLAN` 入链已改 |
| 65 | `docs/OUTBOUND_EDITOR_C_ACCEPTANCE.md` | `docs/archive/acceptance/OUTBOUND_EDITOR_C_ACCEPTANCE.md` | ARCHIVE / ACCEPTANCE | 无（历史验收证据，保留原结论） | 2026-12-06 | spec | 用户授权 / 队长 T15 | `AUDIT_FINDINGS`/`IMPLEMENTATION_PLAN` 入链已改 |
| 66 | `docs/OUTBOUND_EDITOR_CONSISTENCY_ACCEPTANCE.md` | `docs/archive/acceptance/OUTBOUND_EDITOR_CONSISTENCY_ACCEPTANCE.md` | ARCHIVE / ACCEPTANCE | 无（历史验收证据，保留原结论） | 2026-12-06 | spec | 用户授权 / 队长 T15 | `AUDIT_FINDINGS`/`IMPLEMENTATION_PLAN` 入链已改 |
| 67 | `docs/P1_2_ACCEPTANCE.md` | `docs/archive/acceptance/P1_2_ACCEPTANCE.md` | ARCHIVE / ACCEPTANCE | 无（历史验收证据，保留原结论） | 2026-12-06 | spec | 用户授权 / 队长 T15 | `AUDIT_FINDINGS`/`IMPLEMENTATION_PLAN` 入链已改 |
| 68 | `docs/APP_HEADER_ACCEPTANCE.md` | `docs/archive/acceptance/APP_HEADER_ACCEPTANCE.md` | ARCHIVE / ACCEPTANCE | 无（历史验收证据，保留原结论） | 2026-12-06 | spec | 用户授权 / 队长 T16 | `AUDIT_FINDINGS`/`IMPLEMENTATION_PLAN`/`PRODUCT_MASTER` 入链已改 |
| 69 | `docs/AUDIT_F08_F09_ACCEPTANCE.md` | `docs/archive/acceptance/AUDIT_F08_F09_ACCEPTANCE.md` | ARCHIVE / ACCEPTANCE | 无（历史验收证据，保留原结论） | 2026-12-06 | spec | 用户授权 / 队长 T16 | `AUDIT_FINDINGS`/`FULLSTACK_AUDIT`/`IMPLEMENTATION_PLAN` 入链已改 |
| 70 | `docs/B7B_1_ACCEPTANCE.md` | `docs/archive/acceptance/B7B_1_ACCEPTANCE.md` | ARCHIVE / ACCEPTANCE | 无（历史验收证据，保留原结论） | 2026-12-06 | spec | 用户授权 / 队长 T16 | `AUDIT_FINDINGS`/`IMPLEMENTATION_PLAN`/`PAGE_REDESIGN_SPEC` 入链已改 |
| 71 | `docs/B8A_2_ACCEPTANCE.md` | `docs/archive/acceptance/B8A_2_ACCEPTANCE.md` | ARCHIVE / ACCEPTANCE | 无（历史验收证据，保留原结论） | 2026-12-06 | spec | 用户授权 / 队长 T16 | `AUDIT_FINDINGS`/`OPS_PAGES_SPEC`/`PRODUCT_MASTER` 入链已改 |
| 72 | `docs/FORM_DRAFTS_ACCEPTANCE.md` | `docs/archive/acceptance/FORM_DRAFTS_ACCEPTANCE.md` | ARCHIVE / ACCEPTANCE | 无（历史验收证据，保留原结论） | 2026-12-06 | spec | 用户授权 / 队长 T16 | `AUDIT_FINDINGS`/`DECISION_LOG`/`IMPLEMENTATION_PLAN` 入链已改 |
| 73 | `docs/P1_3_ACCEPTANCE.md` | `docs/archive/acceptance/P1_3_ACCEPTANCE.md` | ARCHIVE / ACCEPTANCE | 无（历史验收证据，保留原结论） | 2026-12-06 | spec | 用户授权 / 队长 T16 | `AUDIT_FINDINGS`/`DECISION_LOG`/`IMPLEMENTATION_PLAN` 入链已改 |
| 74 | `docs/P2_1_ACCEPTANCE.md` | `docs/archive/acceptance/P2_1_ACCEPTANCE.md` | ARCHIVE / ACCEPTANCE | 无（历史验收证据，保留原结论） | 2026-12-06 | spec | 用户授权 / 队长 T16 | `AUDIT_FINDINGS`/`DECISION_LOG`/`IMPLEMENTATION_PLAN` 入链已改 |
| 75 | `docs/P2_2_ACCEPTANCE.md` | `docs/archive/acceptance/P2_2_ACCEPTANCE.md` | ARCHIVE / ACCEPTANCE | 无（历史验收证据，保留原结论） | 2026-12-06 | spec | 用户授权 / 队长 T16 | `AUDIT_FINDINGS`/`DECISION_LOG`/`IMPLEMENTATION_PLAN` 入链已改 |
| 76 | `docs/P2_3_ACCEPTANCE.md` | `docs/archive/acceptance/P2_3_ACCEPTANCE.md` | ARCHIVE / ACCEPTANCE | 无（历史验收证据，保留原结论） | 2026-12-06 | spec | 用户授权 / 队长 T16 | `AUDIT_FINDINGS`/`DECISION_LOG`/`IMPLEMENTATION_PLAN` 入链已改 |
| 77 | `docs/P2_4_ACCEPTANCE.md` | `docs/archive/acceptance/P2_4_ACCEPTANCE.md` | ARCHIVE / ACCEPTANCE | 无（历史验收证据，保留原结论） | 2026-12-06 | spec | 用户授权 / 队长 T16 | `AUDIT_FINDINGS`/`DECISION_LOG`/`IMPLEMENTATION_PLAN` 入链已改 |
| 78 | `docs/P2_5_ACCEPTANCE.md` | `docs/archive/acceptance/P2_5_ACCEPTANCE.md` | ARCHIVE / ACCEPTANCE | 无（历史验收证据，保留原结论） | 2026-12-06 | spec | 用户授权 / 队长 T16 | `AUDIT_FINDINGS`/`DECISION_LOG`/`IMPLEMENTATION_PLAN` 入链已改 |
| 79 | `docs/P3_0D_ACCEPTANCE.md` | `docs/archive/acceptance/P3_0D_ACCEPTANCE.md` | ARCHIVE / ACCEPTANCE | 无（历史验收证据，保留原结论） | 2026-12-06 | spec | 用户授权 / 队长 T16 | `DECISION_LOG`/`IMPLEMENTATION_PLAN`/`P3_0D_SPEC` 入链已改 |
| 80 | `docs/P3_2_ACCEPTANCE.md` | `docs/archive/acceptance/P3_2_ACCEPTANCE.md` | ARCHIVE / ACCEPTANCE | 无（历史验收证据，保留原结论） | 2026-12-06 | spec | 用户授权 / 队长 T16 | `IMPLEMENTATION_PLAN`/`P3_2_SPEC`/`PRODUCT_MASTER` 入链已改 |
| 81 | `docs/P3_3A_ACCEPTANCE.md` | `docs/archive/acceptance/P3_3A_ACCEPTANCE.md` | ARCHIVE / ACCEPTANCE | 无（历史验收证据，保留原结论） | 2026-12-06 | spec | 用户授权 / 队长 T16 | `AUDIT_FINDINGS`/`DECISION_LOG`/`IMPLEMENTATION_PLAN` 入链已改 |
| 82 | `docs/P3_3B1_ACCEPTANCE.md` | `docs/archive/acceptance/P3_3B1_ACCEPTANCE.md` | ARCHIVE / ACCEPTANCE | 无（历史验收证据，保留原结论） | 2026-12-06 | spec | 用户授权 / 队长 T16 | `DECISION_LOG`/`IMPLEMENTATION_PLAN`/`PRODUCT_MASTER` 入链已改 |
| 83 | `docs/P3_3B2A_ACCEPTANCE.md` | `docs/archive/acceptance/P3_3B2A_ACCEPTANCE.md` | ARCHIVE / ACCEPTANCE | 无（历史验收证据，保留原结论） | 2026-12-06 | spec | 用户授权 / 队长 T16 | `IMPLEMENTATION_PLAN`/`MULTI_OWNER_CAPABILITY_AUDIT`/`PRODUCT_MASTER` 入链已改 |
| 84 | `docs/P5_1_ACCEPTANCE.md` | `docs/archive/acceptance/P5_1_ACCEPTANCE.md` | ARCHIVE / ACCEPTANCE | 无（历史验收证据，保留原结论） | 2026-12-06 | spec | 用户授权 / 队长 T16 | `IMPLEMENTATION_PLAN`/`P5_HANDOVER_REGISTER`/`PRODUCT_MASTER` 入链已改 |
| 85 | `docs/WEB_AUDIT_UX_ACCEPTANCE.md` | `docs/archive/acceptance/WEB_AUDIT_UX_ACCEPTANCE.md` | ARCHIVE / ACCEPTANCE | 无（历史验收证据，保留原结论） | 2026-12-06 | spec | 用户授权 / 队长 T16 | `AUDIT_FINDINGS`/`FULLSTACK_AUDIT`/`IMPLEMENTATION_PLAN` 入链已改 |
| 86 | `docs/AF_064_069_ACCEPTANCE.md` | `docs/archive/acceptance/AF_064_069_ACCEPTANCE.md` | ARCHIVE / ACCEPTANCE | 无（历史验收证据，保留原结论） | 2026-12-06 | spec | 用户授权 / 队长 T16 | `AUDIT_FINDINGS`/`DECISION_LOG`/`IMPLEMENTATION_PLAN`/`WEB_UX_SPEC` 入链已改 |
| 87 | `docs/B7C_U01_U02_ACCEPTANCE.md` | `docs/archive/acceptance/B7C_U01_U02_ACCEPTANCE.md` | ARCHIVE / ACCEPTANCE | 无（历史验收证据，保留原结论） | 2026-12-06 | spec | 用户授权 / 队长 T16 | `AUDIT_FINDINGS`/`IMPLEMENTATION_PLAN`/`PAGE_REDESIGN_SPEC`/`UI_DESIGN_PLAN` 入链已改 |
| 88 | `docs/E2E_P0_ACCEPTANCE.md` | `docs/archive/acceptance/E2E_P0_ACCEPTANCE.md` | ARCHIVE / ACCEPTANCE | 无（历史验收证据，保留原结论） | 2026-12-06 | spec | 用户授权 / 队长 T16 | `ACCEPTANCE`/`AUDIT_FINDINGS`/`DECISION_LOG`/`IMPLEMENTATION_PLAN` 入链已改 |
| 89 | `docs/F10_BACKUP_LOCK_ACCEPTANCE.md` | `docs/archive/acceptance/F10_BACKUP_LOCK_ACCEPTANCE.md` | ARCHIVE / ACCEPTANCE | 无（历史验收证据，保留原结论） | 2026-12-06 | spec | 用户授权 / 队长 T16 | `AUDIT_FINDINGS`/`FULLSTACK_AUDIT`/`IMPLEMENTATION_PLAN`/`OPS_PAGES_SPEC` 入链已改 |
| 90 | `docs/P2_6_ACCEPTANCE.md` | `docs/archive/acceptance/P2_6_ACCEPTANCE.md` | ARCHIVE / ACCEPTANCE | 无（历史验收证据，保留原结论） | 2026-12-06 | spec | 用户授权 / 队长 T16 | `IMPLEMENTATION_PLAN`/`MULTI_OWNER_CAPABILITY_AUDIT`/`P2_6_SPEC`/`PRODUCT_MASTER` 入链已改 |
| 91 | `docs/P3_0C_ACCEPTANCE.md` | `docs/archive/acceptance/P3_0C_ACCEPTANCE.md` | ARCHIVE / ACCEPTANCE | 无（历史验收证据，保留原结论） | 2026-12-06 | spec | 用户授权 / 队长 T16 | `AUDIT_FINDINGS`/`DECISION_LOG`/`IMPLEMENTATION_PLAN`/`P3_0_ACCEPTANCE` 入链已改 |
| 92 | `docs/P3_3B2B1_ACCEPTANCE.md` | `docs/archive/acceptance/P3_3B2B1_ACCEPTANCE.md` | ARCHIVE / ACCEPTANCE | 无（历史验收证据，保留原结论） | 2026-12-06 | spec | 用户授权 / 队长 T16 | `DECISION_LOG`/`IMPLEMENTATION_PLAN`/`P3_3B2B1_SPEC`/`PRODUCT_MASTER` 入链已改 |
| 93 | `docs/P4_1_ACCEPTANCE.md` | `docs/archive/acceptance/P4_1_ACCEPTANCE.md` | ARCHIVE / ACCEPTANCE | 无（历史验收证据，保留原结论） | 2026-12-06 | spec | 用户授权 / 队长 T16 | `AUDIT_FINDINGS`/`IMPLEMENTATION_PLAN`/`MULTI_OWNER_CAPABILITY_AUDIT`/`PRODUCT_MASTER` 入链已改 |
| 94 | `docs/ACCEPTANCE.md` | `docs/archive/acceptance/ACCEPTANCE.md` | ARCHIVE | 无（历史验收总表，保留原结论） | 2026-12-06 | spec | 用户授权 / 队长 T17 | 38 处 ACTIVE/archive 入链已改；高风险逐份评估 |
| 95 | `docs/WEB_LOADING_STATE_ACCEPTANCE.md` | `docs/archive/acceptance/WEB_LOADING_STATE_ACCEPTANCE.md` | ARCHIVE / ACCEPTANCE | 无（历史验收证据，保留原结论） | 2026-12-06 | spec | 用户授权 / 队长 T17 | 6 处入链已改 |
| 96 | `docs/P3_0_ACCEPTANCE.md` | `docs/archive/acceptance/P3_0_ACCEPTANCE.md` | ARCHIVE / ACCEPTANCE | 无（历史验收证据，保留原结论） | 2026-12-06 | spec | 用户授权 / 队长 T17 | 5 处入链已改 |
| 97 | `docs/P5_1_DESIGN.md` | `docs/archive/design/P5_1_DESIGN.md` | ARCHIVE / DESIGN | 无（已完成批次设计，保留历史） | 2026-12-06 | spec | 用户授权 / 队长 T17 | 7 处入链已改 |
| 98 | `docs/B4D_ACCEPTANCE.md` | `docs/archive/acceptance/B4D_ACCEPTANCE.md` | ARCHIVE / ACCEPTANCE | 无（历史验收证据，保留原结论） | 2026-12-06 | spec | 用户授权 / 队长 T18 | 入链/文字路径已改 |
| 99 | `docs/B6A_ACCEPTANCE.md` | `docs/archive/acceptance/B6A_ACCEPTANCE.md` | ARCHIVE / ACCEPTANCE | 无（历史验收证据，保留原结论） | 2026-12-06 | spec | 用户授权 / 队长 T18 | 入链/文字路径已改 |
| 100 | `docs/B6A_NUM_ACCEPTANCE.md` | `docs/archive/acceptance/B6A_NUM_ACCEPTANCE.md` | ARCHIVE / ACCEPTANCE | 无（历史验收证据，保留原结论） | 2026-12-06 | spec | 用户授权 / 队长 T18 | 入链/文字路径已改 |
| 101 | `docs/B6B_ACCEPTANCE.md` | `docs/archive/acceptance/B6B_ACCEPTANCE.md` | ARCHIVE / ACCEPTANCE | 无（历史验收证据，保留原结论） | 2026-12-06 | spec | 用户授权 / 队长 T18 | 入链/文字路径已改 |
| 102 | `docs/B6C_1_ACCEPTANCE.md` | `docs/archive/acceptance/B6C_1_ACCEPTANCE.md` | ARCHIVE / ACCEPTANCE | 无（历史验收证据，保留原结论） | 2026-12-06 | spec | 用户授权 / 队长 T18 | 入链/文字路径已改 |
| 103 | `docs/B6C_2_ACCEPTANCE.md` | `docs/archive/acceptance/B6C_2_ACCEPTANCE.md` | ARCHIVE / ACCEPTANCE | 无（历史验收证据，保留原结论） | 2026-12-06 | spec | 用户授权 / 队长 T18 | 入链/文字路径已改 |
| 104 | `docs/B6C_3_ACCEPTANCE.md` | `docs/archive/acceptance/B6C_3_ACCEPTANCE.md` | ARCHIVE / ACCEPTANCE | 无（历史验收证据，保留原结论） | 2026-12-06 | spec | 用户授权 / 队长 T18 | 入链/文字路径已改 |
| 105 | `docs/FULLSTACK_P1_ACCEPTANCE.md` | `docs/archive/acceptance/FULLSTACK_P1_ACCEPTANCE.md` | ARCHIVE / ACCEPTANCE | 无（历史验收证据，保留原结论） | 2026-12-06 | spec | 用户授权 / 队长 T18 | 入链/文字路径已改 |
| 106 | `docs/INBOUND_NATIVE_SHADOWS_ACCEPTANCE.md` | `docs/archive/acceptance/INBOUND_NATIVE_SHADOWS_ACCEPTANCE.md` | ARCHIVE / ACCEPTANCE | 无（历史验收证据，保留原结论） | 2026-12-06 | spec | 用户授权 / 队长 T18 | 入链/文字路径已改 |
| 107 | `docs/P1_5_REGRESSION.md` | `docs/archive/acceptance/P1_5_REGRESSION.md` | ARCHIVE / REGRESSION | 无（历史回归证据，保留原结论） | 2026-12-06 | spec | 用户授权 / 队长 T18 | 入链/文字路径已改 |
| 108 | `docs/P3_0E_ACCEPTANCE.md` | `docs/archive/acceptance/P3_0E_ACCEPTANCE.md` | ARCHIVE / ACCEPTANCE | 无（历史验收证据，保留原结论） | 2026-12-06 | spec | 用户授权 / 队长 T18 | 入链/文字路径已改 |
| 109 | `docs/P3_3B0_ACCEPTANCE.md` | `docs/archive/acceptance/P3_3B0_ACCEPTANCE.md` | ARCHIVE / ACCEPTANCE | 无（历史验收证据，保留原结论） | 2026-12-06 | spec | 用户授权 / 队长 T18 | 入链/文字路径已改 |
| 110 | `docs/P3_3B2B2_ACCEPTANCE.md` | `docs/archive/acceptance/P3_3B2B2_ACCEPTANCE.md` | ARCHIVE / ACCEPTANCE | 无（历史验收证据，保留原结论） | 2026-12-06 | spec | 用户授权 / 队长 T18 | 入链/文字路径已改 |
| 111 | `docs/P5_0_ACCEPTANCE.md` | `docs/archive/acceptance/P5_0_ACCEPTANCE.md` | ARCHIVE / ACCEPTANCE | 无（历史验收证据，保留原结论） | 2026-12-06 | spec | 用户授权 / 队长 T18 | 入链/文字路径已改 |
| 112 | `docs/SIDEBAR_IA_ACCEPTANCE.md` | `docs/archive/acceptance/SIDEBAR_IA_ACCEPTANCE.md` | ARCHIVE / ACCEPTANCE | 无（历史验收证据，保留原结论） | 2026-12-06 | spec | 用户授权 / 队长 T18 | 入链/文字路径已改 |
| 113 | `docs/WEB_UX_B_ACCEPTANCE.md` | `docs/archive/acceptance/WEB_UX_B_ACCEPTANCE.md` | ARCHIVE / ACCEPTANCE | 无（历史验收证据，保留原结论） | 2026-12-06 | spec | 用户授权 / 队长 T18 | 入链/文字路径已改 |
| 114 | `docs/WORKBENCH_REFINE_ACCEPTANCE.md` | `docs/archive/acceptance/WORKBENCH_REFINE_ACCEPTANCE.md` | ARCHIVE / ACCEPTANCE | 无（历史验收证据，保留原结论） | 2026-12-06 | spec | 用户授权 / 队长 T18 | 入链/文字路径已改 |
| 115 | `docs/B7C_3D_HEATMAP_EVIDENCE.md` | `docs/archive/design/B7C_3D_HEATMAP_EVIDENCE.md` | ARCHIVE / DESIGN | 无（历史证据，保留原结论） | 2026-12-06 | spec | 用户授权 / 队长 T18 | 入链/文字路径已改 |
| 116 | `docs/LIST_UX_AUDIT.md` | `docs/archive/design/LIST_UX_AUDIT.md` | ARCHIVE / DESIGN | 无（旧 UI 审计，保留历史） | 2026-12-06 | spec | 用户授权 / 队长 T18 | 入链/文字路径已改 |
| 117 | `docs/MEASUREMENT_F10_F12.md` | `docs/archive/design/MEASUREMENT_F10_F12.md` | ARCHIVE / DESIGN | 无（历史测量证据，保留原结论） | 2026-12-06 | spec | 用户授权 / 队长 T18 | 入链/文字路径已改 |
| 118 | `docs/P5_0_DESIGN.md` | `docs/archive/design/P5_0_DESIGN.md` | ARCHIVE / DESIGN | 无（已完成批次设计，保留历史） | 2026-12-06 | spec | 用户授权 / 队长 T18 | 入链/文字路径已改 |
| 119 | `docs/THEME_TRIAL.md` | `docs/archive/design/THEME_TRIAL.md` | ARCHIVE / DESIGN | 无（未选主题试验，保留历史） | 2026-12-06 | spec | 用户授权 / 队长 T18 | 入链/文字路径已改 |
| 120 | `docs/B1C1_IMPLEMENTATION_PLAN.md` | `docs/archive/plans/B1C1_IMPLEMENTATION_PLAN.md` | ARCHIVE / PLAN | 无（旧实施计划，保留历史） | 2026-12-06 | spec | 用户授权 / 队长 T18 | 入链/文字路径已改 |
| 121 | `docs/DOC_REVIEW.md` | `docs/archive/plans/DOC_REVIEW.md` | ARCHIVE / PLAN | 无（旧文档评审，保留历史） | 2026-12-06 | spec | 用户授权 / 队长 T18 | 入链/文字路径已改 |
| 122 | `docs/E2E_STABILITY_AUDIT.md` | `docs/archive/plans/E2E_STABILITY_AUDIT.md` | ARCHIVE / PLAN | 无（旧 E2E 审计，保留历史） | 2026-12-06 | spec | 用户授权 / 队长 T18 | 入链/文字路径已改 |
| 123 | `docs/FULLSTACK_AUDIT.md` | `docs/archive/plans/FULLSTACK_AUDIT.md` | ARCHIVE / PLAN | 无（旧全栈审计，保留历史） | 2026-12-06 | spec | 用户授权 / 队长 T18 | 入链/文字路径已改 |
| 124 | `docs/MIGRATION_011_APPLICATION_PLAN.md` | `docs/archive/plans/MIGRATION_011_APPLICATION_PLAN.md` | ARCHIVE / PLAN | 无（旧迁移计划，保留历史） | 2026-12-06 | spec | 用户授权 / 队长 T18 | 入链/文字路径已改 |
| 125 | `docs/UI_DESIGN_PLAN.md` | `docs/archive/superseded/UI_DESIGN_PLAN.md` | SUPERSEDED | `UX_STANDARDS.md`/`WEB_UX_SPEC.md`/`PAGE_REDESIGN_SPEC.md` | 2026-12-06 | spec | 用户授权 / 队长 T18 | 已加归档/替代注记；入链已改 |

## 6. 执行规则

1. **先批准、后移动**：每个阶段（Phase 1–4）开始前由用户/队长确认名单与目标目录；未批准不得移动。
2. **先改链接、后移动**：移动前按 [DOC_GOVERNANCE_AUDIT.md](../DOC_GOVERNANCE_AUDIT.md) §4 的入链清单更新 ACTIVE 与 ARCHIVE 内引用；移动后重跑链接检查。
3. **不删除历史证据**：验收记录、验证记录、flaky/审计证据不得删除；删除必须单独审计并用户批准。
4. **不改写历史结论**：归档文档只允许加「已归档/替代文档」元信息；不得改原验收数字、结论与证据路径。
5. **SUPERSEDED 必须写替代**：`superseded/` 文档顶部标注「已废弃，被 X 取代」，并链接替代文档。
6. **每次移动一个可回退批次**：按 Phase 分批提交；每批更新本索引与 README/审计中的路径，禁止一次移动全部。
7. **不移动 `docs/references/`**：旧项目资料只读；不复制、不归档、不删除。
8. **不移动 `docs/api/` 生成物**：如未来改为不跟踪生成物，另立审计与用户批准。

## 7. Phase 1–4a 结果与 Phase 4 分批计划

### 7.1 已完成

- Phase 1（5 个全库零引用 ORPHAN）：`B6D_2_ACCEPTANCE`、`B6I_4_ACCEPTANCE`、`INBOUND_VEHICLE_FOUR_CARDS_ACCEPTANCE`、`LIST_UX_A_ACCEPTANCE`、`WEB_ACCEPTANCE_CHECKLIST` → `acceptance/`。
- Phase 2（4 个仅归档内引用 ORPHAN）：`B6I_2_ACCEPTANCE`、`WEB_UX_B_COPY_CHANGES` → `acceptance/`；`HOVER_TOOLTIP_INVENTORY`、`INBOUND_DETAIL_DESIGN_REVIEW` → `design/`。
- Phase 3（8 个无 ACTIVE markdown 入链、有文本提及）：`B4A_VALIDATION`、`B5A_ACCEPTANCE`、`B7A_3_ACCEPTANCE` → `acceptance/`；`DESIGN_DECISIONS`、`PARITY_MATRIX` → `design/`；`FOUNDATION_MIGRATION`、`UPGRADE_PROPOSALS` → `plans/`；`UI_SPEC` → `superseded/`。
- **Phase 4a（25 个低风险 acceptance）**：见 §5 行 18–42；链接改写源为 `CATALOG_PAGE_SPEC`、`STOCK_PAGE_SPEC`、`IMPLEMENTATION_PLAN`、`PAGE_REDESIGN_SPEC`、`AUDIT_FINDINGS`、`B6I_2_PERFORMANCE_SPEC`、`DECISION_LOG`，共 37 处 link target。
- **Phase 4b（25 个 acceptance，nonAcc≤2）**：见 §5 行 43–67；6 个 nonAcc≤1（B8B/B8C/P1_1/P3_1/P3_3B2B3/P3_3B2C）+ 19 个 nonAcc=2；链接改写源为 `AUDIT_FINDINGS`、`IMPLEMENTATION_PLAN`、`PRODUCT_MASTER`，并修正 archive/design 的 1 条旧链与 INBOUND_OUTBOUND_TEAM_ALIGNMENT 的文字路径。
- **Phase 4c（26 个 acceptance，nonAcc=3/4）**：见 §5 行 68–93；链接/文字改写源为 `AUDIT_FINDINGS`、`IMPLEMENTATION_PLAN`、`PRODUCT_MASTER`、`DECISION_LOG`、`PAGE_REDESIGN_SPEC` 及对应 P1/P2/P3 规格；高风险 5 个未动。
- **Phase 4d-a（高风险 5 个逐份评估）**：移动 4 个——`ACCEPTANCE`、`WEB_LOADING_STATE_ACCEPTANCE`、`P3_0_ACCEPTANCE` → `acceptance/`；`P5_1_DESIGN` → `design/`。`TEST_PREFLIGHT_ACCEPTANCE` 经复核仍为 L0–L3 测试治理的现行验收/执行依据（AGENTS、TEAM_TEST_GOVERNANCE、T10 更新），**保留 ACTIVE，不移动**。
- **Phase 4d-b（最后 28 个）**：17 个 acceptance/regression → `acceptance/`；5 个设计/证据 → `design/`；5 个计划/审计 → `plans/`；`UI_DESIGN_PLAN` → `superseded/` 并加替代注记。**归档候选清零（0）**。

### 7.2 Phase 4 剩余 84 的分批计划

> 排序按「ACTIVE 入链来源数/风险」从低到高；每批执行前必须重新跑一次 inbound 清单（文档可能已变化），**不得按本表静态假设直接移动**。高风险 5 个（`ACCEPTANCE` 20、`P5_1_DESIGN` 6、`WEB_LOADING_STATE_ACCEPTANCE` 6、`P3_0_ACCEPTANCE` 5、`TEST_PREFLIGHT_ACCEPTANCE` 5）不进 4a/4b/4c，统一留 4d。

| 批次 | 候选 | 数量 | 需改 ACTIVE/来源文档 | 预计链接数 |
|---|---|---:|---|---:|
| 4a（已完成） | 25 个低风险 acceptance：13 个单一非验收入链（B6D_3A/B、B6F_1/2A/2B/2C、B6G、B6I_1/3、B7A_2、LAYOUT_C/D、SHELL_MIX）+ 12 个双入链（B7B_2、B7D、B6I_2B、B7C_2_T1、F11、HEADER、HOVER、INBOUND_LIST_B、INBOUND_LIST_HEADER、LIST_FILTERS、LIST_ROW_NUMBER、OUTBOUND_LIST_B） | 25 | CATALOG/STOCK/PAGE_REDESIGN/IMPLEMENTATION/AUDIT/B6I_2_PERFORMANCE/DECISION | 37 |
| 4b（已完成） | 6 个 `nonAcc≤1`（B8B、B8C、P1_1、P3_1、P3_3B2B3、P3_3B2C）+ 19 个 `nonAcc=2`（AF_062_063、APP_HEADER_DETAIL_FIXES、INBOUND_COMPACT_TABLE、INBOUND_DETAIL_C、INBOUND_DETAIL_FINISH、INBOUND_LIST_CHIPS、INBOUND_LIST_TOOLBAR、INBOUND_OBJECT_PAGE、INBOUND_PER_LINE、INBOUND_READING_ORDER、INBOUND_STATUS_SHADOWS、LIST_COLUMN_FIXING、MASTER_OPTION_COLUMNS、MULTI_USER、OUTBOUND_DETAIL_C、OUTBOUND_DETAIL_OBJECT、OUTBOUND_EDITOR_C、OUTBOUND_EDITOR_CONSISTENCY、P1_2） | 25 | `AUDIT_FINDINGS`、`IMPLEMENTATION_PLAN`、`PRODUCT_MASTER` | 约 50 |
| 4c（已完成） | 26 个 acceptance `nonAcc=3/4`：18 + 8（APP_HEADER、AUDIT_F08_F09、B7B_1、B8A_2、FORM_DRAFTS、P1_3、P2_1–P2_5、P3_0D、P3_2、P3_3A、P3_3B1、P3_3B2A、P5_1、WEB_AUDIT_UX + AF_064_069、B7C_U01_U02、E2E_P0、F10_BACKUP_LOCK、P2_6、P3_0C、P3_3B2B1、P4_1） | 26 | `AUDIT_FINDINGS`、`IMPLEMENTATION_PLAN`、`PRODUCT_MASTER`、`DECISION_LOG`、`PAGE_REDESIGN_SPEC` 及对应 P1/P2/P3 规格 | 约 90 |
| 4d-a（已完成） | 高风险 5 个逐份评估：4 移（`ACCEPTANCE`、`WEB_LOADING_STATE_ACCEPTANCE`、`P3_0_ACCEPTANCE`、`P5_1_DESIGN`）+ 1 留 ACTIVE（`TEST_PREFLIGHT_ACCEPTANCE`） | 4 移 +1 留 | 所有 ACTIVE/archive 入链逐项 | 56 处 |
| 4d-b（已完成） | 最后 28：17 个 acceptance/regression +10 个 design/plans + `UI_DESIGN_PLAN`（superseded）；高风险已在本批处置 | 28 | `DECISION_LOG`、`IMPLEMENTATION_PLAN`、`PRODUCT_MASTER`、`AUDIT_FINDINGS`、`PAGE_INVENTORY` 等 | 约 100+ |

合计：4a 25 + 4b 25 + 4c 26 + 4d-a 4 + 4d-b 28 + 保留 ACTIVE 1 = **109**（Phase 4 全量）；当前剩余 **0**。

> 4b/4c/4d 不在本任务执行；删除仍为 0。4d 的 5 个高风险文档必须单独评审链接影响，不得与低风险批混做。

## 8. 维护

- 本索引是归档的**唯一目录**；新增归档必须在此登记，不得只在 README 或审计中写。
- 每次归档后更新：本索引 §5、README 的 archive 指针、审计 §5 的阶段状态。
- 发现断链时先回滚该批移动或补链接，不得以删除源文档掩盖。
- 本文件只登记归档结构与状态，不重复业务规格；业务规则以 ACTIVE 文档为准。

## 9. 修订记录

- 2026-12-06：建立骨架；定义状态标记、建议目录、执行规则与 Phase 1 名单；**未移动/删除任何文件**。
- 2026-12-06（T12）：执行 Phase 1，建 `acceptance/` 并移动 5 个零引用文档；登记 §5；未改文档内容、未删除文件、未移动其他文档。
- 2026-12-06（T13）：执行 Phase 2/3，建 `design/`、`plans/`、`superseded/` 并移动 12 个文档；更新入链、相对路径与 §5；未删除文件、未执行 Phase 4。
- 2026-12-06（T14）：执行 Phase 4a，移动 25 个低风险 acceptance；登记 §5 行 18–42。
- 2026-12-06（T15）：执行 Phase 4b，移动 25 个 acceptance（nonAcc≤2）；登记 §5 行 43–67。
- 2026-12-06（T16）：执行 Phase 4c，移动 26 个 acceptance（nonAcc=3/4）；登记 §5 行 68–93。
- 2026-12-06（T17）：执行 Phase 4d-a，评估高风险 5 个；移动 4 个，保留 `TEST_PREFLIGHT_ACCEPTANCE` ACTIVE；登记 §5 行 94–97。
- 2026-12-06（T18）：执行 Phase 4d-b，移动最后 28 个；归档候选清零（125/0）；`UI_DESIGN_PLAN` 加 SUPERSEDED 替代注记；未删除文件。
