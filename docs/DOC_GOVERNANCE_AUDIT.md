# 文档治理审计（DOC_GOVERNANCE_AUDIT）

> 日期：2026-12-06；范围：`docs/`（本工作区 HEAD `11ff7451`，即 `master@1f923f4d` + P5-2 docs-only 提交）；分支 `codex/docs-governance`。
> **本任务是治理第一步：只盘点、分类、做 inbound 引用检查、产出建议。未移动/删除任何文件；未改产品代码/测试/迁移；不合并/不 push。**
> **盘点基线**：以下数字均为**新增本审计与 `archive/INDEX.md` 之前**的 `docs/` 快照（353 文件）；新增两份治理文档后总数会变为 355，分类口径不变。
> 相关：[README.md](README.md)（当前活动索引）、[archive/INDEX.md](archive/INDEX.md)（归档索引骨架）、[PRODUCT_MASTER.md](PRODUCT_MASTER.md)、[IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md)、[DECISION_LOG.md](DECISION_LOG.md)。

## 1. 盘点数字（只读）

| 项 | 数值 | 说明 |
|---|---:|---|
| `docs/` 总文件数 | **353** | 含 references 与 api |
| `docs/` 顶层项 | **217** | 215 个文件 + 2 个目录（`api/`、`references/`） |
| 顶层 `.md` | **213** | 不含 references/api |
| 顶层 HTML | **2** | `HANDHELD_STORYBOARD.html`、`WECHAT_DISPATCH_PREVIEW.html` |
| `docs/references/` | **136** | 11 个 `.md` + 125 个非 md；只读参考 |
| `docs/api/` | **2** | `ENDPOINTS.md` + `openapi.json`（生成物/契约参考） |
| `*_ACCEPTANCE*` | **103** | 均在顶层，按历史验收证据处理 |
| `*_VALIDATION*` | **1** | `B4A_VALIDATION.md` |
| `*_REGRESSION*` | **1** | `./archive/acceptance/P1_5_REGRESSION.md` |
| `B*` 顶层文件 | **39** | B 系列规格/验收/计划 |
| `P*` 批次日志/规格（`^P\d`） | **50** | P1–P5 规格/设计/验收 |
| 含「已废弃/被取代/仅登记/未实现/历史保留」标记的文件 | **68** | 其中现行文档多为「历史段」，不等于整份过期 |
| 整份被取代（SUPERSEDED） | **2** | `UI_SPEC.md`、`./archive/superseded/UI_DESIGN_PLAN.md` |

**标记分布**：42 个 ACTIVE 文档含历史段（如 `DECISION_LOG`、`PRODUCT_MASTER`、`README`），20 个 ARCHIVE 文档含历史标记，2 个 SUPERSEDED，4 个 references/api 文档含相关词。**不能按标记词批量归档**；只有标题/元信息明确「整份已废弃/被取代」才按整份处理。

## 2. 分类口径

| 类别 | 定义 | 数量 |
|---|---|---:|
| **ACTIVE** | 现行权威、当前批次规格、当前计划/设计输入 | **89** |
| **ARCHIVE** | 历史验收、旧设计、旧审计、旧计划；保留证据 | **124**（含 ORPHAN 9） |
| **SUPERSEDED** | 整份已被明确取代，保留历史并标注替代 | **2** |
| **ORPHAN** | ARCHIVE 子集：无 ACTIVE 文档 inbound 链接、也无 ACTIVE 文本提及的候选 | **9** |
| **REFERENCE** | `docs/references/` 只读参考 + `docs/api/` 生成契约 | **138** |
| **WIP** | 主工作区未跟踪的 HTML/JS/CSS 预览（不在本工作区） | **20**（外部，不计入 353） |

顶层文件核对：89 ACTIVE + 124 ARCHIVE + 2 SUPERSEDED = **215**；再加 2 个目录 = 217 顶层项。总文件 215 + 136 references + 2 api = **353**。

### 2.1 ACTIVE 细分（89）

