import type { Database } from './mysql.ts';
import { masterReferences } from '../features/master-data/references.ts';
import { stockBucketsReady } from './schema-support.ts';

export async function productEligibilityReport(db: Database) {
  const products = await db.all('SELECT code,name,source_kind FROM master_products ORDER BY code');
  const decisions = [];
  for (const product of products) {
    const code = String(product.code),
      sourceKind = String(product.source_kind);
    // 件重桶也是库存证据：资格判断不能只看聚合层（P3-3b1 F5）。
    const stockRows = Number((await db.get('SELECT COUNT(*) AS n FROM stock WHERE product_code=?', [code]))?.n);
    const bucketRows = (await stockBucketsReady(db))
      ? Number(
          (
            await db.get(
              `SELECT COUNT(*) AS n FROM stock_buckets b JOIN master_products p ON p.id=b.product_id
              WHERE p.code=? AND b.is_shadow=0 AND b.pieces>0`,
              [code],
            )
          )?.n,
        )
      : 0;
    const references = await masterReferences(db, 'products', code);
    let originKind = 'unknown',
      eligible = false,
      reason = '来源未确认，暂不计入库存';
    if (sourceKind === 'erp-product') {
      originKind = 'legacy';
      eligible = true;
      reason = '已核验的历史商品，按固定规则对应库存';
    } else if (sourceKind === 'sku-spec') {
      reason = '条码规格目录，不参与库存';
    } else if (sourceKind === 'app') {
      if (stockRows === 0 && bucketRows === 0 && references.length === 0) {
        originKind = 'local';
        eligible = true;
        reason = '本地新建商品尚无库存和进行中的业务引用';
      } else
        reason = `本地新建商品待确认：库存记录 ${stockRows} 行，按件重登记的库存记录 ${bucketRows} 行，进行中的业务引用 ${references.length} 个`;
    }
    decisions.push({
      code,
      name: String(product.name),
      sourceKind,
      originKind,
      eligible,
      reason,
      stockRows,
      bucketRows,
      references,
    });
  }
  return {
    total: decisions.length,
    eligible: decisions.filter((row) => row.eligible).length,
    notEligible: decisions.filter((row) => !row.eligible).length,
    decisions,
  };
}
export async function migrateProductEligibility(db: Database): Promise<void> {
  // migrateUp owns a dedicated connection (not Database.transaction's pool wrapper).
  await db.run('START TRANSACTION');
  try {
    await db.get("SELECT value FROM app_meta WHERE meta_key='identity' FOR UPDATE");
    const report = await productEligibilityReport(db);
    const tx = db;
    for (const row of report.decisions) {
      await tx.run('UPDATE master_products SET origin_kind=?,inventory_eligible=?,model=source_model WHERE code=?', [
        row.originKind,
        Number(row.eligible),
        row.code,
      ]);
      await tx.run(
        `INSERT INTO product_eligibility_migration(product_code,source_kind,origin_kind,inventory_eligible,reason,evidence_json)
        VALUES(?,?,?,?,?,?)`,
        [row.code, row.sourceKind, row.originKind, Number(row.eligible), row.reason, JSON.stringify(row)],
      );
    }
    await db.run('COMMIT');
  } catch (error) {
    await db.run('ROLLBACK');
    throw error;
  }
}
