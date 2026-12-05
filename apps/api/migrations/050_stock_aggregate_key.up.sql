-- 050 (P3-1) 聚合库存表改名 stock_aggregate，补 product_id 键与读模型兼容视图。
-- 前置：032 的 owner 键；034/035 的商品 UUID 与 (owner_code,id) 唯一键；044/045 的行/流水 product_id。
-- 范围：只搬表名/主键与回填身份列；不改数量、source 标记、流水、桶层与任何业务错误码。
-- 回退：migrate.ts 的 guardAggregateKeyDown 先行（product_id 可解析 / 旧键无重复 / 兼容视图未被改写）。
SET SESSION lock_wait_timeout=5;

-- 1) 影子列 + 回填：product_code 是全局唯一别名（master_products.code 为主键，商品 code 不可编辑），
--    因此 code -> id 是稳定 1:1；不改任何数量/软删/来源/粗位置列。
ALTER TABLE stock ADD COLUMN product_id CHAR(36) NULL AFTER product_code;
UPDATE stock s JOIN master_products p ON p.code = s.product_code
  SET s.product_id = p.id WHERE s.product_id IS NULL;

-- 2) 收紧列 + 新键：product_code 保留有等价唯一键，供旧键读写与 down 还原。
--    不在 stock 上新增 (owner_code,product_id) 复合外键：行层/桶层已由 044 复合外键保证
--    「商品属货主」，聚合层沿用历史「无 product FK」的形状；G1/多货主守卫仍需能读取
--    历史跨货主行，加 FK 会让这些守卫失去可构造的测试数据（见 P31-13）。
ALTER TABLE stock
  MODIFY COLUMN product_id CHAR(36) NOT NULL,
  ADD UNIQUE KEY stock_aggregate_code_uq(warehouse_code, owner_code, product_code, source_del_flag),
  DROP PRIMARY KEY,
  ADD PRIMARY KEY(warehouse_code, owner_code, product_id, source_del_flag);

-- 3) 改名 + 读模型兼容视图：现有读 SQL 继续查 stock（可合并视图，谓词下推、可用索引）；
--    写入统一走 stock_aggregate 并同写 product_code/product_id。视图列与基表顺序一致。
RENAME TABLE stock TO stock_aggregate;
CREATE ALGORITHM=MERGE SQL SECURITY INVOKER VIEW stock AS
  SELECT warehouse_code, owner_code, product_code, product_id, packages, weight_tonnes,
         source_id, source_del_flag, source_row_json,
         rough_area, packaging_trait, rough_location_updated_at
  FROM stock_aggregate;
