-- 062 down：回退 P24 结构。存在任一 P24 数据时由 migrate.ts 守卫拒绝（先于本文件 DDL）；
-- 不删业务数据、不删历史版本/原文件/扫码事实/库存。
SET SESSION lock_wait_timeout=5;

ALTER TABLE scan_fact_context
  DROP CHECK scan_fact_context_source_group_sha_chk,
  DROP CHECK scan_fact_context_publish_kind_chk,
  DROP COLUMN catalog_source_group_key,
  DROP COLUMN catalog_product_model_snapshot,
  DROP COLUMN catalog_product_name_snapshot,
  DROP COLUMN catalog_product_id,
  DROP COLUMN catalog_publish_kind;

ALTER TABLE catalog_entries
  DROP CHECK catalog_entry_weight_tonnes_chk,
  DROP CHECK catalog_entry_group_sha_chk,
  DROP CHECK catalog_entry_source_fields_chk,
  DROP CHECK catalog_entry_weight_grams_chk,
  DROP CHECK catalog_entry_weight_unit_chk,
  DROP KEY catalog_entry_source_group,
  DROP KEY catalog_entry_group,
  DROP COLUMN source_row_no,
  DROP COLUMN mapping_source,
  DROP COLUMN product_external_code_snapshot,
  DROP COLUMN product_code_snapshot,
  DROP COLUMN product_model_snapshot,
  DROP COLUMN product_name_snapshot,
  DROP COLUMN weight_unit,
  DROP COLUMN raw_weight_value,
  DROP COLUMN weight_grams,
  DROP COLUMN source_fields_json,
  DROP COLUMN source_group_key,
  MODIFY COLUMN weight_tonnes DECIMAL(12,4) NOT NULL,
  ADD CONSTRAINT catalog_entries_chk_1 CHECK(weight_tonnes>0);

ALTER TABLE catalog_versions
  DROP FOREIGN KEY catalog_version_submitted_by_fk,
  DROP FOREIGN KEY catalog_version_correction_of_fk,
  DROP FOREIGN KEY catalog_version_merged_base_fk,
  DROP FOREIGN KEY catalog_version_rule_fk,
  DROP CHECK catalog_version_snapshot_sha_chk,
  DROP CHECK catalog_version_workflow_stage_chk,
  DROP CHECK catalog_version_publish_kind_chk,
  DROP CHECK catalog_version_import_scope_chk,
  DROP KEY catalog_version_owner_status,
  DROP KEY catalog_version_correction_of,
  DROP KEY catalog_version_merged_base,
  DROP KEY catalog_version_rule,
  DROP COLUMN content_schema_version,
  DROP COLUMN workflow_stage,
  DROP COLUMN submitted_at,
  DROP COLUMN submitted_by,
  DROP COLUMN correction_reason,
  DROP COLUMN correction_of_version_id,
  DROP COLUMN publish_kind,
  DROP COLUMN merged_base_version_id,
  DROP COLUMN source_snapshot_sha256,
  DROP COLUMN candidate_revision,
  DROP COLUMN import_scope,
  DROP COLUMN rule_version,
  DROP COLUMN rule_id;

DROP TABLE catalog_template_apply_runs;
DROP TABLE catalog_templates;
DROP TABLE catalog_import_rule_heads;
DROP TABLE catalog_import_tasks;
DROP TABLE catalog_candidate_group_mappings;
DROP TABLE catalog_group_mappings;
DROP TABLE catalog_corrections;
DROP TABLE catalog_entry_review_marks;
DROP TABLE scan_fact_conflicts;
DROP TABLE catalog_import_rules;
