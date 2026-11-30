-- 036（P2-3）自定义字段定义验收 SQL（只读）。迁移后执行，除标注「信息项」外全部应为 0。
-- 前置：035（商品/批次）已应用。P2-3 只建设定表，不建 custom_field_index、不写字段值与单据。

-- 1 结构：16 列；顺序与 036 up 一致。
SELECT COUNT(*) AS field_columns FROM information_schema.columns
WHERE table_schema=DATABASE() AND table_name='custom_field_defs'
  AND column_name IN ('id','object_type','field_key','label','data_type','unit','decimal_places','required',
    'searchable','exportable','options_json','sort_order','active','description','created_at','updated_at');
SELECT column_name,column_type,is_nullable FROM information_schema.columns
WHERE table_schema=DATABASE() AND table_name='custom_field_defs' ORDER BY ordinal_position;

-- 2 唯一键/索引/CHECK：身份 = (object_type,field_key)。
SELECT index_name,GROUP_CONCAT(column_name ORDER BY seq_in_index) AS columns_used
FROM information_schema.statistics
WHERE table_schema=DATABASE() AND table_name='custom_field_defs'
  AND index_name IN ('custom_field_identity_uq','custom_field_list')
GROUP BY index_name;
SELECT constraint_name FROM information_schema.table_constraints
WHERE table_schema=DATABASE() AND table_name='custom_field_defs' AND constraint_type='CHECK'
ORDER BY constraint_name;

-- 3 数据完整性（期望全部 0）。
SELECT
  (SELECT COUNT(*) FROM (SELECT object_type,field_key FROM custom_field_defs
    GROUP BY object_type,field_key HAVING COUNT(*)>1) d) AS duplicate_field_keys,
  (SELECT COUNT(*) FROM custom_field_defs
    WHERE object_type NOT IN ('inbound_header','inbound_line','outbound_header','outbound_line','product','batch','owner'))
    AS invalid_object_type,
  (SELECT COUNT(*) FROM custom_field_defs
    WHERE data_type NOT IN ('text','number','date','select','boolean')) AS invalid_data_type,
  (SELECT COUNT(*) FROM custom_field_defs
    WHERE field_key NOT REGEXP '^[a-z][a-z0-9_]{1,39}$') AS invalid_field_key,
  (SELECT COUNT(*) FROM custom_field_defs
    WHERE (data_type='number' AND (decimal_places IS NULL OR decimal_places NOT BETWEEN 0 AND 6))
       OR (data_type<>'number' AND (decimal_places IS NOT NULL OR unit IS NOT NULL))) AS invalid_number_meta,
  (SELECT COUNT(*) FROM custom_field_defs
    WHERE (data_type='select' AND (options_json IS NULL OR JSON_TYPE(options_json)<>'ARRAY'
      OR JSON_LENGTH(options_json)<1))
       OR (data_type<>'select' AND options_json IS NOT NULL)) AS invalid_options,
  (SELECT COUNT(*) FROM custom_field_defs
    WHERE required NOT IN (0,1) OR searchable NOT IN (0,1) OR exportable NOT IN (0,1) OR active NOT IN (0,1))
    AS invalid_flags,
  (SELECT COUNT(*) FROM custom_field_defs WHERE id IS NULL OR label IS NULL) AS required_null;

-- 4 P2-3 边界：不建索引表、不给对象表加 custom_fields、不写字段值（期望全部 0）。
SELECT
  (SELECT COUNT(*) FROM information_schema.tables
    WHERE table_schema=DATABASE() AND table_name='custom_field_index') AS custom_field_index_table,
  (SELECT COUNT(*) FROM information_schema.columns
    WHERE table_schema=DATABASE() AND column_name='custom_fields'
      AND table_name IN ('inbound_receipts','inbound_lines','outbound_orders','outbound_lines',
        'master_products','product_batches','master_owners')) AS custom_fields_columns;

-- 5 信息项：按对象类型/状态分布。
SELECT object_type,data_type,active,COUNT(*) AS definitions
FROM custom_field_defs GROUP BY object_type,data_type,active ORDER BY object_type,data_type,active;

-- 6 信息项：P2 不碰库存/单据；迁移前后逐项应相等。
SELECT 'stock' k,COUNT(*) c FROM stock
UNION ALL SELECT 'stock_journal',COUNT(*) FROM stock_journal
UNION ALL SELECT 'inbound_receipts',COUNT(*) FROM inbound_receipts
UNION ALL SELECT 'inbound_lines',COUNT(*) FROM inbound_lines
UNION ALL SELECT 'outbound_orders',COUNT(*) FROM outbound_orders
UNION ALL SELECT 'outbound_lines',COUNT(*) FROM outbound_lines
ORDER BY k;
SELECT COALESCE(SUM(packages),0) AS packages,COALESCE(SUM(weight_tonnes),0) AS tonnes FROM stock;
