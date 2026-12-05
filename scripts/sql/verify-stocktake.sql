-- Local MySQL 3307 only. Full per-line proof; zero differences must have no journal.
-- 分层（P3-3b2b1）：聚合层盘点只用 stocktake_snapshots/readings/发现行；
-- 桶层盘点只用 stocktake_bucket_snapshots/readings，流水按完整桶键对账。
-- 本文件是 E2E 验收资产：两个 spec 同库顺序执行时，桶层盘点的桶流水不能再被
-- 聚合层 query3 计成 mismatch（F1；旧资产缺口，非产品回归）。
SELECT t.id AS stocktake_id,t.number,s.product_code,s.packages AS snapshot_packages,s.weight_tonnes AS snapshot_tonnes,
 r.packages AS actual_packages,r.weight_tonnes AS actual_tonnes,
 r.packages-s.packages AS expected_packages_delta,r.weight_tonnes-s.weight_tonnes AS expected_tonnes_delta,
 COUNT(j.id) AS journal_count,COALESCE(SUM(j.packages_delta),0) AS journal_packages_delta,COALESCE(SUM(j.tonnes_delta),0) AS journal_tonnes_delta,
 (r.packages IS NOT NULL AND r.packages-s.packages=COALESCE(SUM(j.packages_delta),0)
 AND r.weight_tonnes-s.weight_tonnes=COALESCE(SUM(j.tonnes_delta),0)
 AND COUNT(j.id)=IF(r.packages=s.packages AND r.weight_tonnes=s.weight_tonnes,0,1)) AS balanced
FROM stocktakes t JOIN stocktake_snapshots s ON s.stocktake_id=t.id
JOIN stocktake_readings r ON r.stocktake_id=s.stocktake_id AND r.product_code=s.product_code
LEFT JOIN stock_journal j ON j.operation_id=t.operation_id AND j.warehouse_code=t.warehouse_code AND j.product_code=s.product_code
WHERE t.status='completed'
GROUP BY t.id,t.number,s.product_code,s.packages,s.weight_tonnes,r.packages,r.weight_tonnes
ORDER BY t.id,s.product_code;

-- Discoveries have an independent zero baseline and must also own exactly one journal per nonzero difference.
SELECT t.id AS stocktake_id,t.number,d.product_code,0 AS snapshot_packages,0 AS snapshot_tonnes,
 d.packages AS actual_packages,CAST(d.weight_grams/1000000 AS DECIMAL(12,4)) AS actual_tonnes,
 COUNT(j.id) AS journal_count,
 (d.packages=COALESCE(SUM(j.packages_delta),0)
 AND d.weight_grams=COALESCE(SUM(j.tonnes_delta),0)*1000000
 AND COUNT(j.id)=IF(d.packages=0 AND d.weight_grams=0,0,1)) AS balanced
FROM stocktakes t JOIN stocktake_discovery_lines d ON d.stocktake_id=t.id
LEFT JOIN stock_journal j ON j.operation_id=t.operation_id AND j.warehouse_code=t.warehouse_code AND j.product_code=d.product_code
WHERE t.status='completed'
GROUP BY t.id,t.number,d.product_code,d.packages,d.weight_grams
ORDER BY t.id,d.product_code;

-- Every difference journal preserves exact before/after values and operation provenance.
SELECT COUNT(*) AS mismatches FROM stocktakes t JOIN inventory_operations o ON o.id=t.operation_id
JOIN stock_journal j ON j.operation_id=o.id
LEFT JOIN stocktake_snapshots s ON s.stocktake_id=t.id AND s.product_code=j.product_code
LEFT JOIN stocktake_readings r ON r.stocktake_id=t.id AND r.product_code=j.product_code
LEFT JOIN stocktake_discovery_lines d ON d.stocktake_id=t.id AND d.product_code=j.product_code
WHERE t.inventory_layer='aggregate' AND (
  o.operation_type<>'stocktake.post' OR o.target_id<>t.id OR CHAR_LENGTH(TRIM(o.reason))=0
  OR (s.product_code IS NULL AND d.id IS NULL) OR (s.product_code IS NOT NULL AND d.id IS NOT NULL)
  OR j.warehouse_code<>t.warehouse_code
  OR (s.product_code IS NOT NULL AND (r.packages IS NULL
    OR j.packages_before<>s.packages OR j.tonnes_before<>s.weight_tonnes
    OR j.packages_after<>r.packages OR j.tonnes_after<>r.weight_tonnes))
  OR (d.id IS NOT NULL AND (d.warehouse_code<>t.warehouse_code
    OR j.packages_before<>0 OR j.tonnes_before<>0
    OR j.packages_after<>d.packages OR j.tonnes_after*1000000<>d.weight_grams))
  OR j.packages_after-j.packages_before<>j.packages_delta OR j.tonnes_after-j.tonnes_before<>j.tonnes_delta);

