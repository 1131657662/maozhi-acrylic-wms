-- 035（P2-2）批次主数据验收 SQL（只读）。迁移后执行，除标注「信息项」外全部应为 0。
-- 前置：034（商品 UUID/货主）已应用。迁移前后各取一次库存与单据计数，逐项相等（P2 不碰库存）。

-- 1 结构与身份列（期望 8 列：id/owner_code/product_id/batch_no/production_date/origin_place/active/memo）
SELECT COUNT(*) AS batch_columns FROM information_schema.columns
WHERE table_schema=DATABASE() AND table_name='product_batches'
  AND column_name IN ('id','owner_code','product_id','batch_no','production_date','origin_place','active','memo');
SELECT column_name,column_type,is_nullable FROM information_schema.columns
WHERE table_schema=DATABASE() AND table_name='product_batches' ORDER BY ordinal_position;

-- 2 唯一键与索引（期望 batch_identity_uq 的三列顺序 = owner_code,product_id,batch_no）
SELECT index_name,GROUP_CONCAT(column_name ORDER BY seq_in_index) AS columns_used
FROM information_schema.statistics
WHERE table_schema=DATABASE() AND table_name='product_batches'
  AND index_name IN ('batch_identity_uq','batch_product_list','batch_owner_list','batch_production_date')
GROUP BY index_name;
-- 复合外键兜底：master_products(owner_code,id) 唯一键 + 两个外键
SELECT index_name,GROUP_CONCAT(column_name ORDER BY seq_in_index) AS columns_used
FROM information_schema.statistics
WHERE table_schema=DATABASE() AND table_name='master_products'
  AND index_name='product_owner_identity_uq'
GROUP BY index_name;
SELECT constraint_name FROM information_schema.table_constraints
WHERE table_schema=DATABASE() AND table_name='product_batches' AND constraint_type='FOREIGN KEY'
ORDER BY constraint_name;

-- 3 数据完整性（期望全 0）
SELECT
  (SELECT COUNT(*) FROM (SELECT owner_code,product_id,batch_no FROM product_batches
    GROUP BY owner_code,product_id,batch_no HAVING COUNT(*)>1) d) AS batch_duplicate_groups,
  (SELECT COUNT(*) FROM product_batches WHERE owner_code IS NULL OR batch_no IS NULL OR id IS NULL) AS required_null,
  (SELECT COUNT(*) FROM product_batches b LEFT JOIN master_owners o ON o.code=b.owner_code WHERE o.code IS NULL) AS owner_orphan,
  (SELECT COUNT(*) FROM product_batches b LEFT JOIN master_products p ON p.id=b.product_id WHERE p.id IS NULL) AS product_orphan,
  (SELECT COUNT(*) FROM product_batches b JOIN master_products p ON p.id=b.product_id
    WHERE p.owner_code<>b.owner_code) AS owner_mismatch,
  (SELECT COUNT(*) FROM product_batches WHERE active NOT IN (0,1)) AS active_invalid;

-- 4 等级与单据行边界（P2 不做，期望 0）
SELECT COUNT(*) AS grade_column_on_batch FROM information_schema.columns
WHERE table_schema=DATABASE() AND table_name='product_batches' AND column_name IN ('grade','batch_id');
SELECT COUNT(*) AS batch_id_on_document_lines FROM information_schema.columns
WHERE table_schema=DATABASE() AND column_name='batch_id'
  AND table_name IN ('inbound_lines','outbound_lines');

-- 5 信息项：按货主/启用状态分布
SELECT owner_code,active,COUNT(*) AS batches FROM product_batches GROUP BY owner_code,active ORDER BY owner_code,active;

-- 6 库存与单据计数（迁移前后逐项相等；P2-2 不写单据行、不碰库存）
SELECT 'stock' k,COUNT(*) c FROM stock_aggregate
UNION ALL SELECT 'stock_journal',COUNT(*) FROM stock_journal
UNION ALL SELECT 'inbound_receipts',COUNT(*) FROM inbound_receipts
UNION ALL SELECT 'inbound_lines',COUNT(*) FROM inbound_lines
UNION ALL SELECT 'outbound_orders',COUNT(*) FROM outbound_orders
UNION ALL SELECT 'outbound_lines',COUNT(*) FROM outbound_lines
UNION ALL SELECT 'products',COUNT(*) FROM master_products
ORDER BY k;
SELECT COALESCE(SUM(packages),0) AS packages,COALESCE(SUM(weight_tonnes),0) AS tonnes FROM stock_aggregate;