| 组 | 数量 | 代表文档 |
|---|---:|---|
| 治理/入口/台账 | 15 | `README`、`PRODUCT_MASTER`、`IMPLEMENTATION_PLAN`、`DECISION_LOG`、`DOMAIN_RULES`、`PAGE_INVENTORY`、`AUDIT_FINDINGS`、`E2E_FLAKE_LEDGER`、`TEAM_TEST_GOVERNANCE`、`P5_HANDOVER_REGISTER` 等 |
| 跨模块规格/标准 | 17 | `UX_STANDARDS`、`WEB_UX_SPEC`、`VISUAL_SPEC`、`REPORT_SPEC`、`OUTBOUND_FACT_SPEC`、`B5C_SPEC`、`PRINT_SPEC`、`DEVICE_ENDPOINT_SPEC`、`MULTI_OWNER_SPEC`、`MULTI_USER_SPEC`、`NUMBERING_SPEC`、页面/模块规格与 `CUTOVER_PLAN` |
| B6i 导出/性能规格 | 4 | `B6I_1_EXPORT_SPEC`、`B6I_2/3/4_PERFORMANCE_SPEC` |
| P1–P5 批次规格 | 20 | P1_1/P1_2、P2/P2_6、P3_0D/0E、P3_1/3_2、P3_3A/3B/3B2A/3B2B1/3B2B2/3B2B3/3B2C、P5_0/P5_1/P5_2(+DESIGN)/P5_3 |
| 当前计划/设计输入 | 33 | P6–P13 清单、Web 壳/侧栏/账号/小程序设计、库存/总览/入库出库/报表设计稿、P5 交接与审查、双端评审稿 |

> ACTIVE 不等于「已实现」；P5-3、P6–P13、B9 等仍是计划/待实现。实现状态看 `PRODUCT_MASTER` §5/§7 与 `IMPLEMENTATION_PLAN`。

### 2.2 ARCHIVE 细分（124）

| 子类 | 数量 | 说明 |
|---|---:|---|
| 历史验收 `*_ACCEPTANCE` | 103 | 验收证据；只增不改；不删除 |
| 历史验证 `*_VALIDATION` | 1 | `B4A_VALIDATION.md` |
| 历史回归 `*_REGRESSION` | 1 | `./archive/acceptance/P1_5_REGRESSION.md` |
| 已完成批次设计/旧计划/旧审计/旧设计 | 19 | 如 `P5_0_DESIGN`、`P5_1_DESIGN`、`ACCEPTANCE`、`B1C1_IMPLEMENTATION_PLAN`、`E2E_STABILITY_AUDIT`、`FULLSTACK_AUDIT`、`DOC_REVIEW`、`PARITY_MATRIX`、`THEME_TRIAL`、`DESIGN_DECISIONS`、`UPGRADE_PROPOSALS`、`MIGRATION_011_APPLICATION_PLAN`、`FOUNDATION_MIGRATION` 等 |

### 2.3 SUPERSEDED（2）

| 文档 | 替代/处理 |
|---|---|
| `UI_SPEC.md` | 标题即「已废弃」；现行依据 `UX_STANDARDS.md`、`WEB_UX_SPEC.md` 与各页面 `*_SPEC.md`。保留历史，不再按本文实现 |
| `./archive/superseded/UI_DESIGN_PLAN.md` | 2026-11-18 原始设计草稿；现行依据 `UX_STANDARDS`/`WEB_UX_SPEC`/`PAGE_REDESIGN_SPEC`。保留历史 |

### 2.4 T17 分类修正（2026-12-06）

`TEST_PREFLIGHT_ACCEPTANCE.md` 经 T17 复核：它仍是 L0/L1/L2/L3 测试治理的**现行验收/执行依据**（`AGENTS.md`「验证与证据」、`TEAM_TEST_GOVERNANCE.md` 关联引用，T10 刚按 TB-5 更新其中 L3 重跑表述），**改归 ACTIVE，不归档**。因此当前分类为 **ACTIVE 90 / ARCHIVE 123 / SUPERSEDED 2 = 候选 125**；§1/§2.1/§2.2 的 89/124/126 为 T11 基线快照，不再作为当前计数。

## 3. ORPHAN（无 ACTIVE inbound 候选，9）

判定：ACTIVE 文档中**无 markdown 入链、也无文件名文本提及**。其中 5 个连全库文本提及也为 0，可无链接影响地先归档；4 个仅被其他 ARCHIVE 文档引用，移动前需改那 4 条归档内链接。

