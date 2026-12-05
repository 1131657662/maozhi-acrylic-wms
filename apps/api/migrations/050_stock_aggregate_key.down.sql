-- 050 down：数据守卫由 migrate.ts 的 guardAggregateKeyDown 先行（product_id 可解析、旧键无重复、
-- 兼容视图指向 stock_aggregate+stock_legacy、legacy 行均可原样恢复）。只回结构：数量/软删/来源
-- 原样保留，不丢行；先把 stock_legacy 行恢复到 stock，再删 legacy 表。
DROP VIEW IF EXISTS stock;
ALTER TABLE stock_aggregate
  DROP PRIMARY KEY,
  DROP INDEX stock_aggregate_code_uq,
  DROP COLUMN product_id,
  ADD PRIMARY KEY(warehouse_code, owner_code, product_code, source_del_flag);
RENAME TABLE stock_aggregate TO stock;

INSERT INTO stock(
  warehouse_code, owner_code, product_code, packages, weight_tonnes, source_id, source_del_flag,
  source_row_json, rough_area, packaging_trait, rough_location_updated_at)
SELECT warehouse_code, owner_code, product_code, packages, weight_tonnes, source_id, source_del_flag,
  source_row_json, rough_area, packaging_trait, rough_location_updated_at
FROM stock_legacy;

DROP TABLE stock_legacy;
