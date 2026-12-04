-- 049 (P3-0e) 异常包台账 / 粗位置与包装特征 / 循环盘点（聚合层 + 件重桶层）。
--
-- 范围：只建结构与约束，不写业务数据、不改 044–048、不改 stocktake_*/stocktake_windows。
-- 明细：
--   1) exception_packages：异常包台账（只记包数/原因/日期，不扫码/不绑包/不写库存流水）；
--      作废留痕（voided_at/void_reason/voided_by 三列同有同空），行只增不改。
--   2) stock / stock_buckets：粗位置（区域）与包装特征信息字段；不进库存键、不参与数量；
--      044 的 last_location_code/last_stack_code/last_inbound_at 保持历史预留、不写入。
--   3) cycle_counts：循环盘点头；inventory_layer=aggregate|bucket，一张单只盘一层（默认 aggregate）。
--      周期/范围/日期/状态/快照/进度/水位/回写操作；active_warehouse 生成列唯一 =>
--      同仓同时最多一张进行中循环盘点（两层也只能串行）。
--   4) cycle_count_snapshots / cycle_count_readings：聚合层按「货主 + 商品」的不可变快照/读数（包/吨）。
--   5) cycle_count_bucket_snapshots / cycle_count_bucket_readings：件重桶层按**完整桶键**
--      （货主+商品+可选批次+可选等级+具体件重克）的不可变快照/读数（件数）。
--   6) cycle_count_cells：库存格级暂停。聚合层行 piece_weight_grams=0、批次/等级为空；
--      件重桶层行带完整桶键。released_at 释放，active_flag 生成列唯一。
--      循环盘点不写 stocktake_windows，不锁全仓。
-- 循环盘点差异回写复用 inventory_operations.operation_type='stocktake.post'，本迁移不新增操作类型。
SET SESSION lock_wait_timeout=5;

CREATE TABLE exception_packages (
  id CHAR(36) PRIMARY KEY,
  number VARCHAR(80) NOT NULL UNIQUE,
  owner_code VARCHAR(80) NOT NULL,
  warehouse_code VARCHAR(80) NOT NULL,
  product_id CHAR(36) NOT NULL,
  product_code VARCHAR(80) NOT NULL,
  product_name_snapshot VARCHAR(200) NOT NULL,
  batch_id CHAR(36) NULL,
  batch_no_snapshot VARCHAR(64) NULL,
  grade VARCHAR(32) NULL,
  packages INT NOT NULL CHECK (packages > 0),
  reason_code VARCHAR(16) NOT NULL CHECK (reason_code IN ('damaged','wet','contaminated','other')),
  business_date DATE NOT NULL,
  remark VARCHAR(500) NULL,
  voided_at DATETIME(3) NULL,
  void_reason VARCHAR(500) NULL,
  voided_by VARCHAR(80) NULL,
  created_by VARCHAR(80) NOT NULL,
  created_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  KEY exception_date_id (business_date, id),
  KEY exception_warehouse_date (warehouse_code, business_date, id),
  KEY exception_owner_date (owner_code, business_date, id),
  KEY exception_product (product_id),
  KEY exception_batch (batch_id, product_id),
  CONSTRAINT exception_owner_fk FOREIGN KEY (owner_code) REFERENCES master_owners(code) ON DELETE RESTRICT,
  CONSTRAINT exception_warehouse_fk FOREIGN KEY (warehouse_code) REFERENCES master_warehouses(code) ON DELETE RESTRICT,
  CONSTRAINT exception_product_owner_fk FOREIGN KEY (owner_code, product_id)
    REFERENCES master_products(owner_code, id) ON DELETE RESTRICT,
  CONSTRAINT exception_product_code_fk FOREIGN KEY (product_code) REFERENCES master_products(code) ON DELETE RESTRICT,
  CONSTRAINT exception_batch_product_fk FOREIGN KEY (batch_id, product_id)
    REFERENCES product_batches(id, product_id) ON DELETE RESTRICT,
  CONSTRAINT exception_created_by_fk FOREIGN KEY (created_by) REFERENCES owner(username) ON DELETE RESTRICT,
  CONSTRAINT exception_voided_by_fk FOREIGN KEY (voided_by) REFERENCES owner(username) ON DELETE RESTRICT,
  CONSTRAINT exception_grade_batch_chk CHECK (batch_id IS NOT NULL OR grade IS NULL),
  CONSTRAINT exception_grade_not_blank_chk CHECK (grade IS NULL OR CHAR_LENGTH(grade) > 0),
  CONSTRAINT exception_other_remark_chk CHECK (
    reason_code <> 'other' OR (remark IS NOT NULL AND CHAR_LENGTH(TRIM(remark)) > 0)),
  CONSTRAINT exception_void_chk CHECK (
    (voided_at IS NULL AND void_reason IS NULL AND voided_by IS NULL)
    OR (voided_at IS NOT NULL AND void_reason IS NOT NULL AND voided_by IS NOT NULL))
) ENGINE=InnoDB;

