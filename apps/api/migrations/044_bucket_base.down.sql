-- 044 down：先守卫（桶/影子桶有数据拒绝回退），再按 桶表 → 行外键/索引/CHECK → 行列 → 父表唯一键 逆序拆除。
-- 行的 owner_code/product_id 是由单头货主与 product_code 推导出来的冗余身份，删除不丢业务证据；
-- stock_buckets 一旦有数据就是库存证据，禁止随迁移静默删除。
CREATE TEMPORARY TABLE p3_3b0_down_guard (
  bucket_rows INT NOT NULL,
  CONSTRAINT p3_3b0_bucket_rows_chk CHECK(bucket_rows=0)
);
INSERT INTO p3_3b0_down_guard(bucket_rows) SELECT COUNT(*) FROM stock_buckets;
DROP TEMPORARY TABLE p3_3b0_down_guard;

DROP TABLE stock_buckets;

ALTER TABLE inbound_lines
  DROP FOREIGN KEY inbound_line_doc_owner_fk,
  DROP FOREIGN KEY inbound_line_product_owner_fk,
  DROP FOREIGN KEY inbound_line_batch_product_fk,
  DROP INDEX inbound_line_doc_owner,
  DROP INDEX inbound_line_owner_product,
  DROP INDEX inbound_line_batch_product,
  DROP CHECK inbound_line_owner_identity_chk,
  DROP CHECK inbound_line_batch_product_chk,
  DROP CHECK inbound_line_product_identity_chk,
  DROP COLUMN product_id,
  DROP COLUMN owner_code;

ALTER TABLE outbound_lines
  DROP FOREIGN KEY outbound_line_doc_owner_fk,
  DROP FOREIGN KEY outbound_line_product_owner_fk,
  DROP FOREIGN KEY outbound_line_batch_product_fk,
  DROP INDEX outbound_line_doc_owner,
  DROP INDEX outbound_line_owner_product,
  DROP INDEX outbound_line_batch_product,
  DROP CHECK outbound_line_owner_identity_chk,
  DROP CHECK outbound_line_batch_product_chk,
  DROP CHECK outbound_line_product_identity_chk,
  DROP COLUMN product_id,
  DROP COLUMN owner_code;

ALTER TABLE outbound_orders
  DROP INDEX outbound_id_owner_uq;
ALTER TABLE inbound_receipts
  DROP INDEX inbound_id_owner_uq;
ALTER TABLE product_batches
  DROP INDEX batch_id_product_uq;
