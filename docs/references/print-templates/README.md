# 打印 B9-5 模板适配资产（准备版）

> 状态：**B9-5 模板/本地联调准备（含 R2 补齐）**；用于评审与隔离环境本地 JimuReport 2.3.0 验证，**不是 B9 验收、不是正式样张、不是生产套打定位验收**。B9-0 仍未通过；E1/E2 的生产 HTTPS/登录/部署密钥/真实账号仍待用户/部署提供；实体套打测量不在本任务范围。2026-12-19 R2 按用户决定补齐六张报表 XLSX、出库纸单/列表/任务、月单重印模板；T9-01/T9-02 的模板资产缺口由本节补齐，**T9-03 生产/E1/E2/E9 与 T9-04 实体套打仍为明确残余，不宣称关闭**。

## 1. 来源与适配关系

来源为只读桌面 JSON（未复制、未修改）；SHA-256 记录在 `manifest.json` 与下方：

| 来源（只读） | SHA-256 | 适配输出 | 目标入口/用途 |
|---|---|---|---|
| `入库单.json` | `d77d174d50c509b0427113b5ef7976fe7dba25a79f881860610d6f4d5e0c372b` | `inbound.adapted.json`、`ningbo-inbound.sample.json` | `inbound.detail.print` / 入库单（列表入口共用同一数据合同） |
| `出库单.json` | `cadae9547277e242d2c586acd5ac6e9524ebad48b3c33b10c7566311a08ec101` | `outbound.adapted.json`、`ningbo-delivery-note.sample.json` | `outbound.trip.delivery-note.print`（本次送货单） |
| `出库单_套打.json` | `9c5e3581aee227d3b2ed89c3f39f49851e798c1172205ab697b5727ce7f6e597` | `outbound-overlay.adapted.json` | `outbound.trip.delivery-note.print`（套打准备版） |
| 套打底图 `A4_1786084179690.png`（`D:/opt/upload/jimureport/` 只读来源） | `c36a1e975fd6519bb1117307f1430241b8558d3eb701701671e44a208ae50fc3` | `assets/A4_1786084179690.png` | 套打底图归档（部署时放 Jimu 上传目录 `jimureport/`，保持同名） |
| 宁波加成合成样张（本次任务合成数据） | — | `ningbo-inbound.sample.json`、`ningbo-delivery-note.sample.json`、`ningbo-piece-appendix.sample.json` | 方案样张·合成数据；只核对版式/字段/多页/合计/别名 |
| B9 出库单头/明细/合计数据合同（无桌面来源 JSON） | 见 `manifest.contractSources` | `outbound-order.adapted.json` | `outbound.detail.print`、`outbound.list.print`、`outbound.task.print`（同数据合同复用） |
| B9 月单信息/明细/差额数据合同（无桌面来源 JSON） | 见 `manifest.contractSources` | `statement.adapted.json` | `statements.detail.reprint`（指定版本快照重印） |
| B9 六报表数据合同/报表列合同（无桌面来源 JSON） | 见 `manifest.contractSources`、各模板 `source.fieldsHash` | `reports.details.xlsx.json`、`reports.stock-summary.xlsx.json`、`reports.stock-ledger.xlsx.json`、`reports.aging.xlsx.json`、`reports.turnover.xlsx.json`、`reports.count-variance.xlsx.json` | `reports.*.template-export`（每任务一份 XLSX） |

- 适配文件为**明文可评审 JSON**（`jimuReport` 设计 + `datasets` SQL + 来源/底图/适配说明），不是来源 URL 编码包的简单改名；来源文件未改。
- 旧称清零：不含「供应商」「客户名称」「代理商」；入库使用「货主名称」，出库使用「收货方名称」「客户联系人/收货地址」。
- 入库/出库明细按 B9 数据合同**包/件分列**：`实收包数`+`实收件数`、`实发包数`+`实发件数`；重量分列 `kg`/`t`；删除内部产品编码列。
- 显示名/别名：模板引用 `仓库显示名称`、`商品显示名称`、`收货方名称`；别名已由 WMS 在生成快照时按行 owner 解析并冻结（页面/库存/报表仍用内部名）。
- 列宽与打印区域：A4 纵向；表格列宽按输出 PDF 实测调整；`printConfig.marginX/marginY` 和套打 `marginX/marginY=0` 与来源意图一致。
- 跨页：设置顶层 `fixedPrintHeadRows` + 单元格 `fixedHead`（标题/单据信息/表头），并在真实 Jimu 60 行/40 行数据上验证第 2 页重复表头；合计在末页显示。
- 合计：入库使用 `WMS_PRINT_INBOUND_TOTALS` 数据集；本次出库使用 `WMS_PRINT_OUTBOUND_TRIP_TOTALS`，件重汇总使用 `v_print_outbound_trip_pieces_totals` 聚合只读视图；不依赖易受多循环影响的行内 SUM 公式。
- 套打：`outbound-overlay.adapted.json` 的 `imgList` 引用 `jimureport/A4_1786084179690.png`，`isBackend/commonBackend=true`；底图文件字节 hash 由本清单登记。**当前套打版按完整数据合同排版叠印，预印底图的字段锚点/纸张定位仍需实物测量**，不得直接作为生产套打定位依据。

