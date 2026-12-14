-- 060 (P19) 通用库存显示方案（版本/头）+ 盘点/循环盘点读数重量来源。
-- 本批唯一迁移；不修改 059 及以前；不改库存键、写链、审计动作与已有业务数据。
SET SESSION lock_wait_timeout=5;

-- 通用显示方案版本（全局方案，scope=*；版本不可变，历史保留；保存写审计 stock.display_plan.save）。
CREATE TABLE stock_display_plan_versions (
  id CHAR(36) NOT NULL,
  version_no INT NOT NULL,
  config_json JSON NOT NULL,
  config_sha256 CHAR(64) NOT NULL,
  note VARCHAR(500) NULL,
  created_by VARCHAR(80) NOT NULL,
  created_at DATETIME(3) NOT NULL,
  superseded_at DATETIME(3) NULL,
  PRIMARY KEY(id),
  UNIQUE KEY stock_display_plan_version_no_uq(version_no),
  CONSTRAINT stock_display_plan_versions_creator_fk FOREIGN KEY(created_by) REFERENCES owner(username) ON DELETE RESTRICT,
  CONSTRAINT stock_display_plan_versions_json_chk CHECK(JSON_VALID(config_json)),
  CONSTRAINT stock_display_plan_versions_sha_chk CHECK(CHAR_LENGTH(config_sha256)=64)
) ENGINE=InnoDB;

-- 通用显示方案头（单行 id=1；active_version_id + revision 乐观锁 CAS）。
CREATE TABLE stock_display_plan_heads (
  id TINYINT NOT NULL,
  active_version_id CHAR(36) NOT NULL,
  revision INT UNSIGNED NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  PRIMARY KEY(id),
  CONSTRAINT stock_display_plan_heads_single_chk CHECK(id=1),
  CONSTRAINT stock_display_plan_heads_revision_chk CHECK(revision>=1),
  CONSTRAINT stock_display_plan_heads_version_fk FOREIGN KEY(active_version_id) REFERENCES stock_display_plan_versions(id) ON DELETE RESTRICT
) ENGINE=InnoDB;

-- 重量来源持久化：estimated|manual；历史 NULL 视为未知/手工，不回填、不自动重算。
ALTER TABLE stocktake_readings
  ADD COLUMN weight_source VARCHAR(16) NULL,
  ADD CONSTRAINT stocktake_readings_weight_source_chk CHECK(weight_source IS NULL OR weight_source IN ('estimated','manual'));

ALTER TABLE cycle_count_readings
  ADD COLUMN weight_source VARCHAR(16) NULL,
  ADD CONSTRAINT cycle_count_readings_weight_source_chk CHECK(weight_source IS NULL OR weight_source IN ('estimated','manual'));
