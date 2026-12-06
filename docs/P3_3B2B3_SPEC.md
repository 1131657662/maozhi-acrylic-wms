# P3-3b2b-3 聚合库存切桶（影子/提升/接管）：本批理解 + 短规格（无迁移）

> 批次：P3-3b2b-3（P3-3b 切换工具段），分支 `codex/p3-3b2b3-bucket-switch`，起点 `master@4719a19e`（P3-3b2b-2 合并后收尾）。**本批无迁移**，下一个迁移号仍为 **048（P2-6）**。
> 本批**只做** `P3_3B_SPEC` §5.4 的切换运行：按 live 聚合 cell（`source_del_flag=0`）建 run 与影子桶（`is_shadow=1`）、expected 包/吨与水位、对账、提升（`stock.bucket_switch` 成对流水 + 聚合 cell 置 0）、abort、`superseded` 接管链、审计，以及写入端「影子期」守卫与 Web 运维入口。候选来源为 §5.2 可重建（纯聚合 cell 证据推导）与 §5.3 实盘（逐桶件数录入）；默认策略仍是 §5.1 保留聚合，不自动切换。
> **不做**：§5.1 保留策略的代码（默认即不操作）；按比例/平均值拆分；层间互转（桶→聚合）；入库件重单撤销/更正（仍 409 `BUCKET_LAYER_UNSUPPORTED`）；盘点、报表、工作台、库存列表的**口径与展示**改动（只加守卫）；P3-1/P3-2/P5-1；PDA/小程序；P2-6 导入；历史单据迁移；新增 `inventory_layer='switch'` 或第三层。
> 口径以本文件为准；`P3_3B_SPEC` §3/§4/§5.4/§5.5 的桶键、层契约、live cell、水位、成对流水与接管语义**不回改**。验收记录在 `archive/acceptance/P3_3B2B3_ACCEPTANCE.md`（收口批产出）。

## 1. 本批理解

| 项 | 内容 |
|---|---|
| 范围 | ① **可切 cell 与预检**：只列 `stock.source_del_flag=0` 且商品有库存资格的 live 聚合 cell；del=1 历史快照永不参与；预检返回 expected 包/吨、aggregate 水位、候选桶键与对账差额、阻断原因、是否已有运行/盘点窗口。② **候选来源**：**可重建**按 §5.2 从 `piece_weight` 入库证据推导桶键（仅纯聚合 cell，全部聚合流水可追溯到件重入库，Σ件数/Σ折吨与 `stock` 精确相等）；**实盘**由操作员逐桶键录入件数（Σ必须与 expected 完全相等；有差异先走既有聚合层盘点入账，切换事务内不写差异）。③ **影子 run**：写 `stock_bucket_switch_runs`（`status='shadow'`）+ 影子桶（`is_shadow=1`、`switch_run_id`），**不写流水、不改聚合**；同业务键复用 0 件影子行，不插入重复。④ **提升**：单事务、全局写锁 + run 行锁 + cell 行锁 + 水位 backstop，写同一 `stock.bucket_switch` 操作的成对流水（aggregate `-expected` + bucket `+pieces×grams`，净额 0），只把 del=0 聚合 cell 置 0，影子转实桶/并入实桶并把影子行保留为 0 件；run → `promoted` + `promoted_operation_id`。⑤ **abort/接管**：abort 只改状态并留痕；重跑走接管事务（旧 run → `superseded` + 链接，新 run `reopened_from_run_id`，影子行原地改归属/件数或置 0 保留，新键插入，零删除）。⑥ **守卫**：影子期对同一 cell 的聚合层变动在写入端 409 `BUCKET_SWITCH_IN_PROGRESS`；桶层写入不拦。⑦ **审计**：创建/提升/中止/接管四类 `operation_log`（before/after、操作人、原因），列表不展示 UUID。⑧ **Web 运维入口**：系统维护页新增「库存切换」页签（不新增路由/侧栏）。 |
| 涉及文件 | 本规格；`P3_3B_SPEC` §5.4/§9/§10、`IMPLEMENTATION_PLAN`、`DECISION_LOG`、`docs/README.md`。实现清单见 §11。 |
| 必须守住的不变量 | ① **总量守恒**：提升前后 `聚合 + Σ实桶` 不变；成对流水净额 0；桶吨 `Σpieces×grams` 精确等于 `expected_tonnes`（100g 整数克）。② **一层只算一次**：桶行聚合 delta 与聚合前后值恒 0；聚合行桶键与 `pieces_*` 恒 NULL；不存在 `inventory_layer='switch'`。③ **影子不计**：`is_shadow=1` 不进入任何库存口径、报表、可用量、导出，且不写流水；影子行只服务切换与对账。④ **只 live**：创建/expected/水位/提升/置 0 只用 `source_del_flag=0`；del=1 行与其流水原样保留，不参与、不被置 0。⑤ **零删除**：run 与影子行任何状态都不删除、不物理清理；只改状态/件数/归属并写审计。⑥ **不改日常写入口径**：入库/出库/撤销/更正/调整/盘点的数量计算、错误码与单据语义不变；仅新增「影子期聚合层变动 → 409」守卫（无影子运行时行为不变）。⑦ **审计不可省**：四类动作必须有 before/after 与原因；失败提升必须留 abort 痕迹。⑧ 端侧不参与；Web 是唯一确认点。 |
| 明确不做 | §5.1 保留策略的代码与后台自动任务；按比例/平均值/平均件重拆分；桶→聚合回切；入库件重单撤销/更正；切换实盘的自动差异入账（差异先走既有聚合层盘点）；盘点/报表/工作台/库存列表口径与展示改动；`StockBalance` 写服务、分层周转/分层列；`stock`→`stock_aggregate`；PDA/小程序；P2-6；历史单据迁移；桶键/`is_shadow` 语义变更；新增迁移。 |
| 验证 | L0 `check:preflight`；定向 API 单测（live/del=1、expected/水位、并发守卫、提升守恒与成对流水、abort/接管、零删除、幂等、审计、旧库 045 缺失 fail closed）；受影响 E2E（维护页切换页签：列表/预检/建影子/提升/abort/接管/权限/空错态，1440/1280）；L2 `npm run build` + 受影响 E2E；L3 由收口批执行。切换测试默认在独立临时库执行，不写预览/样本库。 |

