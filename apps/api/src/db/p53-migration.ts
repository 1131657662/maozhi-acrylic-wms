import type { Database } from './mysql.ts';

/**
 * P5-3 迁移 055/056 的回退守卫（`P5_3_DESIGN` §6）。
 *
 * 055 down 丢失能力版本与单据绑定；056 down 丢失货主目录/商品映射。
 * 只要存在任何业务数据就拒绝回退，先由管理员导出/清理后再回退；旧全局目录本身不丢。
 */
export async function guardCapabilityDown(db: Database): Promise<void> {
  if (await db.get('SELECT 1 AS hit FROM owner_capability_versions LIMIT 1'))
    throw new Error('拒绝回退：货主作业设置已有版本，禁止删除历史配置');
  if (await db.get('SELECT 1 AS hit FROM owner_capability_heads LIMIT 1'))
    throw new Error('拒绝回退：货主作业设置存在生效指针，禁止删除');
  if (
    await db.get(`SELECT 1 AS hit FROM inbound_receipts WHERE capability_version_id IS NOT NULL
      UNION ALL SELECT 1 FROM outbound_orders WHERE capability_version_id IS NOT NULL LIMIT 1`)
  )
    throw new Error('拒绝回退：单据已绑定作业设置版本，禁止删除绑定');
}

export async function guardCatalogOwnerDown(db: Database): Promise<void> {
  if (await db.get('SELECT 1 AS hit FROM catalog_versions WHERE is_legacy=0 LIMIT 1'))
    throw new Error('拒绝回退：已存在货主条码目录版本，禁止删除');
  if (await db.get('SELECT 1 AS hit FROM catalog_owner_heads LIMIT 1'))
    throw new Error('拒绝回退：已存在货主目录生效指针，禁止删除');
  if (await db.get('SELECT 1 AS hit FROM catalog_entries WHERE product_id IS NOT NULL LIMIT 1'))
    throw new Error('拒绝回退：目录条目已绑定商品，禁止删除映射');
  if (await db.get('SELECT 1 AS hit FROM catalog_versions WHERE capability_version_id IS NOT NULL LIMIT 1'))
    throw new Error('拒绝回退：目录版本已绑定作业设置，禁止删除绑定');
}
