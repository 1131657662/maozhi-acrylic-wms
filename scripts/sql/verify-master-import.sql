-- 048（P2-6）商品/批次 Excel 导入验收 SQL（只读）。迁移后执行，除标注「信息项」外全部应为 0。
-- 前置：047（桶级盘点）已应用。导入只写 job/rows 与商品/批次/审计，不写单据与库存：
-- 迁移前后取 stock / stock_journal 指纹，逐项相等。

-- 1 结构与主键（期望 2 张表，主键分别为 id 与 (job_id,row_no)）
SELECT table_name FROM information_schema.tables
WHERE table_schema=DATABASE() AND table_name IN ('master_import_jobs','master_import_rows')
ORDER BY table_name;
SELECT table_name,GROUP_CONCAT(column_name ORDER BY seq_in_index) AS primary_columns
FROM information_schema.statistics
WHERE table_schema=DATABASE() AND table_name IN ('master_import_jobs','master_import_rows')
  AND index_name='PRIMARY'
GROUP BY table_name;

-- 2 约束（期望 jobs 5 条 CHECK、rows 6 条 CHECK，共 2 条外键）
SELECT table_name,constraint_name,constraint_type FROM information_schema.table_constraints
WHERE table_schema=DATABASE() AND table_name IN ('master_import_jobs','master_import_rows')
ORDER BY table_name,constraint_type,constraint_name;

-- 3 导入任务与行的一致性（期望全 0）
SELECT
  (SELECT COUNT(*) FROM master_import_jobs WHERE valid_rows + error_rows <> total_rows) AS job_count_mismatch,
  (SELECT COUNT(*) FROM master_import_jobs WHERE status='confirmed' AND (confirmed_at IS NULL OR result_json IS NULL)) AS confirmed_missing_result,
  (SELECT COUNT(*) FROM master_import_jobs WHERE status='previewed' AND (confirmed_at IS NOT NULL OR result_json IS NOT NULL)) AS preview_has_result,
  (SELECT COUNT(*) FROM master_import_jobs WHERE result_json IS NOT NULL AND NOT JSON_VALID(result_json)) AS result_not_json,
  (SELECT COUNT(*) FROM master_import_rows WHERE NOT JSON_VALID(payload_json)) AS payload_not_json,
  (SELECT COUNT(*) FROM master_import_rows WHERE action='error' AND message IS NULL) AS error_without_message,
  (SELECT COUNT(*) FROM master_import_rows WHERE outcome='error' AND outcome_message IS NULL) AS outcome_error_without_message,
  (SELECT COUNT(*) FROM master_import_rows WHERE outcome IS NULL AND job_id IN
    (SELECT id FROM master_import_jobs WHERE status='confirmed')) AS confirmed_row_without_outcome;

-- 4 行统计与逐行结论（期望全 0）：valid/error 计数必须与行表 action 分布一致。
SELECT COUNT(*) AS job_valid_count_mismatch FROM (
  SELECT j.id FROM master_import_jobs j
  LEFT JOIN master_import_rows r ON r.job_id=j.id AND r.action='create'
  GROUP BY j.id,j.valid_rows
  HAVING COUNT(r.row_no) <> j.valid_rows
) t;
SELECT COUNT(*) AS job_error_count_mismatch FROM (
  SELECT j.id FROM master_import_jobs j
  LEFT JOIN master_import_rows r ON r.job_id=j.id AND r.action='error'
  GROUP BY j.id,j.error_rows
  HAVING COUNT(r.row_no) <> j.error_rows
) t;

-- 5 孤儿行 / 未知状态（期望全 0）
SELECT
  (SELECT COUNT(*) FROM master_import_rows r LEFT JOIN master_import_jobs j ON j.id=r.job_id
    WHERE j.id IS NULL) AS orphan_rows,
  (SELECT COUNT(*) FROM master_import_jobs WHERE kind NOT IN ('products','batches')) AS kind_invalid,
  (SELECT COUNT(*) FROM master_import_jobs WHERE status NOT IN ('previewed','confirmed')) AS status_invalid,
  (SELECT COUNT(*) FROM master_import_rows WHERE action NOT IN ('create','error')) AS action_invalid,
  (SELECT COUNT(*) FROM master_import_rows WHERE product_action IS NOT NULL
    AND product_action NOT IN ('create','reuse')) AS product_action_invalid;

-- 6 信息项：按类型/状态分布、过期未确认任务（过期任务允许存在，重新预览时清理）
SELECT kind,status,COUNT(*) AS jobs FROM master_import_jobs GROUP BY kind,status ORDER BY kind,status;
SELECT COUNT(*) AS expired_preview_jobs FROM master_import_jobs
WHERE status='previewed' AND expires_at < UTC_TIMESTAMP(3);

-- 7 库存与单据指纹（迁移 / 导入前后逐项相等；导入不写库存、不建单据）
SELECT 'stock' k,COUNT(*) c FROM stock_aggregate
UNION ALL SELECT 'stock_journal',COUNT(*) FROM stock_journal
UNION ALL SELECT 'inbound_receipts',COUNT(*) FROM inbound_receipts
UNION ALL SELECT 'inbound_lines',COUNT(*) FROM inbound_lines
UNION ALL SELECT 'outbound_orders',COUNT(*) FROM outbound_orders
UNION ALL SELECT 'outbound_lines',COUNT(*) FROM outbound_lines
UNION ALL SELECT 'products',COUNT(*) FROM master_products
UNION ALL SELECT 'product_batches',COUNT(*) FROM product_batches
ORDER BY k;
SELECT COALESCE(SUM(packages),0) AS packages,COALESCE(SUM(weight_tonnes),0) AS tonnes FROM stock_aggregate;
