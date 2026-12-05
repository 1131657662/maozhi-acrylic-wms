-- 042（P3-3a）单据行批次/等级/计量模式/件重验收 SQL（只读）。
-- 迁移后执行：除标注「信息项」外全部应为 0；库存/流水计数与合计只做对照，本批不改变库存聚合。
-- 第 10 组是 B 收口（042 按 B、A 归 P3-3b 前置）的批次归属四类异常：入库/出库分别计数 + 逐行清单。
-- 等级依附批次（无批号=无等级）：§2 校验 CHECK、§4 校验「有等级但无批次」为 0。

-- 1 结构：入库行 5 列、出库行 4 列（出库不存件重明细，实发件重来自发货桶层 P3-3b/P4）
SELECT table_name,column_name,column_type,is_nullable,column_default FROM information_schema.columns
WHERE table_schema=DATABASE() AND table_name IN ('inbound_lines','outbound_lines')
  AND column_name IN ('batch_id','batch_no_snapshot','grade','measure_mode','piece_weights_json')
ORDER BY table_name,ordinal_position;

-- 2 约束与索引（FK 只保证批次存在；货主+商品一致性由服务端校验，见第 4/10 组）
SELECT constraint_name,constraint_type FROM information_schema.table_constraints
WHERE table_schema=DATABASE() AND table_name IN ('inbound_lines','outbound_lines')
  AND constraint_name IN ('inbound_line_batch_fk','outbound_line_batch_fk',
    'inbound_line_measure_mode_chk','outbound_line_measure_mode_chk',
    'inbound_line_grade_batch_chk','outbound_line_grade_batch_chk')
ORDER BY constraint_name;
SELECT table_name,index_name,column_name FROM information_schema.statistics
WHERE table_schema=DATABASE() AND index_name IN ('inbound_line_batch','outbound_line_batch')
ORDER BY table_name;

-- 3 存量回填：measure_mode 非空且值域合法（期望 0 行不合法；回填值 = package_tonne）；
--   批次可选、等级依附批次，存量两者都为空；也允许「有批次但按包/吨」。
SELECT
  (SELECT COUNT(*) FROM inbound_lines WHERE measure_mode IS NULL) AS inbound_mode_null,
  (SELECT COUNT(*) FROM outbound_lines WHERE measure_mode IS NULL) AS outbound_mode_null,
  (SELECT COUNT(*) FROM inbound_lines WHERE measure_mode NOT IN ('package_tonne','piece_weight')) AS inbound_mode_invalid,
  (SELECT COUNT(*) FROM outbound_lines WHERE measure_mode NOT IN ('package_tonne','piece_weight')) AS outbound_mode_invalid;

-- 4 批次归属与等级依附（期望全 0）：批次必须存在、属于单据货主、属于该行商品；
--   等级不得是空串；有等级必须有批次（无批号=无等级，库层 CHECK 兜底）。
SELECT
  (SELECT COUNT(*) FROM inbound_lines l LEFT JOIN product_batches b ON b.id=l.batch_id
    WHERE l.batch_id IS NOT NULL AND b.id IS NULL) AS inbound_batch_orphan,
  (SELECT COUNT(*) FROM outbound_lines l LEFT JOIN product_batches b ON b.id=l.batch_id
    WHERE l.batch_id IS NOT NULL AND b.id IS NULL) AS outbound_batch_orphan,
  (SELECT COUNT(*) FROM inbound_lines l JOIN inbound_receipts r ON r.id=l.receipt_id JOIN product_batches b ON b.id=l.batch_id
    WHERE b.owner_code<>r.owner_code) AS inbound_batch_owner_mismatch,
  (SELECT COUNT(*) FROM outbound_lines l JOIN outbound_orders o ON o.id=l.order_id JOIN product_batches b ON b.id=l.batch_id
    WHERE b.owner_code<>o.owner_code) AS outbound_batch_owner_mismatch,
  (SELECT COUNT(*) FROM inbound_lines l JOIN master_products p ON p.code=l.product_code JOIN product_batches b ON b.id=l.batch_id
    WHERE b.product_id<>p.id) AS inbound_batch_product_mismatch,
  (SELECT COUNT(*) FROM outbound_lines l JOIN master_products p ON p.code=l.product_code JOIN product_batches b ON b.id=l.batch_id
    WHERE b.product_id<>p.id) AS outbound_batch_product_mismatch,
  (SELECT COUNT(*) FROM inbound_lines WHERE grade='') AS inbound_grade_empty,
  (SELECT COUNT(*) FROM outbound_lines WHERE grade='') AS outbound_grade_empty,
  (SELECT COUNT(*) FROM inbound_lines WHERE grade IS NOT NULL AND batch_id IS NULL) AS inbound_grade_without_batch,
  (SELECT COUNT(*) FROM outbound_lines WHERE grade IS NOT NULL AND batch_id IS NULL) AS outbound_grade_without_batch,
  (SELECT COUNT(*) FROM inbound_lines WHERE batch_id IS NOT NULL AND batch_no_snapshot IS NULL) AS inbound_batch_no_snapshot_missing,
  (SELECT COUNT(*) FROM outbound_lines WHERE batch_id IS NOT NULL AND batch_no_snapshot IS NULL) AS outbound_batch_no_snapshot_missing;

