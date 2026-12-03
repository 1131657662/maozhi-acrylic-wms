-- 047 (P3-3b2b-1) 桶级盘点：盘点头分层 + 桶键快照/读数。
--
-- 范围：只建结构与约束，不写库存、不改 stock/stock_journal、不做盘点回写/桶调整、不改 Web。
-- 依赖 044/045/046：桶键生成列与复合外键沿用 044/046 口径；盘点头分层只加列与 CHECK。
-- 明细：
--   1) stocktakes.inventory_layer：aggregate（默认，历史行自动回填）/ bucket；一张盘点单只盘一层。
--   2) stocktake_bucket_snapshots：按完整桶键（warehouse 由盘点头固定）一件一行、不可变；
--      batch_key/grade_key 用 STORED 生成列把 NULL 归一到 ''，与 044 桶键一致。
--   3) stocktake_bucket_readings：逐桶实盘件数 NULL=未盘（不当作 0）、行级 revision。
-- 桶快照/读数不建到 stock_buckets 的外键：stock_buckets 主键含 is_shadow，FK 无法表达「只引用实桶」，
-- 服务层创建只取 is_shadow=0，回写时按完整桶键加锁复核。
SET SESSION lock_wait_timeout=5;

-- 1) 盘点头分层；历史行由 DEFAULT 回填 aggregate，不重标、不改业务数据。
ALTER TABLE stocktakes
  ADD COLUMN inventory_layer VARCHAR(16) NOT NULL DEFAULT 'aggregate' AFTER scope_kind,
  ADD CONSTRAINT stocktake_inventory_layer_chk CHECK(inventory_layer IN ('aggregate','bucket'));

-- 2) 桶键快照：同一盘点同一桶键只能一行；不可变（触发器见第 3 节后）。
CREATE TABLE stocktake_bucket_snapshots (
  stocktake_id CHAR(36) NOT NULL,
  owner_code VARCHAR(80) NOT NULL,
  product_id CHAR(36) NOT NULL,
  product_code VARCHAR(80) NOT NULL,
  product_name VARCHAR(200) NOT NULL,
  batch_id CHAR(36) NULL,
  grade VARCHAR(32) NULL,
  batch_key CHAR(36) GENERATED ALWAYS AS (IFNULL(batch_id,'')) STORED,
  grade_key VARCHAR(32) GENERATED ALWAYS AS (IFNULL(grade,'')) STORED,
  piece_weight_grams INT NOT NULL,
  pieces INT NOT NULL,
  PRIMARY KEY(stocktake_id,owner_code,product_id,batch_key,grade_key,piece_weight_grams),
  KEY bucket_snapshot_product(stocktake_id,product_code),
  KEY bucket_snapshot_owner_product(owner_code,product_id),
  KEY bucket_snapshot_batch(batch_id,product_id),
  CONSTRAINT bucket_snapshot_stocktake_fk FOREIGN KEY(stocktake_id)
    REFERENCES stocktakes(id) ON DELETE RESTRICT,
  CONSTRAINT bucket_snapshot_owner_fk FOREIGN KEY(owner_code)
    REFERENCES master_owners(code) ON DELETE RESTRICT,
  CONSTRAINT bucket_snapshot_product_owner_fk FOREIGN KEY(owner_code,product_id)
    REFERENCES master_products(owner_code,id) ON DELETE RESTRICT,
  CONSTRAINT bucket_snapshot_batch_product_fk FOREIGN KEY(batch_id,product_id)
    REFERENCES product_batches(id,product_id) ON DELETE RESTRICT,
  CONSTRAINT bucket_snapshot_pieces_chk CHECK(pieces>=0),
  CONSTRAINT bucket_snapshot_weight_chk CHECK(piece_weight_grams>0 AND MOD(piece_weight_grams,100)=0),
  CONSTRAINT bucket_snapshot_grade_batch_chk CHECK(batch_id IS NOT NULL OR grade IS NULL),
  CONSTRAINT bucket_snapshot_grade_not_blank_chk CHECK(grade IS NULL OR CHAR_LENGTH(grade)>0)
) ENGINE=InnoDB;

-- 3) 逐桶读数：pieces NULL=未盘；复合外键只允许已快照的桶键，不能凭空加桶。
CREATE TABLE stocktake_bucket_readings (
  stocktake_id CHAR(36) NOT NULL,
  owner_code VARCHAR(80) NOT NULL,
  product_id CHAR(36) NOT NULL,
  batch_id CHAR(36) NULL,
  grade VARCHAR(32) NULL,
  batch_key CHAR(36) GENERATED ALWAYS AS (IFNULL(batch_id,'')) STORED,
  grade_key VARCHAR(32) GENERATED ALWAYS AS (IFNULL(grade,'')) STORED,
  piece_weight_grams INT NOT NULL,
  pieces INT NULL,
  revision INT UNSIGNED NOT NULL DEFAULT 0,
  updated_by VARCHAR(80) NULL,
  updated_at DATETIME(3) NULL,
  PRIMARY KEY(stocktake_id,owner_code,product_id,batch_key,grade_key,piece_weight_grams),
  CONSTRAINT bucket_reading_snapshot_fk FOREIGN KEY(
    stocktake_id,owner_code,product_id,batch_key,grade_key,piece_weight_grams)
    REFERENCES stocktake_bucket_snapshots(
      stocktake_id,owner_code,product_id,batch_key,grade_key,piece_weight_grams) ON DELETE RESTRICT,
  CONSTRAINT bucket_reading_updated_by_fk FOREIGN KEY(updated_by)
    REFERENCES owner(username) ON DELETE RESTRICT,
  CONSTRAINT bucket_reading_pieces_chk CHECK(pieces IS NULL OR pieces>=0),
  CONSTRAINT bucket_reading_weight_chk CHECK(piece_weight_grams>0 AND MOD(piece_weight_grams,100)=0),
  CONSTRAINT bucket_reading_grade_batch_chk CHECK(batch_id IS NOT NULL OR grade IS NULL),
  CONSTRAINT bucket_reading_grade_not_blank_chk CHECK(grade IS NULL OR CHAR_LENGTH(grade)>0)
) ENGINE=InnoDB;

-- 4) 不可变快照：同 009 口径，只允许 INSERT；单条 SIGNAL 语句，迁移切分安全。
CREATE TRIGGER stocktake_bucket_snapshot_no_update BEFORE UPDATE ON stocktake_bucket_snapshots
  FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Stocktake bucket snapshots are immutable';
CREATE TRIGGER stocktake_bucket_snapshot_no_delete BEFORE DELETE ON stocktake_bucket_snapshots
  FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Stocktake bucket snapshots are immutable';
