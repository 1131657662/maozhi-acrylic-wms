-- 062 (P24) 多货主条码目录与全页管理：10 张新表 + 既有表可空列/默认列扩展。
-- 只追加结构：不改既有列语义、不删历史、不回填业务数据；旧版本/原文件/扫码事实/库存零改动。
-- down 守卫：任一 P24 表有行，或 catalog_versions/catalog_entries 任一 P24 列有值时拒绝（见 p24-migration.ts）。
SET SESSION lock_wait_timeout=5;

-- 1) 货主版本化导入规则（格式/表头/编码/分隔符/列角色/单位/规范化/来源键定义）。
CREATE TABLE catalog_import_rules (
  id CHAR(36) NOT NULL,
  owner_code VARCHAR(80) NOT NULL,
  rule_version INT UNSIGNED NOT NULL,
  status VARCHAR(16) NOT NULL,
  format VARCHAR(32) NOT NULL,
  file_options_json JSON NOT NULL,
  columns_json JSON NOT NULL,
  weight_unit VARCHAR(8) NULL,
  normalization_json JSON NOT NULL,
  source_key_json JSON NOT NULL,
  source_key_def_sha256 CHAR(64) NOT NULL,
  config_sha256 CHAR(64) NOT NULL,
  note VARCHAR(500) NULL,
  created_by VARCHAR(80) NOT NULL,
  created_at DATETIME(3) NOT NULL,
  superseded_at DATETIME(3) NULL,
  PRIMARY KEY(id),
  UNIQUE KEY catalog_import_rule_version_uq(owner_code,rule_version),
  KEY catalog_import_rule_owner_status(owner_code,status),
  CONSTRAINT catalog_import_rule_owner_fk FOREIGN KEY(owner_code) REFERENCES master_owners(code) ON DELETE RESTRICT,
  CONSTRAINT catalog_import_rule_creator_fk FOREIGN KEY(created_by) REFERENCES owner(username) ON DELETE RESTRICT,
  CONSTRAINT catalog_import_rule_status_chk CHECK(status IN ('draft','active','superseded')),
  CONSTRAINT catalog_import_rule_format_chk CHECK(format IN ('xlsx_v1','csv_v1','delimited_txt_v1','whitespace_txt_v1')),
  CONSTRAINT catalog_import_rule_unit_chk CHECK(weight_unit IS NULL OR weight_unit IN ('kg','g','t')),
  CONSTRAINT catalog_import_rule_files_chk CHECK(JSON_VALID(file_options_json)),
  CONSTRAINT catalog_import_rule_columns_chk CHECK(JSON_VALID(columns_json)),
  CONSTRAINT catalog_import_rule_norm_chk CHECK(JSON_VALID(normalization_json)),
  CONSTRAINT catalog_import_rule_source_key_chk CHECK(JSON_VALID(source_key_json)),
  CONSTRAINT catalog_import_rule_key_sha_chk CHECK(CHAR_LENGTH(source_key_def_sha256)=64),
  CONSTRAINT catalog_import_rule_config_sha_chk CHECK(CHAR_LENGTH(config_sha256)=64)
) ENGINE=InnoDB;

-- 2) 货主当前生效规则与 CAS 修订。
CREATE TABLE catalog_import_rule_heads (
  owner_code VARCHAR(80) NOT NULL,
  active_rule_id CHAR(36) NOT NULL,
  revision INT UNSIGNED NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  PRIMARY KEY(owner_code),
  CONSTRAINT catalog_import_rule_head_owner_fk FOREIGN KEY(owner_code) REFERENCES master_owners(code) ON DELETE RESTRICT,
  CONSTRAINT catalog_import_rule_head_rule_fk FOREIGN KEY(active_rule_id) REFERENCES catalog_import_rules(id) ON DELETE RESTRICT,
  CONSTRAINT catalog_import_rule_head_revision_chk CHECK(revision>=1)
) ENGINE=InnoDB;

