-- 045 (P3-3b1) 件重桶流水层 / 切换运行 / 桶归属。
--
-- 范围：只建结构与约束，不写库存、不改 stock、不做入库建桶/出库扣桶、不改 Web。
-- 依赖 044：stock_journal 的 (batch_id, product_id) 复合外键依赖 product_batches UNIQUE(id,product_id)。
-- 层契约（P3_3B_SPEC §4.3）：
--   aggregate 行：inventory_layer='aggregate'，product_id/batch_id/grade/pieces_* 全 NULL，现有包/吨增减不变；
--   bucket 行：inventory_layer='bucket'，桶键 product_id/batch_id/grade/piece_weight_grams 非空（无批号/未分级为 NULL），
--             pieces_delta/pieces_before/pieces_after 非空且前后差=delta，聚合列（packages_delta/tonnes_delta 与前后值）全 0。
-- 历史流水由 DEFAULT 'aggregate' 回填，不重标、不丢任何流水；桶行必须写 product_code（历史别名，NOT NULL）。
SET SESSION lock_wait_timeout=5;

-- 1) stock_journal 层列与桶键列：先加列，历史行自动 inventory_layer='aggregate'、桶键列 NULL。
ALTER TABLE stock_journal
  ADD COLUMN product_id CHAR(36) NULL AFTER product_code,
  ADD COLUMN batch_id CHAR(36) NULL AFTER product_id,
  ADD COLUMN grade VARCHAR(32) NULL AFTER batch_id,
  ADD COLUMN inventory_layer VARCHAR(16) NOT NULL DEFAULT 'aggregate' AFTER grade,
  ADD COLUMN pieces_delta INT NULL AFTER inventory_layer,
  ADD COLUMN piece_weight_grams INT NULL AFTER pieces_delta,
  ADD COLUMN pieces_before INT NULL AFTER piece_weight_grams,
  ADD COLUMN pieces_after INT NULL AFTER pieces_before;

-- 2) 桶键索引、两条复合外键与层值 CHECK。
--    两条外键让桶行的商品/批次归属由库层兜底；聚合行桶键为 NULL，不参与外键。
ALTER TABLE stock_journal
  ADD KEY journal_product_owner(owner_code, product_id),
  ADD KEY journal_batch_product(batch_id, product_id),
  ADD KEY journal_balance_layer(warehouse_code, owner_code, product_id, inventory_layer, id),
  ADD KEY journal_bucket_key(inventory_layer, warehouse_code, owner_code, product_id, batch_id, grade, piece_weight_grams, id),
  ADD KEY journal_effective_layer(inventory_layer, effective_date, warehouse_code, owner_code, product_code),
  ADD CONSTRAINT journal_product_owner_fk FOREIGN KEY(owner_code, product_id)
    REFERENCES master_products(owner_code, id) ON DELETE RESTRICT,
  ADD CONSTRAINT journal_batch_product_fk FOREIGN KEY(batch_id, product_id)
    REFERENCES product_batches(id, product_id) ON DELETE RESTRICT,
  ADD CONSTRAINT journal_layer_values CHECK(
    (inventory_layer='aggregate'
      AND product_id IS NULL AND batch_id IS NULL AND grade IS NULL
      AND pieces_delta IS NULL AND piece_weight_grams IS NULL
      AND pieces_before IS NULL AND pieces_after IS NULL)
    OR
    (inventory_layer='bucket'
      AND product_id IS NOT NULL
      AND pieces_delta IS NOT NULL AND piece_weight_grams IS NOT NULL
      AND pieces_before IS NOT NULL AND pieces_after IS NOT NULL
      AND pieces_after - pieces_before = pieces_delta
      AND pieces_before >= 0 AND pieces_after >= 0
      AND piece_weight_grams > 0 AND MOD(piece_weight_grams,100)=0
      AND (batch_id IS NOT NULL OR grade IS NULL)
      AND (grade IS NULL OR CHAR_LENGTH(grade)>0)
      AND packages_delta=0 AND tonnes_delta=0
      AND packages_before IS NOT NULL AND packages_before=0
      AND packages_after IS NOT NULL AND packages_after=0
      AND tonnes_before IS NOT NULL AND tonnes_before=0
      AND tonnes_after IS NOT NULL AND tonnes_after=0)
  );