## 2. 范围与边界

### 2.1 本批做

- 切换运行业务：`stock_bucket_switch_runs` 的创建、预检/对账、提升、abort、接管（`superseded` 链），以及影子桶的创建/复用/转正/并入/置 0 保留。
- 候选来源：可重建（§5.2 证据推导）与实盘（§5.3 逐桶件数录入）；两者都先出只读预检，再由操作员显式确认。
- 写入端守卫：影子期聚合层变动 409；聚合层盘点建单在影子期 409（避免锁仓卡死提升），桶层盘点允许。
- 审计、契约（`packages/contracts`）、OpenAPI、Web 维护页「库存切换」页签、API/E2E 测试。
- 文档：本规格、`P3_3B_SPEC` 状态、`IMPLEMENTATION_PLAN`、`DECISION_LOG`、`docs/README`。

### 2.2 本批不做（含明确延期）

| 项 | 处理 | 去向 |
|---|---|---|
| §5.1 保留聚合 | 默认策略，不写代码、不建 run；页面以说明文字呈现 | 本批即默认 |
| 实盘差异自动入账 | 切换事务内只接受零差额；差异先由操作员用既有**聚合层盘点**回写，切换 run 原因中注明盘点单号（仅审计文本） | 本批按此口径；自动差异入账另排批次 |
| 入库件重单撤销/更正 | 保持 409 `BUCKET_LAYER_UNSUPPORTED` | P3-3b2c |
| 盘点/报表/工作台/库存列表口径与展示 | 不改；只加守卫与「切换中」提示 | 已完成批次（b2b-1/b2b-2） |
| `StockBalance` 写服务、分层周转/分层列 | 不做 | P3-2/P5-1 |
| 备份/恢复联动 | 不新增硬守卫；恢复由维护锁串行，页面提示存在切换运行 | 登记边界 |
| 端侧页面/接口 | 不改 | P4-2/后续 |
| 迁移 | **不新增、不修改**；048 仍 P2-6 | — |

## 3. 迁移判断（无迁移）

`P3_3B_SPEC` §5.4 所需结构已由 044/045 提供，本批**不需要迁移**。逐项核对：

