# 打印 B9 只读数据源：受限快照视图与只读账号（B9-5 R-03）

> 适用：JimuReport 2.3.0 只读数据源（`WMS_PRINT_READ_DSN` / Jimu 数据源管理）读取 WMS 打印快照。**B9-0 尚未通过**；本文与脚本完成 WMS 侧/本地可验证部分，生产部署、HTTPS/登录/真实账号与实体套打仍另行验收。

## 1. 安全边界

- 只读视图（`v_print_*`）仅读取 `print_job_snapshots`，**不读取任何业务表、用户表、权限表、Jimu 元数据表**。
- 视图只暴露 **24h 临时快照**（`expires_at > UTC_TIMESTAMP(3)` 且 `< 9000-01-01`）；WMS 内部持久业务副本（到期 9999-12-31）**不会**经只读视图暴露。
- 视图为 `SQL SECURITY DEFINER`（由创建视图的 DBA/迁移账号读取底层表）；只读账号只授予 **这 16 个视图的 SELECT**，不授予 `print_job_snapshots` 或任何业务表权限，不授予写权限。
- `snapshot_key` 与 `seq` 作为 SQL 过滤/排序列暴露给数据集 SQL，但**模板数据集只应 SELECT 中文字段**，不得显示到纸面或工作台字段列表。
- 只读账号仅用于 Jimu 数据源，不用于 WMS 应用连接；账号/密码由部署密钥或 DBA 保管，脚本不回显、不落库。
- 视图按 **UTC** 判断临时快照有效期；即使 Jimu 2.3.0 不校验过期，过期/已清理 key 查询返回 0 行。
- 残余风险（沿用 B9-0 F-03/E4）：Jimu SQL 数据集对 `${snapshot_key}` 是转义字符串替换，不是 prepared binding；WMS 在发出前做 32 位小写 hex 白名单校验，只读账号只允许这些视图且不开放任意业务表。若后续要求严格绑定参数，评估 Jimu API 数据集（B9-0 未验证）。

## 2. 文件

| 文件 | 作用 |
|---|---|
| `apps/api/migrations/063_print.up.sql` | 打印表（含 `print_job_snapshots`）；本文件不新增表 |
| `scripts/print/read-models.sql` | 创建/刷新 16 个受限只读视图（可重复执行；无账号/密码/连接信息） |
| `scripts/print/provision-readonly.ts` | 应用视图 + 创建/更新只读账号 + 仅授予视图 SELECT + 以只读账号自检允许/拒绝 |
| `docs/references/print-templates/*.json` | 适配模板：数据集只查询这些视图，使用 `snapshot_key` 参数 |
| `apps/api/tests/print-b9.test.ts` | 隔离库视图投影/过期过滤/持久副本隐藏/只读账号最小权限测试 |

## 3. 只读账号授权

**部署（由 DBA/发布脚本执行，建议专用迁移/DBA 账号）：**

```powershell
$env:PRINT_ADMIN_HOST='<mysql host>'; $env:PRINT_ADMIN_PORT='3306'
$env:PRINT_ADMIN_USER='<dba user>'; $env:PRINT_ADMIN_PASSWORD='<dba password>'
$env:PRINT_READ_DB='<打印库名>'
$env:PRINT_READ_USER='wms_print_reader'
$env:PRINT_READ_PASSWORD='<随机强口令，12-128 位安全字符>'
$env:PRINT_READ_HOST='<Jimu 所在地址，用于账号 host 限制>'
npx tsx scripts/print/provision-readonly.ts
```

**本地隔离验证（仅本机 127.0.0.1:3307 临时库）：**

```powershell
$env:PRINT_READ_DB='maozhi_test_<hex>'; $env:PRINT_READ_USER='...'; $env:PRINT_READ_PASSWORD='...'
npx tsx scripts/print/provision-readonly.ts --local
```

