-- 058 down：字典行与新 kind/skip 导入任务都是业务证据，任何 DDL 之前先拒绝（守卫在
-- apps/api/src/db/master-config-migration.ts，migrate.ts 调用）；这里只回退结构。
-- 顺序：先恢复行为/计数 CHECK（它们引用 skipped_rows），再删列，最后删字典表。
ALTER TABLE master_import_jobs
  DROP CHECK import_job_kind_chk,
  ADD CONSTRAINT import_job_kind_chk CHECK(kind IN ('products','batches')),
  DROP CHECK import_job_counts_chk,
  ADD CONSTRAINT import_job_counts_chk CHECK(valid_rows + error_rows = total_rows),
  DROP COLUMN skipped_rows;

ALTER TABLE master_import_rows
  DROP CHECK import_row_action_chk,
  ADD CONSTRAINT import_row_action_chk CHECK(action IN ('create','error')),
  DROP CHECK import_row_action_message_chk,
  ADD CONSTRAINT import_row_action_message_chk CHECK(action<>'error' OR message IS NOT NULL);

DROP TABLE master_options;