| §5.4 需求 | 现有结构 | 结论 |
|---|---|---|
| run 字段（cell、`source_del_flag=0`、expected 包/吨、水位、状态、创建/提升、重开/接管链） | 045 `stock_bucket_switch_runs`：`id`、`warehouse_code`/`owner_code`/`product_id`/`source_del_flag`（CHECK=0）、`expected_packages`/`expected_tonnes`、`journal_watermark`、`status`（CHECK：`shadow`/`promoted`/`aborted`/`superseded`）、`created_by`/`created_at`、`promoted_operation_id`/`promoted_at`、`reopened_from_run_id`/`superseded_by_run_id`/`superseded_at`/`superseded_by` | 够用 |
| 影子桶归属 | 044 `stock_buckets.is_shadow` + 045 `switch_run_id` + CHECK（影子必有 run、实桶无 run）+ 主键 `(业务键, is_shadow)` | 够用 |
| 影子行状态/时间 | `pieces`、`created_at`、`updated_at` | 够用 |
| 成对流水 | 045 `stock_journal.inventory_layer`/`pieces_*`/桶键列 + `inventory_operations.operation_type` 已含 `stock.bucket_switch` | 够用 |
| abort 原因/操作人/接管审计 | `operation_log`（`action`/`target_id=run.id`/`before_json`/`after_json`/`actor`/`created_at`，`operation_target(target_id,id)` 索引） | 无需新增列 |
| 命令幂等 | `idempotent_commands`（`replayCommand`/`saveCommand`） | 够用 |
| 候选持久化 | 影子行即候选与对账依据；实盘候选不落独立表，run detail 由影子行+审计还原 | 够用 |
| 查询索引 | `run_cell`/`run_status`、`bucket_switch_run`、`stock_buckets` 主键前缀；水位按 `journal_balance_layer` | 够用 |

- **结论**：本批无迁移，`048` 仍归 P2-6。实现中若发现必须新增列/索引才能满足 §5.4 或性能门槛，**停下报告**（不得自行扩迁移、不得改 044/045/046/047）。
- 旧库（未应用 045）没有 `stock_bucket_switch_runs`：切换接口 409 `BUCKET_SWITCH_UNSUPPORTED`；写入端守卫为 no-op；日常写入与读路径不受影响，不 500。

## 4. 切换模型

### 4.1 live cell（不回改）

- 目标 cell = `stock(warehouse_code, owner_code, product_code, source_del_flag=0)` 一行；必须存在且商品 `inventory_eligible=1`、仓库/货主启用。只有 del=1（或 del=0 余额为 0）时拒绝。
- `source_del_flag=1` 的历史来源快照**永不**建 run、不计入 expected/水位、不被置 0；同一商品 del=0/del=1 共存时只处理 del=0。
- run 与影子的商品身份用 `product_id`（`master_products.id`），候选桶键 = 仓 + 货主 + `product_id` + `batch_id`（可空）+ `grade`（可空，无批号=无等级）+ `piece_weight_grams`（整数克、100g 整数倍）；批次可停用但必须仍存在（不新建/不改批次）。

### 4.2 候选来源 A：可重建（§5.2，仅纯聚合 cell）

对同一仓+货主+商品的 live cell，同时满足以下全部条件才可生成候选：

1. 该 cell **不存在任何实桶/影子桶**，且该仓+货主+商品**不存在任何 bucket 层流水**（否则无法区分聚合余额来源，拒绝并建议实盘）。
2. 该 cell 的 aggregate 层流水（`source_del_flag=0`）**每一条**都来自 `inbound.confirm`，且对应入库单该商品行全部为 `measure_mode='piece_weight'`、流水 delta 与该行包/吨一致；不存在 `package_tonne` 入库、聚合出库、数量更正、盘点回写、手工调整、切换。
3. §5.2 的「可精确抵消的撤销」：当前系统对件重入库撤销/更正返回 409，不产生该类数据；若遇到 `inbound.reverse` 等其它操作类型，一律按不可重建拒绝并给出原因，不为凑条件放宽。
4. 候选 = 这些件重入库行 `piece_weights_json` 按 `(batch_id, grade, 克重)` 归组后的件数；必须满足 `Σ件数 = stock.packages` 且 `Σ(件数×克重) = stock.weight_tonnes×1e6`（精确到 100g）；不等则 422 `BUCKET_SWITCH_NOT_ELIGIBLE` 并返回差额，**不提升**。

- 可重建候选由服务端推导（不信任客户端件数）；预检与创建使用同一函数，创建时重新推导并校验。
- 不满足可重建时，预检返回逐条原因（如「存在按包/吨入库」「存在聚合出库」「已有桶层」），建议改走实盘。

### 4.3 候选来源 B：实盘（§5.3）

- 操作员按完整桶键录入实盘件数（`batchId?`/`grade?`/`pieceWeightGrams`/`pieces`）；服务端校验桶键合法（等级依附批次、100g、批次属商品与货主、件数 > 0、键不重复、候选数 ≤ 500）。
- `Σ件数` 与 `Σ折吨` 必须与 expected **精确相等**，否则 422 `BUCKET_SWITCH_MISMATCH` 并返回差额；**切换事务内不写差异、不改聚合数量、不伪造单据**。
- 有实盘差异时，先用既有**聚合层盘点**（P3-3b2b-1 的 aggregate 单）把 cell 调到「实盘件数折合的包/吨」，再建切换 run；run 原因必须写关联盘点单号（仅审计文本，不建外键）。差异由盘点流水记录，不伪装成入库/出库。
- 混合 cell（已有实桶）也可实盘：候选只填**聚合成份**要转成桶的件数，已有实桶不参与对账；提升时同键并入实桶，总量守恒。页面必须明示这一点。
- 实盘候选允许与**已有实桶同键**（提升时并入）；不得与其它 run 的影子行同键（除接管复用），否则走接管，不新建重复影子行。