脚本行为：应用 `read-models.sql`（DROP/CREATE 视图）→ `CREATE USER IF NOT EXISTS`/`ALTER USER` → 撤销该账号全部旧权限 → 逐个 `GRANT SELECT ON \`db\`.\`v_print_*\` TO 'user'@'host'` → 以只读账号连库自检。自检要求：16 个视图均可 `SELECT 1 ... LIMIT 1`；`print_job_snapshots`、`owner`、`inbound_receipts` 必须被拒（`ER_TABLEACCESS_DENIED_ERROR`）。失败时脚本报错并不宣称授权完成。

## 4. 视图与中文字段投影

所有视图列均含 `snapshot_key`、`seq`（内部过滤/排序列；不用于纸面）；以下只列业务中文字段。数值列按合同精度转换（包/件为整数；千克/吨为 DECIMAL(18,4)）；缺失/`—` 返回 NULL 或文本，取决于字段。

| 视图 | 数据集（WMS 快照） | 中文字段 |
|---|---|---|
| `v_print_inbound_header` | `WMS_PRINT_INBOUND_HEADER` | 入库单号、单据类型、货主名称、入库业务日期、仓库显示名称、车号、入库柜号、来货单号、备注、单据状态、确认时间 |
| `v_print_inbound_lines` | `WMS_PRINT_INBOUND_LINES` | 行号、商品显示名称、规格型号、批号、等级、计量方式、实收包数、实收件数、实收重量（千克）、实收重量（吨）、行备注 |
| `v_print_inbound_totals` | `WMS_PRINT_INBOUND_TOTALS` | 实收包数合计、实收件数合计、实收重量（千克）合计、实收重量（吨）合计 |
| `v_print_outbound_order_header` | `WMS_PRINT_OUTBOUND_ORDER_HEADER` | 出库单号、单据类型、货主名称、收货方名称、仓库显示名称、车号、计划柜号、单据状态、业务日期、备注 |
| `v_print_outbound_order_lines` | `WMS_PRINT_OUTBOUND_ORDER_LINES` | 行号、商品显示名称、规格型号、批号、等级、计量方式、计划包数、计划重量（吨）、已确认实发包数、已确认实发重量（吨）、合同号、行备注 |
| `v_print_outbound_order_totals` | `WMS_PRINT_OUTBOUND_ORDER_TOTALS` | 计划包数合计、计划重量（吨）合计、已确认实发包数合计、已确认实发重量（吨）合计 |
| `v_print_outbound_trip_header` | `WMS_PRINT_OUTBOUND_TRIP_HEADER` | 出库单号、货主名称、收货方名称、客户联系人、联系电话、收货地址、仓库显示名称、趟次序号、本次业务日期、车号、本趟柜号、趟次状态 |
| `v_print_outbound_trip_lines` | `WMS_PRINT_OUTBOUND_TRIP_LINES` | 行号、商品显示名称、规格型号、批号、等级、实发包数、实发件数、实发重量（千克）、实发重量（吨）、合同号、行备注 |
| `v_print_outbound_trip_pieces` | `WMS_PRINT_OUTBOUND_TRIP_PIECES` | 商品显示名称、规格型号、批号、等级、单件重量（千克）、件数、汇总重量（千克）、汇总重量（吨） |
| `v_print_outbound_trip_pieces_totals` | `WMS_PRINT_OUTBOUND_TRIP_PIECES`（聚合） | 件数合计、汇总重量（千克）合计、汇总重量（吨）合计 |
| `v_print_outbound_trip_totals` | `WMS_PRINT_OUTBOUND_TRIP_TOTALS` | 实发包数合计、实发件数合计、实发重量（千克）合计、实发重量（吨）合计 |
| `v_print_statement_header` | `WMS_PRINT_STATEMENT_HEADER` | 月单号、货主名称、业务月份、版本号、版本状态、入库包数合计、入库重量（吨）合计、出库包数合计、出库重量（吨）合计、更正原因、生成时间、生成人 |
| `v_print_statement_lines` | `WMS_PRINT_STATEMENT_LINES` | 业务日期、方向、来源单号、趟次序号、车号、仓库显示名称、收货方名称、商品显示名称、规格型号、批号、等级、包数、吨数、事实/更正类型、更正原因 |
| `v_print_statement_changes` | `WMS_PRINT_STATEMENT_CHANGES` | 差额序号、差额类型、方向、来源单号、车号、业务日期、变更前包数、变更前吨数、变更后包数、变更后吨数、差额包数、差额吨数、更正原因 |
| `v_print_public` | `WMS_PRINT_PUBLIC` | 打印时间、打印人显示名、补打标记、补打次数、补打原因、水印文案、显示货主名称、显示收货方名称 |
| `v_print_report` | `WMS_PRINT_REPORT`（JSON_TABLE 展开 `数据[]`） | 报表名称、查询范围、导出时间、行数、列、行数据（每行数据为 JSON，供六报表模板按列投影） |

