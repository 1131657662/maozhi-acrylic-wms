-- 044 (P3-3b0) 件重桶底座：A（单据行商品身份 + 复合外键）与 stock_buckets 基础表。
--
-- 范围：只做结构与约束，不写库存、不改 stock/stock_journal、不建桶、不做按桶扣减、不改 Web。
-- 本文件**尚未在 apps/api/src/db/migrate.ts 注册**：A 给行加了 owner_code/product_id 与复合外键后，
-- 现有入库/出库行写入必须先写这两个身份列才能继续工作（P3-3b1 同批完成并注册）。
-- 在注册前直接执行本文件会把运行中的应用写失败，见 docs/P3_3B_SPEC.md §7.5。
--
-- A 的库层表达：
--   1) 行上 product_id（商品 UUID）+ owner_code（单头货主），回填；
--   2) (owner_code, product_id) -> master_products(owner_code, id)：行商品必须属于单头货主；
--   3) (receipt_id/order_id, owner_code) -> 单头(id, owner_code)：行货主必须等于单头货主；
--   4) (batch_id, product_id) -> product_batches(id, product_id)：批次必须属于该行商品；
--      结合 035 的批次 (owner_code, product_id) -> 商品复合外键，批次货主 = 行货主；
--   5) 有批次的行 product_id 必须非空；只有历史来源软删快照（source_id 非空且 source_del_flag=1）
--      允许 product_id 为空（存量 ERP 快照可能引用了主数据里不存在的商品编码，不猜、不静默清行）。
--      同一类历史孤儿快照（单头已不存在）允许 owner_code 为空：没有单头就没有「单头货主」可比，
--      不把默认货主强加给无法验证的历史行；新写入（source_id 为空）不允许空货主。
--
-- 件重桶键：仓库 + 货主 + 商品 UUID + 可选批次 + 可选等级 + 具体件重（整数克）。
-- MySQL 唯一索引把 NULL 视作互不相等，因此用 STORED 生成列 batch_key/grade_key 把 NULL 归一为 ''
-- 再进主键，保证「无批次/未分级」只有一个桶身份；grade 不允许空串，无批次时 grade 必须为空。
-- is_shadow 只区分「实桶 / 切换影子候选」，业务键仍是上面 6 列；影子桶不参与任何库存口径。
SET SESSION lock_wait_timeout=5;

-- 1) up 前守卫：只用 042 已有列判断，失败时库结构不变。
--    任一行不满足 A 的前提就中止，并给出可定位的约束名（列出异常行后再修数据，不猜、不清 NULL）。
--    守卫必须把三条待建 CHECK 的谓词全部预演（见 docs/P3_3B_SPEC.md §7.2）：
--      owner identity   <- line_doc_orphan（非历史行没有单头 => owner 回填为空）
--      product identity <- product_unresolved（非历史行无法解析商品）
--      batch identity   <- batch_unresolved（任意来源、含历史软删快照：有批次但商品无法解析）
--                          + batch_product/batch_owner（可解析商品时的批次归属不符）
--    只补 non-source 的 product_unresolved 不够：历史软删快照可合法拥有 NULL product_id，
--    但「有批次」不允许 NULL product_id，否则会在第 5 步 CHECK 中途失败并留下部分结构（t2 F1）。
CREATE TEMPORARY TABLE p3_3b0_up_guard (
  product_unresolved INT NOT NULL,
  batch_unresolved INT NOT NULL,
  product_owner_mismatch INT NOT NULL,
  batch_product_mismatch INT NOT NULL,
  batch_owner_mismatch INT NOT NULL,
  line_doc_orphan INT NOT NULL,
  CONSTRAINT p3_3b0_product_unresolved_chk CHECK(product_unresolved=0),
  CONSTRAINT p3_3b0_batch_unresolved_chk CHECK(batch_unresolved=0),
  CONSTRAINT p3_3b0_product_owner_chk CHECK(product_owner_mismatch=0),
  CONSTRAINT p3_3b0_batch_product_chk CHECK(batch_product_mismatch=0),
  CONSTRAINT p3_3b0_batch_owner_chk CHECK(batch_owner_mismatch=0),
  CONSTRAINT p3_3b0_doc_orphan_chk CHECK(line_doc_orphan=0)
);
INSERT INTO p3_3b0_up_guard(product_unresolved, batch_unresolved, product_owner_mismatch, batch_product_mismatch,
  batch_owner_mismatch, line_doc_orphan)
