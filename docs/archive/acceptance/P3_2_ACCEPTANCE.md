# P3-2 验收：完整 StockBalance 与删除 `stock` 兼容视图（051）

> 批次：P3-2（`MULTI_OWNER_SPEC` §15.3 P3 第 2 批）；分支 `codex/p3-2-stock-balance`（起点 `master@037a3ddd`）。本验收对应代码/L3 SHA **`32bc152a`**；`051_stock_view_drop` 已在测试/迁移库与 **预览库**应用；已按用户批准以 `--no-ff` 合并 master **`1704078a`**（parents `037a3ddd` + `ce1460c1`），合并后收尾 `codex/p3-2-closeout` 仅 docs/.dsh。
> 依据：[P3_2_SPEC.md](../../P3_2_SPEC.md)、`DECISION_LOG` P32-1…15、`MULTI_OWNER_SPEC` §5.5/§5.6/§5.8、`P3_3B_SPEC` §4.4。
> 边界：本文件区分**代码完成 / 单测 L3 / E2E L3 / 预览应用 / 生产验收**；本批完成前四项，**未做生产/实体设备验收**。

## 1. 交付事实

| 项 | 结果 |
|---|---|
| 分支/起点 | `codex/p3-2-stock-balance`，起点 `master@037a3ddd` |
| 代码/L3 SHA | `32bc152a`（父链含 `51a372cb`、`90251238`；期间他人 P5 docs 提交 `51faefde`…`90cf6ca7` 未改产品代码） |
| 051 迁移 | `apps/api/migrations/051_stock_view_drop.{up,down}.sql`；`migrate.ts` 注册；`db/stock-view-migration.ts` up 前置/down 守卫 |
| 表名解析 | `db/schema-support.ts` 新增 `stockAggregateReady`/`stockReadTable`（按 `readCacheClock.version` 缓存/失效；旧 `through<050` 回退 `stock`） |
| 读模型 | `features/stock/balance.ts` 完整只读：`getAggregate`/`aggregateRows`/`getBuckets`/`bucketBalances`/`cellBalances(db,filter,at)`/`totalPackages`/`totalWeightGrams`/`totalTonnes`/`available`/`layerDeltaColumns`；`pendingByLayer` 按仓库+货主+商品 |
| 消费方 | 库存页/导出、报表锚点、看板 CTE、盘点/循环盘点、旧 `/stock`、选桶候选、主数据守卫、单据证据、负库存告警、粗位置、备份基线；写事务锁定读仍在写入模块 |
| `stock_legacy` | 只读归档：不并入 `stock_aggregate`、不参与日常读/合计/可用量；备份/恢复仍包含物理表；051 守卫校验仍全部软删 0/0 |
| 测试/夹具 | 新增 `stock-view-drop-migration.test.ts`、`stock-balance.test.ts`；最新 schema 测试/脚本/E2E 读 SQL 改 `stock_aggregate`，旧库保留 `stock`；全量 down 链补 051 一步 |
| 合并/预览 | 已按用户批准以 `--no-ff` 合并 master **`1704078a`**（parents `037a3ddd` + `ce1460c1`；origin/master 同步）；051 已应用预览（`stock` 视图删除；aggregate 126 行/4637 包/1393.1562 吨；legacy 1 行 P001；journal 846；bucket 0）；合并后收尾 `codex/p3-2-closeout` 仅 docs/.dsh |
| 未做 | 未做生产/实体设备验收；不搬写服务、不做预占、不做分层周转/列与库存页新列（P5-1） |

### 1.1 提交链

| 提交 | 内容 |
|---|---|
| `90251238` | t1：`P3_2_SPEC.md` + `DECISION_LOG` P32-1…12 + 计划/README（仅文档） |
| `51a372cb` | t2：051、`StockBalance`、读路径切换、测试/夹具/脚本/E2E、`.dsh`（149 文件） |
| `32bc152a` | t6：t4 红灯修复（catalog/inbound/verify/analysis/inventory fixture/stock-balance 用例/verify-catalog-migration；仅 tests/scripts/.dsh） |
| `ce1460c1` | t5 收口：本文件 + `IMPLEMENTATION_PLAN`/`DECISION_LOG`/`README`/`.dsh`（仅文档） |
| `1704078a` | 合并：`merge: P3-2 complete StockBalance and drop stock view`（parents `037a3ddd` + `ce1460c1`；origin/master 同步） |
| closeout | `codex/p3-2-closeout`：合并后收尾，仅 docs/.dsh（不写产品代码） |