> 模板对 `实收重量（千克）` 等字段使用安全别名（如 `实收重量千克`）作为 Jimu `fieldName`，`fieldText` 保留合同中文名；WMS 检查时按 `jimuFieldAlias` 映射。详见 `docs/references/print-templates/README.md`。

## 5. Jimu 数据集配置

- 数据源：MySQL8，连接串指向打印库，账号用 `provision-readonly.ts` 创建的只读账号；须通过 Jimu `testConnection`。
- 数据集 SQL 示例（只查视图、只选中文列）：

```sql
SELECT 入库单号, 单据类型, 货主名称, 入库业务日期, 仓库显示名称, 车号,
       入库柜号, 来货单号, 备注, 单据状态, 确认时间
FROM v_print_inbound_header
WHERE snapshot_key = '${snapshot_key}'
ORDER BY seq
```

- 参数：`snapshot_key`（中文名「快照编号」）；WMS 在导出请求 `queryParam` 中只传 32 位小写十六进制 key。
- 禁止：查询 `print_job_snapshots`/业务表/账号表；显示 `snapshot_key`/`seq`；把数据库账号或连接串写入模板/前端/日志。

## 6. 本地验证结果（B9-5，2026-12-19）

隔离临时库 `maozhi_test_b95…` + loopback JimuReport 2.3.0（配置 C：登录开启、WARN 日志、独立上传目录），证据 `.local/evidence/b9-5/`：

- `03-e3-e4-e5-real-jimu.txt`：`testConnection` 成功；模板数据集 SQL 通过只读账号查询视图成功并返回中文字段；`print_job_snapshots`/`inbound_receipts`/`owner`/`operation_log` 全部 `SELECT command denied`；有效 key 导出 60 行，过期 key、无效 32-hex key、`OR`/`UNION` 注入 key 均 0 行（仍返回带表头的 PDF，需 WMS 在调用前做 key 白名单/任务校验）。
- `02-wms-real-jimu-check.txt`：WMS 真实 Jimu 校验/发布入库（26 字段）、送货单（31 字段）、套打（31 字段 + 图片引用指纹）模板成功；WMS 真实入库任务通过 Jimu 只读视图导出 44,553 bytes PDF（`%PDF-`、2 页含 60 行数据与合计）。
- `01-templates-local-jimu.txt` / `import-render-result.json`：6 个模板/样张渲染，第 2 页重复表头、末页合计、无旧称。

**边界**：以上仅本地隔离验证；E1/E2 生产部署、HTTPS/反代、登录开启、部署密钥与真实账号仍 pending；B9-0 不写成通过；实体套打定位/纸张测量另行验收。
- **R2 模板补齐（2026-12-19）**：`v_print_report` 用于六份报表 XLSX 模板（`reports.*.xlsx.json`）：`WMS_REPORT_META` 取报表名称/查询范围/导出时间/行数，`WMS_REPORT_ROWS` 按报表列合同展开 `行数据` JSON 并转换数值；在隔离库和本机 Jimu 2.3.0 真实导出六份 XLSX（均 200/OOXML MIME/PK 头、每份 5 数据行、列头齐全）。`outbound-order.adapted.json` 用 `v_print_outbound_order_*`，`statement.adapted.json` 用 `v_print_statement_*`；详见 `.local/b9-5-r2.md`、`.local/evidence/b9-5-r2/`。**B9-0 未通过、E1/E2/E9 与实体套打仍为残余。**