SELECT
  (SELECT COUNT(*) FROM inbound_lines l
    LEFT JOIN master_products p ON p.code=l.product_code
    WHERE p.code IS NULL AND NOT (l.source_id IS NOT NULL AND l.source_del_flag=1))
  + (SELECT COUNT(*) FROM outbound_lines l
    LEFT JOIN master_products p ON p.code=l.product_code
    WHERE p.code IS NULL AND NOT (l.source_id IS NOT NULL AND l.source_del_flag=1)),
  (SELECT COUNT(*) FROM inbound_lines l
    LEFT JOIN master_products p ON p.code=l.product_code
    WHERE l.batch_id IS NOT NULL AND p.code IS NULL)
  + (SELECT COUNT(*) FROM outbound_lines l
    LEFT JOIN master_products p ON p.code=l.product_code
    WHERE l.batch_id IS NOT NULL AND p.code IS NULL),
  (SELECT COUNT(*) FROM inbound_lines l
    JOIN inbound_receipts r ON r.id=l.receipt_id
    JOIN master_products p ON p.code=l.product_code
    WHERE p.owner_code<>r.owner_code)
  + (SELECT COUNT(*) FROM outbound_lines l
    JOIN outbound_orders o ON o.id=l.order_id
    JOIN master_products p ON p.code=l.product_code
    WHERE p.owner_code<>o.owner_code),
  (SELECT COUNT(*) FROM inbound_lines l
    JOIN product_batches b ON b.id=l.batch_id
    JOIN master_products p ON p.code=l.product_code
    WHERE b.product_id<>p.id)
  + (SELECT COUNT(*) FROM outbound_lines l
    JOIN product_batches b ON b.id=l.batch_id
    JOIN master_products p ON p.code=l.product_code
    WHERE b.product_id<>p.id),
  (SELECT COUNT(*) FROM inbound_lines l
    JOIN inbound_receipts r ON r.id=l.receipt_id
    JOIN product_batches b ON b.id=l.batch_id
    WHERE b.owner_code<>r.owner_code)
  + (SELECT COUNT(*) FROM outbound_lines l
    JOIN outbound_orders o ON o.id=l.order_id
    JOIN product_batches b ON b.id=l.batch_id
    WHERE b.owner_code<>o.owner_code),
  (SELECT COUNT(*) FROM inbound_lines l
    LEFT JOIN inbound_receipts r ON r.id=l.receipt_id
    WHERE r.id IS NULL AND NOT (l.source_id IS NOT NULL AND l.source_del_flag=1))
  + (SELECT COUNT(*) FROM outbound_lines l
    LEFT JOIN outbound_orders o ON o.id=l.order_id
    WHERE o.id IS NULL AND NOT (l.source_id IS NOT NULL AND l.source_del_flag=1));
DROP TEMPORARY TABLE p3_3b0_up_guard;

-- 2) 父表复合唯一键：为行/桶的复合外键提供精确索引（id 单列主键不覆盖复合引用）。
ALTER TABLE product_batches
  ADD UNIQUE KEY batch_id_product_uq(id, product_id);
ALTER TABLE inbound_receipts
  ADD UNIQUE KEY inbound_id_owner_uq(id, owner_code);
ALTER TABLE outbound_orders
  ADD UNIQUE KEY outbound_id_owner_uq(id, owner_code);

-- 3) 行身份列：历史软删来源快照允许空（见 CHECK），正常行由写入路径填满并受 FK/CHECK 约束。
ALTER TABLE inbound_lines
  ADD COLUMN owner_code VARCHAR(80) NULL AFTER receipt_id,
  ADD COLUMN product_id CHAR(36) NULL AFTER product_code;
ALTER TABLE outbound_lines
  ADD COLUMN owner_code VARCHAR(80) NULL AFTER order_id,
  ADD COLUMN product_id CHAR(36) NULL AFTER product_code;

-- 4) 回填：行货主 = 单头货主；行商品 = product_code 在 master_products 的唯一映射（code 是主键，无歧义）。
UPDATE inbound_lines l JOIN inbound_receipts r ON r.id=l.receipt_id
  SET l.owner_code=r.owner_code WHERE l.owner_code IS NULL;
UPDATE outbound_lines l JOIN outbound_orders o ON o.id=l.order_id
  SET l.owner_code=o.owner_code WHERE l.owner_code IS NULL;
UPDATE inbound_lines l JOIN master_products p ON p.code=l.product_code
  SET l.product_id=p.id WHERE l.product_id IS NULL;
UPDATE outbound_lines l JOIN master_products p ON p.code=l.product_code
  SET l.product_id=p.id WHERE l.product_id IS NULL;

-- 5) 行上复合外键与身份 CHECK（与 042 的单列 batch FK 并存：042 只管批次存在，这里管批次归属）。
ALTER TABLE inbound_lines
  ADD KEY inbound_line_doc_owner(receipt_id, owner_code),
  ADD KEY inbound_line_owner_product(owner_code, product_id),
  ADD KEY inbound_line_batch_product(batch_id, product_id),
  ADD CONSTRAINT inbound_line_doc_owner_fk FOREIGN KEY(receipt_id, owner_code)
    REFERENCES inbound_receipts(id, owner_code) ON DELETE RESTRICT,
  ADD CONSTRAINT inbound_line_product_owner_fk FOREIGN KEY(owner_code, product_id)
    REFERENCES master_products(owner_code, id) ON DELETE RESTRICT,
  ADD CONSTRAINT inbound_line_batch_product_fk FOREIGN KEY(batch_id, product_id)
    REFERENCES product_batches(id, product_id) ON DELETE RESTRICT,
  ADD CONSTRAINT inbound_line_owner_identity_chk
    CHECK(owner_code IS NOT NULL OR (source_id IS NOT NULL AND source_del_flag=1)),
  ADD CONSTRAINT inbound_line_batch_product_chk CHECK(batch_id IS NULL OR product_id IS NOT NULL),
  ADD CONSTRAINT inbound_line_product_identity_chk
    CHECK(product_id IS NOT NULL OR (source_id IS NOT NULL AND source_del_flag=1));