### 4.4 影子 run 生命周期

```
shadow ──promote──> promoted（终态，不可再提升/中止/接管）
   │
   ├──abort──> aborted ──retry（接管）──> 旧 run=superseded，新 run=shadow
   │
   └──retry（显式放弃，abandonShadow=true）──> 旧 run=superseded，新 run=shadow
```

- 同一 live cell 同时最多 1 条 `status='shadow'` 的 run（创建事务内按 cell 行锁校验），冲突 409 `BUCKET_SWITCH_IN_PROGRESS`。
- run 与影子行**零删除**；`promoted`/`aborted`/`superseded` 都是审计证据，只改状态与链接。
- 创建时若同键已有 `is_shadow=1` 行：
  - 属于**非 shadow run**（`promoted`/`aborted`/`superseded`）且 `pieces=0`：允许复用（`UPDATE switch_run_id`/`pieces`，写审计）；仍有件数的 aborted/superseded run 必须走接管；
  - 属于 `shadow` run：409 `BUCKET_SWITCH_IN_PROGRESS`（必须先显式放弃/接管）；
  - 属于 `aborted`/`superseded` run 且 `pieces>0`：409 `BUCKET_SWITCH_IN_PROGRESS`，提示先接管；`pieces=0` 按上一条原地复用（不得插入重复行）；
  - **一律原地复用，不插入重复行**（不撞 `(业务键,is_shadow)` 主键）。

### 4.5 水位与并发（必须可校验）

- 创建：锁 cell 行（`SELECT ... FROM stock ... AND source_del_flag=0 FOR UPDATE`），expected = 当前包/吨，`journal_watermark` = 该 cell `source_del_flag=0` 的 aggregate 层 `MAX(stock_journal.id)`（桶层与 del=1 不参与）。
- **主闸**：影子期内对该 cell 的 aggregate 层变动（包/吨入库、聚合出库、数量更正、盘点回写、手工调整、撤销）在写入端 409 `BUCKET_SWITCH_IN_PROGRESS`（§6）。
- **backstop**：提升事务内再校验 `stock` 当前包/吨 = expected、且该 cell `source_del_flag=0` 的 aggregate 层不存在 `id > journal_watermark` 的流水；任一不符 → 零库存写入、run 记 `aborted`、返回 409 `BUCKET_SWITCH_STALE` 并写审计。
- 影子期允许 **bucket 层**写入（新件重入库、桶出库、桶盘点、桶调整）；提升时按同键合并，不重复计入。

### 4.6 提升（promotion）

单事务，顺序固定：

1. `lockInventoryWriter`（全局写锁，复用 `inventory/operation.ts`）→ 锁 run 行（`FOR UPDATE`，状态是提升唯一闸门）→ 锁 cell 行（`FOR UPDATE`）→ 按桶键排序锁影子行。
2. 校验 run 为 `shadow`、cell 为 live、水位/expected/影子合计全部通过；若 run 本身不是 `shadow`，直接 409（中止/接管分别处理，不改状态）；若因水位前进/expected 变化/影子合计不符而失败，回滚后单独把该 `shadow` run 置 `aborted` 并写审计（原因），返回 409 `BUCKET_SWITCH_STALE`。
3. 写 `inventory_operations`（`operation_type='stock.bucket_switch'`，`target_id=run.id`，原因必填）与**成对流水**（同一 `operation_id`）：
   - aggregate 行：`inventory_layer='aggregate'`，`packages_delta=-expected_packages`、`tonnes_delta=-expected_tonnes`，before/after 为该 cell，`product_id/batch_id/grade/pieces_*` 全 NULL；
   - bucket 行：每个影子桶键一条，`inventory_layer='bucket'`，完整桶键、`pieces_delta=+pieces`、`piece_weight_grams`、`packages_delta/tonnes_delta=0`、聚合前后值 0；`pieces_before` = 该桶键**当前实桶件数**（无实桶=0），`pieces_after=before+pieces`；
   - 净额 0：`Σpieces×grams` 精确等于 `expected_tonnes`。
