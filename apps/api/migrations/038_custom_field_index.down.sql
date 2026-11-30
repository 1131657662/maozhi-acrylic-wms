-- 038 (P2-5) 回退：索引与回填任务都是派生数据，可安全删除；
-- 但 migrate.ts 的 guardedTables 会在有数据时先拒绝，避免静默丢弃已回填索引与任务历史。
DROP TABLE IF EXISTS custom_field_index_jobs;
DROP TABLE IF EXISTS custom_field_index;
