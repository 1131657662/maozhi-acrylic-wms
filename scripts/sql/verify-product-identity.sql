-- 034（P2-1）商品/SKU 身份验收 SQL（只读）。迁移后执行，除标注「信息项」外全部应为 0。
-- 前置：032（master_owners）与 033 已应用；迁移前先备份并对库存做一次逐仓逐货主逐商品快照，
-- 迁移后用同一查询比对包数/吨数差必须为 0（见 P2_SPEC §4.3）。

-- 1 结构与身份列
SELECT COUNT(*) AS identity_columns FROM information_schema.columns
WHERE table_schema=DATABASE() AND table_name='master_products'
  AND column_name IN ('id','owner_code','external_code','unit');
SELECT is_nullable FROM information_schema.columns
WHERE table_schema=DATABASE() AND table_name='master_products' AND column_name IN ('id','owner_code');
SELECT index_name,GROUP_CONCAT(column_name ORDER BY seq_in_index) AS columns_used
FROM information_schema.statistics
WHERE table_schema=DATABASE() AND table_name='master_products'
  AND index_name IN ('product_identity_uq','product_sku_identity_uq','product_external_code_uq','product_owner_list')
GROUP BY index_name;
SELECT COUNT(*) AS product_owner_fk FROM information_schema.table_constraints
WHERE table_schema=DATABASE() AND constraint_type='FOREIGN KEY' AND constraint_name='product_owner_fk';

-- 2 回填完整性（期望全 0）
SELECT
  (SELECT COUNT(*) FROM master_products WHERE id IS NULL) AS id_null,
  (SELECT COUNT(*) FROM master_products WHERE owner_code IS NULL) AS owner_null,
  (SELECT COUNT(*) FROM (SELECT id FROM master_products GROUP BY id HAVING COUNT(*)>1) d) AS id_duplicate,
  (SELECT COUNT(*) FROM master_products p LEFT JOIN master_owners o ON o.code=p.owner_code WHERE o.code IS NULL) AS owner_orphan;

-- 3 SKU 身份（同货主同品名同规格；历史行可能没有规格，NULL 不参与唯一键，单列为信息项）
SELECT COUNT(*) AS sku_duplicate_groups FROM (
  SELECT owner_code,name,model FROM master_products
  WHERE model IS NOT NULL GROUP BY owner_code,name,model HAVING COUNT(*)>1
) d;
SELECT COUNT(*) AS sku_duplicate_groups_empty_model FROM (
  SELECT owner_code,name FROM master_products WHERE model IS NULL GROUP BY owner_code,name HAVING COUNT(*)>1
) d;

-- 4 外部编码（空值不参与唯一，允许重复空值）
SELECT COUNT(*) AS external_code_duplicate_groups FROM (
  SELECT owner_code,external_code FROM master_products
  WHERE external_code IS NOT NULL GROUP BY owner_code,external_code HAVING COUNT(*)>1
) d;

-- 5 034 的重复清单（迁移成功时应为空；被拒绝时这里给出待用户处理的清单）
SELECT COUNT(*) AS duplicate_report_rows FROM product_sku_duplicate_report;
SELECT * FROM product_sku_duplicate_report ORDER BY owner_code,name,model;

-- 6 单位与编码口径（信息项：编码是内部别名，新商品 code=id，历史商品保留原编码）
SELECT SUM(id=code) AS code_is_identity, SUM(id<>code) AS legacy_code_kept FROM master_products;
SELECT unit,COUNT(*) FROM master_products GROUP BY unit;

-- 7 库存与单据计数（迁移前后逐项相等）
SELECT 'stock' k,COUNT(*) c FROM stock_aggregate
UNION ALL SELECT 'stock_journal',COUNT(*) FROM stock_journal
UNION ALL SELECT 'inbound_receipts',COUNT(*) FROM inbound_receipts
UNION ALL SELECT 'inbound_lines',COUNT(*) FROM inbound_lines
UNION ALL SELECT 'outbound_orders',COUNT(*) FROM outbound_orders
UNION ALL SELECT 'outbound_lines',COUNT(*) FROM outbound_lines
UNION ALL SELECT 'products',COUNT(*) FROM master_products
ORDER BY k;
SELECT COALESCE(SUM(packages),0) AS packages,COALESCE(SUM(weight_tonnes),0) AS tonnes FROM stock_aggregate;
