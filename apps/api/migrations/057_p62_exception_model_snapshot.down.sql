-- 057 down：只丢规格快照列；不删异常包台账行、不改库存/流水。
-- 回退即接受历史行规格丢失（登记时规格已无法从台账恢复）。
ALTER TABLE exception_packages
  DROP COLUMN product_model_snapshot;
