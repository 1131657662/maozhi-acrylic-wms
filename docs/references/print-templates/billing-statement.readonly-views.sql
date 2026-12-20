-- B9 计费账单只读视图（MySQL 8.0.21+）。由 DBA/部署在063/064后执行；只暴露24h内临时打印快照，不暴露业务表或内部持久快照。
-- 只读账号仅授予这些视图 SELECT；SQL SECURITY DEFINER 由定义者读取 print_job_snapshots。

DROP VIEW IF EXISTS v_print_billing_header;
CREATE SQL SECURITY DEFINER VIEW v_print_billing_header AS
SELECT s.snapshot_key AS snapshot_key, s.row_no AS seq,
  NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."费用单号"')), 'null') AS `费用单号`,
  NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."版本号"')), 'null') AS `版本号`,
  NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."版本状态"')), 'null') AS `版本状态`,
  NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."存货方"')), 'null') AS `存货方`,
  NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."仓库范围"')), 'null') AS `仓库范围`,
  NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."计费月份范围"')), 'null') AS `计费月份范围`,
  NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."算法版本"')), 'null') AS `算法版本`,
  NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."精度"')), 'null') AS `精度`,
  NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."分合仓"')), 'null') AS `分合仓`,
  NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."可见分项合计"')), 'null') AS `可见分项合计`,
  NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."最终舍入差额"')), 'null') AS `最终舍入差额`,
  NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."最终应收"')), 'null') AS `最终应收`,
  NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."原应收"')), 'null') AS `原应收`,
  NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."本次差额"')), 'null') AS `本次差额`,
  NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."更正原因"')), 'null') AS `更正原因`,
  NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."确认时间"')), 'null') AS `确认时间`
FROM print_job_snapshots s
WHERE s.dataset='WMS_PRINT_BILLING_HEADER' AND s.expires_at > UTC_TIMESTAMP(3) AND s.expires_at < '9000-01-01 00:00:00';

DROP VIEW IF EXISTS v_print_billing_summary;
CREATE SQL SECURITY DEFINER VIEW v_print_billing_summary AS
SELECT s.snapshot_key AS snapshot_key, s.row_no AS seq,
  NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."仓库名称"')), 'null') AS `仓库名称`,
  NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."月份"')), 'null') AS `月份`,
  NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."费用分项"')), 'null') AS `费用分项`,
  NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."数量"')), 'null') AS `数量`,
  NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."单位"')), 'null') AS `单位`,
  NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."单价"')), 'null') AS `单价`,
  NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."金额"')), 'null') AS `金额`
FROM print_job_snapshots s
WHERE s.dataset='WMS_PRINT_BILLING_SUMMARY' AND s.expires_at > UTC_TIMESTAMP(3) AND s.expires_at < '9000-01-01 00:00:00';

DROP VIEW IF EXISTS v_print_billing_detail;
CREATE SQL SECURITY DEFINER VIEW v_print_billing_detail AS
SELECT s.snapshot_key AS snapshot_key, s.row_no AS seq,
  NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."仓库名称"')), 'null') AS `仓库名称`,
  NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."月份"')), 'null') AS `月份`,
  NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."业务日期"')), 'null') AS `业务日期`,
  NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."明细类型"')), 'null') AS `明细类型`,
  NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."项目"')), 'null') AS `项目`,
  NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."单据编号"')), 'null') AS `单据编号`,
  NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."数量"')), 'null') AS `数量`,
  NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."单位"')), 'null') AS `单位`,
  NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."单价"')), 'null') AS `单价`,
  NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."金额"')), 'null') AS `金额`,
  NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."说明"')), 'null') AS `说明`
FROM print_job_snapshots s
WHERE s.dataset='WMS_PRINT_BILLING_DETAIL' AND s.expires_at > UTC_TIMESTAMP(3) AND s.expires_at < '9000-01-01 00:00:00';

DROP VIEW IF EXISTS v_print_billing_extra;
CREATE SQL SECURITY DEFINER VIEW v_print_billing_extra AS
SELECT s.snapshot_key AS snapshot_key, s.row_no AS seq,
  NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."原发生日"')), 'null') AS `原发生日`,
  NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."归属月"')), 'null') AS `归属月`,
  NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."名称"')), 'null') AS `名称`,
  NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."对外说明"')), 'null') AS `对外说明`,
  NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."金额"')), 'null') AS `金额`
FROM print_job_snapshots s
WHERE s.dataset='WMS_PRINT_BILLING_EXTRA' AND s.expires_at > UTC_TIMESTAMP(3) AND s.expires_at < '9000-01-01 00:00:00';

DROP VIEW IF EXISTS v_print_billing_warehouses;
CREATE SQL SECURITY DEFINER VIEW v_print_billing_warehouses AS
SELECT s.snapshot_key AS snapshot_key, s.row_no AS seq,
  NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."仓库名称"')), 'null') AS `仓库名称`,
  NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."小计金额"')), 'null') AS `小计金额`
FROM print_job_snapshots s
WHERE s.dataset='WMS_PRINT_BILLING_WAREHOUSES' AND s.expires_at > UTC_TIMESTAMP(3) AND s.expires_at < '9000-01-01 00:00:00';

-- WMS_PRINT_PUBLIC 继续复用既有 v_print_public（B9-5 R-03），不重复定义。
-- 发布前由有权限的部署步骤执行本文件；本仓库不在运行时自动建视图。
