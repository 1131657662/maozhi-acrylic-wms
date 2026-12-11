-- 058 (P11 MASTER-CONFIG-v1) 业务字典 + 基础资料导入扩展。
-- 范围：只建业务字典表，并放宽已有导入任务表的 kind/action 枚举、增加 skipped 计数；
-- 不改商品身份/库存键/数量口径/单据快照/批次身份，不写库存/流水/单据，不自动搬运存量自由文本
--（存量映射是独立的 admin 动作，由 API 逐项确认后只改 master_products 四列）。
-- 明细：
--   1) master_options：4 类字典（计量单位/包装类型/包装颜色/扎带颜色），同类型名称唯一；
--      商品表保存名称快照，不是外键，因此停用/改名不改写历史商品。
--   2) master_import_jobs.kind 扩展到 products/batches/categories/warehouses/customers/owners/vehicles；
--   3) master_import_rows.action 增加 skip（重复键跳过，不覆盖既有档案）；
--   4) master_import_jobs.skipped_rows 并校正计数 CHECK：valid + error + skipped = total。
SET SESSION lock_wait_timeout=5;

CREATE TABLE master_options (
  id CHAR(36) NOT NULL,
  type VARCHAR(16) NOT NULL,
  name VARCHAR(100) NOT NULL,
  display_order INT UNSIGNED NOT NULL DEFAULT 0,
  active TINYINT(1) NOT NULL DEFAULT 1,
  memo VARCHAR(500) NULL,
  created_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  PRIMARY KEY(id),
  UNIQUE KEY master_option_name_uq(type,name),
  KEY master_option_order(type,active,display_order,name),
  CONSTRAINT master_option_type_chk CHECK(type IN ('unit','package_type','package_color','strap_color')),
  CONSTRAINT master_option_name_chk CHECK(CHAR_LENGTH(TRIM(name))>0),
  CONSTRAINT master_option_active_chk CHECK(active IN (0,1))
) ENGINE=InnoDB;

ALTER TABLE master_import_jobs
  DROP CHECK import_job_kind_chk,
  ADD CONSTRAINT import_job_kind_chk CHECK(kind IN
    ('products','batches','categories','warehouses','customers','owners','vehicles')),
  DROP CHECK import_job_counts_chk,
  ADD COLUMN skipped_rows INT UNSIGNED NOT NULL DEFAULT 0 AFTER error_rows,
  ADD CONSTRAINT import_job_counts_chk CHECK(valid_rows + error_rows + skipped_rows = total_rows);

ALTER TABLE master_import_rows
  DROP CHECK import_row_action_chk,
  ADD CONSTRAINT import_row_action_chk CHECK(action IN ('create','error','skip')),
  DROP CHECK import_row_action_message_chk,
  ADD CONSTRAINT import_row_action_message_chk CHECK(action='create' OR message IS NOT NULL);
