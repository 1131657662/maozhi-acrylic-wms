-- 049 down：数据守卫由 migrate.ts 的 guardP3_0EDown 先行拒绝（新表非空 / 粗位置列有值）。
-- 触发器随表删除，这里显式按顺序拆除；再删新索引/列，不动 044–048。
DROP TRIGGER IF EXISTS cycle_count_bucket_snapshot_no_delete;
DROP TRIGGER IF EXISTS cycle_count_bucket_snapshot_no_update;
DROP TRIGGER IF EXISTS cycle_count_snapshot_no_delete;
DROP TRIGGER IF EXISTS cycle_count_snapshot_no_update;
DROP TABLE cycle_count_cells;
DROP TABLE cycle_count_bucket_readings;
DROP TABLE cycle_count_bucket_snapshots;
DROP TABLE cycle_count_readings;
DROP TABLE cycle_count_snapshots;
DROP TABLE cycle_counts;
DROP TABLE exception_packages;
ALTER TABLE stock_buckets
  DROP CHECK bucket_rough_area_chk,
  DROP CHECK bucket_packaging_trait_chk,
  DROP INDEX bucket_rough_area_idx,
  DROP COLUMN rough_location_updated_at,
  DROP COLUMN packaging_trait,
  DROP COLUMN rough_area;
ALTER TABLE stock
  DROP CHECK stock_rough_area_chk,
  DROP CHECK stock_packaging_trait_chk,
  DROP INDEX stock_rough_area_idx,
  DROP COLUMN rough_location_updated_at,
  DROP COLUMN packaging_trait,
  DROP COLUMN rough_area;
