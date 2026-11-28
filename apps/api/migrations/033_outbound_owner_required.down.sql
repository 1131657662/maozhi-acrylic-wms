-- 033 down：只放宽可空，不删除任何货主、单据或流水；032 down 的守卫仍会拒绝非默认货主数据。
ALTER TABLE outbound_orders MODIFY COLUMN owner_code VARCHAR(80) NULL;