-- 3) 上传/解析任务持久化（接收即落库；失败/中断同样保留，可按幂等键查询）。
CREATE TABLE catalog_import_tasks (
  id CHAR(36) NOT NULL,
  owner_code VARCHAR(80) NOT NULL,
  idempotency_key VARCHAR(255) NOT NULL,
  file_sha256 CHAR(64) NOT NULL,
  file_name VARCHAR(255) NOT NULL,
  format VARCHAR(32) NOT NULL,
  rule_id CHAR(36) NULL,
  import_scope VARCHAR(16) NOT NULL DEFAULT 'full',
  status VARCHAR(24) NOT NULL DEFAULT 'received',
  error_json JSON NULL,
  version_id INT NULL,
  created_by VARCHAR(80) NOT NULL,
  created_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  PRIMARY KEY(id),
  UNIQUE KEY catalog_import_task_idem_uq(idempotency_key),
  KEY catalog_import_task_owner_status(owner_code,status),
  KEY catalog_import_task_sha(file_sha256),
  KEY catalog_import_task_version(version_id),
  CONSTRAINT catalog_import_task_owner_fk FOREIGN KEY(owner_code) REFERENCES master_owners(code) ON DELETE RESTRICT,
  CONSTRAINT catalog_import_task_rule_fk FOREIGN KEY(rule_id) REFERENCES catalog_import_rules(id) ON DELETE RESTRICT,
  CONSTRAINT catalog_import_task_version_fk FOREIGN KEY(version_id) REFERENCES catalog_versions(version_id) ON DELETE RESTRICT,
  CONSTRAINT catalog_import_task_user_fk FOREIGN KEY(created_by) REFERENCES owner(username) ON DELETE RESTRICT,
  CONSTRAINT catalog_import_task_format_chk CHECK(format IN ('xlsx_v1','csv_v1','delimited_txt_v1','whitespace_txt_v1')),
  CONSTRAINT catalog_import_task_scope_chk CHECK(import_scope IN ('full','incremental')),
  CONSTRAINT catalog_import_task_status_chk CHECK(status IN ('received','parsed','failed','candidate_created')),
  CONSTRAINT catalog_import_task_sha_chk CHECK(CHAR_LENGTH(file_sha256)=64),
  CONSTRAINT catalog_import_task_error_chk CHECK(error_json IS NULL OR JSON_VALID(error_json))
) ENGINE=InnoDB;

-- 4) 全局映射记忆（只随管理员发布写入）。
CREATE TABLE catalog_group_mappings (
  owner_code VARCHAR(80) NOT NULL,
  source_key_sha256 CHAR(64) NOT NULL,
  source_key_json JSON NOT NULL,
  product_id CHAR(36) NOT NULL,
  mapping_status VARCHAR(16) NOT NULL,
  mapping_source VARCHAR(24) NOT NULL,
  confirmed_by VARCHAR(80) NOT NULL,
  confirmed_at DATETIME(3) NOT NULL,
  confirmed_version_id INT NOT NULL,
  revision INT UNSIGNED NOT NULL DEFAULT 1,
  PRIMARY KEY(owner_code,source_key_sha256),
  KEY catalog_group_mapping_product(product_id),
  KEY catalog_group_mapping_version(confirmed_version_id),
  CONSTRAINT catalog_group_mapping_owner_fk FOREIGN KEY(owner_code) REFERENCES master_owners(code) ON DELETE RESTRICT,
  CONSTRAINT catalog_group_mapping_product_fk FOREIGN KEY(product_id) REFERENCES master_products(id) ON DELETE RESTRICT,
  CONSTRAINT catalog_group_mapping_version_fk FOREIGN KEY(confirmed_version_id) REFERENCES catalog_versions(version_id) ON DELETE RESTRICT,
  CONSTRAINT catalog_group_mapping_user_fk FOREIGN KEY(confirmed_by) REFERENCES owner(username) ON DELETE RESTRICT,
  CONSTRAINT catalog_group_mapping_status_chk CHECK(mapping_status IN ('confirmed','invalid')),
  CONSTRAINT catalog_group_mapping_sha_chk CHECK(CHAR_LENGTH(source_key_sha256)=64),
  CONSTRAINT catalog_group_mapping_key_chk CHECK(JSON_VALID(source_key_json)),
  CONSTRAINT catalog_group_mapping_revision_chk CHECK(revision>=1)
) ENGINE=InnoDB;

