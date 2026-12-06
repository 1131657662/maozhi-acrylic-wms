# P3-3b0 件重桶底座（A + 044）验收记录

> 批次：P3-3b0（P3-3b 前置段）。功能分支 `codex/p3-3b0-bucket-base`（起点 `master@c1ad379`），已按用户批准以 `--no-ff` **合并 master：merge `f3523b1`（parents `c1ad379` + `c72b4b1`），origin/master 同步 `f3523b1`**；合并后收尾在 `codex/p3-3b0-closeout`（仅 docs/.dsh，不再合并）。
> 迁移 **044**（`044_bucket_base.{up,down}.sql`）**已 staged 到 master，但未注册 `apps/api/src/db/migrate.ts`、未应用预览/开发样本库**；本批只交付规格 + DDL，不做入库建桶/出库扣桶/Web/端侧。
> 规格：[P3_3B_SPEC.md](../../P3_3B_SPEC.md)；台账：`DECISION_LOG`「P3-3b0」P3B0-1…19；计划：`IMPLEMENTATION_PLAN` P3-3b0/P3-3b1。

## 1. 结论

| 项 | 结论 |
|---|---|
| 交付状态 | **规格 + 044 DDL 完成并已合并 master（merge `f3523b1`）；044 staged（未注册、未应用）**；T2 F1–F3、T6 F4–F7 均已修复，T8 复审 **verdict=pass** |
| 044 应用状态 | **已合并但未注册、未应用**；预览仍 `043_outbound_work_list`(applied)，无 `stock_buckets`；`maozhi_dev_sample` 未动；不得写成「044 已应用」 |
| 库存行为 | 零变化：`stock` 127 行 / 4637 包 / 1393.1562 吨、`stock_journal` 846 行前后不变；桶层/按桶扣减**未启用** |
| 合并状态 | **已按用户批准以 `--no-ff` 合并 master：merge `f3523b1`（parents `c1ad379` + `c72b4b1`），origin/master 同步**；收尾分支 `codex/p3-3b0-closeout` 仅 docs/.dsh，不再合并 |
| 测试层级 | 只做 **L2**（构建 + 定向迁移/回归 + 044 up/down 演练）；不跑完整 L3，不跑 E2E（无业务写入、044 未注册） |
| 下一批 | P3-3b1（入库建桶，注册/应用 044 + 045）；P3-3b2（出库扣桶） |

## 2. 范围与交付物

| 交付物 | 内容 |
|---|---|
| `docs/P3_3B_SPEC.md` | ① A 方案（行 `owner_code`/`product_id`、回填、`product_batches UNIQUE(id,product_id)`、三条复合 FK、行商品=单头货主、有批次行 `product_id` 非空、历史软删例外）；② 桶键与 NULL 唯一性（`batch_key`/`grade_key` 生成列、`is_shadow`）；③ 双层只算一次（桶行聚合 delta=0、pieces 列、总量=聚合+实桶、影子不计）；④ 旧聚合切换四策略（保留/可重建/实盘/影子，live cell/水位/成对流水/abort 接管）；⑤ 期初与历史 JSON 不可唯一还原；⑥ 044 up/down/回填/守卫、045 设计（journal 桶键列、switch runs、down 守卫）、读路径归属与测试 |
| `apps/api/migrations/044_bucket_base.up.sql` | 16 条：六项 up 守卫（预演三条待建 CHECK）→ 父表复合唯一键 → 行身份列 → 回填 → 行复合 FK/索引/CHECK → `stock_buckets` |
| `apps/api/migrations/044_bucket_base.down.sql` | 9 条：桶数据守卫 → 桶表 → 行 FK/索引/CHECK/列 → 父表唯一键 |
| `docs/MULTI_OWNER_SPEC.md` | §5.1/§5.4/§5.6/§14.1/§15.3：桶键整数克、`is_shadow`、journal 桶键列（045）、live cell/接管 |
| `docs/P3_3A_SPEC.md` | §2.4 补充 A 已由 044 写出（未注册/未应用），042 字段语义不变 |
| `docs/PRODUCT_MASTER.md` | P3-3b0 状态与 P2-6 迁移号说明 |
| `docs/IMPLEMENTATION_PLAN.md` | P3-3b0/b1/b2 拆批、P2-6 顺延说明、F4–F7 细节 |
| `docs/DECISION_LOG.md` | P3B0-1…19（含 t5/t7 修复、收口、合并） |
| `.dsh/features/inventory.md`、`.dsh/overview.md` | 当前边界：044 已随 P3-3b0 合并 master 但 staged（未注册/未应用），库存仍只有聚合层 |

**不做**：入库确认建桶、出库确认扣桶、按桶可用量/库存页两层、`StockBalance`、`stock_journal` 层列（045 只设计）、`stock`→`stock_aggregate`、Web/端侧、盘点桶层改造、历史单据迁移、P2-6 导入、批次/等级主数据扩展、多租户/权限。

## 3. 关键设计（验收口径）