## 2. 数据集与 Jimu 2.3.0 字段名兼容

- 所有数据集 SQL 查询 `scripts/print/read-models.sql` 创建的受限只读视图（`v_print_*`），只用 `snapshot_key = '${snapshot_key}'` 过滤；不读取业务表、用户表、权限表。
- **全角括号字段名兼容**：Freemarker 的 `#{数据集.字段}` 不能解析 `实收重量（千克）` 等含全角括号/斜杠的字段名。适配做法：
  1. 数据集 SQL 将合同字段以安全别名作为 `fieldName` 输出（如 `实收重量千克`、`汇总重量吨`），跳转到 `fieldAliases`；
  2. 导入时把 `fieldText` 保留为合同中文名（含单位），工作台显示与数据合同一致；
  3. 模板设计引用安全别名；WMS `jimuFieldAlias` 在字段核对时映射回合同字段（`packages/contracts/src/print.ts`）。
- 数据集参数统一为 `snapshot_key`（中文名「快照编号」）；模板不得把 `snapshot_key`/`seq` 显示到纸面或工作台字段列表。

## 3. 本地导入/验证步骤（部署与 B9-5 操作用）

1. 在隔离打印库应用迁移并运行 `npx tsx scripts/print/provision-readonly.ts`（应用视图 + 只读账号授权 + 权限自检）；本地隔离可用 `--local`。详见 `docs/api/PRINT_B9_READONLY_VIEWS.md`。
2. 在 Jimu 2.3.0 工作台/管理员 API 用该只读数据源创建数据集：`dbCode`/`dbChName` 取模板 `datasets`，SQL 取 `sql`，参数 `snapshot_key`（中文名「快照编号」）；字段中文名按 `fieldAliases` 以 `fieldText` 保存（`fieldName` 为安全别名）。
3. 导入 `jimuReport` 设计为**新 reportId**（不要复用来源实例 ID/code）；套打底图先放入 Jimu 上传目录 `jimureport/A4_1786084179690.png`。
4. 在 WMS 打印配置中用新数值 reportId 做模板检查/发布；检查会从真实 Jimu `GET /jmreport/get/{id}` 的设计 `#{数据集.字段}` 引用提取字段、从 `imgList` 生成图片依赖引用指纹（真实 2.3.0 不返回独立字段/图片元数据；缺失时按 WMS 数据合同版本 + 适配清单兜底，不直接阻断发布/新任务）。
5. 用真实 `snapshot_key` 从 WMS 发起打印任务，核对生成 PDF/XLSX、页数、表头/合计、别名与字段。

## 4. 证据与边界

- 本地真实 Jimu 验证（2026-12-19，隔离库 `maozhi_test_b95…` + loopback Jimu 2.3.0 配置 C）：见 `.local/evidence/b9-5/`：
  - `01-templates-local-jimu.txt`、`import-render-result.json`、`*.pdf`、`*-p*.png`：6 个适配/样张在真实 Jimu 渲染；入库 2 页/60 行、送货单 2 页/40 行，第 2 页重复表头，末页合计；无旧称；套打底图每页 1 图；
  - `02-wms-real-jimu-check.txt`：WMS 以真实 Jimu 校验/发布入库、送货单、套打三个模板，并用真实 WMS 入库任务完成 PDF 导出；
  - `03-e3-e4-e5-real-jimu.txt`：只读账号 `testConnection` 成功、允许视图查询、拒绝 `print_job_snapshots`/`inbound_receipts`/`owner`/`operation_log`；有效 key 60 行、过期/无效/注入 key 0 行。
- 本目录与 `manifest.json` 仅构成 B9-5 模板/本地联调前置；**不声称 B9-0 通过、不声称真实生产部署/HTTPS/登录/部署密钥/实体套打验收通过**。E7 的实物套打定位、纸张测量、正式宁波加成样张仍需用户/后续验收。

## 5. R2 补齐模板（2026-12-19）

### 5.1 新增资产与入口覆盖（13 入口全覆盖）

| 文件 | 绑定入口/复用 | 输出 | 数据源/合同 | 字段数（真实 Jimu 检查） |
|---|---|---|---|---|
| `outbound-order.adapted.json` | `outbound.detail.print` / `outbound.list.print` / `outbound.task.print`（同一出库单数据合同复用） | PDF | `v_print_outbound_order_header/lines/totals` + `v_print_public` | 26 项（三个入口分别通过） |
| `statement.adapted.json` | `statements.detail.reprint` | PDF | `v_print_statement_header/lines/changes` + `v_print_public`；只读指定版本快照，不重算 | 40 项 |
| `reports.details.xlsx.json` | `reports.details.template-export` | XLSX | `v_print_report`（`WMS_REPORT_META` + `WMS_REPORT_ROWS`） | 12 项 |
| `reports.stock-summary.xlsx.json` | `reports.stock-summary.template-export` | XLSX | 同上 | 14 项 |
| `reports.stock-ledger.xlsx.json` | `reports.stock-ledger.template-export` | XLSX | 同上 | 16 项 |
| `reports.aging.xlsx.json` | `reports.aging.template-export` | XLSX | 同上 | 12 项 |
| `reports.turnover.xlsx.json` | `reports.turnover.template-export` | XLSX | 同上 | 11 项 |
| `reports.count-variance.xlsx.json` | `reports.count-variance.template-export` | XLSX | 同上 | 14 项 |