-- 5) 候选内映射草稿（不改变全局映射记忆）。
CREATE TABLE catalog_candidate_group_mappings (
  version_id INT NOT NULL,
  source_key_sha256 CHAR(64) NOT NULL,
  product_id CHAR(36) NULL,
  mapping_status VARCHAR(16) NOT NULL,
  mapping_source VARCHAR(24) NOT NULL,
  updated_by VARCHAR(80) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  revision INT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY(version_id,source_key_sha256),
  KEY catalog_candidate_mapping_product(product_id),
  CONSTRAINT catalog_candidate_mapping_version_fk FOREIGN KEY(version_id) REFERENCES catalog_versions(version_id) ON DELETE RESTRICT,
  CONSTRAINT catalog_candidate_mapping_product_fk FOREIGN KEY(product_id) REFERENCES master_products(id) ON DELETE RESTRICT,
  CONSTRAINT catalog_candidate_mapping_user_fk FOREIGN KEY(updated_by) REFERENCES owner(username) ON DELETE RESTRICT,
  CONSTRAINT catalog_candidate_mapping_status_chk CHECK(mapping_status IN ('mapped','unmapped','conflict','pending','invalid','reuse')),
  CONSTRAINT catalog_candidate_mapping_sha_chk CHECK(CHAR_LENGTH(source_key_sha256)=64)
) ENGINE=InnoDB;

-- 6) 模板导出上下文（candidate_revision 仅上下文信息，非硬校验；硬校验为货主+合并后来源快照+来源键定义+模板版本+模板记录）。
CREATE TABLE catalog_templates (
  template_id CHAR(36) NOT NULL,
  version_id INT NOT NULL,
  owner_code VARCHAR(80) NOT NULL,
  candidate_revision INT UNSIGNED NOT NULL,
  source_snapshot_sha256 CHAR(64) NOT NULL,
  -- 生成时的行选择（scope/keys），供模板下载与错误补丁复现同一批来源组；不参与硬校验。
  selection_json JSON NULL,
  rule_id CHAR(36) NULL,
  rule_version INT UNSIGNED NULL,
  source_key_def_sha256 CHAR(64) NOT NULL,
  template_version VARCHAR(24) NOT NULL,
  row_count INT UNSIGNED NOT NULL,
  created_by VARCHAR(80) NOT NULL,
  created_at DATETIME(3) NOT NULL,
  PRIMARY KEY(template_id),
  KEY catalog_template_version_revision(version_id,candidate_revision),
  KEY catalog_template_owner(owner_code),
  KEY catalog_template_rule(rule_id),
  CONSTRAINT catalog_template_version_fk FOREIGN KEY(version_id) REFERENCES catalog_versions(version_id) ON DELETE RESTRICT,
  CONSTRAINT catalog_template_owner_fk FOREIGN KEY(owner_code) REFERENCES master_owners(code) ON DELETE RESTRICT,
  CONSTRAINT catalog_template_rule_fk FOREIGN KEY(rule_id) REFERENCES catalog_import_rules(id) ON DELETE RESTRICT,
  CONSTRAINT catalog_template_creator_fk FOREIGN KEY(created_by) REFERENCES owner(username) ON DELETE RESTRICT,
  CONSTRAINT catalog_template_snapshot_sha_chk CHECK(CHAR_LENGTH(source_snapshot_sha256)=64),
  CONSTRAINT catalog_template_key_sha_chk CHECK(CHAR_LENGTH(source_key_def_sha256)=64)
) ENGINE=InnoDB;

-- 7) 模板校验/应用记录与错误清单（validate 写 base_revision=当前候选修订；apply 要求当前修订==base_revision）。
CREATE TABLE catalog_template_apply_runs (
  run_id CHAR(36) NOT NULL,
  template_id CHAR(36) NOT NULL,
  version_id INT NOT NULL,
  base_revision INT UNSIGNED NOT NULL,
  result_revision INT UNSIGNED NULL,
  applied_groups INT UNSIGNED NOT NULL DEFAULT 0,
  applied_barcodes INT UNSIGNED NOT NULL DEFAULT 0,
  error_groups INT UNSIGNED NOT NULL DEFAULT 0,
  error_barcodes INT UNSIGNED NOT NULL DEFAULT 0,
  result_json JSON NOT NULL,
  created_by VARCHAR(80) NOT NULL,
  created_at DATETIME(3) NOT NULL,
  PRIMARY KEY(run_id),
  KEY catalog_template_run_template(template_id),
  KEY catalog_template_run_version(version_id),
  CONSTRAINT catalog_template_run_template_fk FOREIGN KEY(template_id) REFERENCES catalog_templates(template_id) ON DELETE RESTRICT,
  CONSTRAINT catalog_template_run_version_fk FOREIGN KEY(version_id) REFERENCES catalog_versions(version_id) ON DELETE RESTRICT,
  CONSTRAINT catalog_template_run_creator_fk FOREIGN KEY(created_by) REFERENCES owner(username) ON DELETE RESTRICT,
  CONSTRAINT catalog_template_run_result_chk CHECK(JSON_VALID(result_json))
) ENGINE=InnoDB;

