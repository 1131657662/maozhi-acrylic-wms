-- 046 (P3-3b2a) 出库件重桶更正证据：按完整桶键记录更正前后件数。
--
-- 范围：只建结构与约束，不写库存、不改 stock/stock_journal、不改聚合层、不做桶级盘点/报表/切换。
-- 依赖 044：product_batches UNIQUE(id,product_id) 与 master_products UNIQUE(owner_code,id)；
-- 依赖 016：outbound_shipment_lines(id) 主键；本迁移补 UNIQUE(id,order_line_id) 作为复合外键父索引，
--          保证「更正引用的发货明细属于该订单行」，而不是只靠服务层校验。
-- 分工：聚合层更正证据仍在 document_correction_lines（包/吨）；桶层更正证据只写本表（完整桶键 + 件数前后值）。
--       stock_journal 的桶行仍是库存账；本表是更正单的行证据，两者由 correction_id + 完整桶键对应。
-- down：migrate.ts 的 guardedTables 先拒绝表内任何数据（更正证据不可静默删除），再删表与父唯一键。
SET SESSION lock_wait_timeout=5;

-- 1) 父表复合唯一键：outbound_shipment_lines(id, order_line_id)。
ALTER TABLE outbound_shipment_lines
  ADD UNIQUE KEY shipment_line_identity(id,order_line_id);

-- 2) 桶层更正证据表：主键即完整桶键（NULL 用生成列归一），同一更正单同一桶键只允许一行。
CREATE TABLE document_correction_bucket_lines (
  correction_id CHAR(36) NOT NULL,
  outbound_line_id VARCHAR(80) NOT NULL,
  shipment_line_id BIGINT UNSIGNED NOT NULL,
  owner_code VARCHAR(80) NOT NULL,
  product_id CHAR(36) NOT NULL,
  batch_id CHAR(36) NULL,
  grade VARCHAR(32) NULL,
  batch_key CHAR(36) GENERATED ALWAYS AS (IFNULL(batch_id,'')) STORED,
  grade_key VARCHAR(32) GENERATED ALWAYS AS (IFNULL(grade,'')) STORED,
  piece_weight_grams INT NOT NULL,
  pieces_before INT NOT NULL,
  pieces_after INT NOT NULL,
  pieces_delta INT NOT NULL,
  PRIMARY KEY(correction_id,outbound_line_id,product_id,batch_key,grade_key,piece_weight_grams),
  KEY correction_bucket_shipment(shipment_line_id,outbound_line_id),
  KEY correction_bucket_product(owner_code,product_id),
  KEY correction_bucket_batch(batch_id,product_id),
  KEY correction_bucket_line(outbound_line_id,product_id,batch_key,grade_key,piece_weight_grams),
  CONSTRAINT correction_bucket_correction_fk FOREIGN KEY(correction_id)
    REFERENCES document_corrections(id) ON DELETE RESTRICT,
  CONSTRAINT correction_bucket_line_fk FOREIGN KEY(outbound_line_id)
    REFERENCES outbound_lines(id) ON DELETE RESTRICT,
  CONSTRAINT correction_bucket_shipment_fk FOREIGN KEY(shipment_line_id,outbound_line_id)
    REFERENCES outbound_shipment_lines(id,order_line_id) ON DELETE RESTRICT,
  CONSTRAINT correction_bucket_product_owner_fk FOREIGN KEY(owner_code,product_id)
    REFERENCES master_products(owner_code,id) ON DELETE RESTRICT,
  CONSTRAINT correction_bucket_batch_product_fk FOREIGN KEY(batch_id,product_id)
    REFERENCES product_batches(id,product_id) ON DELETE RESTRICT,
  CONSTRAINT correction_bucket_pieces_chk CHECK(
    pieces_before>=0 AND pieces_after>=0
    AND pieces_after-pieces_before=pieces_delta
    AND pieces_delta<>0),
  CONSTRAINT correction_bucket_weight_chk CHECK(
    piece_weight_grams>0 AND MOD(piece_weight_grams,100)=0),
  CONSTRAINT correction_bucket_grade_batch_chk CHECK(batch_id IS NOT NULL OR grade IS NULL),
  CONSTRAINT correction_bucket_grade_not_blank_chk CHECK(grade IS NULL OR CHAR_LENGTH(grade)>0)
) ENGINE=InnoDB;
