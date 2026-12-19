import {
  miniappCatalogOwnersSchema,
  type MiniappCatalogOwners,
  type MiniappCatalogOwnersQuery,
} from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { p53CatalogReady } from '../../db/schema-support.ts';
import { contains } from '../web-lists/query.ts';

/**
 * P13-WX R3（§9.6）：已发布目录的货主候选（只读、分页）。
 * 唯一来源 = 目录货主当前发布指针（catalog_owner_heads.active_version_id → status='published' 的版本）；
 * 不扫描库存/出库单，因此只有已发布目录、无库存也无出库单的货主也会出现；
 * 未发布（staging/validated 未发布/无发布指针）或没有目录的货主不会出现；不返回任何 UUID/版本/条目。
 */
export async function listPublishedCatalogOwners(
  db: Database,
  query: MiniappCatalogOwnersQuery,
): Promise<MiniappCatalogOwners> {
  return db.readSnapshot(async (tx) => {
    const empty = { items: [], total: 0, page: query.page, pageSize: query.pageSize };
    if (!(await p53CatalogReady(tx))) return miniappCatalogOwnersSchema.parse(empty);
    const filter = query.keyword ? " AND o.name LIKE ? ESCAPE '!'" : '';
    const params: string[] = query.keyword ? [contains(query.keyword)] : [];
    const from = `FROM catalog_owner_heads h
      JOIN catalog_versions v ON v.version_id=h.active_version_id
      JOIN master_owners o ON o.code=h.owner_code
      WHERE v.status='published'${filter}`;
    const count = await tx.get(`SELECT COUNT(*) AS total ${from}`, params);
    const rows = await tx.all(
      `SELECT o.code AS ownerCode,o.name AS ownerName ${from}
       ORDER BY o.name,o.code LIMIT ? OFFSET ?`,
      [...params, query.pageSize, (query.page - 1) * query.pageSize],
    );
    const items = rows.map((row) => ({ ownerCode: String(row.ownerCode), ownerName: String(row.ownerName) }));
    return miniappCatalogOwnersSchema.parse({
      items,
      total: Number(count?.total ?? 0),
      page: query.page,
      pageSize: query.pageSize,
    });
  });
}
