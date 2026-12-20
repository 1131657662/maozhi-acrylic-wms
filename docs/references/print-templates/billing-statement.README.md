# 计费账单 B9 打印模板（`billing.statement.print` / `billing_statement`）

本目录新增的是**计费批 B9 扩展**，不改变 B9 首期 13 入口历史事实，也不表示 B9-0、生产部署或实体套打已通过。

- 模板：`billing-statement.adapted.json`（基于既有 B9 适配 JSON 结构重制；仅绑定 `WMS_PRINT_BILLING_*` 与既有 `WMS_PRINT_PUBLIC`，无真实客户数据/真实金额）。
- 清单：`billing-statement.manifest.json`（模板 key/按钮/任务类型/合同版本/文件 SHA-256、数据集清单、校验边界）。
- 只读视图：`billing-statement.readonly-views.sql`（部署方在 063/064 后执行并仅向积木只读账号授予这些视图 SELECT；只暴露 24h 临时打印快照，不暴露业务表/内部持久快照/内部备注/内部价格 ID）。`WMS_PRINT_PUBLIC` 复用既有 `v_print_public`，本文件不改既有视图。

## 数据合同 `billing_statement.v1`

WMS 仅从 `billing_invoice_snapshots.public_snapshot_json` 投影以下数据集（不含 `internal_snapshot_json`）：

- `WMS_PRINT_BILLING_HEADER`：费用单号、版本号、版本状态、存货方、仓库范围、计费月份范围、算法版本、精度、分合仓、可见分项合计、最终舍入差额、最终应收、原应收、本次差额、更正原因、确认时间。
- `WMS_PRINT_BILLING_SUMMARY`：仓库名称、月份、费用分项、数量、单位、单价、金额（可见 2 位展示）。
- `WMS_PRINT_BILLING_DETAIL`：仓库名称、月份、业务日期、明细类型、项目、单据编号、数量、单位、单价、金额、说明（仓储吨天/包库随单月租/装卸/装柜/附加费公开明细）。
- `WMS_PRINT_BILLING_EXTRA`：原发生日、归属月、名称、对外说明、金额（补收/调整公开说明；内部备注不导出）。
- `WMS_PRINT_BILLING_WAREHOUSES`：仓库名称、小计金额。
- `WMS_PRINT_PUBLIC`：沿用 B9 打印时间/操作人/补打信息/水印。

模板设计在汇总/核对明细之外，明确绑定 `WMS_PRINT_BILLING_EXTRA` 的 5 个字段（原发生日、归属月、名称、对外说明、金额）与 `WMS_PRINT_BILLING_WAREHOUSES` 的 2 个字段（仓库名称、小计金额），字段合同覆盖 41 项。装柜核对中的柜号核对键按 ISO 字母数字/连字符输出（去除空白），原始业务柜号（含允许的空格）保留在受控 note 与公开快照 `businessContainerNo` 中，不丢失显示含义。

API 未确认/不存在的费用单版本拒绝创建任务；一律异步 `202 { jobId }`；重试复用原任务/快照/模板发布版本，补打新建关联任务并必填原因。模板仅允许 PDF，不提供 XLSX；公式核对 Excel 走独立的 `GET /billing/invoices/:id/export.xlsx` 与 `billing-check-standard-monthly@1.1.0`，两者不互代。

## 验证边界

已完成静态合同/模板 JSON/只读 SQL 白名单检查与本仓库 B9 任务/快照/发布流程集成测试；并在本机隔离 JimuReport 2.3.0 + 一次性隔离 MySQL 上重新导入模板：41 项字段全部通过、发布 v1 成功（数据合同 `billing_statement.v1`）、验证任务子项类型落库、真实导出 `billing-statement-real-jimu.pdf`（58,766 bytes / 2 页 / 含正式单号与应收 397.00 / 内部备注哨兵 0）及补打 `billing-statement-reprint.pdf`（58,930 bytes / 2 页 / 同一模板发布版本）。证据位于 `.local/evidence/billing-print/` 与 `.local/evidence/billing-repair/`（不进 Git）。独立验证组复跑、生产部署、实体套打仍为后续门禁，不写通过。