-- 8) 已发布纠错证据（复制当前目录为纠错候选）。
CREATE TABLE catalog_corrections (
  correction_id CHAR(36) NOT NULL,
  owner_code VARCHAR(80) NOT NULL,
  base_version_id INT NOT NULL,
  correction_version_id INT NOT NULL,
  reason VARCHAR(500) NOT NULL,
  scope VARCHAR(24) NOT NULL,
  impact_json JSON NOT NULL,
  created_by VARCHAR(80) NOT NULL,
  created_at DATETIME(3) NOT NULL,
  PRIMARY KEY(correction_id),
  UNIQUE KEY catalog_correction_version_uq(correction_version_id),
  KEY catalog_correction_owner(owner_code),
  KEY catalog_correction_base(base_version_id),
  CONSTRAINT catalog_correction_owner_fk FOREIGN KEY(owner_code) REFERENCES master_owners(code) ON DELETE RESTRICT,
  CONSTRAINT catalog_correction_base_fk FOREIGN KEY(base_version_id) REFERENCES catalog_versions(version_id) ON DELETE RESTRICT,
  CONSTRAINT catalog_correction_version_fk FOREIGN KEY(correction_version_id) REFERENCES catalog_versions(version_id) ON DELETE RESTRICT,
  CONSTRAINT catalog_correction_creator_fk FOREIGN KEY(created_by) REFERENCES owner(username) ON DELETE RESTRICT,
  CONSTRAINT catalog_correction_scope_chk CHECK(scope IN ('source_group','partial_barcodes')),
  CONSTRAINT catalog_correction_impact_chk CHECK(JSON_VALID(impact_json))
) ENGINE=InnoDB;

-- 9) 待核对标记（纠错/改品/取消行/未映射/设备不一致）；不重写原事实，追加标记。
CREATE TABLE catalog_entry_review_marks (
  mark_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  owner_code VARCHAR(80) NOT NULL,
  subject_kind VARCHAR(24) NOT NULL,
  subject_id VARCHAR(80) NOT NULL,
  catalog_version_id INT NOT NULL,
  barcode VARCHAR(80) NULL,
  reason_code VARCHAR(40) NOT NULL,
  status VARCHAR(16) NOT NULL DEFAULT 'pending',
  note VARCHAR(500) NULL,
  created_at DATETIME(3) NOT NULL,
  resolved_at DATETIME(3) NULL,
  resolved_by VARCHAR(80) NULL,
  PRIMARY KEY(mark_id),
  UNIQUE KEY catalog_review_mark_subject_uq(subject_kind,subject_id,reason_code,catalog_version_id),
  KEY catalog_review_mark_status(status),
  KEY catalog_review_mark_owner_status(owner_code,status),
  KEY catalog_review_mark_version(catalog_version_id),
  CONSTRAINT catalog_review_mark_owner_fk FOREIGN KEY(owner_code) REFERENCES master_owners(code) ON DELETE RESTRICT,
  CONSTRAINT catalog_review_mark_version_fk FOREIGN KEY(catalog_version_id) REFERENCES catalog_versions(version_id) ON DELETE RESTRICT,
  CONSTRAINT catalog_review_mark_resolver_fk FOREIGN KEY(resolved_by) REFERENCES owner(username) ON DELETE RESTRICT,
  CONSTRAINT catalog_review_mark_subject_chk CHECK(subject_kind IN ('scan_fact','job_item','bucket_selection')),
  CONSTRAINT catalog_review_mark_status_chk CHECK(status IN ('pending','resolved','dismissed')),
  CONSTRAINT catalog_review_mark_reason_chk CHECK(reason_code IN ('directory_corrected','line_changed','product_changed','line_cancelled','unmapped','line_missing','device_mismatch','plan_changed'))
) ENGINE=InnoDB;