-- 5 计量模式字段组合（期望全 0）：
--    按件重行必须带件重明细、件数=包数、合计=总重量；按包/吨行不得带件重明细。
--    批次是可选维度：件重行允许 batch_id 为空（未分批），不在此判错。
SELECT
  (SELECT COUNT(*) FROM inbound_lines WHERE measure_mode='piece_weight'
    AND JSON_LENGTH(COALESCE(piece_weights_json,JSON_ARRAY()))=0) AS piece_weights_missing,
  (SELECT COUNT(*) FROM inbound_lines WHERE measure_mode='piece_weight'
    AND JSON_LENGTH(COALESCE(piece_weights_json,JSON_ARRAY()))<>packages) AS piece_count_mismatch,
  (SELECT COUNT(*) FROM inbound_lines WHERE measure_mode='package_tonne'
    AND JSON_LENGTH(COALESCE(piece_weights_json,JSON_ARRAY()))>0) AS package_mode_has_piece_weights;

-- 6 件重明细元素值域（期望 0）：正整数、100 克整数倍、单件 ≤ 2,000 kg
SELECT COUNT(*) AS piece_weight_element_invalid FROM inbound_lines l,
  JSON_TABLE(COALESCE(l.piece_weights_json,JSON_ARRAY()),'$[*]' COLUMNS(grams BIGINT PATH '$')) j
WHERE l.measure_mode='piece_weight'
  AND (j.grams IS NULL OR j.grams<=0 OR j.grams%100<>0 OR j.grams>2000000);

-- 7 件重合计 = 总重量（期望 0）
SELECT COUNT(*) AS piece_weight_sum_mismatch FROM inbound_lines l
WHERE l.measure_mode='piece_weight'
  AND l.weight_tonnes*1000000 <> (
    SELECT COALESCE(SUM(j.grams),0) FROM JSON_TABLE(COALESCE(l.piece_weights_json,JSON_ARRAY()),'$[*]'
      COLUMNS(grams BIGINT PATH '$')) j
  );

-- 8 库存与流水对照（迁移前后逐项相等；本批不改变库存聚合与扣减口径）
SELECT 'stock' k,COUNT(*) c FROM stock_aggregate
UNION ALL SELECT 'stock_journal',COUNT(*) FROM stock_journal
UNION ALL SELECT 'inbound_receipts',COUNT(*) FROM inbound_receipts
UNION ALL SELECT 'inbound_lines',COUNT(*) FROM inbound_lines
UNION ALL SELECT 'outbound_orders',COUNT(*) FROM outbound_orders
UNION ALL SELECT 'outbound_lines',COUNT(*) FROM outbound_lines
ORDER BY k;
SELECT COALESCE(SUM(packages),0) AS packages,COALESCE(SUM(weight_tonnes),0) AS tonnes FROM stock_aggregate;

-- 9 信息项：计量模式与批次使用分布
SELECT 'inbound' AS kind,measure_mode,COUNT(*) AS line_count FROM inbound_lines GROUP BY measure_mode
UNION ALL SELECT 'outbound',measure_mode,COUNT(*) FROM outbound_lines GROUP BY measure_mode;
SELECT 'inbound' AS kind,COUNT(DISTINCT batch_id) AS batches_used FROM inbound_lines WHERE batch_id IS NOT NULL
UNION ALL SELECT 'outbound',COUNT(DISTINCT batch_id) FROM outbound_lines WHERE batch_id IS NOT NULL;

-- 10 B 收口：批次归属四类异常（入库/出库两表分别计数，期望全 0；逐行清单见 10.2）
--    「清 NULL」不算修复：异常只在 batch_id IS NOT NULL 的行上统计；NULL=未分批（合法维度，不计异常）。
--    本文件是唯一验收口径：入库建单、出库建单/编辑与后续导入/脚本必须复用同一组校验（服务端
--    document-lines/measure.ts 的 resolveLineBatch；数据侧用本组 SQL 复核）。
SELECT 'inbound' AS table_name,COUNT(*) AS batch_lines FROM inbound_lines WHERE batch_id IS NOT NULL
UNION ALL SELECT 'outbound',COUNT(*) FROM outbound_lines WHERE batch_id IS NOT NULL;

