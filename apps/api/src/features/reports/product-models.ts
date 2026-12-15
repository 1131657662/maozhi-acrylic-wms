import type { Database } from '../../db/mysql.ts';

/**
 * P18：报表行展示用型号只取 `master_products.model`（按商品编码关联），
 * 缺失返回空串；不把内部编码/ID 填进型号列。
 */
export async function loadProductModels(db: Database, codes: Iterable<string>): Promise<Map<string, string>> {
  const unique = [...new Set([...codes].filter((code) => code !== ''))];
  const models = new Map<string, string>();
  for (let index = 0; index < unique.length; index += 500) {
    const chunk = unique.slice(index, index + 500);
    const rows = await db.all(
      `SELECT code,COALESCE(model,'') AS model FROM master_products WHERE code IN (${chunk.map(() => '?').join(',')})`,
      chunk,
    );
    for (const row of rows) models.set(String(row.code), String(row.model ?? ''));
  }
  return models;
}
