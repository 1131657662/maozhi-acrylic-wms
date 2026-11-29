import type { Database } from './mysql.ts';

// 034（P2-1）商品/SKU 身份的迁移守卫。
// up 前：默认货主必须唯一（存量回填依赖它）；同货主同名同规格的存量商品不自动合并，
// 先把重复清单落库再拒绝迁移，交用户逐条处理（MULTI_OWNER_SPEC §14.3、P2_SPEC §4.3 R4）。
export async function preflightProductSkuIdentity(db: Database): Promise<void> {
  const defaults = Number((await db.get('SELECT COUNT(*) AS n FROM master_owners WHERE is_default=1'))?.n ?? 0);
  if (defaults !== 1) throw new Error('拒绝迁移 034：默认货主不存在或不唯一，无法回填商品货主');
  const duplicates = await db.all(`
    SELECT p.owner_code,p.name,COALESCE(p.model,'') AS model,GROUP_CONCAT(p.code ORDER BY p.code SEPARATOR ',') AS codes,
      COUNT(*) AS total
    FROM (SELECT code,name,model,(SELECT code FROM master_owners WHERE is_default=1) AS owner_code
      FROM master_products) p
    GROUP BY p.owner_code,p.name,COALESCE(p.model,'') HAVING COUNT(*)>1`);
  if (!duplicates.length) return;
  await db.run(`CREATE TABLE IF NOT EXISTS product_sku_duplicate_report (
    owner_code VARCHAR(80) NOT NULL, name VARCHAR(200) NOT NULL, model VARCHAR(200) NOT NULL,
    product_codes TEXT NOT NULL, duplicate_count INT NOT NULL, reported_at DATETIME(3) NOT NULL,
    PRIMARY KEY(owner_code,name,model)
  ) ENGINE=InnoDB`);
  await db.run('DELETE FROM product_sku_duplicate_report');
  for (const row of duplicates)
    await db.run(
      `INSERT INTO product_sku_duplicate_report(owner_code,name,model,product_codes,duplicate_count,reported_at)
      VALUES(?,?,?,?,?,UTC_TIMESTAMP(3))`,
      [String(row.owner_code), String(row.name), String(row.model), String(row.codes), Number(row.total)],
    );
  throw new Error(
    `拒绝迁移 034：存在 ${duplicates.length} 组同货主同名同规格的存量商品，清单已写入 product_sku_duplicate_report；` +
      '不自动合并，须先由用户逐条确认处理（改名/改规格/停用）后再迁移',
  );
}

// down：已挂非默认货主或已填外部编码时禁止回退（会丢业务数据）。
// unit 只影响展示，回退时丢弃；商品身份回退为 code 别名，不删除任何商品行。
export async function guardProductSkuIdentityDown(db: Database): Promise<void> {
  const owner = await db.get(
    `SELECT code FROM master_products WHERE owner_code<>(SELECT code FROM master_owners WHERE is_default=1) LIMIT 1`,
  );
  if (owner) throw new Error('拒绝回退：已有商品挂非默认货主，回退会丢货主归属');
  if (await db.get('SELECT code FROM master_products WHERE external_code IS NOT NULL LIMIT 1'))
    throw new Error('拒绝回退：已有商品填写外部编码，回退会丢外部编码');
}