## 2. 验收范围与结果

| # | 验收项 | 结果 | 证据 |
|---|---|---|---|
| A1 | 051 up：`stock` 视图删除，`stock_aggregate`/`stock_legacy` 行与指纹不变；up 前置拒绝缺失/改写/列不一致/legacy 非 0/0/product_id 不可解析 | **通过** | `apps/api/tests/stock-view-drop-migration.test.ts` 4/4；050 测试隔离 through 050 |
| A2 | 051 down：精确重建 050 视图，定义/列/行数一致；050 down 仍可继续；down 前重名拒绝 | **通过** | 同上；全量 down 链各加 051 一步 |
| A3 | `stockReadTable`：新库读 aggregate、旧库读 stock；迁移 down/再 up 不命中旧表；旧 `through<050`/`<044` 不 500 | **通过** | `stock-balance.test.ts` 旧库 049/043 用例；全量单测 |
| A4 | 完整读模型：聚合/实桶/合计 = 8 包/2.4t 示例；影子桶不计；`getBuckets` 完整键 NULL 安全 | **通过** | `stock-balance.test.ts` 6/6 |
| A5 | `cellBalances(at)` 按业务日期回归聚合+桶 | **通过** | 新增 as-of 用例（2026-01-10 = 6/1.8t + 2/0.6t） |
| A6 | `available` 层内可发 = 在库−待发、允许负数、不预占；桶层计划扣减；单桶只返回桶在库 | **通过** | 新增桶 available 用例（cell 1 件/295kg；单桶 2 件/600kg） |
| A7 | 两货主同仓同品待发按货主隔离 | **通过** | 新增用例（FK 关闭构造 pre-044 历史证据；第一货主 6 包不受影响、第二货主 2−1=1） |
| A8 | 库存页/导出、报表、盘点、出库可用量读路径不回归；051 前后数字逐键一致 | **通过** | t3 报告：30 spec 99/99；P3-1 vs P3-2 API 快照 0 差异（stockAllLayers 33/aggregate 33/旧 /stock 2/dashboard 16/报表 40+100+42+38 键，排除无关审计行数） |
| A9 | `stock_legacy` 退出日常读；备份仍含物理表、无 `stock` 视图 | **通过** | `maintenance-backup` 单测；`tests/e2e/maintenance.spec.ts` 6/6；baseline inventory 只来自 aggregate |
| A10 | 完整单测与完整 E2E 各一次 L3 | **通过** | 见 §3；单测 936/936；E2E 主 436/436 + 目录 20/20，exit 0/flaky 0 |
| A11 | L0/build | **通过** | `check:preflight` exit 0；`build` exit 0（t7 于 `32bc152a`，t5 复核见 §3.3） |

## 3. L3 证据（`32bc152a`，一次常规运行，未重跑）

### 3.1 完整单测

```
命令: npm run test
SHA: 32bc152a
结果: tests 936 / pass 936 / fail 0 / skipped 0；suites 1 pass；exit 0
用时: 3,106,853 ms（约 51.8 分钟）
日志: .local/evidence/p3-2-t5/l3/npm-test.log
```

### 3.2 完整 E2E（主套件 + 目录套件分别执行、分别判定）

| 套件 | 结果 | 用时 | 日志 |
|---|---|---|---|
| 主套件（4313/5176） | **436 passed / 0 failed / 0 skipped / 0 flaky，exit 0** | 3,144.7s | `.local/e2e-artifacts/suites/main.log` |
| 目录套件（4312/5175） | **20 passed / 0 failed / 0 skipped / 0 flaky，exit 0** | 327.1s | `.local/e2e-artifacts/suites/catalog.log` |
| 汇总 | 2/2 套件 exit 0；总退出码 0 | — | `.local/e2e-artifacts/suites/summary.json`；本轮日志 `.local/evidence/p3-2-t5/l3/npm-e2e.log` |

说明：主/目录分别执行、分别记录；不因主套件失败跳过目录套件。**本 SHA 只跑一次常规 L3，失败未重跑、未用 retries 刷绿；本次 flaky 0。**

### 3.3 L0 与构建