-- 桶层：已完成盘点单的每个完整桶键都必须有读数；差异行恰好一条桶流水，且前后值/差额一致。
SELECT COUNT(*) AS mismatches FROM (
 SELECT t.id,s.owner_code,s.product_id,s.batch_key,s.grade_key,s.piece_weight_grams,
  s.pieces AS snapshot_pieces,r.pieces AS actual_pieces,COUNT(j.id) AS journal_count,
  COALESCE(SUM(j.pieces_delta),0) AS journal_delta,
  (r.pieces IS NOT NULL AND r.pieces-s.pieces=COALESCE(SUM(j.pieces_delta),0)
   AND COUNT(j.id)=IF(r.pieces=s.pieces,0,1)) AS balanced
 FROM stocktakes t
 JOIN stocktake_bucket_snapshots s ON s.stocktake_id=t.id
 JOIN stocktake_bucket_readings r ON r.stocktake_id=s.stocktake_id AND r.owner_code=s.owner_code
  AND r.product_id=s.product_id AND r.batch_key=s.batch_key AND r.grade_key=s.grade_key
  AND r.piece_weight_grams=s.piece_weight_grams
 LEFT JOIN stock_journal j ON j.operation_id=t.operation_id AND j.inventory_layer='bucket'
  AND j.warehouse_code=t.warehouse_code AND j.owner_code=s.owner_code AND j.product_id=s.product_id
  AND IFNULL(j.batch_id,'')=s.batch_key AND IFNULL(j.grade,'')=s.grade_key
  AND j.piece_weight_grams=s.piece_weight_grams
 WHERE t.status='completed' AND t.inventory_layer='bucket'
 GROUP BY t.id,s.owner_code,s.product_id,s.batch_key,s.grade_key,s.piece_weight_grams,s.pieces,r.pieces
) x WHERE NOT (x.balanced=1);

-- 桶层：差异流水必须精确回写完整桶键的前后件数；未变化行不得有桶流水。
SELECT COUNT(*) AS mismatches FROM stocktakes t
JOIN stocktake_bucket_snapshots s ON s.stocktake_id=t.id
JOIN stocktake_bucket_readings r ON r.stocktake_id=s.stocktake_id AND r.owner_code=s.owner_code
 AND r.product_id=s.product_id AND r.batch_key=s.batch_key AND r.grade_key=s.grade_key
 AND r.piece_weight_grams=s.piece_weight_grams
LEFT JOIN stock_journal j ON j.operation_id=t.operation_id AND j.inventory_layer='bucket'
 AND j.warehouse_code=t.warehouse_code AND j.owner_code=s.owner_code AND j.product_id=s.product_id
 AND IFNULL(j.batch_id,'')=s.batch_key AND IFNULL(j.grade,'')=s.grade_key
 AND j.piece_weight_grams=s.piece_weight_grams
WHERE t.status='completed' AND t.inventory_layer='bucket'
 AND ((r.pieces<>s.pieces AND (j.id IS NULL OR j.pieces_before<>s.pieces
   OR j.pieces_after<>r.pieces OR j.pieces_delta<>r.pieces-s.pieces))
  OR (r.pieces=s.pieces AND j.id IS NOT NULL));

-- 桶层流水：完整桶键、件数前后值一致、聚合列/前后值全 0、100g 精度、等级依附批次。
SELECT COUNT(*) AS mismatches FROM stock_journal j
WHERE j.inventory_layer='bucket' AND (j.product_id IS NULL OR j.pieces_delta IS NULL
 OR j.piece_weight_grams IS NULL OR j.pieces_before IS NULL OR j.pieces_after IS NULL
 OR j.packages_delta<>0 OR j.tonnes_delta<>0
 OR j.packages_before<>0 OR j.packages_after<>0 OR j.tonnes_before<>0 OR j.tonnes_after<>0
 OR j.pieces_after-j.pieces_before<>j.pieces_delta OR j.pieces_before<0 OR j.pieces_after<0
 OR j.piece_weight_grams<=0 OR MOD(j.piece_weight_grams,100)<>0
 OR (j.batch_id IS NULL AND j.grade IS NOT NULL)
 OR (j.grade IS NOT NULL AND CHAR_LENGTH(j.grade)=0));

