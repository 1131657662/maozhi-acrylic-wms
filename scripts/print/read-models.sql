-- B9-5 R-03：受限打印快照只读视图（MySQL 8 / MySQL 8.0.21+）。
-- 由 DBA/部署在打印迁移（063_print）之后执行；可用 scripts/print/provision-readonly.ts 应用并授权。
-- 安全边界：
--   1) 视图只读取 print_job_snapshots 中下列白名单数据集，不读取任何业务表、用户表、权限表；
--   2) 仅暴露 24h 临时快照（expires_at > 当前 UTC 且 < 9000-01-01），不暴露 WMS 内部持久业务副本（到期 9999）；
--   3) 只读账号只授予这些视图的 SELECT（见 provision-readonly.ts / docs/api/PRINT_B9_READONLY_VIEWS.md），
--      不授予 print_job_snapshots 或任何业务表权限；视图为 SQL SECURITY DEFINER，由定义者读取底层表；
--   4) snapshot_key 仍作为 SQL 过滤列暴露给数据集 SQL（WHERE snapshot_key='${snapshot_key}'），
--      但模板数据集只应 SELECT 中文字段，不得把 snapshot_key/seq 显示到纸面或工作台字段列表。
-- 本文件无密码/账号/连接信息；可重复执行（DROP VIEW IF EXISTS + CREATE VIEW）。

DROP VIEW IF EXISTS v_print_inbound_header;
CREATE SQL SECURITY DEFINER VIEW v_print_inbound_header AS
SELECT
  s.snapshot_key AS snapshot_key,
  s.row_no AS seq,
  NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."入库单号"')), 'null') AS `入库单号`,
  NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."单据类型"')), 'null') AS `单据类型`,
  NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."货主名称"')), 'null') AS `货主名称`,
  NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."入库业务日期"')), 'null') AS `入库业务日期`,
  NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."仓库显示名称"')), 'null') AS `仓库显示名称`,
  NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."车号"')), 'null') AS `车号`,
  NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."入库柜号"')), 'null') AS `入库柜号`,
  NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."来货单号"')), 'null') AS `来货单号`,
  NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."备注"')), 'null') AS `备注`,
  NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."单据状态"')), 'null') AS `单据状态`,
  NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."确认时间"')), 'null') AS `确认时间`
FROM print_job_snapshots s
WHERE s.dataset = 'WMS_PRINT_INBOUND_HEADER'
  AND s.expires_at > UTC_TIMESTAMP(3)
  AND s.expires_at < '9000-01-01 00:00:00';

