/**
 * P23-01：客户/货主目录 ↔ party_contacts 的唯一映射与共享谓词。
 * 目录名是复数（customers/owners），库内 party_type 是单数（customer/owner）；关联列分别是
 * customer_code / owner_ref_code。汇总、列表、总数、CSV 导出必须共用这里，避免再分叉。
 */
export type PartyContactCatalog = 'customers' | 'owners';

const partyTypes: Record<PartyContactCatalog, 'customer' | 'owner'> = {
  customers: 'customer',
  owners: 'owner',
};
const codeColumns: Record<PartyContactCatalog, 'customer_code' | 'owner_ref_code'> = {
  customers: 'customer_code',
  owners: 'owner_ref_code',
};

export function partyContactCatalogOf(catalog: 'customers' | 'owners' | 'suppliers'): PartyContactCatalog {
  return catalog === 'customers' ? 'customers' : 'owners';
}
export function partyContactType(catalog: PartyContactCatalog): 'customer' | 'owner' {
  return partyTypes[catalog];
}

/**
 * “缺启用联系人”谓词：外层往来单位编码以 `code`、`c.code` 或 `o.code` 传入。
 * 列表/总数/CSV 直接拼接进 WHERE；汇总（insights.masterSummary）用同一函数生成子查询内谓词。
 */
export function missingActiveContactSql(catalog: PartyContactCatalog, outerCode = 'code'): string {
  return `NOT EXISTS(SELECT 1 FROM party_contacts pc WHERE pc.party_type='${partyTypes[catalog]}' AND pc.active=1 AND pc.${codeColumns[catalog]}=${outerCode})`;
}

/**
 * 展示/搜索/导出统一的联系人取值：默认联系人（须启用）优先，否则最早启用的联系人。
 * 返回标量子查询；`outerCode` 为外层往来单位编码列。同一往来单位多条启用联系人时按
 * created_at、id 稳定取第一条。
 */
export function activeContactFieldSql(
  partyType: 'customer' | 'owner',
  field: 'name' | 'phone' | 'address',
  outerCode: string,
): string {
  const codeColumn = partyType === 'customer' ? 'customer_code' : 'owner_ref_code';
  return `(SELECT pc.${field} FROM party_contacts pc
    LEFT JOIN party_contact_defaults d ON d.contact_id=pc.id AND d.party_type='${partyType}' AND d.party_code=${outerCode}
    WHERE pc.party_type='${partyType}' AND pc.${codeColumn}=${outerCode} AND pc.active=1
    ORDER BY (d.contact_id IS NOT NULL) DESC, pc.created_at, pc.id LIMIT 1)`;
}
