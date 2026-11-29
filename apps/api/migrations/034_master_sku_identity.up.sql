-- 034 (P2-1) 商品/SKU 身份：master_products 增 id/owner_code/external_code/unit。
-- 身份 = 货主 + 品名 + 规格（UNIQUE(owner_code,name,model)）；id 为内部 UUID，code 保留为
-- 内部兼容别名（历史外键/URL/报表继续可用）。存量全部归默认货主并回填 id。
-- 存量同货主同名同规格不自动合并：preflight 先把重复清单写入 product_sku_duplicate_report，
-- 有重复则拒绝迁移（见 apps/api/src/db/product-identity-migration.ts）。
-- model 仍可空：历史行（如 002 首次导入）没有规格，空值不参与唯一键比较；新商品由 API 强制填写。
SET SESSION lock_wait_timeout=5;

ALTER TABLE master_products
  ADD COLUMN id CHAR(36) NULL AFTER code,
  ADD COLUMN owner_code VARCHAR(80) NULL AFTER id,
  ADD COLUMN external_code VARCHAR(80) NULL AFTER model,
  ADD COLUMN unit VARCHAR(16) NULL AFTER strap_color;

UPDATE master_products SET id=UUID() WHERE id IS NULL;
UPDATE master_products SET owner_code=(SELECT code FROM master_owners WHERE is_default=1) WHERE owner_code IS NULL;

CREATE TABLE IF NOT EXISTS product_sku_duplicate_report (
  owner_code VARCHAR(80) NOT NULL,
  name VARCHAR(200) NOT NULL,
  model VARCHAR(200) NOT NULL,
  product_codes TEXT NOT NULL,
  duplicate_count INT NOT NULL,
  reported_at DATETIME(3) NOT NULL,
  PRIMARY KEY(owner_code,name,model)
) ENGINE=InnoDB;

DELETE FROM product_sku_duplicate_report;

INSERT INTO product_sku_duplicate_report(owner_code,name,model,product_codes,duplicate_count,reported_at)
SELECT owner_code,name,COALESCE(model,''),GROUP_CONCAT(code ORDER BY code SEPARATOR ','),COUNT(*),UTC_TIMESTAMP(3)
FROM master_products GROUP BY owner_code,name,COALESCE(model,'') HAVING COUNT(*)>1;

ALTER TABLE master_products
  MODIFY COLUMN id CHAR(36) NOT NULL DEFAULT (UUID()),
  MODIFY COLUMN owner_code VARCHAR(80) NOT NULL,
  ADD UNIQUE KEY product_identity_uq(id),
  ADD UNIQUE KEY product_sku_identity_uq(owner_code,name,model),
  ADD UNIQUE KEY product_external_code_uq(owner_code,external_code),
  ADD CONSTRAINT product_owner_fk FOREIGN KEY(owner_code) REFERENCES master_owners(code) ON DELETE RESTRICT,
  ADD INDEX product_owner_list(owner_code,active,source_del_flag,name);