| 候选 | ACTIVE 入链 | 全库文本提及 | 建议 |
|---|---:|---:|---|
| `B6D_2_ACCEPTANCE.md` | 0 | 0 | 可无链接影响先归档 |
| `B6I_4_ACCEPTANCE.md` | 0 | 0 | 可无链接影响先归档 |
| `INBOUND_VEHICLE_FOUR_CARDS_ACCEPTANCE.md` | 0 | 0 | 可无链接影响先归档 |
| `LIST_UX_A_ACCEPTANCE.md` | 0 | 0 | 可无链接影响先归档 |
| `WEB_ACCEPTANCE_CHECKLIST.md` | 0 | 0 | 可无链接影响先归档 |
| `B6I_2_ACCEPTANCE.md` | 0 | 1（`B6I_2B_ACCEPTANCE.md`） | 先改归档内链接再移动 |
| `HOVER_TOOLTIP_INVENTORY.md` | 0 | 1（`HOVER_TOOLTIP_ACCEPTANCE.md`） | 先改归档内链接再移动 |
| `INBOUND_DETAIL_DESIGN_REVIEW.md` | 0 | 1（`INBOUND_READING_ORDER_ACCEPTANCE.md`） | 先改归档内链接再移动 |
| `WEB_UX_B_COPY_CHANGES.md` | 0 | 2（`ACCEPTANCE.md`、`./archive/acceptance/WEB_UX_B_ACCEPTANCE.md`） | 先改归档内链接再移动 |

> 另有 8 个候选无 ACTIVE markdown 入链但有 ACTIVE 文本提及：`B4A_VALIDATION`、`B5A_ACCEPTANCE`、`B7A_3_ACCEPTANCE`、`DESIGN_DECISIONS`、`FOUNDATION_MIGRATION`、`PARITY_MATRIX`、`UI_SPEC`、`UPGRADE_PROPOSALS`；移动前需改文字引用（其中 `UI_SPEC` 同时为 SUPERSEDED）。

## 4. 入链影响（ACTIVE 文档的 markdown 入链）

- 126 个 ARCHIVE/SUPERSEDED 候选中，**109 个**至少有一条 ACTIVE markdown 入链，**17 个**为 0 入链（9 ORPHAN + 8 仅文本提及）。
- 高风险入链（移动前必须更新链接）：

| 候选 | ACTIVE 入链数 | 入链来源示例 |
|---|---:|---|
| `ACCEPTANCE.md` | 20 | `AUDIT_FINDINGS`、`DECISION_LOG`、`IMPLEMENTATION_PLAN`、多个 P3 规格、`PRODUCT_MASTER` 等 |
| `P5_1_DESIGN.md` | 6 | `DECISION_LOG`、`DOMAIN_RULES`、`IMPLEMENTATION_PLAN`、`P5_1_SPEC`、`P5_2_DESIGN`、`P5_HANDOVER_REGISTER` |
| `WEB_LOADING_STATE_ACCEPTANCE.md` | 6 | `AUDIT_FINDINGS`、`DECISION_LOG`、`IMPLEMENTATION_PLAN`、`PRODUCT_MASTER`、`VISUAL_SPEC`、`WEB_UX_SPEC` |
| `P3_0_ACCEPTANCE.md` | 5 | `AUDIT_FINDINGS`、`DECISION_LOG`、`IMPLEMENTATION_PLAN`、`PRODUCT_MASTER`、`REPORT_SPEC` 等 |
| `TEST_PREFLIGHT_ACCEPTANCE.md` | 5 | `AUDIT_FINDINGS`、`DECISION_LOG`、`IMPLEMENTATION_PLAN`、`PRODUCT_MASTER`、`TEAM_TEST_GOVERNANCE` |
| `AF_064_069_ACCEPTANCE.md` | 4 | `AUDIT_FINDINGS`、`DECISION_LOG`、`IMPLEMENTATION_PLAN`、`WEB_UX_SPEC` |
| `./archive/design/B7C_3D_HEATMAP_EVIDENCE.md` | 4 | `AUDIT_FINDINGS`、`DECISION_LOG`、`IMPLEMENTATION_PLAN`、`VISUAL_SPEC` |
| `./archive/plans/E2E_STABILITY_AUDIT.md` | 4 | `AUDIT_FINDINGS`、`DECISION_LOG`、`E2E_FLAKE_LEDGER`、`IMPLEMENTATION_PLAN` 等 |
| `./archive/design/MEASUREMENT_F10_F12.md` | 4 | `AUDIT_FINDINGS`、`DECISION_LOG`、`IMPLEMENTATION_PLAN`、`OUTBOUND_FACT_SPEC` |
| `P2_6_ACCEPTANCE.md` | 4 | `IMPLEMENTATION_PLAN`、`MULTI_OWNER_CAPABILITY_AUDIT`、`P2_6_SPEC` 等 |
| `P3_0C_ACCEPTANCE.md` | 4 | `AUDIT_FINDINGS`、`DECISION_LOG`、`IMPLEMENTATION_PLAN`、`REPORT_SPEC` |
| `P3_3B2B1_ACCEPTANCE.md` | 4 | `DECISION_LOG`、`IMPLEMENTATION_PLAN`、`P3_3B2B1_SPEC`、`PRODUCT_MASTER` |
| `P4_1_ACCEPTANCE.md` | 4 | `AUDIT_FINDINGS`、`DECISION_LOG`、`IMPLEMENTATION_PLAN`、`PRODUCT_MASTER` 等 |

