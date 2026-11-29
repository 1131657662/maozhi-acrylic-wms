-- 034 down：结构回退。migrate.ts 的 guardProductSkuIdentityDown 会拒绝在
-- 「已挂非默认货主」或「已填外部编码」时回退（会丢业务数据）；unit 只影响展示，回退时丢弃。
-- 商品身份回退为 code 别名：迁移后新建的商品 code 即 UUID，回退后仍是 code，不丢行。
ALTER TABLE master_products
  DROP FOREIGN KEY product_owner_fk,
  DROP INDEX product_owner_list,
  DROP INDEX product_identity_uq,
  DROP INDEX product_sku_identity_uq,
  DROP INDEX product_external_code_uq,
  DROP COLUMN unit,
  DROP COLUMN external_code,
  DROP COLUMN owner_code,
  DROP COLUMN id;

DROP TABLE IF EXISTS product_sku_duplicate_report;