ALTER TABLE stock
  ADD COLUMN rough_area VARCHAR(64) NULL,
  ADD COLUMN packaging_trait VARCHAR(64) NULL,
  ADD COLUMN rough_location_updated_at DATETIME(3) NULL,
  ADD CONSTRAINT stock_rough_area_chk CHECK (
    rough_area IS NULL OR (CHAR_LENGTH(TRIM(rough_area)) > 0 AND CHAR_LENGTH(rough_area) <= 64)),
  ADD CONSTRAINT stock_packaging_trait_chk CHECK (
    packaging_trait IS NULL OR (CHAR_LENGTH(TRIM(packaging_trait)) > 0 AND CHAR_LENGTH(packaging_trait) <= 64)),
  ADD KEY stock_rough_area_idx (warehouse_code, rough_area);

ALTER TABLE stock_buckets
  ADD COLUMN rough_area VARCHAR(64) NULL,
  ADD COLUMN packaging_trait VARCHAR(64) NULL,
  ADD COLUMN rough_location_updated_at DATETIME(3) NULL,
  ADD CONSTRAINT bucket_rough_area_chk CHECK (
    rough_area IS NULL OR (CHAR_LENGTH(TRIM(rough_area)) > 0 AND CHAR_LENGTH(rough_area) <= 64)),
  ADD CONSTRAINT bucket_packaging_trait_chk CHECK (
    packaging_trait IS NULL OR (CHAR_LENGTH(TRIM(packaging_trait)) > 0 AND CHAR_LENGTH(packaging_trait) <= 64)),
  ADD KEY bucket_rough_area_idx (warehouse_code, rough_area);

CREATE TABLE cycle_counts (
  id CHAR(36) PRIMARY KEY,
  number VARCHAR(80) NOT NULL UNIQUE,
  warehouse_code VARCHAR(80) NOT NULL,
  inventory_layer VARCHAR(16) NOT NULL DEFAULT 'aggregate' CHECK (inventory_layer IN ('aggregate','bucket')),
  cycle_type VARCHAR(16) NOT NULL CHECK (cycle_type IN ('weekly','monthly','quarterly')),
  scope_kind VARCHAR(16) NOT NULL CHECK (scope_kind IN ('area','products','sample')),
  scope_area VARCHAR(64) NULL,
  sample_percent TINYINT UNSIGNED NULL,
  business_date DATE NOT NULL,
  status VARCHAR(16) NOT NULL DEFAULT 'counting' CHECK (status IN ('counting','completed','voided')),
  snapshot_at DATETIME(3) NOT NULL,
  journal_watermark BIGINT UNSIGNED NOT NULL,
  snapshot_hash CHAR(64) NOT NULL,
  revision INT UNSIGNED NOT NULL DEFAULT 0,
  line_count INT UNSIGNED NOT NULL,
  next_due_on DATE NULL,
  created_by VARCHAR(80) NOT NULL,
  created_at DATETIME(3) NOT NULL,
  closed_at DATETIME(3) NULL,
  close_reason VARCHAR(500) NULL,
  operation_id CHAR(36) NULL UNIQUE,
  active_warehouse VARCHAR(80) GENERATED ALWAYS AS (IF(status = 'counting', warehouse_code, NULL)) STORED,
  UNIQUE KEY cycle_active_warehouse (active_warehouse),
  KEY cycle_status_date (status, business_date, id),
  KEY cycle_warehouse_date (warehouse_code, business_date, id),
  KEY cycle_due (next_due_on),
  CONSTRAINT cycle_warehouse_fk FOREIGN KEY (warehouse_code) REFERENCES master_warehouses(code) ON DELETE RESTRICT,
  CONSTRAINT cycle_created_by_fk FOREIGN KEY (created_by) REFERENCES owner(username) ON DELETE RESTRICT,
  CONSTRAINT cycle_operation_fk FOREIGN KEY (operation_id) REFERENCES inventory_operations(id) ON DELETE RESTRICT,
  CONSTRAINT cycle_scope_area_chk CHECK (
    (scope_kind = 'area' AND scope_area IS NOT NULL AND CHAR_LENGTH(TRIM(scope_area)) > 0)
    OR (scope_kind <> 'area' AND scope_area IS NULL)),
  CONSTRAINT cycle_sample_chk CHECK (
    (scope_kind = 'sample' AND sample_percent BETWEEN 1 AND 100)
    OR (scope_kind <> 'sample' AND sample_percent IS NULL))
) ENGINE=InnoDB;