1. **A（库层硬化）**：`inbound_lines`/`outbound_lines` 加 `owner_code`、`product_id` 并回填；`(owner_code,product_id)→master_products`、`(receipt_id/order_id,owner_code)→单头`、`(batch_id,product_id)→product_batches` 三条复合 FK；有批次行 `product_id` 非空；历史软删来源快照的空商品/空货主是**被解释的例外**（预览 4+1 空商品、1 空货主），不补默认货主、不清 NULL。
2. **桶键/NULL 唯一性**：业务键 = 仓库+货主+`product_id`+可选 `batch_id`+可选 `grade`+具体件重（整数克）；`batch_key`/`grade_key=IFNULL(...,'')` STORED 进主键，解决唯一索引 NULL 宽松；`grade` 禁空串、无批号=无等级。
3. **双层不重复**：一行一层；桶行 `packages_delta/tonnes_delta/before/after=0`，件数/克重走 `pieces_*`；总量=聚合+Σ实桶，影子不写流水/不计。
4. **切换**：`inventory_layer` 仅 aggregate/bucket，切换不是第三层；同一 `stock.bucket_switch` 下成对流水（净额 0）；只允许 `source_del_flag=0` live cell；水位=cell 的 aggregate 层 max journal id；abort 后走受审计接管（`superseded`/`reopened_from_run_id`），不无痕删除影子行。
5. **期初/历史 JSON**：只导聚合层；桶余额仅来自新件重入库、条件齐备的可重建、桶级实盘、影子提升；不按平均件重/总量÷件数/FIFO 反推。

## 4. 审查链

| 轮次 | 任务/结论 | 提交 | 要点 |
|---|---|---|---|
| 初版 | t1 完成 | `ab727bb` | 规格 + 044；A/桶键/双层/切换/期初/迁移 |
| 第 1 轮评审 | t2 **needs_revision** | — | F1 守卫未覆盖历史软删+批次+无法解析商品；F2 桶流水契约/读路径不完整；F3 切换层/水位/down 守卫不足 |
| 第 1 轮修复 | t5 完成 | `efd53ba` | F1 增 `p3_3b0_batch_unresolved_chk`、六项守卫预演三 CHECK；F2 journal 契约/15 类读路径；F3 switch runs/水位/成对流水/045 down 守卫 |
| 第 2 轮评审 | t6 **needs_revision** | — | F4 journal 缺 `product_id/batch_id/grade`；F5 漏 `/stock/by-source`、旧实发、日期更正；F6 切换缺 `source_del_flag`；F7 abort 后无法重跑/接管 |
| 第 2 轮修复 | t7 完成 | `ce40339` | F4 补 045 桶键列/两 FK/索引/按桶键对账；F5 补 4 类读路径；F6 live cell；F7 supersede/接管事务 |
| 第 2 轮复审 | t8 **verdict=pass** | — | F4–F7 全部落实，044 DDL 自 `efd53ba` 未变；独立复跑 043 回归 1/1、044 up/down/up、指纹不变 |
| 收口 | t3（本记录） | `c72b4b1` | P3B0-16/17/18、计划/产品/.dsh、L2；合并前收口（不合并） |

## 5. L2 验证（本轮收口）

| 项 | 结果 |
|---|---|
| 构建 `npm run build`（typecheck + Web build） | 见 §5.1（本轮日志 `.local/evidence/p3-3b0/t3-build.log`） |
| 043 迁移回归 | `npx tsx --test apps/api/tests/work-list-migration.test.ts` **1/1 pass** |
| 044 up/down/再 up（预览克隆只读副本） | `up=16` / `down=9` / `up=16` 条，均 exit 0；`migrate.ts` 同款切分模拟 16/9/16 OK |
| down 结构还原 | down 后 `inbound_lines`/`outbound_lines` 的 `SHOW CREATE TABLE` 与 up 前**逐字符相等** |
| 库存/流水指纹 | `stock` **127 行 / 4637 包 / 1393.1562 吨**、`stock_journal` **846 行**，up 前/up/down 后不变 |
| up 六类守卫 | 历史软删+批次+无法解析商品（入/出库）、非历史无法解析、行商品跨货主、批次跨商品、非历史孤儿单头：均拒绝且 `new_cols=0 / bucket_table=0 / parent_uq=0` |
| down 桶数据守卫 | 桶/影子桶非空 → `p3_3b0_bucket_rows_chk` 拒绝 |
| 桶键/约束负例 | NULL 批次唯一、影子/实桶共存、等级依附批次、空串等级、100g、批次跨商品、行商品跨货主、空货主、有批次无 `product_id` 均按预期 |
| 044 注册状态 | `apps/api/src/db/migrate.ts` 无 `044_bucket_base`；`schema_migrations` 最高 043 |
| 预览/样本库 | 预览仍 043、无 `stock_buckets`；`maozhi_dev_sample` 未应用 043/044、未写 |
| `git diff --check` | exit 0 |

### 5.1 构建结果

（本轮收口执行 `npm run build`；结果：**PASS**，typecheck 0、Web 构建 exit 0。日志 `.local/evidence/p3-3b0/t3-build.log`。）

> L3 未执行：本批无业务写入、044 staged 未注册；按 `AGENTS.md` 纯文档/迁移前批次不跑完整 E2E。044 的实际启用在 P3-3b1，届时按 L2/L1/L3 分层补跑。

