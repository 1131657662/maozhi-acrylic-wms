-- 060 down：回退重量来源列与通用显示方案表。
-- 通用显示方案已有版本记录时拒绝回退（守卫在 apps/api/src/db/migrate.ts，先于本文件 DDL）；
-- 重量来源列按规格直接删除（历史来源信息丢弃需在回退演练记录，不回填、不迁移）。
SET SESSION lock_wait_timeout=5;

ALTER TABLE cycle_count_readings
  DROP CHECK cycle_count_readings_weight_source_chk,
  DROP COLUMN weight_source;

ALTER TABLE stocktake_readings
  DROP CHECK stocktake_readings_weight_source_chk,
  DROP COLUMN weight_source;

DROP TABLE stock_display_plan_heads;
DROP TABLE stock_display_plan_versions;
