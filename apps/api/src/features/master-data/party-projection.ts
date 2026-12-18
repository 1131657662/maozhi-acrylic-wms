import type { MasterCatalog, MasterItem } from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { partyContactCatalogOf, partyContactType } from './party-contacts.ts';

/**
 * P23-01：列表联系人列与搜索/导出统一为“默认联系人（须启用）优先，否则最早启用的联系人”。
 * 排序与 party-contacts.activeContactFieldSql 一致（默认优先 → created_at → id）；启用但非默认的
 * 联系人不再显示为空。批量取本页往来单位的启用联系人，避免逐行查询。
 */
export async function partyProjection(
  db: Database,
  catalog: MasterCatalog,
  items: MasterItem[],
): Promise<MasterItem[]> {
  if (!['customers', 'owners', 'suppliers'].includes(catalog) || !items.length) return items;
  const codes = [...new Set(items.map((item) => item.code))];
  const partyType = partyContactType(partyContactCatalogOf(catalog as 'customers' | 'owners' | 'suppliers'));
  const rows = await db.all(
    `SELECT c.owner_code AS party_code,c.name,c.phone,c.address
    FROM party_contacts c
    LEFT JOIN party_contact_defaults d
      ON d.contact_id=c.id AND d.party_type=c.party_type AND d.party_code=c.owner_code
    WHERE c.party_type=? AND c.active=1 AND c.owner_code IN (${codes.map(() => '?').join(',')})
    ORDER BY c.owner_code,(d.contact_id IS NOT NULL) DESC,c.created_at,c.id`,
    [partyType, ...codes],
  );
  const chosen = new Map<string, (typeof rows)[number]>();
  for (const row of rows) {
    const code = String(row.party_code);
    if (!chosen.has(code)) chosen.set(code, row);
  }
  return items.map((item) => {
    const contact = chosen.get(item.code);
    return {
      ...item,
      contact: contact ? String(contact.name) : null,
      phone: contact?.phone == null ? null : String(contact.phone),
      address: contact?.address == null ? null : String(contact.address),
    };
  });
}
