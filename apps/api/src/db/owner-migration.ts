import type { Database } from './mysql.ts';

// 032 down only runs when no post-migration owner data exists (P1_1 §5.1).
// The default owner itself is excluded from condition 2 because it carries no migration source.
export async function guardOwnerBaseDown(db: Database): Promise<void> {
  const defaults = Number((await db.get('SELECT COUNT(*) AS n FROM master_owners WHERE is_default=1'))?.n ?? 0);
  if (defaults !== 1) throw new Error('拒绝回退：默认货主不存在或不唯一，结构已不可逆');
  if (await db.get('SELECT code FROM master_owners WHERE is_default=0 AND legacy_code IS NULL LIMIT 1'))
    throw new Error('拒绝回退：已存在迁移后新建的货主，回退会丢失主数据');
  if (
    await db.get(`
      SELECT owner_code FROM (
        SELECT owner_code FROM inbound_receipts
        UNION ALL SELECT owner_code FROM outbound_orders
        UNION ALL SELECT owner_code FROM stock
        UNION ALL SELECT owner_code FROM stock_journal
      ) owners
      WHERE owner_code IS NULL OR owner_code<>(SELECT code FROM master_owners WHERE is_default=1) LIMIT 1`)
  )
    throw new Error('拒绝回退：单据、库存或流水仍挂非默认货主或空货主');
  if (await db.get('SELECT id FROM inbound_receipts WHERE legacy_supplier_code IS NULL LIMIT 1'))
    throw new Error('拒绝回退：入库单缺少原货主编码留证，无法恢复 supplier_code');
  if (
    await db.get(
      `SELECT id FROM party_contacts WHERE party_type='owner'
      AND owner_ref_code=(SELECT code FROM master_owners WHERE is_default=1) LIMIT 1`,
    )
  )
    throw new Error('拒绝回退：默认货主存在联系人，回退会丢失归属');
  if (
    await db.get(
      `SELECT 1 FROM party_contact_defaults WHERE party_type='owner'
      AND party_code=(SELECT code FROM master_owners WHERE is_default=1) LIMIT 1`,
    )
  )
    throw new Error('拒绝回退：默认货主存在默认联系人');
  if (
    await db.get(
      `SELECT c.id FROM party_contacts c LEFT JOIN master_owners o ON o.code=c.owner_ref_code
      WHERE c.party_type='owner' AND c.owner_ref_code<>(
        SELECT code FROM master_owners WHERE is_default=1
      ) AND o.code IS NULL LIMIT 1`,
    )
  )
    throw new Error('拒绝回退：货主联系人存在孤儿归属');
}

// 033 up 回填 outbound_orders.owner_code 依赖唯一的默认货主；缺失时不静默跳过，直接拒绝迁移。
export async function guardOutboundOwnerRequiredUp(db: Database): Promise<void> {
  const defaults = Number((await db.get('SELECT COUNT(*) AS n FROM master_owners WHERE is_default=1'))?.n ?? 0);
  if (defaults !== 1) throw new Error('拒绝迁移 033：默认货主不存在或不唯一，无法回填出库单货主');
}
