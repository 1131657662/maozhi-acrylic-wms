-- 038 (P2-5) 自定义字段搜索索引与回填任务：custom_field_index / custom_field_index_jobs。
-- 派生数据：只索引 active + searchable 字段的值；不参与库存键、数量、金额、负库存、盘点差异与对账等式。
-- 对象删除/作废不删索引（历史可查），查询一律按对象有效性过滤；回填任务一字段一行，可失败重试。
SET SESSION lock_wait_timeout=5;

CREATE TABLE IF NOT EXISTS custom_field_index (
  object_type VARCHAR(32) NOT NULL,
  object_id VARCHAR(64) NOT NULL,
  field_key VARCHAR(40) NOT NULL,
  value_text VARCHAR(500) NULL,
  value_number DECIMAL(20,6) NULL,
  value_date DATE NULL,
  value_bool TINYINT(1) NULL,
  updated_at DATETIME(3) NOT NULL,
  PRIMARY KEY(object_type,object_id,field_key),
  KEY custom_field_index_text(object_type,field_key,value_text(191)),
  KEY custom_field_index_number(object_type,field_key,value_number),
  KEY custom_field_index_date(object_type,field_key,value_date),
  KEY custom_field_index_bool(object_type,field_key,value_bool),
  CONSTRAINT custom_field_index_object_ck CHECK(
    object_type IN ('inbound_header','inbound_line','outbound_header','outbound_line','product','batch','owner')
  ),
  CONSTRAINT custom_field_index_key_ck CHECK(field_key REGEXP '^[a-z][a-z0-9_]{1,39}$'),
  -- 一行一个值：文本/下拉落 value_text，数字落 value_number，日期落 value_date，布尔落 value_bool。
  CONSTRAINT custom_field_index_value_ck CHECK(
    (value_text IS NOT NULL) + (value_number IS NOT NULL) + (value_date IS NOT NULL) + (value_bool IS NOT NULL) = 1
  )
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS custom_field_index_jobs (
  id CHAR(36) NOT NULL,
  object_type VARCHAR(32) NOT NULL,
  field_key VARCHAR(40) NOT NULL,
  status VARCHAR(16) NOT NULL,
  total INT NOT NULL DEFAULT 0,
  processed INT NOT NULL DEFAULT 0,
  attempts INT NOT NULL DEFAULT 0,
  error VARCHAR(500) NULL,
  requested_by VARCHAR(80) NULL,
  created_at DATETIME(3) NOT NULL,
  started_at DATETIME(3) NULL,
  finished_at DATETIME(3) NULL,
  updated_at DATETIME(3) NOT NULL,
  PRIMARY KEY(id),
  UNIQUE KEY custom_field_index_job_uq(object_type,field_key),
  KEY custom_field_index_job_queue(status,created_at),
  CONSTRAINT custom_field_index_job_object_ck CHECK(
    object_type IN ('inbound_header','inbound_line','outbound_header','outbound_line','product','batch','owner')
  ),
  CONSTRAINT custom_field_index_job_key_ck CHECK(field_key REGEXP '^[a-z][a-z0-9_]{1,39}$'),
  CONSTRAINT custom_field_index_job_status_ck CHECK(status IN ('queued','running','succeeded','failed')),
  CONSTRAINT custom_field_index_job_progress_ck CHECK(total >= 0 AND processed >= 0 AND attempts >= 0)
) ENGINE=InnoDB;