**影响**：归档目录若为 `docs/archive/...`，上述入链必须改成相对路径（如 `archive/acceptance/xxx.md`），否则断链。历史验收文档中的互相引用也要同步（数量以本次脚本结果为准；移动批次执行前重跑一次）。

## 5. 建议归档清单（分阶段，本任务不移动）

**总候选 126 = ARCHIVE 124 + SUPERSEDED 2。** 建议按下述顺序执行，每阶段完成后更新 `archive/INDEX.md` 并重跑入链检查。

| 阶段 | 数量 | 内容 | 前置 |
|---|---:|---|---|
| Phase 0（本任务） | 0 移动 | 建 `archive/INDEX.md` 与审计；README 改为活动索引 | 用户审阅本审计 |
| Phase 1 | 5 | 5 个全库零引用 ORPHAN：`B6D_2_ACCEPTANCE`、`B6I_4_ACCEPTANCE`、`INBOUND_VEHICLE_FOUR_CARDS_ACCEPTANCE`、`LIST_UX_A_ACCEPTANCE`、`WEB_ACCEPTANCE_CHECKLIST` → `docs/archive/acceptance/` | 用户批准；无链接需改 |
| Phase 2 | 4 | 4 个仅归档内引用的 ORPHAN：`B6I_2_ACCEPTANCE`、`HOVER_TOOLTIP_INVENTORY`、`INBOUND_DETAIL_DESIGN_REVIEW`、`WEB_UX_B_COPY_CHANGES` | 先改 4 条归档内链接 |
| Phase 3 | 8 | 8 个无 ACTIVE markdown 入链但有文本提及（含 `UI_SPEC`）→ 改文字引用/替代说明后移动 | 先改文字引用 |
| Phase 4 | 109 | 109 个有 ACTIVE markdown 入链的 ARCHIVE/SUPERSEDED（含 `UI_DESIGN_PLAN`）→ 按验收/旧计划分子目录，逐批改链接后移动 | 每批先改链接、再移动、再查断链 |
| 合计 | **126** | 124 ARCHIVE + 2 SUPERSEDED | 全部需用户批准，且不得删除历史证据 |

> 首批建议只做 **Phase 1（5 个）**；`Phase 2/3/4` 的链接改写成本高，等用户确认归档目录结构与命名后再做。**本任务不移动任何文件。**

> **Phase 4 完成（2026-12-06 T18）**：Phase 1–4 全部归档完成，`archive/INDEX.md` §5 共 125 个已归档，候选 0；`TEST_PREFLIGHT_ACCEPTANCE` 复核后保留 ACTIVE（当前分类 ACTIVE 90 / ARCHIVE 123 / SUPERSEDED 2 = 125，见 §2.4）。本审计 §5 保留 T11 基线（109 待处理），执行结果以 INDEX §3/§5/§7 为准；审计基线数字不随执行回改。**docs 治理 Phase 1–4 完成；是否合并 `codex/docs-governance` 仍由用户批准。**

## 6. 建议删除清单

**建议删除：0 项。** 理由：

