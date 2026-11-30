-- 037 down：结构回退。migrate.ts 在任一对象表 custom_fields 有值时拒绝回退
-- （字段值是业务历史，禁止随迁移静默删除）；全部为空时直接删列，036 的 down 仍可照常执行。
ALTER TABLE inbound_receipts DROP COLUMN custom_fields;
ALTER TABLE inbound_lines DROP COLUMN custom_fields;
ALTER TABLE outbound_orders DROP COLUMN custom_fields;
ALTER TABLE outbound_lines DROP COLUMN custom_fields;
ALTER TABLE master_products DROP COLUMN custom_fields;
ALTER TABLE product_batches DROP COLUMN custom_fields;
ALTER TABLE master_owners DROP COLUMN custom_fields;