DROP VIEW IF EXISTS v_print_inbound_lines;
CREATE SQL SECURITY DEFINER VIEW v_print_inbound_lines AS
SELECT
  s.snapshot_key AS snapshot_key,
  s.row_no AS seq,
  CAST(NULLIF(NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."行号"')), 'null'), '—') AS SIGNED) AS `行号`,
  NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."商品显示名称"')), 'null') AS `商品显示名称`,
  NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."规格型号"')), 'null') AS `规格型号`,
  NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."批号"')), 'null') AS `批号`,
  NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."等级"')), 'null') AS `等级`,
  NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."计量方式"')), 'null') AS `计量方式`,
  CAST(NULLIF(NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."实收包数"')), 'null'), '—') AS SIGNED) AS `实收包数`,
  CAST(NULLIF(NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."实收件数"')), 'null'), '—') AS SIGNED) AS `实收件数`,
  CAST(NULLIF(NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."实收重量（千克）"')), 'null'), '—') AS DECIMAL(18,4)) AS `实收重量（千克）`,
  CAST(NULLIF(NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."实收重量（吨）"')), 'null'), '—') AS DECIMAL(18,4)) AS `实收重量（吨）`,
  NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."行备注"')), 'null') AS `行备注`
FROM print_job_snapshots s
WHERE s.dataset = 'WMS_PRINT_INBOUND_LINES'
  AND s.expires_at > UTC_TIMESTAMP(3)
  AND s.expires_at < '9000-01-01 00:00:00'
ORDER BY s.snapshot_key, s.row_no;

DROP VIEW IF EXISTS v_print_inbound_totals;
CREATE SQL SECURITY DEFINER VIEW v_print_inbound_totals AS
SELECT
  s.snapshot_key AS snapshot_key,
  s.row_no AS seq,
  CAST(NULLIF(NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."实收包数合计"')), 'null'), '—') AS SIGNED) AS `实收包数合计`,
  CAST(NULLIF(NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."实收件数合计"')), 'null'), '—') AS SIGNED) AS `实收件数合计`,
  CAST(NULLIF(NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."实收重量（千克）合计"')), 'null'), '—') AS DECIMAL(18,4)) AS `实收重量（千克）合计`,
  CAST(NULLIF(NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."实收重量（吨）合计"')), 'null'), '—') AS DECIMAL(18,4)) AS `实收重量（吨）合计`
FROM print_job_snapshots s
WHERE s.dataset = 'WMS_PRINT_INBOUND_TOTALS'
  AND s.expires_at > UTC_TIMESTAMP(3)
  AND s.expires_at < '9000-01-01 00:00:00';

DROP VIEW IF EXISTS v_print_outbound_order_header;
CREATE SQL SECURITY DEFINER VIEW v_print_outbound_order_header AS
SELECT
  s.snapshot_key AS snapshot_key,
  s.row_no AS seq,
  NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."出库单号"')), 'null') AS `出库单号`,
  NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."单据类型"')), 'null') AS `单据类型`,
  NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."货主名称"')), 'null') AS `货主名称`,
  NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."收货方名称"')), 'null') AS `收货方名称`,
  NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."仓库显示名称"')), 'null') AS `仓库显示名称`,
  NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."车号"')), 'null') AS `车号`,
  NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."计划柜号"')), 'null') AS `计划柜号`,
  NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."单据状态"')), 'null') AS `单据状态`,
  NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."业务日期"')), 'null') AS `业务日期`,
  NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."备注"')), 'null') AS `备注`
FROM print_job_snapshots s
WHERE s.dataset = 'WMS_PRINT_OUTBOUND_ORDER_HEADER'
  AND s.expires_at > UTC_TIMESTAMP(3)
  AND s.expires_at < '9000-01-01 00:00:00';

DROP VIEW IF EXISTS v_print_outbound_order_lines;
CREATE SQL SECURITY DEFINER VIEW v_print_outbound_order_lines AS
SELECT
  s.snapshot_key AS snapshot_key,
  s.row_no AS seq,
  CAST(NULLIF(NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."行号"')), 'null'), '—') AS SIGNED) AS `行号`,
  NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."商品显示名称"')), 'null') AS `商品显示名称`,
  NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."规格型号"')), 'null') AS `规格型号`,
  NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."批号"')), 'null') AS `批号`,
  NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."等级"')), 'null') AS `等级`,
  NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."计量方式"')), 'null') AS `计量方式`,
  CAST(NULLIF(NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."计划包数"')), 'null'), '—') AS SIGNED) AS `计划包数`,
  CAST(NULLIF(NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."计划重量（吨）"')), 'null'), '—') AS DECIMAL(18,4)) AS `计划重量（吨）`,
  CAST(NULLIF(NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."已确认实发包数"')), 'null'), '—') AS SIGNED) AS `已确认实发包数`,
  CAST(NULLIF(NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."已确认实发重量（吨）"')), 'null'), '—') AS DECIMAL(18,4)) AS `已确认实发重量（吨）`,
  NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."合同号"')), 'null') AS `合同号`,
  NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."行备注"')), 'null') AS `行备注`
FROM print_job_snapshots s
WHERE s.dataset = 'WMS_PRINT_OUTBOUND_ORDER_LINES'
  AND s.expires_at > UTC_TIMESTAMP(3)
  AND s.expires_at < '9000-01-01 00:00:00'
ORDER BY s.snapshot_key, s.row_no;

DROP VIEW IF EXISTS v_print_outbound_order_totals;
CREATE SQL SECURITY DEFINER VIEW v_print_outbound_order_totals AS
SELECT
  s.snapshot_key AS snapshot_key,
  s.row_no AS seq,
  CAST(NULLIF(NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."计划包数合计"')), 'null'), '—') AS SIGNED) AS `计划包数合计`,
  CAST(NULLIF(NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."计划重量（吨）合计"')), 'null'), '—') AS DECIMAL(18,4)) AS `计划重量（吨）合计`,
  CAST(NULLIF(NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."已确认实发包数合计"')), 'null'), '—') AS SIGNED) AS `已确认实发包数合计`,
  CAST(NULLIF(NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."已确认实发重量（吨）合计"')), 'null'), '—') AS DECIMAL(18,4)) AS `已确认实发重量（吨）合计`
FROM print_job_snapshots s
WHERE s.dataset = 'WMS_PRINT_OUTBOUND_ORDER_TOTALS'
  AND s.expires_at > UTC_TIMESTAMP(3)
  AND s.expires_at < '9000-01-01 00:00:00';

DROP VIEW IF EXISTS v_print_outbound_trip_header;
CREATE SQL SECURITY DEFINER VIEW v_print_outbound_trip_header AS
SELECT
  s.snapshot_key AS snapshot_key,
  s.row_no AS seq,
  NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."出库单号"')), 'null') AS `出库单号`,
  NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."货主名称"')), 'null') AS `货主名称`,
  NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."收货方名称"')), 'null') AS `收货方名称`,
  NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."客户联系人"')), 'null') AS `客户联系人`,
  NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."联系电话"')), 'null') AS `联系电话`,
  NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."收货地址"')), 'null') AS `收货地址`,
  NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."仓库显示名称"')), 'null') AS `仓库显示名称`,
  CAST(NULLIF(NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."趟次序号"')), 'null'), '—') AS SIGNED) AS `趟次序号`,
  NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."本次业务日期"')), 'null') AS `本次业务日期`,
  NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."车号"')), 'null') AS `车号`,
  NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."本趟柜号"')), 'null') AS `本趟柜号`,
  NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."趟次状态"')), 'null') AS `趟次状态`
FROM print_job_snapshots s
WHERE s.dataset = 'WMS_PRINT_OUTBOUND_TRIP_HEADER'
  AND s.expires_at > UTC_TIMESTAMP(3)
  AND s.expires_at < '9000-01-01 00:00:00';

DROP VIEW IF EXISTS v_print_outbound_trip_lines;
CREATE SQL SECURITY DEFINER VIEW v_print_outbound_trip_lines AS
SELECT
  s.snapshot_key AS snapshot_key,
  s.row_no AS seq,
  CAST(NULLIF(NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."行号"')), 'null'), '—') AS SIGNED) AS `行号`,
  NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."商品显示名称"')), 'null') AS `商品显示名称`,
  NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."规格型号"')), 'null') AS `规格型号`,
  NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."批号"')), 'null') AS `批号`,
  NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."等级"')), 'null') AS `等级`,
  CAST(NULLIF(NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."实发包数"')), 'null'), '—') AS SIGNED) AS `实发包数`,
  CAST(NULLIF(NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."实发件数"')), 'null'), '—') AS SIGNED) AS `实发件数`,
  CAST(NULLIF(NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."实发重量（千克）"')), 'null'), '—') AS DECIMAL(18,4)) AS `实发重量（千克）`,
  CAST(NULLIF(NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."实发重量（吨）"')), 'null'), '—') AS DECIMAL(18,4)) AS `实发重量（吨）`,
  NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."合同号"')), 'null') AS `合同号`,
  NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."行备注"')), 'null') AS `行备注`
FROM print_job_snapshots s
WHERE s.dataset = 'WMS_PRINT_OUTBOUND_TRIP_LINES'
  AND s.expires_at > UTC_TIMESTAMP(3)
  AND s.expires_at < '9000-01-01 00:00:00'
ORDER BY s.snapshot_key, s.row_no;

DROP VIEW IF EXISTS v_print_outbound_trip_pieces;
CREATE SQL SECURITY DEFINER VIEW v_print_outbound_trip_pieces AS
SELECT
  s.snapshot_key AS snapshot_key,
  s.row_no AS seq,
  NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."商品显示名称"')), 'null') AS `商品显示名称`,
  NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."规格型号"')), 'null') AS `规格型号`,
  NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."批号"')), 'null') AS `批号`,
  NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."等级"')), 'null') AS `等级`,
  CAST(NULLIF(NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."单件重量（千克）"')), 'null'), '—') AS DECIMAL(18,4)) AS `单件重量（千克）`,
  CAST(NULLIF(NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."件数"')), 'null'), '—') AS SIGNED) AS `件数`,
  CAST(NULLIF(NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."汇总重量（千克）"')), 'null'), '—') AS DECIMAL(18,4)) AS `汇总重量（千克）`,
  CAST(NULLIF(NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."汇总重量（吨）"')), 'null'), '—') AS DECIMAL(18,4)) AS `汇总重量（吨）`
FROM print_job_snapshots s
WHERE s.dataset = 'WMS_PRINT_OUTBOUND_TRIP_PIECES'
  AND s.expires_at > UTC_TIMESTAMP(3)
  AND s.expires_at < '9000-01-01 00:00:00'
ORDER BY s.snapshot_key, s.row_no;

DROP VIEW IF EXISTS v_print_outbound_trip_pieces_totals;
CREATE SQL SECURITY DEFINER VIEW v_print_outbound_trip_pieces_totals AS
SELECT
  s.snapshot_key AS snapshot_key,
  1 AS seq,
  CAST(SUM(CAST(NULLIF(NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."件数"')), 'null'), '—') AS SIGNED)) AS SIGNED) AS `件数合计`,
  CAST(SUM(CAST(NULLIF(NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."汇总重量（千克）"')), 'null'), '—') AS DECIMAL(18,4))) AS DECIMAL(18,4)) AS `汇总重量（千克）合计`,
  CAST(SUM(CAST(NULLIF(NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."汇总重量（吨）"')), 'null'), '—') AS DECIMAL(18,4))) AS DECIMAL(18,4)) AS `汇总重量（吨）合计`
FROM print_job_snapshots s
WHERE s.dataset = 'WMS_PRINT_OUTBOUND_TRIP_PIECES'
  AND s.expires_at > UTC_TIMESTAMP(3)
  AND s.expires_at < '9000-01-01 00:00:00'
GROUP BY s.snapshot_key;

DROP VIEW IF EXISTS v_print_outbound_trip_totals;
CREATE SQL SECURITY DEFINER VIEW v_print_outbound_trip_totals AS
SELECT
  s.snapshot_key AS snapshot_key,
  s.row_no AS seq,
  CAST(NULLIF(NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."实发包数合计"')), 'null'), '—') AS SIGNED) AS `实发包数合计`,
  CAST(NULLIF(NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."实发件数合计"')), 'null'), '—') AS SIGNED) AS `实发件数合计`,
  CAST(NULLIF(NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."实发重量（千克）合计"')), 'null'), '—') AS DECIMAL(18,4)) AS `实发重量（千克）合计`,
  CAST(NULLIF(NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."实发重量（吨）合计"')), 'null'), '—') AS DECIMAL(18,4)) AS `实发重量（吨）合计`
FROM print_job_snapshots s
WHERE s.dataset = 'WMS_PRINT_OUTBOUND_TRIP_TOTALS'
  AND s.expires_at > UTC_TIMESTAMP(3)
  AND s.expires_at < '9000-01-01 00:00:00';

DROP VIEW IF EXISTS v_print_statement_header;
CREATE SQL SECURITY DEFINER VIEW v_print_statement_header AS
SELECT
  s.snapshot_key AS snapshot_key,
  s.row_no AS seq,
  NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."月单号"')), 'null') AS `月单号`,
  NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."货主名称"')), 'null') AS `货主名称`,
  NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."业务月份"')), 'null') AS `业务月份`,
  CAST(NULLIF(NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."版本号"')), 'null'), '—') AS SIGNED) AS `版本号`,
  NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."版本状态"')), 'null') AS `版本状态`,
  CAST(NULLIF(NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."入库包数合计"')), 'null'), '—') AS SIGNED) AS `入库包数合计`,
  CAST(NULLIF(NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."入库重量（吨）合计"')), 'null'), '—') AS DECIMAL(18,4)) AS `入库重量（吨）合计`,
  CAST(NULLIF(NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."出库包数合计"')), 'null'), '—') AS SIGNED) AS `出库包数合计`,
  CAST(NULLIF(NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."出库重量（吨）合计"')), 'null'), '—') AS DECIMAL(18,4)) AS `出库重量（吨）合计`,
  NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."更正原因"')), 'null') AS `更正原因`,
  NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."生成时间"')), 'null') AS `生成时间`,
  NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."生成人"')), 'null') AS `生成人`
FROM print_job_snapshots s
WHERE s.dataset = 'WMS_PRINT_STATEMENT_HEADER'
  AND s.expires_at > UTC_TIMESTAMP(3)
  AND s.expires_at < '9000-01-01 00:00:00';

DROP VIEW IF EXISTS v_print_statement_lines;
CREATE SQL SECURITY DEFINER VIEW v_print_statement_lines AS
SELECT
  s.snapshot_key AS snapshot_key,
  s.row_no AS seq,
  NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."业务日期"')), 'null') AS `业务日期`,
  NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."方向"')), 'null') AS `方向`,
  NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."来源单号"')), 'null') AS `来源单号`,
  CAST(NULLIF(NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."趟次序号"')), 'null'), '—') AS SIGNED) AS `趟次序号`,
  NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."车号"')), 'null') AS `车号`,
  NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."仓库显示名称"')), 'null') AS `仓库显示名称`,
  NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."收货方名称"')), 'null') AS `收货方名称`,
  NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."商品显示名称"')), 'null') AS `商品显示名称`,
  NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."规格型号"')), 'null') AS `规格型号`,
  NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."批号"')), 'null') AS `批号`,
  NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."等级"')), 'null') AS `等级`,
  CAST(NULLIF(NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."包数"')), 'null'), '—') AS SIGNED) AS `包数`,
  CAST(NULLIF(NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."吨数"')), 'null'), '—') AS DECIMAL(18,4)) AS `吨数`,
  NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."事实/更正类型"')), 'null') AS `事实/更正类型`,
  NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."更正原因"')), 'null') AS `更正原因`
FROM print_job_snapshots s
WHERE s.dataset = 'WMS_PRINT_STATEMENT_LINES'
  AND s.expires_at > UTC_TIMESTAMP(3)
  AND s.expires_at < '9000-01-01 00:00:00'
ORDER BY s.snapshot_key, s.row_no;

DROP VIEW IF EXISTS v_print_statement_changes;
CREATE SQL SECURITY DEFINER VIEW v_print_statement_changes AS
SELECT
  s.snapshot_key AS snapshot_key,
  s.row_no AS seq,
  CAST(NULLIF(NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."差额序号"')), 'null'), '—') AS SIGNED) AS `差额序号`,
  NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."差额类型"')), 'null') AS `差额类型`,
  NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."方向"')), 'null') AS `方向`,
  NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."来源单号"')), 'null') AS `来源单号`,
  NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."车号"')), 'null') AS `车号`,
  NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."业务日期"')), 'null') AS `业务日期`,
  CAST(NULLIF(NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."变更前包数"')), 'null'), '—') AS SIGNED) AS `变更前包数`,
  CAST(NULLIF(NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."变更前吨数"')), 'null'), '—') AS DECIMAL(18,4)) AS `变更前吨数`,
  CAST(NULLIF(NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."变更后包数"')), 'null'), '—') AS SIGNED) AS `变更后包数`,
  CAST(NULLIF(NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."变更后吨数"')), 'null'), '—') AS DECIMAL(18,4)) AS `变更后吨数`,
  CAST(NULLIF(NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."差额包数"')), 'null'), '—') AS SIGNED) AS `差额包数`,
  CAST(NULLIF(NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."差额吨数"')), 'null'), '—') AS DECIMAL(18,4)) AS `差额吨数`,
  NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."更正原因"')), 'null') AS `更正原因`
FROM print_job_snapshots s
WHERE s.dataset = 'WMS_PRINT_STATEMENT_CHANGES'
  AND s.expires_at > UTC_TIMESTAMP(3)
  AND s.expires_at < '9000-01-01 00:00:00'
ORDER BY s.snapshot_key, s.row_no;

DROP VIEW IF EXISTS v_print_public;
CREATE SQL SECURITY DEFINER VIEW v_print_public AS
SELECT
  s.snapshot_key AS snapshot_key,
  s.row_no AS seq,
  NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."打印时间"')), 'null') AS `打印时间`,
  NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."打印人显示名"')), 'null') AS `打印人显示名`,
  NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."补打标记"')), 'null') AS `补打标记`,
  CAST(NULLIF(NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."补打次数"')), 'null'), '—') AS SIGNED) AS `补打次数`,
  NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."补打原因"')), 'null') AS `补打原因`,
  NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."水印文案"')), 'null') AS `水印文案`,
  NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."显示货主名称"')), 'null') AS `显示货主名称`,
  NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."显示收货方名称"')), 'null') AS `显示收货方名称`
FROM print_job_snapshots s
WHERE s.dataset = 'WMS_PRINT_PUBLIC'
  AND s.expires_at > UTC_TIMESTAMP(3)
  AND s.expires_at < '9000-01-01 00:00:00';

DROP VIEW IF EXISTS v_print_report;
CREATE SQL SECURITY DEFINER VIEW v_print_report AS
SELECT
  s.snapshot_key AS snapshot_key,
  jt.ord AS seq,
  NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."报表名称"')), 'null') AS `报表名称`,
  NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."查询范围"')), 'null') AS `查询范围`,
  NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."导出时间"')), 'null') AS `导出时间`,
  CAST(NULLIF(NULLIF(JSON_UNQUOTE(JSON_EXTRACT(s.payload_json, '$."行数"')), 'null'), '—') AS SIGNED) AS `行数`,
  JSON_EXTRACT(s.payload_json, '$."列"') AS `列`,
  jt.row_json AS `行数据`
FROM print_job_snapshots s
JOIN JSON_TABLE(
  s.payload_json,
  '$.数据[*]' COLUMNS(ord FOR ORDINALITY, row_json JSON PATH '$')
) jt
WHERE s.dataset = 'WMS_PRINT_REPORT'
  AND s.expires_at > UTC_TIMESTAMP(3)
  AND s.expires_at < '9000-01-01 00:00:00';
