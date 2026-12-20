-- 066 down：仅在 migrate.ts 守卫确认不存在非空 owner_code 证据后执行（历史快照全为 NULL 或空表）。
-- 只移除快照货主列/索引/外键，不改快照数量、不触发不可变触发器、不回写任何业务数据。
SET SESSION lock_wait_timeout=5;

ALTER TABLE stocktake_snapshots
  DROP FOREIGN KEY stocktake_snapshot_owner_fk,
  DROP KEY stocktake_snapshot_owner_idx,
  DROP COLUMN owner_code;
