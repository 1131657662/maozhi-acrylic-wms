-- 065 (P13-WX D3, R3 P13WX-13) 出库计划行“仅指定等级（批次不限）”：
-- 仅移除 outbound_lines 的“等级依附批次”约束（042 的 outbound_line_grade_batch_chk）；
-- 入库 inbound_lines（inbound_line_grade_batch_chk）、库存桶、作业项、快递/发货事实表约束一律不改。
-- 出库计划行 batch_id 为空 = 该维度不限（wildcard），grade 非空 = 该等级限制；不引入 only-none。
-- 不新建表/列、不改数据、不回填、不触碰库存与流水。down 守卫见 migrate.ts。
-- 编号说明（P13WX-13）：原未应用的 063_outbound_line_grade_only 与四组 063_print/064_billing 冲突，
-- 本分支从未应用到业务库，故改名为 065；集成时须在包含四组 063_print+064_billing 的共同基线之后 rebase，
-- 当前分支（基线 master 4873d5b3）独立验证时允许 063/064 为预留缺口。
SET SESSION lock_wait_timeout=5;

ALTER TABLE outbound_lines DROP CHECK outbound_line_grade_batch_chk;
