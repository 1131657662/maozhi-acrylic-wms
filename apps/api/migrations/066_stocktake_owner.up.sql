-- 066 (R1-F01) 盘点聚合快照冻结商品实际货主。
-- 只加可空列 + 索引 + 外键；历史快照保持 owner_code=NULL（不猜测、不回填默认货主）。
-- 不改快照 hash 旧定义，不改 stocktake_snapshot_no_update/no_delete 不可变触发器。
SET SESSION lock_wait_timeout=5;

ALTER TABLE stocktake_snapshots
  ADD COLUMN owner_code VARCHAR(80) NULL AFTER product_name,
  ADD KEY stocktake_snapshot_owner_idx (owner_code),
  ADD CONSTRAINT stocktake_snapshot_owner_fk
    FOREIGN KEY (owner_code) REFERENCES master_owners(code) ON DELETE RESTRICT;
