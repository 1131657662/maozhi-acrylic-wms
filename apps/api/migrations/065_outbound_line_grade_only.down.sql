-- 065 down：仅当不存在“仅指定等级（batch_id 为空且 grade 非空）”的出库计划行时，
-- 恢复 042 的 outbound_line_grade_batch_chk（等级依附批次）。migrate.ts 守卫先于本 DDL 执行；
-- 不修改入库约束、不删除/改写任何数据。
-- 编号说明（P13WX-13）：由未应用的 063 改名为 065，与四组 063_print/064_billing 不冲突。
SET SESSION lock_wait_timeout=5;

ALTER TABLE outbound_lines
  ADD CONSTRAINT outbound_line_grade_batch_chk CHECK(batch_id IS NOT NULL OR grade IS NULL);