-- 3) 桶切换运行：只记录 live 聚合 cell（source_del_flag=0）的影子/提升/中止/接管链。
--    自引用（reopened_from_run_id / superseded_by_run_id）只做逻辑引用，不建删除级联；
--    run 与影子行是审计证据，任何状态都不得删除。
CREATE TABLE stock_bucket_switch_runs (
  id CHAR(36) PRIMARY KEY,
  warehouse_code VARCHAR(80) NOT NULL,
  owner_code VARCHAR(80) NOT NULL,
  product_id CHAR(36) NOT NULL,
  source_del_flag TINYINT(1) NOT NULL DEFAULT 0,
  expected_packages INT NOT NULL,
  expected_tonnes DECIMAL(12,4) NOT NULL,
  journal_watermark BIGINT NOT NULL,
  status VARCHAR(16) NOT NULL,
  created_by VARCHAR(80) NOT NULL,
  created_at DATETIME(3) NOT NULL,
  promoted_operation_id CHAR(36) NULL,
  promoted_at DATETIME(3) NULL,
  reopened_from_run_id CHAR(36) NULL,
  superseded_by_run_id CHAR(36) NULL,
  superseded_at DATETIME(3) NULL,
  superseded_by VARCHAR(80) NULL,
  KEY run_cell(warehouse_code, owner_code, product_id, source_del_flag),
  KEY run_status(status),
  KEY run_promoted_operation(promoted_operation_id),
  KEY run_reopened_from(reopened_from_run_id),
  KEY run_superseded_by(superseded_by_run_id),
  CONSTRAINT run_source_live_chk CHECK(source_del_flag=0),
  CONSTRAINT run_status_chk CHECK(status IN ('shadow','promoted','aborted','superseded')),
  CONSTRAINT run_expected_packages_chk CHECK(expected_packages>=0),
  CONSTRAINT run_expected_tonnes_chk CHECK(expected_tonnes>=0),
  CONSTRAINT run_warehouse_fk FOREIGN KEY(warehouse_code)
    REFERENCES master_warehouses(code) ON DELETE RESTRICT,
  CONSTRAINT run_owner_fk FOREIGN KEY(owner_code)
    REFERENCES master_owners(code) ON DELETE RESTRICT,
  CONSTRAINT run_product_owner_fk FOREIGN KEY(owner_code, product_id)
    REFERENCES master_products(owner_code, id) ON DELETE RESTRICT,
  CONSTRAINT run_created_by_fk FOREIGN KEY(created_by)
    REFERENCES owner(username) ON DELETE RESTRICT,
  CONSTRAINT run_superseded_by_fk FOREIGN KEY(superseded_by)
    REFERENCES owner(username) ON DELETE RESTRICT,
  CONSTRAINT run_promoted_operation_fk FOREIGN KEY(promoted_operation_id)
    REFERENCES inventory_operations(id) ON DELETE RESTRICT
) ENGINE=InnoDB;

-- 4) 影子桶必须归属 run；实桶（is_shadow=0）必须没有 run，避免实桶被影子审计链占用。
ALTER TABLE stock_buckets
  ADD COLUMN switch_run_id CHAR(36) NULL AFTER is_shadow,
  ADD KEY bucket_switch_run(switch_run_id),
  ADD CONSTRAINT bucket_switch_run_fk FOREIGN KEY(switch_run_id)
    REFERENCES stock_bucket_switch_runs(id) ON DELETE RESTRICT,
  ADD CONSTRAINT bucket_switch_run_chk CHECK(
    (is_shadow=1 AND switch_run_id IS NOT NULL)
    OR (is_shadow=0 AND switch_run_id IS NULL));

-- 5) 切换操作类型：切换不是第三层，用同一 stock.bucket_switch 操作写成对流水（aggregate -N/-W + bucket +pieces）。
ALTER TABLE inventory_operations
  DROP CHECK inventory_operation_type,
  ADD CONSTRAINT inventory_operation_type CHECK(operation_type IN
    ('inbound.confirm','outbound.confirm','stock.adjust','inbound.reverse','outbound.reverse','stocktake.post',
     'stock.correct','stock.bucket_switch'));