4. 只把 del=0 的 `stock` 行包/吨置 0；del=1 行原样保留。
5. 影子行转实桶：同键无实桶 → `is_shadow=0`、`switch_run_id=NULL` 转正；同键已有实桶 → 实桶 `pieces += 影子 pieces`，影子行 `pieces=0` 保留（`is_shadow=1`、`switch_run_id=run`，审计可追溯）。
6. run → `promoted` + `promoted_operation_id`/`promoted_at`；写审计；返回结果。
7. 归属日 = 操作上海自然日（`effective_date_source='operation'`），必须不早于该 cell 现有 aggregate 流水归属日；受会计期间守卫（关账月 409 `PERIOD_CLOSED`）；受盘点锁仓守卫（409 `WAREHOUSE_STOCKTAKE_PAUSED`）。

### 4.7 abort / 重开 / 接管

- **abort**：仅 `shadow` 可中止；原因必填；`status='aborted'`；影子行原样保留（`is_shadow=1`、`switch_run_id=旧 run`、件数不清零）；不写 `stock`/`stock_journal`；写审计。非 shadow → 409 `BUCKET_SWITCH_NOT_ABORTABLE`。
- **接管（retry/reopen）**：旧 run 必须是 `aborted`，或 `shadow` 且显式 `abandonShadow=true`（显式放弃）；`promoted`/`superseded` → 409 `BUCKET_SWITCH_NOT_RETRYABLE`；del=1 cell 仍 422 `BUCKET_SWITCH_NOT_LIVE`。
- 接管单事务：
  1. 锁旧 run 与 cell，按当前 live cell 重算 expected 与 `journal_watermark`，创建新 run（`status='shadow'`、`reopened_from_run_id=旧 run`）。
  2. 旧 run → `superseded` + `superseded_by_run_id=新 run` + `superseded_at`/`superseded_by`，写审计（旧状态、影子行 before/after）。
  3. 新候选仍需的同键影子行：**原地** `UPDATE switch_run_id=新 run, pieces=重算值`；不再候选的旧键：`pieces=0` 并保留旧 run 归属（审计痕迹）；新候选新增键：直接插入影子行；若该键恰有旧 `pieces=0` 影子行则复用/更新。
  4. 任一失败整笔回滚，旧 run/影子行保持原状。
- 旧 `aborted`/`superseded` run 永远不可再提升；旧 run 的 0 件影子行不阻止新 run 复用。

### 4.8 禁止（不回改 §5.5，本批补充执行口径）

- 禁止默认自动切换、按比例/平均值拆分、把聚合出库改写成桶出库、层间互转。
- 禁止在影子/提升之外修改 `is_shadow`；禁止无痕删除影子行/run；禁止用「清空影子」掩盖对账差异。
- 禁止影子行写流水；禁止新增切换层。
- 禁止把 del=1 计入 expected/水位/置 0。
- 禁止在提升事务内写差异或调整数量；差异只能来自既有盘点/调整并单独入账。

## 5. API 契约（t2）

全部为 web 通道 + 管理员（`requireRole('admin')`，与维护页一致；仓管员 403），写接口要求 `Idempotency-Key`。契约放 `packages/contracts/src/stock-bucket-switch.ts` 并从 index 导出；OpenAPI 由 `features/stock/bucket-switch/openapi.ts` 注册，`npm run openapi` 更新 `docs/api/`。

| 方法/路径 | 说明 |
|---|---|
| `GET /stock/bucket-switch/cells` | 可切 live 聚合 cell 列表：`warehouseCode?`/`ownerCode?`/`productKeyword?`/`limit`（默认 20、最大 100）/`cursor`；返回 `productName/productModel/warehouseName/ownerName`、`packages`/`weightTonnes`、`canRebuild` 与原因、`runStatus?`、`stocktakePaused`。 |
| `POST /stock/bucket-switch/preview` | 只读预检：cell + `sourceType('rebuild'\|'count')` + 实盘候选；返回 expected、水位、推导候选、对账差额、阻断原因、同键影子行状态；不写库。 |
| `POST /stock/bucket-switch/runs` | 创建影子 run：cell + `sourceType` + 候选（可重建可省略，由服务端推导）+ `expectedPackages`/`expectedWeightGrams`（乐观校验，100g 整数克）+ 原因；成功返回 run + 影子行；不写流水、不改聚合。 |
| `GET /stock/bucket-switch/runs` | run 列表：状态/仓/货主/商品筛选、分页；状态中文标签由契约映射，不直出库值。 |
| `GET /stock/bucket-switch/runs/:id` | run 详情：run、影子行（商品名/批号/等级/克重/件数，不展示 UUID）、最近审计（动作中文、操作人、时间、原因）。 |
| `POST /stock/bucket-switch/runs/:id/reconcile` | 只读对账：返回 expected 与实际 cell、水位是否前进、影子合计、是否可提升与阻断原因（不写库）。 |
| `POST /stock/bucket-switch/runs/:id/promote` | 提升（§4.6）；幂等；返回 operationId、成对流水摘要、守恒校验结果。 |
| `POST /stock/bucket-switch/runs/:id/abort` | 中止（§4.7）；原因必填；幂等。 |
| `POST /stock/bucket-switch/runs/:id/retry` | 接管（§4.7）：原因 + 新候选/来源 + `abandonShadow?`；幂等；返回新 run 与旧 run 链接。 |

