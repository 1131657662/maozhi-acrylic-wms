import type { Database } from '../apps/api/src/db/mysql.ts';

const DEFAULT = '(SELECT code FROM master_owners WHERE is_default=1)';

// P1-1 §7 read-only checks; shared by the rehearsal script and the local verifier.
export async function verifyOwnerBase(db: Database) {
  const checks: Record<string, number> = {};
  const count = async (key: string, sql: string, values: (string | number)[] = []) => {
    checks[key] = Number((await db.get(sql, values))?.n ?? 0);
    return checks[key];
  };
  await count('oldTableAbsent', `SELECT COUNT(*) AS n FROM information_schema.tables
    WHERE table_schema=DATABASE() AND table_name='master_suppliers'`);
  await count('newOwnerColumns', `SELECT COUNT(*) AS n FROM information_schema.columns
    WHERE table_schema=DATABASE() AND table_name='master_owners'
      AND column_name IN ('is_default','default_owner_guard','default_customer_code','preferred_measure_mode','preferred_pick_mode')`);
  await count('defaultOwners', 'SELECT COUNT(*) AS n FROM master_owners WHERE is_default=1');
  await count('defaultInactive', 'SELECT COUNT(*) AS n FROM master_owners WHERE is_default=1 AND active=0');
  await count('legacyNull', 'SELECT COUNT(*) AS n FROM master_owners WHERE is_default=0 AND legacy_code IS NULL');
  await count('legacyMismatch', 'SELECT COUNT(*) AS n FROM master_owners WHERE is_default=0 AND legacy_code<>code');
  await count('docNull', `SELECT COUNT(*) AS n FROM (
    SELECT owner_code FROM inbound_receipts UNION ALL SELECT owner_code FROM outbound_orders
    UNION ALL SELECT owner_code FROM stock_aggregate UNION ALL SELECT owner_code FROM stock_journal) owners
    WHERE owner_code IS NULL`);
  await count('docNonDefault', `SELECT COUNT(*) AS n FROM (
    SELECT owner_code FROM inbound_receipts UNION ALL SELECT owner_code FROM outbound_orders
    UNION ALL SELECT owner_code FROM stock_aggregate UNION ALL SELECT owner_code FROM stock_journal) owners
    WHERE owner_code<>(SELECT code FROM master_owners WHERE is_default=1)`);
  await count('legacySupplierMissing', 'SELECT COUNT(*) AS n FROM inbound_receipts WHERE legacy_supplier_code IS NULL');
  await count('invalidPartyType', "SELECT COUNT(*) AS n FROM party_contacts WHERE party_type NOT IN ('customer','owner')");
  await count('ownerContactOrphan', `SELECT COUNT(*) AS n FROM party_contacts c
    LEFT JOIN master_owners o ON o.code=c.owner_ref_code WHERE c.party_type='owner' AND o.code IS NULL`);
  await count(
    'generatedMismatch',
    'SELECT COUNT(*) AS n FROM party_contacts WHERE owner_code<>COALESCE(customer_code,owner_ref_code)',
  );
  await count('nonDefaultStock', `SELECT COUNT(*) AS n FROM stock_aggregate WHERE owner_code<>${DEFAULT}`);
  // 033 (P1-3): the nullable-owner transition is closed; no outbound order may miss its owner.
  await count('outboundOwnerNull', 'SELECT COUNT(*) AS n FROM outbound_orders WHERE owner_code IS NULL');
  await count(
    'outboundOwnerNullable',
    `SELECT COUNT(*) AS n FROM information_schema.columns
    WHERE table_schema=DATABASE() AND table_name='outbound_orders' AND column_name='owner_code' AND is_nullable='YES'`,
  );
  await count('contactDefaultOrphan', `SELECT COUNT(*) AS n FROM party_contact_defaults d
    LEFT JOIN party_contacts c ON c.id=d.contact_id AND c.party_type=d.party_type AND c.owner_code=d.party_code
    WHERE c.id IS NULL`);
  const owners = await db.all('SELECT code,name,is_default,legacy_code FROM master_owners ORDER BY is_default DESC,code');
  return { checks, owners };
}
