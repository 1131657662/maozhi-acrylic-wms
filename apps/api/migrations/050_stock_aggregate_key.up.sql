-- 050 (P3-1) 聚合库存表改名 stock_aggregate，补 product_id 键与读模型兼容视图。
-- 前置：032 的 owner 键；034/035 的商品 UUID 与 (owner_code,id) 唯一键；044/045 的行/流水 product_id。
-- 范围：只搬表名/主键与回填身份列；不改数量、source 标记、流水、桶层与任何业务错误码。
-- 历史例外（t4 F1）：软删且 0/0、商品已无法解析的存量行移入 stock_legacy，原列原值 + 原因/时间；
--   不建占位商品、不猜商品；活行或非零无法解析仍由 preflight 拒绝。
-- 回退：migrate.ts 的 guardAggregateKeyDown 先行（product_id 可解析 / 旧键无重复 / 视图未被改写 /
--   legacy 行可原样恢复），然后把 legacy 行恢复到 stock 再回退结构。
SET SESSION lock_wait_timeout=5;

-- 0) 历史例外容器：只收「source_del_flag=1 且 packages=0 且 weight_tonnes=0 且商品无法解析」的行。
--    列与 050 前的 stock 完全一致（另加原因/迁移时间），down 可逐行原样恢复；主键沿用旧库存键。
CREATE TABLE stock_legacy (
  warehouse_code VARCHAR(80) NOT NULL,
  owner_code VARCHAR(80) NOT NULL,
  product_code VARCHAR(80) NOT NULL,
  product_id CHAR(36) NULL,
  packages INT NOT NULL,
  weight_tonnes DECIMAL(12,4) NOT NULL,
  source_id VARCHAR(80) NULL,
  source_del_flag TINYINT(1) NOT NULL,
  source_row_json LONGTEXT NULL,
  rough_area VARCHAR(64) NULL,
  packaging_trait VARCHAR(64) NULL,
  rough_location_updated_at DATETIME(3) NULL,
  legacy_reason VARCHAR(200) NOT NULL,
  migrated_at DATETIME(3) NOT NULL,
  PRIMARY KEY(warehouse_code, owner_code, product_code, source_del_flag),
  UNIQUE KEY stock_legacy_source_id(source_id)
) ENGINE=InnoDB;

INSERT INTO stock_legacy(
  warehouse_code, owner_code, product_code, product_id, packages, weight_tonnes, source_id, source_del_flag,
  source_row_json, rough_area, packaging_trait, rough_location_updated_at, legacy_reason, migrated_at)
SELECT s.warehouse_code, s.owner_code, s.product_code, NULL, s.packages, s.weight_tonnes, s.source_id, s.source_del_flag,
  s.source_row_json, s.rough_area, s.packaging_trait, s.rough_location_updated_at,
  '050:soft-deleted zero unresolved product', UTC_TIMESTAMP(3)
FROM stock s LEFT JOIN master_products p ON p.code = s.product_code
WHERE p.id IS NULL AND s.source_del_flag = 1 AND s.packages = 0 AND s.weight_tonnes = 0;

-- 先复制再按旧键删除，保证只移除已留证的行；删除后 stock 只含可解析商品。
DELETE FROM stock WHERE (warehouse_code, owner_code, product_code, source_del_flag) IN
  (SELECT warehouse_code, owner_code, product_code, source_del_flag FROM stock_legacy);

-- 1) 影子列 + 回填：product_code 是全局唯一别名（master_products.code 主键，商品 code 不可编辑），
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

-- 3) 改名 + 读模型兼容视图：stock_aggregate 只含可解析行；stock 视图 UNION stock_legacy，
--    保留旧读与总行数（历史行 product_id 为 NULL）。UNION 视图只能 TEMPTABLE，这是 P3-1
--    过渡期的已知代价；写入统一走 stock_aggregate，P3-2 StockBalance 接管读后删除视图。
RENAME TABLE stock TO stock_aggregate;
CREATE ALGORITHM=UNDEFINED SQL SECURITY INVOKER VIEW stock AS
  SELECT warehouse_code, owner_code, product_code, product_id, packages, weight_tonnes,
         source_id, source_del_flag, source_row_json,
         rough_area, packaging_trait, rough_location_updated_at
  FROM stock_aggregate
  UNION ALL
  SELECT warehouse_code, owner_code, product_code, product_id,
         packages, weight_tonnes, source_id, source_del_flag, source_row_json,
         rough_area, packaging_trait, rough_location_updated_at
  FROM stock_legacy;