错误码（新增，均为业务中文，页面不显示英文/库值）：

| code | HTTP | 场景 |
|---|---|---|
| `BUCKET_SWITCH_NOT_LIVE` | 422 | 无 live 聚合行 / 仅 del=1 / del=0 余额为 0；不改任何数据 |
| `BUCKET_SWITCH_IN_PROGRESS` | 409 | 同 cell 已有 shadow run；或同键影子行属于非 promoted run 且未走接管 |
| `BUCKET_SWITCH_NOT_ELIGIBLE` | 422 | 可重建条件不满足（返回逐条原因与差额） |
| `BUCKET_SWITCH_MISMATCH` | 422 | 实盘/候选合计与 expected 不等、键重复/非法、候选超限 |
| `BUCKET_SWITCH_STALE` | 409 | 创建乐观校验失败（cell 已变）或提升时水位前进/expected 变化；提升失败时 run 已置 aborted，库存零写入 |
| `BUCKET_SWITCH_NOT_RETRYABLE` | 409 | 对 promoted/superseded run 发起接管 |
| `BUCKET_SWITCH_NOT_ABORTABLE` | 409 | 对非 shadow run 中止 |
| `BUCKET_SWITCH_NOT_PROMOTABLE` | 409 | 对非 shadow run 提升 |
| `BUCKET_SWITCH_RUN_NOT_FOUND` | 404 | 切换运行不存在 |
| `BUCKET_SWITCH_EFFECTIVE_DATE_INVALID` | 422 | 切换归属日早于该库存现有聚合流水 |
| `BUCKET_SWITCH_CURSOR_INVALID` | 422 | 可切 cell 列表游标无效 |
| `BUCKET_SWITCH_NOT_CONSERVED` | 409 | 提升时发现总量不守恒（事务回滚，不写库存） |
| `BUCKET_SWITCH_UNSUPPORTED` | 409 | 旧库未应用 045（fail closed，不 500） |

- 列表/详情只返回业务中文与业务编号（仓库名、货主名、商品名·型号、批号、等级、克重、件数）；UUID/内部 ID 只在登录态审计详情「原始数据」出现。
- 写接口必须带 `Idempotency-Key`，重复提交返回同一结果，不重复建 run/流水。

## 6. 写入端守卫（只加守卫，不改口径）

- 守卫函数（`features/stock/bucket-switch/guard.ts`）：按唯一 `(warehouse, owner, product)` 批量查询是否存在 `status='shadow'` 的 run；有则 409 `BUCKET_SWITCH_IN_PROGRESS`（中文提示先处理切换运行）；无 045 时 no-op。放在 `lockInventoryWriter` 之后、任何库存写入之前。
- 插入点：

| 写入路径 | 落点 | 行为 |
|---|---|---|
| 入库确认（仅聚合行 `package_tonne`） | `inventory/posting.ts` 的 `postInboundLines` | 有 shadow → 409；件重行不受影响 |
| 出库确认（聚合行） | `inventory/posting.ts` 的 `prepareInventory`（shipments 确认/调整/撤销/更正共用） | 有 shadow → 409 |
| 库存调整（聚合） | 同上 | 有 shadow → 409 |
| 撤销（入库/出库）与数量更正 | `postInboundLines`/`prepareInventory` | 有 shadow → 409 |
| 盘点回写（聚合层 + 发现行） | `inventory/stocktake-posting.ts`、`inventory/discovery-posting.ts` | 有 shadow → 409 |
| 件重桶层写入（件重入库/出库/桶盘点/桶调整） | 不加守卫 | 允许，不影响 aggregate 水位 |
| 日期更正（只改归属日，不改数量） | 不加守卫 | 允许，不改余额 |
| 切换提升自身 | 直接写，不经过守卫 | 由 run 状态与事务保证 |
| 聚合层盘点建单 | `stocktake/create.ts`：仓库有 shadow 且 `inventoryLayer='aggregate'` | 409 `BUCKET_SWITCH_IN_PROGRESS`（避免锁仓卡死提升）；桶层盘点允许 |

