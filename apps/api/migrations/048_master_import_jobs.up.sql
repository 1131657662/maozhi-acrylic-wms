-- 048 (P2-6) 商品/批次 Excel 导入：预览任务与逐行暂存。
--
-- 范围：只建导入元数据（预览 → 确认 两步式），不写单据、不写库存/流水，
-- 也不改 master_products / product_batches 既有结构；商品/批次落库仍走
-- createMasterItem / createBatch，审计与自定义字段索引沿用现有链路。
-- 明细：
--   1) master_import_jobs：一次预览一个任务，记录文件哈希、行数统计、24h 过期与确认结果；
--   2) master_import_rows：逐行暂存归一化后的单元格与自定义字段值，预览结论与确认结论分开存；
--   3) 行表不建到商品/批次的外键：确认时按 (货主, 品名, 规格)/(货主, 商品, 批号) 重新解析，
--      因为「预览时商品还不存在」无法满足外键；导入只新增、不更新既有档案。
SET SESSION lock_wait_timeout=5;

CREATE TABLE master_import_jobs (
  id CHAR(36) NOT NULL,
  kind VARCHAR(16) NOT NULL,
  file_name VARCHAR(255) NOT NULL,
  file_hash CHAR(64) NOT NULL,
  status VARCHAR(16) NOT NULL DEFAULT 'previewed',
  total_rows INT UNSIGNED NOT NULL,
  valid_rows INT UNSIGNED NOT NULL,
  error_rows INT UNSIGNED NOT NULL,
  actor VARCHAR(80) NOT NULL,
  created_at DATETIME(3) NOT NULL,
  expires_at DATETIME(3) NOT NULL,
  confirmed_at DATETIME(3) NULL,
  result_json LONGTEXT NULL,
  PRIMARY KEY(id),
  KEY import_job_actor(kind,actor,status,created_at),
  KEY import_job_expiry(status,expires_at),
  CONSTRAINT import_job_kind_chk CHECK(kind IN ('products','batches')),
  CONSTRAINT import_job_status_chk CHECK(status IN ('previewed','confirmed')),
  CONSTRAINT import_job_counts_chk CHECK(valid_rows + error_rows = total_rows),
  CONSTRAINT import_job_confirm_chk CHECK(
    (status='previewed' AND confirmed_at IS NULL AND result_json IS NULL)
    OR (status='confirmed' AND confirmed_at IS NOT NULL AND result_json IS NOT NULL)),
  CONSTRAINT import_job_result_chk CHECK(result_json IS NULL OR JSON_VALID(result_json)),
  CONSTRAINT import_job_actor_fk FOREIGN KEY(actor) REFERENCES owner(username) ON DELETE RESTRICT
) ENGINE=InnoDB;

CREATE TABLE master_import_rows (
  job_id CHAR(36) NOT NULL,
  row_no INT UNSIGNED NOT NULL,
  action VARCHAR(16) NOT NULL,
  product_action VARCHAR(16) NULL,
  message VARCHAR(500) NULL,
  warning VARCHAR(500) NULL,
  payload_json JSON NOT NULL,
  outcome VARCHAR(16) NULL,
  outcome_message VARCHAR(500) NULL,
  PRIMARY KEY(job_id,row_no),
  KEY import_row_job_action(job_id,action),
  CONSTRAINT import_row_job_fk FOREIGN KEY(job_id) REFERENCES master_import_jobs(id) ON DELETE CASCADE,
  CONSTRAINT import_row_action_chk CHECK(action IN ('create','error')),
  CONSTRAINT import_row_product_action_chk CHECK(product_action IS NULL OR product_action IN ('create','reuse')),
  CONSTRAINT import_row_payload_chk CHECK(JSON_VALID(payload_json)),
  CONSTRAINT import_row_action_message_chk CHECK(action<>'error' OR message IS NOT NULL),
  CONSTRAINT import_row_outcome_chk CHECK(outcome IS NULL OR outcome IN ('created','error')),
  CONSTRAINT import_row_outcome_message_chk CHECK(outcome<>'error' OR outcome_message IS NOT NULL)
) ENGINE=InnoDB;
