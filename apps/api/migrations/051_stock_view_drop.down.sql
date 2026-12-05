-- 051 down：重建 050 的 stock 读兼容视图（aggregate UNION legacy），不改任何库存数据。
-- 前置由 migrate.ts 的 guardStockViewDown 校验：stock 名称不存在、aggregate/legacy 结构完整、
-- legacy 仍全部软删 0/0、product_id 可解析；失败时保持原结构。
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