CREATE TABLE cycle_count_snapshots (
  cycle_count_id CHAR(36) NOT NULL,
  owner_code VARCHAR(80) NOT NULL,
  product_id CHAR(36) NOT NULL,
  product_code VARCHAR(80) NOT NULL,
  product_name VARCHAR(200) NOT NULL,
  packages INT NOT NULL CHECK (packages >= 0),
  weight_tonnes DECIMAL(12,4) NOT NULL CHECK (weight_tonnes >= 0),
  PRIMARY KEY (cycle_count_id, owner_code, product_code),
  KEY cycle_snapshot_product (cycle_count_id, product_id),
  CONSTRAINT cycle_snapshot_head_fk FOREIGN KEY (cycle_count_id) REFERENCES cycle_counts(id) ON DELETE RESTRICT,
  CONSTRAINT cycle_snapshot_owner_fk FOREIGN KEY (owner_code) REFERENCES master_owners(code) ON DELETE RESTRICT,
  CONSTRAINT cycle_snapshot_product_owner_fk FOREIGN KEY (owner_code, product_id)
    REFERENCES master_products(owner_code, id) ON DELETE RESTRICT,
  CONSTRAINT cycle_snapshot_product_code_fk FOREIGN KEY (product_code) REFERENCES master_products(code) ON DELETE RESTRICT
) ENGINE=InnoDB;
CREATE TRIGGER cycle_count_snapshot_no_update BEFORE UPDATE ON cycle_count_snapshots
  FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Cycle count snapshots are immutable';
CREATE TRIGGER cycle_count_snapshot_no_delete BEFORE DELETE ON cycle_count_snapshots
  FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Cycle count snapshots are immutable';

CREATE TABLE cycle_count_readings (
  cycle_count_id CHAR(36) NOT NULL,
  owner_code VARCHAR(80) NOT NULL,
  product_code VARCHAR(80) NOT NULL,
  packages INT NULL CHECK (packages IS NULL OR packages >= 0),
  weight_tonnes DECIMAL(12,4) NULL CHECK (weight_tonnes IS NULL OR weight_tonnes >= 0),
  revision INT UNSIGNED NOT NULL DEFAULT 0,
  updated_by VARCHAR(80) NULL,
  updated_at DATETIME(3) NULL,
  PRIMARY KEY (cycle_count_id, owner_code, product_code),
  CONSTRAINT cycle_reading_snapshot_fk FOREIGN KEY (cycle_count_id, owner_code, product_code)
    REFERENCES cycle_count_snapshots(cycle_count_id, owner_code, product_code) ON DELETE RESTRICT,
  CONSTRAINT cycle_reading_updated_by_fk FOREIGN KEY (updated_by) REFERENCES owner(username) ON DELETE RESTRICT,
  CONSTRAINT cycle_reading_pair_chk CHECK ((packages IS NULL) = (weight_tonnes IS NULL))
) ENGINE=InnoDB;

