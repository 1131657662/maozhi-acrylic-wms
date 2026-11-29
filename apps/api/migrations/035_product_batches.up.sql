-- 035 (P2-2) 批次主数据：product_batches。
-- 批次身份 = 货主 + 商品(SKU UUID) + 批号：UNIQUE(owner_code,product_id,batch_no)；
-- 不同货主同批号互不影响。等级不是批次档案字段：它是批次属性但落在单据行/桶层（P3-3/P3-2），
-- 本表不存 grade，也不改入库行/出库行结构。
--
-- 货主必须等于商品货主：除服务端校验外，这里给 master_products 增 UNIQUE(owner_code,id)，
-- 用复合外键 (owner_code,product_id) 在库层兜底，避免任何写入路径造出跨货主批次。
SET SESSION lock_wait_timeout=5;

ALTER TABLE master_products
  ADD UNIQUE KEY product_owner_identity_uq(owner_code,id);

CREATE TABLE IF NOT EXISTS product_batches (
  id CHAR(36) NOT NULL DEFAULT (UUID()),
  owner_code VARCHAR(80) NOT NULL,
  product_id CHAR(36) NOT NULL,
  batch_no VARCHAR(64) NOT NULL,
  production_date DATE NULL,
  origin_place VARCHAR(200) NULL,
  active TINYINT(1) NOT NULL DEFAULT 1 CHECK(active IN (0,1)),
  memo VARCHAR(500) NULL,
  created_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  PRIMARY KEY(id),
  UNIQUE KEY batch_identity_uq(owner_code,product_id,batch_no),
  KEY batch_product_list(product_id,active,batch_no),
  KEY batch_owner_list(owner_code,active,batch_no),
  KEY batch_production_date(production_date),
  CONSTRAINT batch_owner_fk FOREIGN KEY(owner_code) REFERENCES master_owners(code) ON DELETE RESTRICT,
  CONSTRAINT batch_product_owner_fk FOREIGN KEY(owner_code,product_id)
    REFERENCES master_products(owner_code,id) ON DELETE RESTRICT
) ENGINE=InnoDB;
