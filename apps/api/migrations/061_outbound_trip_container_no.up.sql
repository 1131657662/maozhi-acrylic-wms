-- 061 (P21) 出库趟次柜号：一趟一个实际柜号，可空、自由输入（API 归一 trim/空→null）、
-- 允许重复（无唯一约束/无索引/无 CHECK）；历史行保持 NULL，不回填、不复制计划柜号。
SET SESSION lock_wait_timeout=5;

ALTER TABLE outbound_trips
  ADD COLUMN container_no VARCHAR(64) NULL;