> 上述 L2 数字在合并前 `c72b4b1` 执行；`merge f3523b1` 只合入 docs/.dsh 收尾（`c72b4b1`），代码与 044 DDL 未变，因此 L2 结论继续有效。044 仍 **staged、未注册、未应用**。

## 6. 044 状态与 P3-3b1 交接

- **044 已随 P3-3b0 合并 master，但 staged：未注册、未应用**；任何文档/汇报不得写成「044 已应用」或「件重库存可用」。
- P3-3b1 **第一个提交**必须同批完成：
  1. 所有 `inbound_lines`/`outbound_lines` 写入路径补 `owner_code`/`product_id`（批次行必须带 `product_id`）；
  2. seed/fixtures/测试补两列；
  3. 目标库先跑六项 preflight（尤其 `batch_unresolved`），异常清零后注册 `044_bucket_base`（`guardedTables: ['stock_buckets']`）并应用预览、记录指纹；
  4. 新增 **045**：journal 层列/pieces 列 + 桶键列 `product_id/batch_id/grade`（两条 FK、逐层/桶键索引）、`stock_bucket_switch_runs`（`source_del_flag=0`、`reopened_from_run_id`/`superseded_by_run_id`）、`stock_buckets.switch_run_id`、`stock.bucket_switch` 操作类型、down 守卫与 down→up 重放；
  5. 完成 §4.4 的 b1 读路径适配（`StockBalance.total`、as-of/040 快照/报表/库存列表/`/stock/by-source` 小计/来源流水/停用守卫/备份基线/单据证据/含桶盘点拒绝）后，才允许第一次桶写入。
- P3-3b2 做出库扣桶、桶级盘点、`StockBalance.available`、流水 Web 展示。
- §5.3 实盘回写也必须写同款成对切换流水（aggregate `-N/-W` + bucket `+pieces×grams`，同一 `stock.bucket_switch` 操作），并只作用于 `source_del_flag=0` live cell；该条已写入 P3-3b1/b2 验收。

## 7. 非阻断项与已知边界

| 项 | 说明 | 处理 |
|---|---|---|
| 044 staged（已合并、未注册/未应用） | 有意边界：A 使行身份列成为写入前提，现有行写入未补前注册会整批失败 | P3-3b1 同批补写入+注册+应用 |
| 045 仅设计 | journal 桶键列/switch runs/operation 枚举/down 守卫尚未实现 | P3-3b1 实现；044 先于 045 |
| 桶层读路径未实现 | as-of/040 快照/报表/库存列表/来源小计等仍只读聚合层 | P3-3b1 门禁：未适配前不得写桶 |
| 盘点 | 含实桶 cell 在 b2 前必须 422 拒绝，不得只按聚合层盘点 | P3-3b1 守卫 / P3-3b2 桶盘点 |
| P2-6 迁移号 | 取 044 之后下一可用号（P3-3b1 预计先占 045） | 排期时确认 |
| 历史软删例外 | 预览 5 行无商品、1 行孤儿无货主 | 已解释保留，不猜/不补默认货主 |

## 8. 环境与证据

- 预览 `maozhi_preview_ee33f6c8441a55c0`：043 applied、无 `stock_buckets`；`stock` 127/4637/1393.1562、`stock_journal` 846。
- 开发样本库 `maozhi_dev_sample`：未应用 043/044、未写。
- 临时演练库 `maozhi_tmp_p33b0_*`/`maozhi_review3b0*` 已 DROP；只读 dump `.local/p33b0-preview.sql` 不进 Git。
- 证据：`.local/evidence/p3-3b0/summary.md`、`review-t2.md`、`review-t6.md`、`review-t8.md`、`t3-build.log`、`bucket-ddl.txt`、`constraints.txt`、`indexes.txt`、`fingerprint.txt`。

## 9. 提交与合并

| 提交 | 内容 |
|---|---|
| `ab727bb` | 规格 + 044 DDL（staged，未注册/未应用） |
| `efd53ba` | t2 F1–F3 修复（守卫/journal 契约/切换水位/down 守卫） |
| `ce40339` | t6 F4–F7 修复（journal 桶键/来源读路径/live cell/abort 接管） |
| `c72b4b1` | 合并前收口：P3_3B0_ACCEPTANCE、P3B0-16/17/18、计划/产品/.dsh、L2 记录 |
| `f3523b1` | **merge: P3-3b0 bucket base (044 staged)**（parents `c1ad379` + `c72b4b1`；origin/master 同步） |
| 本收尾提交（`codex/p3-3b0-closeout`） | 合并后 docs/.dsh：merge/origin、044 staged、L2 数字、P3-3b1 五步交接；不再合并 |

- 功能分支 `codex/p3-3b0-bucket-base` 已合并；**收尾分支 `codex/p3-3b0-closeout` 不再合并 master**。
- **044 只是 staged 到 master**：文件存在、未注册、未应用；L2 在合并前 `c72b4b1` 执行，合并仅 docs、代码/DDL 未变，数字继续有效。