-- 10.1 四类异常各自计数（每表四类分别 = 0）：
--    batch_missing=批次不存在；product_not_unique=行商品不能唯一定位；
--    product_mismatch=批次与行商品不符；owner_mismatch=批次与单头货主不符。
SELECT 'inbound' AS table_name,
  (SELECT COUNT(*) FROM inbound_lines l LEFT JOIN product_batches b ON b.id=l.batch_id
    WHERE l.batch_id IS NOT NULL AND b.id IS NULL) AS batch_missing,
  (SELECT COUNT(*) FROM inbound_lines l
    WHERE l.batch_id IS NOT NULL AND (SELECT COUNT(*) FROM master_products p
      WHERE p.code=l.product_code AND p.source_del_flag=0)<>1) AS product_not_unique,
  (SELECT COUNT(*) FROM inbound_lines l
    JOIN master_products p ON p.code=l.product_code AND p.source_del_flag=0
    JOIN product_batches b ON b.id=l.batch_id
    WHERE b.product_id<>p.id) AS product_mismatch,
  (SELECT COUNT(*) FROM inbound_lines l JOIN inbound_receipts r ON r.id=l.receipt_id
    JOIN product_batches b ON b.id=l.batch_id
    WHERE b.owner_code<>r.owner_code) AS owner_mismatch
UNION ALL
SELECT 'outbound' AS table_name,
  (SELECT COUNT(*) FROM outbound_lines l LEFT JOIN product_batches b ON b.id=l.batch_id
    WHERE l.batch_id IS NOT NULL AND b.id IS NULL),
  (SELECT COUNT(*) FROM outbound_lines l
    WHERE l.batch_id IS NOT NULL AND (SELECT COUNT(*) FROM master_products p
      WHERE p.code=l.product_code AND p.source_del_flag=0)<>1),
  (SELECT COUNT(*) FROM outbound_lines l
    JOIN master_products p ON p.code=l.product_code AND p.source_del_flag=0
    JOIN product_batches b ON b.id=l.batch_id
    WHERE b.product_id<>p.id),
  (SELECT COUNT(*) FROM outbound_lines l JOIN outbound_orders o ON o.id=l.order_id
    JOIN product_batches b ON b.id=l.batch_id
    WHERE b.owner_code<>o.owner_code);

-- 10.2 逐行异常清单（期望 0 行；四类分别列出，便于人工核对与后续导入脚本复用）
SELECT 'inbound' AS table_name,'batch_missing' AS anomaly_kind,l.id AS line_id,
  l.product_code AS product_code,l.batch_id AS batch_id
FROM inbound_lines l LEFT JOIN product_batches b ON b.id=l.batch_id
WHERE l.batch_id IS NOT NULL AND b.id IS NULL
UNION ALL
SELECT 'inbound','product_not_unique',l.id,l.product_code,l.batch_id FROM inbound_lines l
WHERE l.batch_id IS NOT NULL AND (SELECT COUNT(*) FROM master_products p
  WHERE p.code=l.product_code AND p.source_del_flag=0)<>1
UNION ALL
SELECT 'inbound','product_mismatch',l.id,l.product_code,l.batch_id FROM inbound_lines l
JOIN master_products p ON p.code=l.product_code AND p.source_del_flag=0
JOIN product_batches b ON b.id=l.batch_id WHERE b.product_id<>p.id
UNION ALL
SELECT 'inbound','owner_mismatch',l.id,l.product_code,l.batch_id FROM inbound_lines l
JOIN inbound_receipts r ON r.id=l.receipt_id JOIN product_batches b ON b.id=l.batch_id
WHERE b.owner_code<>r.owner_code
UNION ALL
SELECT 'outbound','batch_missing',l.id,l.product_code,l.batch_id FROM outbound_lines l
LEFT JOIN product_batches b ON b.id=l.batch_id
WHERE l.batch_id IS NOT NULL AND b.id IS NULL
UNION ALL
SELECT 'outbound','product_not_unique',l.id,l.product_code,l.batch_id FROM outbound_lines l
WHERE l.batch_id IS NOT NULL AND (SELECT COUNT(*) FROM master_products p
  WHERE p.code=l.product_code AND p.source_del_flag=0)<>1
UNION ALL
SELECT 'outbound','product_mismatch',l.id,l.product_code,l.batch_id FROM outbound_lines l
JOIN master_products p ON p.code=l.product_code AND p.source_del_flag=0
JOIN product_batches b ON b.id=l.batch_id WHERE b.product_id<>p.id
UNION ALL
SELECT 'outbound','owner_mismatch',l.id,l.product_code,l.batch_id FROM outbound_lines l
JOIN outbound_orders o ON o.id=l.order_id JOIN product_batches b ON b.id=l.batch_id
WHERE b.owner_code<>o.owner_code;