1. 213 个顶层 `.md` 按 SHA-256 检查**无完全相同重复**（`duplicate_hash_groups=0`）；未发现可安全删除的整份重复。
2. `SUPERSEDED` 的 `UI_SPEC`/`UI_DESIGN_PLAN` 仍是历史证据，按项目规则保留并标注替代，不删除。
3. `docs/api/ENDPOINTS.md`、`docs/api/openapi.json` 是生成物/契约参考，仍被引用；如要改为不跟踪，需单独立项并用户批准，不在本批。
4. `docs/references/` 只读参考；不删除、不移动、不复制。
5. 后续若发现真正重复/无历史价值项，必须在本审计追加一行并标注「需用户批准」，不得静默删除。

## 7. 主工作区未跟踪预览（WIP，只读列出，不移动）

主工作区 `D:\maozhi-acrylic-wms` 的 `git status` 中有 **20** 个未跟踪 HTML/JS/CSS 预览资源（均在 `docs/` 顶层，不在本工作区提交）：

`WECHAT_DOC_FILES.js`、`WECHAT_DOC_LINES.js`、`WECHAT_DOC_PAGES.js`、`WECHAT_DOC_QUERY.js`、`WECHAT_LOOKUP_DATA.js`、`WECHAT_LOOKUP_LAYOUT.css`、`WECHAT_LOOKUP_PREVIEW.css`、`WECHAT_LOOKUP_PREVIEW.js`、`WECHAT_MOBILE_UI.css`、`WECHAT_PLAN_CHANGE_PREVIEW.html`、`WECHAT_PROFILE.js`、`WECHAT_PROFILE_STOCK.js`、`WECHAT_STOCK_LABEL.js`、`WECHAT_STOCK_LOOKUP.js`、`WECHAT_TRANSFER_DRAFT.js`、`WECHAT_TRANSFER_RECOVERY_PREVIEW.html`、`WECHAT_TRIP_CHANGES_PREVIEW.html`、`WECHAT_TRIP_REVIEW_PREVIEW.html`、`WECHAT_WEIGHT_LOOKUP_PREVIEW.html`、`WECHAT_WEIGHT_PICKER.js`。

建议（**本任务不执行**）：
- 若这些预览有长期价值：经用户批准后迁 `docs/design/wip/`（纳入 Git）或 `docs/design/wechat/`，并在 `README`/`archive/INDEX` 登记；
- 若只是临时预览：迁 `.local/design/`（不进 Git）并在主工作区清理；
- 不得把未跟踪文件直接混入 docs 权威索引；不得在本工作区复制/移动它们。

## 8. 链接影响与执行顺序

1. **本任务**：建 `DOC_GOVERNANCE_AUDIT.md`、`archive/INDEX.md`；重写 `README.md` 为 ACTIVE 索引；不移动/删除。
2. **用户审阅**：确认归档目录结构（建议 `docs/archive/acceptance/`、`docs/archive/design/`、`docs/archive/superseded/`）与 Phase 1 名单。
3. **Phase 1**：移动 5 个零引用 ORPHAN；更新 `archive/INDEX`；无链接改动。
4. **Phase 2/3**：先改 4 条归档内链接与 8 处文字引用，再移动；每步重跑入链检查。
5. **Phase 4**：按「验收 / 旧计划 / 旧设计 / 已取代」分组，先改 109 条 active 链接，再移动；每批提交一次，逐步验证。
6. **WIP**：单独决定迁 `docs/design/` 或 `.local/design/`，不并入 Phase 1–4。
7. **删除**：本批 0；任何删除另起审计行并需用户批准。

## 9. 验证（本任务）

- `docs/` 文件数：353；顶层 217（215 文件 + 2 目录）；顶层 md 213。
- `archive/INDEX.md` 仅骨架，`docs/archive/` 下无被移动文件；`git status` 只应出现本任务 3 个文档（README、审计、archive INDEX）。
- README 相对链接检查：全部指向存在的文件（`archive/INDEX.md`、`DOC_GOVERNANCE_AUDIT.md` 本任务创建）。
- README 不再写死旧路由/侧栏计数；旧 B1–B8 状态表已移除，状态改由 `PRODUCT_MASTER`/`IMPLEMENTATION_PLAN` 提供。
- `git diff --check` exit 0；无产品代码/测试/迁移改动；不合并/不 push。

## 10. 修订记录

- 2026-12-06：首次盘点与分类；新增审计与 archive 骨架；README 重写为活动索引；未移动/删除任何文档；未改产品代码/测试/迁移。
