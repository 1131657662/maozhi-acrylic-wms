-- 051 (P3-2) 删除 P3-1 的 stock 读兼容视图；aggregate/legacy 物理表与数据保持不动。
-- 前置由 migrate.ts 的 preflightStockViewDrop 校验：stock 必须是 aggregate UNION legacy 视图、
-- stock_aggregate 结构完整、stock_legacy 仅含软删 0/0 历史行。
-- 回退由 guardStockViewDown 校验后重建 050 视图，再允许 050 down 继续。
SET SESSION lock_wait_timeout=5;

-- 不用 IF EXISTS：视图缺失/已删/未完成 050 必须显式失败，交给 migrate.ts 的「已中断」守卫。
DROP VIEW stock;