ALTER TABLE outbound_lines
  ADD KEY outbound_line_doc_owner(order_id, owner_code),
  ADD KEY outbound_line_owner_product(owner_code, product_id),
  ADD KEY outbound_line_batch_product(batch_id, product_id),
  ADD CONSTRAINT outbound_line_doc_owner_fk FOREIGN KEY(order_id, owner_code)
    REFERENCES outbound_orders(id, owner_code) ON DELETE RESTRICT,
  ADD CONSTRAINT outbound_line_product_owner_fk FOREIGN KEY(owner_code, product_id)
    REFERENCES master_products(owner_code, id) ON DELETE RESTRICT,
  ADD CONSTRAINT outbound_line_batch_product_fk FOREIGN KEY(batch_id, product_id)
    REFERENCES product_batches(id, product_id) ON DELETE RESTRICT,
  ADD CONSTRAINT outbound_line_owner_identity_chk
    CHECK(owner_code IS NOT NULL OR (source_id IS NOT NULL AND source_del_flag=1)),
  ADD CONSTRAINT outbound_line_batch_product_chk CHECK(batch_id IS NULL OR product_id IS NOT NULL),
  ADD CONSTRAINT outbound_line_product_identity_chk
    CHECK(product_id IS NOT NULL OR (source_id IS NOT NULL AND source_del_flag=1));

-- 6) 件重桶基础表：只建结构与约束，不写任何数据。
--    batch_key/grade_key 是 NULL 归一键：batch_id 为空 => ''，grade 为空 => ''；
--    主键因此能唯一表达「无批次桶」「未分级桶」，不依赖唯一索引对 NULL 的宽松语义。
--    键中的件重是**具体单件重量（整数克，100 的整数倍）**，不是重量区间/档位。
CREATE TABLE stock_buckets (
  warehouse_code VARCHAR(80) NOT NULL,
  owner_code VARCHAR(80) NOT NULL,
  product_id CHAR(36) NOT NULL,
  batch_id CHAR(36) NULL,
  grade VARCHAR(32) NULL,
  batch_key CHAR(36) GENERATED ALWAYS AS (IFNULL(batch_id,'')) STORED,
  grade_key VARCHAR(32) GENERATED ALWAYS AS (IFNULL(grade,'')) STORED,
  piece_weight_grams INT NOT NULL,
  pieces INT NOT NULL DEFAULT 0,
  is_shadow TINYINT(1) NOT NULL DEFAULT 0,
  last_location_code VARCHAR(80) NULL,
  last_stack_code VARCHAR(80) NULL,
  last_inbound_at DATETIME(3) NULL,
  created_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  PRIMARY KEY (warehouse_code, owner_code, product_id, batch_key, grade_key, piece_weight_grams, is_shadow),
  KEY bucket_product_owner(owner_code, product_id),
  KEY bucket_batch_product(batch_id, product_id),
  KEY bucket_grade(owner_code, product_id, batch_key, grade_key),
  KEY bucket_weight(owner_code, product_id, piece_weight_grams),
  CONSTRAINT bucket_warehouse_fk FOREIGN KEY(warehouse_code)
    REFERENCES master_warehouses(code) ON DELETE RESTRICT,
  CONSTRAINT bucket_owner_fk FOREIGN KEY(owner_code)
    REFERENCES master_owners(code) ON DELETE RESTRICT,
  CONSTRAINT bucket_product_owner_fk FOREIGN KEY(owner_code, product_id)
    REFERENCES master_products(owner_code, id) ON DELETE RESTRICT,
  CONSTRAINT bucket_batch_product_fk FOREIGN KEY(batch_id, product_id)
    REFERENCES product_batches(id, product_id) ON DELETE RESTRICT,
  CONSTRAINT bucket_grade_batch_chk CHECK(batch_id IS NOT NULL OR grade IS NULL),
  CONSTRAINT bucket_grade_not_blank_chk CHECK(grade IS NULL OR CHAR_LENGTH(grade)>0),
  CONSTRAINT bucket_weight_chk CHECK(piece_weight_grams>0 AND MOD(piece_weight_grams,100)=0),
  CONSTRAINT bucket_pieces_chk CHECK(pieces>=0),
  CONSTRAINT bucket_shadow_chk CHECK(is_shadow IN (0,1))
) ENGINE=InnoDB;
