-- 057 (P6-2) 异常包台账商品规格快照：登记时冻结规格，历史行按迁移时当前商品资料回填。
-- 只加一列并回填；不写库存/流水、不改 049 既有列/索引/约束、不建新表。
SET SESSION lock_wait_timeout=5;

ALTER TABLE exception_packages
  ADD COLUMN product_model_snapshot VARCHAR(200) NULL AFTER product_name_snapshot;

-- best-effort：057 之前的行拿到的是迁移时当前规格，不是登记时规格；规格为空保持 NULL。
UPDATE exception_packages e
  JOIN master_products p ON p.code=e.product_code
SET e.product_model_snapshot=NULLIF(p.model,'');
