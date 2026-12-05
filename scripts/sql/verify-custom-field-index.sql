-- 038（P2-5）自定义字段搜索索引与回填任务验收 SQL（只读）。迁移后执行。
-- 前置：036 字段定义、037 对象表 custom_fields。除标注「信息项」外全部应为 0。

-- 1 结构：索引表列与主键（object_type + object_id + field_key 唯一）。
SELECT COUNT(*) AS index_columns FROM information_schema.columns
WHERE table_schema=DATABASE() AND table_name='custom_field_index'
  AND column_name IN ('object_type','object_id','field_key','value_text','value_number','value_date','value_bool','updated_at');
SELECT index_name,GROUP_CONCAT(column_name ORDER BY seq_in_index) AS columns_used
FROM information_schema.statistics
WHERE table_schema=DATABASE() AND table_name='custom_field_index'
GROUP BY index_name ORDER BY index_name;
SELECT constraint_name FROM information_schema.table_constraints
WHERE table_schema=DATABASE() AND table_name='custom_field_index' AND constraint_type='CHECK'
ORDER BY constraint_name;

-- 2 回填任务表：列、唯一键（一字段一行）、状态 CHECK。
SELECT COUNT(*) AS job_columns FROM information_schema.columns
WHERE table_schema=DATABASE() AND table_name='custom_field_index_jobs'
  AND column_name IN ('id','object_type','field_key','status','total','processed','attempts','error',
    'requested_by','created_at','started_at','finished_at','updated_at');
SELECT index_name,GROUP_CONCAT(column_name ORDER BY seq_in_index) AS columns_used
FROM information_schema.statistics
WHERE table_schema=DATABASE() AND table_name='custom_field_index_jobs'
GROUP BY index_name ORDER BY index_name;

-- 3 数据完整性（期望全部 0）。
SELECT
  (SELECT COUNT(*) FROM custom_field_index
    WHERE object_type NOT IN ('inbound_header','inbound_line','outbound_header','outbound_line','product','batch','owner'))
    AS invalid_object_type,
  (SELECT COUNT(*) FROM custom_field_index WHERE field_key NOT REGEXP '^[a-z][a-z0-9_]{1,39}$') AS invalid_field_key,
  -- 一行只能有一个值列非空（布尔 false 存 0，仍算非空）。
  (SELECT COUNT(*) FROM custom_field_index
    WHERE (value_text IS NOT NULL) + (value_number IS NOT NULL) + (value_date IS NOT NULL)
      + (value_bool IS NOT NULL) <> 1) AS invalid_value_shape,
  (SELECT COUNT(*) FROM custom_field_index_jobs
    WHERE status NOT IN ('queued','running','succeeded','failed')) AS invalid_job_status,
  (SELECT COUNT(*) FROM custom_field_index_jobs WHERE processed<0 OR total<0 OR processed>total) AS invalid_progress,
  (SELECT COUNT(*) FROM (SELECT object_type,field_key FROM custom_field_index_jobs
    GROUP BY object_type,field_key HAVING COUNT(*)>1) j) AS duplicate_jobs;

-- 4 只索引 searchable 字段（期望 0）：索引里出现不可搜索/无定义/停用的字段即违规。
SELECT COUNT(*) AS indexed_non_searchable
FROM custom_field_index i
LEFT JOIN custom_field_defs d ON d.object_type=i.object_type AND d.field_key=i.field_key
WHERE d.id IS NULL OR d.searchable=0 OR d.active=0;

-- 5 回填完成度（信息项）：可搜索字段应全部成功；pending/failed 需在验收记录里列明原因。
SELECT d.object_type,d.field_key,COALESCE(j.status,'pending') AS index_state,
  COALESCE(j.total,0) AS total,COALESCE(j.processed,0) AS processed,j.error
FROM custom_field_defs d
LEFT JOIN custom_field_index_jobs j ON j.object_type=d.object_type AND j.field_key=d.field_key
WHERE d.searchable=1 ORDER BY d.object_type,d.sort_order,d.field_key;

-- 6 信息项：索引行数按对象类型/字段。
SELECT object_type,field_key,COUNT(*) AS rows_indexed
FROM custom_field_index GROUP BY object_type,field_key ORDER BY object_type,field_key;

-- 7 信息项：P2-5 不碰库存/单据；迁移前后逐项应相等。
SELECT 'stock' k,COUNT(*) c FROM stock_aggregate
UNION ALL SELECT 'stock_journal',COUNT(*) FROM stock_journal
UNION ALL SELECT 'inbound_receipts',COUNT(*) FROM inbound_receipts
UNION ALL SELECT 'outbound_orders',COUNT(*) FROM outbound_orders
ORDER BY k;
SELECT COALESCE(SUM(packages),0) AS packages,COALESCE(SUM(weight_tonnes),0) AS tonnes FROM stock_aggregate;
