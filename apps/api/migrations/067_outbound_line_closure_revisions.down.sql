-- 067 down：仅在 migrate.ts 守卫确认不存在 seq>1 修订证据、且不存在 0/0 结束量关闭行后执行。
-- 结构回退：移除修订表并恢复旧的非零结束量约束；不改单据/库存/流水（仅保留原有 outbound_line_closures 行）。
SET SESSION lock_wait_timeout=5;

DROP TABLE outbound_line_closure_revisions;

ALTER TABLE outbound_line_closures
  DROP CHECK p51_closure_qty_chk,
  ADD CONSTRAINT p51_closure_qty_chk CHECK(cancelled_packages>0 OR cancelled_weight_grams>0);