-- 10) 同 UUID 改正文/回传冲突证据（不覆盖原事实、不静默丢弃）。
CREATE TABLE scan_fact_conflicts (
  conflict_id CHAR(36) NOT NULL,
  fact_id CHAR(36) NOT NULL,
  reason_code VARCHAR(40) NOT NULL,
  stored_payload_hash CHAR(64) NOT NULL,
  received_payload_hash CHAR(64) NOT NULL,
  received_payload_json JSON NOT NULL,
  device_id VARCHAR(80) NULL,
  received_by VARCHAR(80) NOT NULL,
  received_at DATETIME(3) NOT NULL,
  PRIMARY KEY(conflict_id),
  KEY catalog_scan_conflict_fact(fact_id),
  CONSTRAINT catalog_scan_conflict_fact_fk FOREIGN KEY(fact_id) REFERENCES scan_facts(id) ON DELETE RESTRICT,
  CONSTRAINT catalog_scan_conflict_user_fk FOREIGN KEY(received_by) REFERENCES owner(username) ON DELETE RESTRICT,
  CONSTRAINT catalog_scan_conflict_reason_chk CHECK(reason_code IN ('payload_mismatch','context_mismatch')),
  CONSTRAINT catalog_scan_conflict_stored_sha_chk CHECK(CHAR_LENGTH(stored_payload_hash)=64),
  CONSTRAINT catalog_scan_conflict_received_sha_chk CHECK(CHAR_LENGTH(received_payload_hash)=64),
  CONSTRAINT catalog_scan_conflict_payload_chk CHECK(JSON_VALID(received_payload_json))
) ENGINE=InnoDB;

-- 既有表扩展：catalog_versions（旧行新列为 NULL/0，不回填业务语义；既有 status/owner 约束保持兼容）。
ALTER TABLE catalog_versions
  ADD COLUMN rule_id CHAR(36) NULL AFTER capability_version_id,
  ADD COLUMN rule_version INT UNSIGNED NULL AFTER rule_id,
  ADD COLUMN import_scope VARCHAR(16) NULL AFTER rule_version,
  ADD COLUMN candidate_revision INT UNSIGNED NOT NULL DEFAULT 0 AFTER import_scope,
  ADD COLUMN source_snapshot_sha256 CHAR(64) NULL AFTER candidate_revision,
  ADD COLUMN merged_base_version_id INT NULL AFTER source_snapshot_sha256,
  ADD COLUMN publish_kind VARCHAR(16) NULL AFTER merged_base_version_id,
  ADD COLUMN correction_of_version_id INT NULL AFTER publish_kind,
  ADD COLUMN correction_reason VARCHAR(500) NULL AFTER correction_of_version_id,
  ADD COLUMN submitted_by VARCHAR(80) NULL AFTER correction_reason,
  ADD COLUMN submitted_at DATETIME(3) NULL AFTER submitted_by,
  ADD COLUMN workflow_stage VARCHAR(24) NULL AFTER submitted_at,
  ADD COLUMN content_schema_version VARCHAR(24) NULL AFTER workflow_stage,
  ADD KEY catalog_version_rule(rule_id),
  ADD KEY catalog_version_merged_base(merged_base_version_id),
  ADD KEY catalog_version_correction_of(correction_of_version_id),
  ADD KEY catalog_version_owner_status(owner_code,status),
  ADD CONSTRAINT catalog_version_rule_fk FOREIGN KEY(rule_id) REFERENCES catalog_import_rules(id) ON DELETE RESTRICT,
  ADD CONSTRAINT catalog_version_merged_base_fk FOREIGN KEY(merged_base_version_id) REFERENCES catalog_versions(version_id) ON DELETE RESTRICT,
  ADD CONSTRAINT catalog_version_correction_of_fk FOREIGN KEY(correction_of_version_id) REFERENCES catalog_versions(version_id) ON DELETE RESTRICT,
  ADD CONSTRAINT catalog_version_submitted_by_fk FOREIGN KEY(submitted_by) REFERENCES owner(username) ON DELETE RESTRICT,
  ADD CONSTRAINT catalog_version_import_scope_chk CHECK(import_scope IS NULL OR import_scope IN ('full','incremental')),
  ADD CONSTRAINT catalog_version_publish_kind_chk CHECK(publish_kind IS NULL OR publish_kind IN ('reference','scan_ready')),
  ADD CONSTRAINT catalog_version_workflow_stage_chk CHECK(workflow_stage IS NULL OR workflow_stage IN ('parsing','parse_failed','awaiting_mapping','awaiting_review','submitted','stale')),
  ADD CONSTRAINT catalog_version_snapshot_sha_chk CHECK(source_snapshot_sha256 IS NULL OR CHAR_LENGTH(source_snapshot_sha256)=64);