- 守卫不得改变无 shadow 时的任何行为、错误码或 SQL 结果；不得逐行查询（同一次写入按唯一 cell 批量查）。
- 影子期**不**自动中止 run；run 的处置只能由操作员提升/中止/接管完成。

## 7. 审计

- 在 `packages/contracts/src/audit-registry.ts` 新增（中文标签，kind=`stock`）：
  - `stock.bucket_switch.create`（创建切换运行）
  - `stock.bucket_switch.promote`（提升切换，dangerous）
  - `stock.bucket_switch.abort`（中止切换，dangerous）
  - `stock.bucket_switch.supersede`（接管切换，dangerous）
- 每条审计：`target_id=run.id`，before/after 至少含 `cell`（仓/货主/商品身份与名称）、expected 包/克重、`watermark`、`shadowKeys`（完整桶键 + 件数）、影子合计、状态、原因与旧/新 run 链接；操作人取登录态。
- **接管前冻结证据**：接管会原地改写旧影子行，`supersede` 的 before 必须先读取旧 run 的键/件数/expected/水位再变更；提升的 before 同样在影子转正/置 0 前冻结。审计载荷保留完整影子键，不因后续复用而丢失。
- 审计列表/详情按现有投影显示中文动作与业务值；不把 UUID 放进列表。

## 8. Web 运维入口（t3）

- **系统维护页新增「库存切换」页签**（`/maintenance`，页面已 admin-only；不新增路由/侧栏）。
- 页签内容：① 可切 cell 列表（仓/货主/商品、聚合包/吨、可重建/需实盘、运行状态、盘点暂停），操作「发起切换」；② 运行列表（状态：影子期/已提升/已中止/已接管；expected、操作人、时间、链接关系），操作「查看/对账/提升/中止/接管」；③ 发起抽屉：选 cell → 选来源（可重建/实盘）→ 预检（expected、候选、差额、阻断原因）→ 候选编辑（可重建可只读展示，实盘逐行录入桶键件数）→ 原因 → 确认。
- **提升二次确认**：显示「聚合层将置 0、桶层转实桶、总量不变、成对流水」与 expected 摘要，需勾选/确认并填原因；危险操作不与主操作并排。
- 状态与错误：空（无可切 cell）、加载、错误、进行中（同 cell 已有 shadow）、旧库不支持、盘点暂停、对账失败（差额/水位）、权限（非管理员显示 403 说明，沿用维护页既有）。
- 盘点状态列只显示状态值（`盘点暂停` / `未暂停`），不把「可切换」等动作词当状态；预检、详情、对账**不展示** `stock_journal.id` 内部水位值（水位只用于服务端校验与审计原始数据）。
- 文案：状态/来源/动作全部业务中文，不显示 `shadow/promoted/aggregate/bucket/UUID`；表内空值 `—`；不新增 UI 库/图表；token/间距沿用现有规范；1440/1280 无整页横向溢出。
- E2E：新增 `tests/e2e/bucket-switch.spec.ts`，登记 `tests/e2e/impact-map.json`；覆盖列表/预检/建影子/提升/中止/接管/权限/空错态与截图（`.local/evidence/`，不进 Git）。

## 9. 测试与验收（t2–t5）

- **live/del=1**：del=0 建 run 成功；仅 del=1 → 422；del=0/1 共存只处理 del=0，提升后 del=1 行与流水不变；水位只取 del=0 aggregate。
- **expected/水位**：创建后库存指纹不变、无流水；提升前用调整/出库/盘点/更正改动 cell → 守卫 409；绕过守卫直接插流水（后门测试）→ 提升 409 `BUCKET_SWITCH_STALE`、run=aborted、`stock`/`stock_journal` 零新增；bucket 层写入不阻断提升。
- **提升守恒**：成对流水同一 `operation_id`、aggregate `-N/-W`、bucket `+pieces×grams`、净额 0；`stock` 置 0；影子转正或并入实桶且影子行 0 件保留；前后 `聚合+Σ实桶` 值与吨数完全一致；桶流水 `before/after` 与实桶件数一致；关账月 409、盘点锁仓 409。
- **abort/接管**：abort 只改状态与审计、库存零变化；接管链 `superseded` 链接/时间/操作人正确；影子行原地改归属、不再候选置 0 保留、新键插入、无重复行、无删除；旧 run 不可提升；`promoted`/`superseded` 接管 409。
- **零删除/幂等**：无 DELETE 路由；重复提交同一 `Idempotency-Key` 不重复建 run/流水；并发两次创建只有一个成功（另一个 409）。
- **守卫回归**：无 shadow 时全部既有写入测试通过（数量/错误码不变）；有 shadow 时 §6 表中相关写入 409、件重桶写入成功；旧库 045 缺失时守卫 no-op、切换接口 409。
- **审计**：四类动作 before/after/原因/操作人齐全；列表不出现 UUID/库值。
- **Web**：见 §8；受影响 E2E 按 impact-map 执行；L2 构建；L3 由 t5 在最终 SHA 执行（完整 test + 主/目录 E2E 分别记录）。
- **只读核对**：预检/对账/列表前后 `stock`/`stock_buckets`/`stock_journal`/`stock_bucket_switch_runs`/`operation_log` 指纹不变。
- **边界声明**：代码完成 ≠ 构建通过 ≠ 浏览器验证；不得写成「件重库存全部可用」；不得写入预览/样本库做造数（需要时先报告）。

