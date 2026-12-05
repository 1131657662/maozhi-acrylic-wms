-- 050 down：数据守卫由 migrate.ts 的 guardAggregateKeyDown 先行（product_id 可解析、旧键无重复、
-- stock 兼容视图存在且指向 stock_aggregate）。只回结构：数量/软删/来源原样保留，不丢行。
DROP VIEW IF EXISTS stock;
ALTER TABLE stock_aggregate
  DROP PRIMARY KEY,
  DROP INDEX stock_aggregate_code_uq,
  DROP COLUMN product_id,
  ADD PRIMARY KEY(warehouse_code, owner_code, product_code, source_del_flag);
RENAME TABLE stock_aggregate TO stock;
