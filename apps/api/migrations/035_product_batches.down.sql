-- 035 down：结构回退。migrate.ts 的 guardedTables 会在 product_batches 有数据时拒绝回退
-- （批次是业务数据，禁止随迁移删除）。空表回退顺序：先删子表（连带外键），再删 master_products
-- 上为复合外键新增的唯一键；034 的 down 仍可照常执行。
DROP TABLE IF EXISTS product_batches;

ALTER TABLE master_products
  DROP INDEX product_owner_identity_uq;