-- 件重桶层快照：完整桶键（含 NULL 归一的 batch_key/grade_key），不可变。
CREATE TABLE cycle_count_bucket_snapshots (
  cycle_count_id CHAR(36) NOT NULL,
  owner_code VARCHAR(80) NOT NULL,
  product_id CHAR(36) NOT NULL,
  product_code VARCHAR(80) NOT NULL,
  product_name VARCHAR(200) NOT NULL,
  batch_id CHAR(36) NULL,
  grade VARCHAR(32) NULL,
  batch_key CHAR(36) GENERATED ALWAYS AS (IFNULL(batch_id,'')) STORED,
  grade_key VARCHAR(32) GENERATED ALWAYS AS (IFNULL(grade,'')) STORED,
  piece_weight_grams INT NOT NULL,
  pieces INT NOT NULL CHECK (pieces >= 0),
  PRIMARY KEY (cycle_count_id, owner_code, product_code, batch_key, grade_key, piece_weight_grams),
  KEY cycle_bucket_snapshot_product (cycle_count_id, product_id),
  KEY cycle_bucket_snapshot_batch (batch_id, product_id),
  CONSTRAINT cycle_bucket_snapshot_head_fk FOREIGN KEY (cycle_count_id) REFERENCES cycle_counts(id) ON DELETE RESTRICT,
  CONSTRAINT cycle_bucket_snapshot_owner_fk FOREIGN KEY (owner_code) REFERENCES master_owners(code) ON DELETE RESTRICT,
  CONSTRAINT cycle_bucket_snapshot_product_owner_fk FOREIGN KEY (owner_code, product_id)
    REFERENCES master_products(owner_code, id) ON DELETE RESTRICT,
  CONSTRAINT cycle_bucket_snapshot_batch_product_fk FOREIGN KEY (batch_id, product_id)
    REFERENCES product_batches(id, product_id) ON DELETE RESTRICT,
  CONSTRAINT cycle_bucket_snapshot_weight_chk CHECK (piece_weight_grams > 0 AND MOD(piece_weight_grams,100) = 0),
  CONSTRAINT cycle_bucket_snapshot_grade_batch_chk CHECK (batch_id IS NOT NULL OR grade IS NULL),
  CONSTRAINT cycle_bucket_snapshot_grade_not_blank_chk CHECK (grade IS NULL OR CHAR_LENGTH(grade) > 0)
) ENGINE=InnoDB;
CREATE TRIGGER cycle_count_bucket_snapshot_no_update BEFORE UPDATE ON cycle_count_bucket_snapshots
  FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Cycle count bucket snapshots are immutable';
CREATE TRIGGER cycle_count_bucket_snapshot_no_delete BEFORE DELETE ON cycle_count_bucket_snapshots
  FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Cycle count bucket snapshots are immutable';

CREATE TABLE cycle_count_bucket_readings (
  cycle_count_id CHAR(36) NOT NULL,
  owner_code VARCHAR(80) NOT NULL,
  product_code VARCHAR(80) NOT NULL,
  batch_id CHAR(36) NULL,
  grade VARCHAR(32) NULL,
  batch_key CHAR(36) GENERATED ALWAYS AS (IFNULL(batch_id,'')) STORED,
  grade_key VARCHAR(32) GENERATED ALWAYS AS (IFNULL(grade,'')) STORED,
  piece_weight_grams INT NOT NULL,
  pieces INT NULL CHECK (pieces IS NULL OR pieces >= 0),
  revision INT UNSIGNED NOT NULL DEFAULT 0,
  updated_by VARCHAR(80) NULL,
  updated_at DATETIME(3) NULL,
  PRIMARY KEY (cycle_count_id, owner_code, product_code, batch_key, grade_key, piece_weight_grams),
  CONSTRAINT cycle_bucket_reading_snapshot_fk FOREIGN KEY (
    cycle_count_id, owner_code, product_code, batch_key, grade_key, piece_weight_grams)
    REFERENCES cycle_count_bucket_snapshots(
      cycle_count_id, owner_code, product_code, batch_key, grade_key, piece_weight_grams) ON DELETE RESTRICT,
  CONSTRAINT cycle_bucket_reading_updated_by_fk FOREIGN KEY (updated_by) REFERENCES owner(username) ON DELETE RESTRICT,
  CONSTRAINT cycle_bucket_reading_weight_chk CHECK (piece_weight_grams > 0 AND MOD(piece_weight_grams,100) = 0),
  CONSTRAINT cycle_bucket_reading_grade_batch_chk CHECK (batch_id IS NOT NULL OR grade IS NULL),
  CONSTRAINT cycle_bucket_reading_grade_not_blank_chk CHECK (grade IS NULL OR CHAR_LENGTH(grade) > 0)
) ENGINE=InnoDB;