- 六张报表模板每张只导出**单份 XLSX**（WMS `report_template_export` 任务固定单份单文件）；模板页包含动态报表名、查询范围、导出时间、行数、中文字段列头与逐行数据（来自冻结快照的 `WMS_PRINT_REPORT` -> `v_print_report` JSON 展开）；不显示内部键/snapshot_key。报表范围、排序、行数由 WMS 冻结的报表快照决定，模板不改变范围。
- 出库纸单模板：出库单号/单据类型/货主/收货方/仓库/车号/计划柜号/单据状态/业务日期/备注，明细 12 列（计划包数/计划重量吨与已确认实发包数/已确认实发重量吨分列；`行备注` 保留），末页合计；A4 纵向。`outbound.task.print` 复用同一模板资产与数据合同，仍由 WMS 入口校验（仅可拣货状态，`frozen` 不直接打印）。
- 月单模板：月单号/货主/业务月份/版本号/状态/入库出库合计/更正原因/生成时间/生成人，明细 15 列，差额区 13 列；只读取指定版本月单快照，不联当前主数据、不重算、不套当前别名；A4 纵向。
- 无桌面来源 JSON 的新增模板，其来源为 B9 数据合同/报表列合同；`manifest.json` 的 `contractSources` 记录生成时的 `packages/contracts/src/print.ts`、`apps/api/src/features/print/data.ts`、`scripts/print/read-models.sql` SHA-256；每个报表模板 `source.fieldsHash` 记录其字段列表 hash；`manifest.outputs` 记录各文件输出 hash。
- 报表字段命名兼容：Jimu 2.3.0 会把 SQL 字段名中 ASCII 字母转小写、且 Freemarker 标识符不能以数字开头；`jimuFieldAlias` 现在移除 ASCII 字母/Σ/符号并对数字开头字段加 `f_` 前缀（如 `0–30 天（吨）` -> `f_030天吨`、`>365 天（吨）` -> `f_365天吨`），`fieldText` 仍保留合同中文名；WMS 字段检查按同一映射还原。原有三份来源适配版字段别名不受影响。

### 5.2 R2 本地真实 Jimu 验证（证据 `.local/evidence/b9-5-r2/`，报告 `.local/b9-5-r2.md`）

- 隔离库 `maozhi_test_b95fdbf1f0785b7eeab` + 本机 JimuReport 2.3.0（配置 C）：新增合成快照（六报表各 5 行、出库单 3 行、月单 3 行+1 差额）经只读视图查询；每个新增模板导入为新 reportId。
- **六张报表 XLSX**：真实导出均 `200`、`Content-Type: application/vnd.openxmlformats-officedocument.spreadsheetml.sheet;charset=utf-8`、文件头 `PK\x03\x04`；openpyxl 读取每份 1 个 sheet、5 行数据、全部字段列头齐全（0 缺失）、查询范围/行数/标题存在；见 `01-templates-r2-local-jimu.txt`、`import-render-result.json`、`report-*.xlsx`。
- **出库单/月单 PDF**：真实导出均 `200`、`%PDF-`、各 1 页（3 行出库、3 行月单+1 差额）；出库单含计划包数/确认实发/合计等列，月单含月单号/差额区（更正版）/事实/更正类型/更正原因；无旧称；见 `outbound-order.pdf`、`statement.pdf` 及 `*-p1.png`。
- **WMS 真实 Jimu 模板检查/发布**：六报表分别以对应 `reports.*.template-export` 检查并发布；`outbound-order.adapted.json` 以 `outbound.detail.print`/`outbound.list.print`/`outbound.task.print` 三个入口分别检查并发布（均 26/26 字段）；`statement.adapted.json` 以 `statements.detail.reprint` 检查并发布（40/40 字段）；共 10 次检查/发布覆盖 13 入口，`passed=true`、`format/paper=true`。见 `02-wms-r2-check.txt`、`wms-r2-check.json`。
- **边界（不改变）**：本验证为隔离库/loopback Jimu 的合成数据本地验证，不等同生产模板录入/真实生产部署；E1/E2/E9、套打实物定位/纸张测量、T9-05/T9-06 低残余均未关闭；**B9-0 仍未通过**。套打 `outbound-overlay.adapted.json` 仍为准备资产，不作生产套打定位验收。