-- 既有表扩展：catalog_entries（旧 source_spec/raw_weight_kg/weight_tonnes/product_id/source_product_code 保留兼容）。
ALTER TABLE catalog_entries
  DROP CHECK catalog_entries_chk_1,
  MODIFY COLUMN weight_tonnes DECIMAL(12,4) NULL,
  ADD COLUMN source_group_key CHAR(64) NULL AFTER source_product_code,
  ADD COLUMN source_fields_json JSON NULL AFTER source_group_key,
  ADD COLUMN weight_grams INT UNSIGNED NULL AFTER source_fields_json,
  ADD COLUMN raw_weight_value VARCHAR(64) NULL AFTER weight_grams,
  ADD COLUMN weight_unit VARCHAR(8) NULL AFTER raw_weight_value,
  ADD COLUMN product_name_snapshot VARCHAR(200) NULL AFTER weight_unit,
  ADD COLUMN product_model_snapshot VARCHAR(200) NULL AFTER product_name_snapshot,
  ADD COLUMN product_external_code_snapshot VARCHAR(80) NULL AFTER product_model_snapshot,
  ADD COLUMN product_code_snapshot VARCHAR(80) NULL AFTER product_external_code_snapshot,
  ADD COLUMN mapping_source VARCHAR(24) NULL AFTER product_external_code_snapshot,
  ADD COLUMN source_row_no INT UNSIGNED NULL AFTER mapping_source,
  ADD KEY catalog_entry_group(version_id,source_group_key),
  ADD KEY catalog_entry_source_group(source_group_key),
  ADD CONSTRAINT catalog_entry_weight_unit_chk CHECK(weight_unit IS NULL OR weight_unit IN ('kg','g','t')),
  ADD CONSTRAINT catalog_entry_weight_grams_chk CHECK(weight_grams IS NULL OR (weight_grams>0 AND MOD(weight_grams,100)=0)),
  ADD CONSTRAINT catalog_entry_weight_tonnes_chk CHECK(weight_tonnes IS NULL OR weight_tonnes>0),
  ADD CONSTRAINT catalog_entry_source_fields_chk CHECK(source_fields_json IS NULL OR JSON_VALID(source_fields_json)),
  ADD CONSTRAINT catalog_entry_group_sha_chk CHECK(source_group_key IS NULL OR CHAR_LENGTH(source_group_key)=64);

-- 既有表扩展：scan_fact_context（旧事实为 NULL，不改写；新事实记录当时发布态与商品/来源快照）。
ALTER TABLE scan_fact_context
  ADD COLUMN catalog_publish_kind VARCHAR(16) NULL AFTER context_hash,
  ADD COLUMN catalog_product_id CHAR(36) NULL AFTER catalog_publish_kind,
  ADD COLUMN catalog_product_name_snapshot VARCHAR(200) NULL AFTER catalog_product_id,
  ADD COLUMN catalog_product_model_snapshot VARCHAR(200) NULL AFTER catalog_product_name_snapshot,
  ADD COLUMN catalog_source_group_key CHAR(64) NULL AFTER catalog_product_model_snapshot,
  ADD CONSTRAINT scan_fact_context_publish_kind_chk CHECK(catalog_publish_kind IS NULL OR catalog_publish_kind IN ('reference','scan_ready')),
  ADD CONSTRAINT scan_fact_context_source_group_sha_chk CHECK(catalog_source_group_key IS NULL OR CHAR_LENGTH(catalog_source_group_key)=64);