-- 库存格级暂停：aggregate 行 grams=0 且批次/等级为空；bucket 行带完整桶键。
CREATE TABLE cycle_count_cells (
  cycle_count_id CHAR(36) NOT NULL,
  inventory_layer VARCHAR(16) NOT NULL CHECK (inventory_layer IN ('aggregate','bucket')),
  warehouse_code VARCHAR(80) NOT NULL,
  owner_code VARCHAR(80) NOT NULL,
  product_id CHAR(36) NOT NULL,
  product_code VARCHAR(80) NOT NULL,
  batch_id CHAR(36) NULL,
  grade VARCHAR(32) NULL,
  batch_key CHAR(36) GENERATED ALWAYS AS (IFNULL(batch_id,'')) STORED,
  grade_key VARCHAR(32) GENERATED ALWAYS AS (IFNULL(grade,'')) STORED,
  piece_weight_grams INT NOT NULL DEFAULT 0,
  released_at DATETIME(3) NULL,
  active_flag TINYINT GENERATED ALWAYS AS (IF(released_at IS NULL, 1, NULL)) STORED,
  PRIMARY KEY (cycle_count_id, owner_code, product_code, batch_key, grade_key, piece_weight_grams),
  UNIQUE KEY cycle_active_cell (
    warehouse_code, owner_code, product_code, batch_key, grade_key, piece_weight_grams, active_flag),
  KEY cycle_cell_lookup (warehouse_code, owner_code, product_code, inventory_layer),
  CONSTRAINT cycle_cell_head_fk FOREIGN KEY (cycle_count_id) REFERENCES cycle_counts(id) ON DELETE RESTRICT,
  CONSTRAINT cycle_cell_warehouse_fk FOREIGN KEY (warehouse_code) REFERENCES master_warehouses(code) ON DELETE RESTRICT,
  CONSTRAINT cycle_cell_owner_fk FOREIGN KEY (owner_code) REFERENCES master_owners(code) ON DELETE RESTRICT,
  CONSTRAINT cycle_cell_product_owner_fk FOREIGN KEY (owner_code, product_id)
    REFERENCES master_products(owner_code, id) ON DELETE RESTRICT,
  CONSTRAINT cycle_cell_product_code_fk FOREIGN KEY (product_code) REFERENCES master_products(code) ON DELETE RESTRICT,
  CONSTRAINT cycle_cell_batch_product_fk FOREIGN KEY (batch_id, product_id)
    REFERENCES product_batches(id, product_id) ON DELETE RESTRICT,
  CONSTRAINT cycle_cell_layer_chk CHECK (
    (inventory_layer = 'aggregate' AND piece_weight_grams = 0 AND batch_id IS NULL AND grade IS NULL)
    OR (inventory_layer = 'bucket' AND piece_weight_grams > 0 AND MOD(piece_weight_grams,100) = 0)),
  CONSTRAINT cycle_cell_grade_batch_chk CHECK (batch_id IS NOT NULL OR grade IS NULL),
  CONSTRAINT cycle_cell_grade_not_blank_chk CHECK (grade IS NULL OR CHAR_LENGTH(grade) > 0)
) ENGINE=InnoDB;
