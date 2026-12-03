-- 047 down：先拒绝桶层盘点证据（表内数据由 migrate.ts guardedTables、表头由自定义 guard 拒绝），
-- 再按 读数 → 快照 → 盘点头 CHECK/列 逆序拆除；聚合层盘点行只删 inventory_layer 列，不丢业务数据。
-- 触发器随 DROP TABLE 一并删除。
DROP TABLE stocktake_bucket_readings;
DROP TABLE stocktake_bucket_snapshots;

ALTER TABLE stocktakes
  DROP CHECK stocktake_inventory_layer_chk,
  DROP COLUMN inventory_layer;
