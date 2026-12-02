-- 045 down：只有「没有桶层流水、没有切换操作、没有切换运行、没有桶数据」时才允许。
-- 自定义守卫在 apps/api/src/db/bucket-migration.ts（migrate.ts 调用）；本文件只按依赖逆序拆结构。
-- 顺序：stock_buckets 的 run 外键/CHECK/列 → 切换运行表 → stock_journal 的 FK/索引/CHECK/列 → 操作类型枚举回退。
-- 注意：MySQL 可能让 032 的 journal_owner_fk 复用新增的 journal_product_owner(owner_code,...) 索引并自动
-- 丢掉原 journal_owner_fk 索引。删索引前先临时摘掉 journal_owner_fk，删完再按原定义加回（只重建索引，不改数据）。
ALTER TABLE stock_buckets
  DROP FOREIGN KEY bucket_switch_run_fk,
  DROP CHECK bucket_switch_run_chk,
  DROP INDEX bucket_switch_run,
  DROP COLUMN switch_run_id;

DROP TABLE stock_bucket_switch_runs;

-- FK 与索引分两条 ALTER：MySQL 在同一语句内先删索引时仍会读到待删 FK，报 1553。
ALTER TABLE stock_journal
  DROP FOREIGN KEY journal_owner_fk,
  DROP FOREIGN KEY journal_product_owner_fk,
  DROP FOREIGN KEY journal_batch_product_fk;

ALTER TABLE stock_journal
  DROP INDEX journal_product_owner,
  DROP INDEX journal_batch_product,
  DROP INDEX journal_balance_layer,
  DROP INDEX journal_bucket_key,
  DROP INDEX journal_effective_layer,
  DROP CHECK journal_layer_values,
  DROP COLUMN pieces_after,
  DROP COLUMN pieces_before,
  DROP COLUMN piece_weight_grams,
  DROP COLUMN pieces_delta,
  DROP COLUMN inventory_layer,
  DROP COLUMN grade,
  DROP COLUMN batch_id,
  DROP COLUMN product_id;

ALTER TABLE stock_journal
  ADD CONSTRAINT journal_owner_fk FOREIGN KEY(owner_code)
    REFERENCES master_owners(code) ON DELETE RESTRICT;

ALTER TABLE inventory_operations
  DROP CHECK inventory_operation_type,
  ADD CONSTRAINT inventory_operation_type CHECK(operation_type IN
    ('inbound.confirm','outbound.confirm','stock.adjust','inbound.reverse','outbound.reverse','stocktake.post',
     'stock.correct'));
