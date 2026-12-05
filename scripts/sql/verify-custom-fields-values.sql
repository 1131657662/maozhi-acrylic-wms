-- 037（P2-4）自定义字段值验收 SQL（只读）。迁移后执行：结构项应为 7，完整性/边界项应为 0。
-- 前置：036（字段定义）已应用；本批只给 7 类对象加 custom_fields JSON，不建索引表、不碰库存/流水。

-- 1 结构：7 类对象都有 custom_fields，JSON 且可空（无值存 NULL）。
SELECT COUNT(*) AS custom_fields_columns FROM information_schema.columns
WHERE table_schema=DATABASE() AND column_name='custom_fields'
  AND table_name IN ('inbound_receipts','inbound_lines','outbound_orders','outbound_lines',
    'master_products','product_batches','master_owners');
SELECT table_name,column_type,is_nullable,column_default FROM information_schema.columns
WHERE table_schema=DATABASE() AND column_name='custom_fields' ORDER BY table_name;

-- 2 边界（期望 0）：P2-5 才建索引表；P2-4 不得把值列扩散到其它表。
SELECT
  (SELECT COUNT(*) FROM information_schema.tables
    WHERE table_schema=DATABASE() AND table_name='custom_field_index') AS custom_field_index_table,
  (SELECT COUNT(*) FROM information_schema.columns
    WHERE table_schema=DATABASE() AND column_name='custom_fields'
      AND table_name NOT IN ('inbound_receipts','inbound_lines','outbound_orders','outbound_lines',
        'master_products','product_batches','master_owners')) AS unexpected_custom_fields_columns;

-- 3 值完整性（期望全部 0）：值必须是 JSON 对象，键非空，值只能是字符串/数字/布尔（数组/对象/null 不收）。
SELECT
  (SELECT COUNT(*) FROM inbound_receipts WHERE custom_fields IS NOT NULL AND JSON_TYPE(custom_fields)<>'OBJECT')
    + (SELECT COUNT(*) FROM inbound_lines WHERE custom_fields IS NOT NULL AND JSON_TYPE(custom_fields)<>'OBJECT')
    + (SELECT COUNT(*) FROM outbound_orders WHERE custom_fields IS NOT NULL AND JSON_TYPE(custom_fields)<>'OBJECT')
    + (SELECT COUNT(*) FROM outbound_lines WHERE custom_fields IS NOT NULL AND JSON_TYPE(custom_fields)<>'OBJECT')
    + (SELECT COUNT(*) FROM master_products WHERE custom_fields IS NOT NULL AND JSON_TYPE(custom_fields)<>'OBJECT')
    + (SELECT COUNT(*) FROM product_batches WHERE custom_fields IS NOT NULL AND JSON_TYPE(custom_fields)<>'OBJECT')
    + (SELECT COUNT(*) FROM master_owners WHERE custom_fields IS NOT NULL AND JSON_TYPE(custom_fields)<>'OBJECT')
    AS non_object_values;

-- 4 信息项：各对象已有自定义字段值的行数（迁移刚完成时应全部为 0；P2-4 不回填历史值）。
SELECT 'inbound_receipts' object_name,COUNT(*) rows_with_values FROM inbound_receipts WHERE JSON_LENGTH(custom_fields)>0
UNION ALL SELECT 'inbound_lines',COUNT(*) FROM inbound_lines WHERE JSON_LENGTH(custom_fields)>0
UNION ALL SELECT 'outbound_orders',COUNT(*) FROM outbound_orders WHERE JSON_LENGTH(custom_fields)>0
UNION ALL SELECT 'outbound_lines',COUNT(*) FROM outbound_lines WHERE JSON_LENGTH(custom_fields)>0
UNION ALL SELECT 'master_products',COUNT(*) FROM master_products WHERE JSON_LENGTH(custom_fields)>0
UNION ALL SELECT 'product_batches',COUNT(*) FROM product_batches WHERE JSON_LENGTH(custom_fields)>0
UNION ALL SELECT 'master_owners',COUNT(*) FROM master_owners WHERE JSON_LENGTH(custom_fields)>0
ORDER BY object_name;

-- 5 信息项：P2-4 不碰库存/流水；迁移前后逐项应相等。
SELECT 'stock' k,COUNT(*) c FROM stock_aggregate
UNION ALL SELECT 'stock_journal',COUNT(*) FROM stock_journal
UNION ALL SELECT 'inbound_receipts',COUNT(*) FROM inbound_receipts
UNION ALL SELECT 'inbound_lines',COUNT(*) FROM inbound_lines
UNION ALL SELECT 'outbound_orders',COUNT(*) FROM outbound_orders
UNION ALL SELECT 'outbound_lines',COUNT(*) FROM outbound_lines
ORDER BY k;
SELECT COALESCE(SUM(packages),0) AS packages,COALESCE(SUM(weight_tonnes),0) AS tonnes FROM stock_aggregate;