## 10. 风险与取舍

1. **可重建为何只允许纯聚合 cell**：混合 cell 无法从证据区分哪些聚合余额对应哪些件重入库，放宽会造出假桶；保守拒绝并提示实盘，符合 §6.1「不可唯一还原」。
2. **实盘差异为何不自动入账**：§5.4 要求成对流水净额 0；差异若塞进切换会破坏聚合锚点。差异先走既有聚合层盘点，保持「差异按盘点记录、不伪装单据」。
3. **为何复用 0 件影子行而不是删除**：主键含 `is_shadow`，删除会丢失审计证据；复用+改归属+写审计满足 §5.4 第 6 步与零删除。
4. **为何守卫放在写入口而不是只靠提升 backstop**：backstop 只能事后中止，期间会写出无法归因的聚合变动；主闸 409 让操作员先处理切换运行。
5. **性能**：守卫按唯一 cell 批量查询；run 列表/详情走既有索引；候选上限 500 控制事务体量；不新增迁移索引。
6. **锁顺序**：`lockInventoryWriter` → run → cell → 影子行（按键排序）；run 状态是提升唯一闸门，禁止反向获取，避免与接管/日常写入死锁。

## 11. 涉及文件（实现清单）

| 层 | 文件 |
|---|---|
| 契约 | `packages/contracts/src/stock-bucket-switch.ts`（cell/预检/run/状态/错误文案）、`packages/contracts/src/index.ts` 导出、`audit-registry.ts`（四类动作）、copy/映射文件 |
| API | 新增 `apps/api/src/features/stock/bucket-switch/{router,controller,cells,rebuild,shadow,promote,takeover,read,guard,copy,openapi}.ts`；`apps/api/src/routes.ts` 挂载；`features/inventory/operation.ts` 的 `OperationType` 增 `stock.bucket_switch` |
| 写入守卫 | `features/inventory/posting.ts`（`postInboundLines`/`prepareInventory`）、`features/inventory/stocktake-posting.ts`、`features/inventory/discovery-posting.ts`、`features/stocktake/create.ts` |
| 旧库探测 | `apps/api/src/db/schema-support.ts` 增 `bucketSwitchReady` |
| Web | `apps/web/src/features/maintenance/page.tsx` 增页签；新增 `apps/web/src/features/stock/bucket-switch/*`（页签、列表、抽屉、确认、copy、hooks/queries）；API client |
| 测试 | `apps/api/tests/bucket-switch*.test.ts`（live/水位/提升/abort/接管/守卫/幂等/审计/旧库）；`tests/e2e/bucket-switch.spec.ts` + `impact-map.json`；既有写入回归 |
| 文档 | 本规格；`P3_3B_SPEC` §5.4 状态与 §10 批次表；`IMPLEMENTATION_PLAN`；`DECISION_LOG`；`docs/README`；收口批补 `archive/acceptance/P3_3B2B3_ACCEPTANCE.md`、`PRODUCT_MASTER`、`.dsh` |

## 12. 交接

- **t2（API）**：实现 §4–§7、§9 与契约/OpenAPI/单测；先做只读 cells/preview/reconcile 与 guard，再做 create/abort/retry，最后 promote；不得改迁移、不得改日常写入数量口径；提升只写 §4.6。
- **t3（Web）**：维护页「库存切换」页签与 §8；不新增路由/侧栏/UI 库；补 1440/1280 截图与受影响 E2E。
- **t4（独立验证/评审）**：重点 live/del=1、水位并发、提升守恒、abort/接管链、零删除、审计、守卫回归、Web 权限；verdict/findings。
- **t5（收口）**：L3 最终 SHA（完整 test + 主/目录 E2E 分别记录）、`archive/acceptance/P3_3B2B3_ACCEPTANCE.md`、台账/计划/`PRODUCT_MASTER`/`.dsh`；**不合并 master，合并需用户明确批准**。