-- 桶层当前余额 = 该完整桶键最后一条桶流水后的件数（影子桶不计）。
-- 只校验「已完成桶层盘点」涉及的桶键：stocktake-buckets/outbound-bucket-ui 等 spec 可能
-- 直接改 stock_buckets.pieces（无流水）模拟并发/出库，全局余额不属于本验收资产；
-- 桶盘点自身的差异守恒/前后值/流水约束仍由上面的 query4/5/6 覆盖。
SELECT COUNT(*) AS mismatches FROM stock_journal j
JOIN stock_buckets b ON b.warehouse_code=j.warehouse_code AND b.owner_code=j.owner_code
 AND b.product_id=j.product_id AND b.batch_key=IFNULL(j.batch_id,'')
 AND b.grade_key=IFNULL(j.grade,'') AND b.piece_weight_grams=j.piece_weight_grams AND b.is_shadow=0
WHERE j.source_del_flag=0 AND j.inventory_layer='bucket'
 AND EXISTS(SELECT 1 FROM stocktakes t JOIN stocktake_bucket_snapshots s ON s.stocktake_id=t.id
  WHERE t.status='completed' AND t.inventory_layer='bucket' AND t.warehouse_code=j.warehouse_code
  AND s.owner_code=j.owner_code AND s.product_id=j.product_id
  AND s.batch_key=IFNULL(j.batch_id,'') AND s.grade_key=IFNULL(j.grade,'')
  AND s.piece_weight_grams=j.piece_weight_grams)
 AND NOT EXISTS(SELECT 1 FROM stock_journal later WHERE later.source_del_flag=0
  AND later.inventory_layer='bucket' AND later.warehouse_code=j.warehouse_code
  AND later.owner_code=j.owner_code AND later.product_id=j.product_id
  AND IFNULL(later.batch_id,'')=IFNULL(j.batch_id,'') AND IFNULL(later.grade,'')=IFNULL(j.grade,'')
  AND later.piece_weight_grams=j.piece_weight_grams AND later.id>j.id)
 AND b.pieces<>j.pieces_after;

-- 桶层盘点单只写桶快照/读数，不写聚合快照/发现行；聚合单不写桶快照。
SELECT COUNT(*) AS mismatches FROM stocktakes t WHERE
 (t.inventory_layer='bucket' AND (
   EXISTS(SELECT 1 FROM stocktake_snapshots s WHERE s.stocktake_id=t.id)
   OR EXISTS(SELECT 1 FROM stocktake_discovery_lines d WHERE d.stocktake_id=t.id)
   OR NOT EXISTS(SELECT 1 FROM stocktake_bucket_snapshots b WHERE b.stocktake_id=t.id)))
 OR (t.inventory_layer='aggregate'
   AND EXISTS(SELECT 1 FROM stocktake_bucket_snapshots b WHERE b.stocktake_id=t.id));

-- Only completed stocktakes own an inventory operation; each owns exactly one post/audit.
SELECT COUNT(*) AS mismatches FROM stocktakes t WHERE
 (t.status='completed' AND (t.operation_id IS NULL
 OR (SELECT COUNT(*) FROM inventory_operations o WHERE o.operation_type='stocktake.post' AND o.target_id=t.id)<>1
 OR (SELECT COUNT(*) FROM operation_log a WHERE a.action='stocktake.post' AND a.target_id=t.id)<>1))
 OR (t.status<>'completed' AND (t.operation_id IS NOT NULL
 OR EXISTS(SELECT 1 FROM inventory_operations o WHERE o.operation_type='stocktake.post' AND o.target_id=t.id)));

-- Closed stocktakes release the persistent pause. Counting stocktakes retain it.
SELECT COUNT(*) AS mismatches FROM stocktakes t LEFT JOIN stocktake_windows w ON w.stocktake_id=t.id
WHERE w.stocktake_id IS NULL OR w.warehouse_code<>t.warehouse_code
 OR (t.status='counting' AND w.released_at IS NOT NULL) OR (t.status<>'counting' AND w.released_at IS NULL);

-- Current balances equal the last fully evidenced journal, regardless of later legitimate operations.
SELECT COUNT(*) AS mismatches FROM stock_journal j
LEFT JOIN stock_aggregate s ON s.warehouse_code=j.warehouse_code AND s.product_code=j.product_code AND s.source_del_flag=0
WHERE j.source_del_flag=0 AND j.operation_id IS NOT NULL AND j.inventory_layer='aggregate'
 AND NOT EXISTS(SELECT 1 FROM stock_journal later WHERE later.warehouse_code=j.warehouse_code
   AND later.product_code=j.product_code AND later.source_del_flag=0 AND later.id>j.id)
 AND (s.product_code IS NULL OR s.packages<>j.packages_after OR s.weight_tonnes<>j.tonnes_after);