| 项 | 结果 | 证据 |
|---|---|---|
| `npm run check:preflight` | exit 0 | t7 于 `32bc152a`；t5 在 docs-only 收口提交复跑 exit 0，日志 `.local/evidence/p3-2-t5/l3/preflight.log` |
| `npm run build` | exit 0 | t7 于 `32bc152a`；t5 在 docs-only 收口提交复跑 exit 0，日志 `.local/evidence/p3-2-t5/l3/build.log` |

## 4. t4/t7 审查与修复

- t4 发现 18 个稳定红灯（catalog 14、inbound-per-line 2、verify-inventory-posting 1、analysis 1）与 2 个 low（inventorySnapshot 静默 null、stock-balance 用例不足、verify-catalog-migration、t3 表述）→ t6 全部修复（`32bc152a`）。
- t7 复审 **pass（无 findings）**：完整单测 936/936；t4 18 个稳定红灯全绿；新增 4 个 stock-balance 用例（as-of/桶 available/两货主同仓同品/旧库；总数 6，原 2 保留）；inventorySnapshot/catalogSnapshot 在 051/049 独立探针均不静默 null；verify-catalog-migration exit 0；L0/build/E2E 定向 12/12。
- t6/t7 仅改 tests/scripts/.dsh，产品代码零 diff；`.dsh/features/inventory.md` 与 t3 `REPORT.md` 的消费方表述已更正（哪些走 `StockBalance`、哪些走 `stockReadTable`）。

## 5. 不变量与边界

- **库存零变化**：051 只删视图；预览应用后 `stock` 视图已删除，`stock_aggregate` 126 行/4637 包/1393.1562 吨、`stock_legacy` 1 行 P001、`stock_journal` 846、`stock_buckets` 0 未变；L3 测试库中 051 前后 aggregate/legacy 逐行指纹一致。
- **日常读不含 legacy**：库存页/报表/盘点/可用量/备份 inventory 指纹只来自 `stock_aggregate`；`stock_legacy` 只读归档，不建触发器、不并入、不删除。
- **一层只算一次**：合计 = 聚合 + 实桶（1 件=1 包；件×克÷1e6）；影子桶不计；桶行聚合 delta=0。
- **接口字段不变**：库存页/旧 `/stock`/as-of/报表/盘点/导出响应字段、排序、单位、错误码不变；不新增公开路由。
- **写服务不搬**：`applyInbound/applyOutbound/...` 仍在各写入模块；`StockBalance` 只读。`MULTI_OWNER_SPEC` §5.8 写方法仍是服务边界目标，不得写成「写服务已统一」。
- **`available` 单桶口径**：单桶返回桶在库；商品级待发无法可靠归因到单桶，cell 级可发请省略 `bucketKey`（P3_2_SPEC §3.3）。
- **范围边界**：不做预占/锁定、分层周转/分层列、报表按货主/层完整重构、库存页新列/分层筛选（P5-1）；不做 P2-6/P5-1、不迁历史单据/期初。

## 6. 预览、合并与证据边界

- **051 已应用预览**：`maozhi_preview_ee33f6c8441a55c0` 已应用 051，`stock` 视图删除；`stock_aggregate` 126 行/4637 包/1393.1562 吨、`stock_legacy` 1 行 P001、`stock_journal` 846、`stock_buckets` 0。
- **已合并 master**：按用户批准以 `--no-ff` 合并 **`1704078a`**（parents `037a3ddd` + `ce1460c1`），origin/master 同步；合并后收尾 `codex/p3-2-closeout` 仅 docs/.dsh。分支中 P5 docs 提交（`51faefde`…`90cf6ca7`）不属于 P3-2 产品代码变更。
- **未做生产验收/实体设备验收**；文档不把 L3 绿写成生产可用。
- **工作区**：L3 时存在与本批无关的未提交 docs WIP（微信/现场评审页），产品代码相对 `32bc152a` 无 diff；未把 WIP 纳入本批提交。
- **L3 结论分离**：① L3 通过（936 + 436+20，exit 0）；② 本轮 flaky 0，无需登记新 FL；既有 FL 状态不变；③ 合并已由用户批准并以 `1704078a` 完成，不等于生产验收。

## 7. 后续与交接

- 代码/L3 SHA 保持 `32bc152a`；合并 `1704078a`，收尾仅 docs/.dsh，不改变 L3 数字。
- 遗留登记：P5-1 分层周转/分层列、库存页新列/分层筛选；写服务统一仍为后续目标。
- 下一批：**P5-0**（按实施批次表）；P3-2 完成后 P3 阶段收口。
