-- 063 down：回退 B9 打印表结构。任一打印表存在数据时由 migrate.ts 的打印 down 守卫拒绝（先于本文件 DDL）。
-- 不删除业务/库存/单据/审计数据；任务历史与打印记录本就不允许随迁移静默删除。
SET SESSION lock_wait_timeout=5;

ALTER TABLE print_templates DROP FOREIGN KEY print_template_published_fk;

DROP TABLE print_job_snapshots;
DROP TABLE print_job_attempts;
DROP TABLE print_job_items;
DROP TABLE print_jobs;
DROP TABLE print_alias_import_previews;
DROP TABLE print_aliases;
DROP TABLE print_template_versions;
DROP TABLE print_templates;
DROP TABLE print_settings;
