-- 037 (P2-4) 自定义字段值：7 类对象表加 custom_fields JSON。
-- 只存字段值对象 {fieldKey: value}，默认 NULL（无值不写空对象）；不建 custom_field_index，
-- 不改库存/流水/单据状态列，也不回填任何历史值（回填/索引/搜索/导出值属 P2-5）。
SET SESSION lock_wait_timeout=5;

ALTER TABLE inbound_receipts ADD COLUMN custom_fields JSON NULL;
ALTER TABLE inbound_lines ADD COLUMN custom_fields JSON NULL;
ALTER TABLE outbound_orders ADD COLUMN custom_fields JSON NULL;
ALTER TABLE outbound_lines ADD COLUMN custom_fields JSON NULL;
ALTER TABLE master_products ADD COLUMN custom_fields JSON NULL;
ALTER TABLE product_batches ADD COLUMN custom_fields JSON NULL;
ALTER TABLE master_owners ADD COLUMN custom_fields JSON NULL;
