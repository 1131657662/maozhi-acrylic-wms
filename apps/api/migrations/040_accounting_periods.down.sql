-- 040 (P3-0d) 回退：期间与快照是关账审计证据，migrate.ts 的 guardedTables 会在有数据时先拒绝；
-- 空库回退只删除本迁移新加的三张表，不改库存/流水/单据。
DROP TABLE IF EXISTS accounting_period_snapshot_lines;
DROP TABLE IF EXISTS accounting_period_snapshots;
DROP TABLE IF EXISTS accounting_periods;
