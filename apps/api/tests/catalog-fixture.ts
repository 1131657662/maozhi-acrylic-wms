import { randomUUID } from 'node:crypto';
import { fixture, actor, fact } from './fixture.ts';
import { uploadCatalog } from '../src/features/catalog/upload.ts';
import { publishCatalog } from '../src/features/catalog/publish.ts';
import { readEntries, getVersion, head, insertEntries, ownerHead } from '../src/features/catalog/repository.ts';
import { contentHash, bytesHash } from '../src/features/catalog/hash.ts';
import type { Database } from '../src/db/mysql.ts';
import { physicalStockTable } from '../../../scripts/stock-fixture.ts';
import { p53CatalogReady } from '../src/db/schema-support.ts';

export { actor, fact };
export async function catalogFixture() {
  return fixture(undefined, { ownerCatalog: false });
}
export async function upload(db: Database, text: string, rebuildOfVersionId?: number) {
  return uploadCatalog(db, {
    ownerCode: 'DEMO-SUPPLIER',
    bytes: Buffer.from(text),
    encoding: 'utf-8',
    fileName: 'sku.txt',
    key: randomUUID(),
    actor,
    ...(rebuildOfVersionId ? { rebuildOfVersionId } : {}),
  });
}
export async function publish(db: Database, id: number) {
  const version = await getVersion(db, id);
  return publishCatalog(db, {
    versionId: id,
    baseRevision: version.baseRevision,
    contentSha256: version.contentSha256,
    key: randomUUID(),
    actor,
    enabled: true,
  });
}
export async function catalogSnapshot(db: Database) {
  const result: Record<string, unknown> = {};
  for (const [key, table] of await catalogSnapshotTables(db))
    result[key] = (await db.all(`SELECT * FROM ${table}`)).map((r) => JSON.stringify(r)).sort();
  return result;
}
export async function catalogRowCounts(db: Database) {
  const result: Record<string, unknown> = {};
  for (const [key, table] of await catalogSnapshotTables(db))
    result[key] = Number((await db.get(`SELECT COUNT(*) AS rowCount FROM ${table}`))?.rowCount ?? 0);
  return result;
}
async function catalogSnapshotTables(db: Database): Promise<[string, string][]> {
  // 逻辑键保留 stock，物理表按 050/051 解析，避免 051 后 SELECT * FROM stock 报错。
  return [
    ...CATALOG_SNAPSHOT_TABLES.map((table) => [table, table] as [string, string]),
    ['stock', await physicalStockTable(db)],
  ];
}
const CATALOG_SNAPSHOT_TABLES = [
  'catalog_versions',
  'catalog_candidate_abandons',
  'catalog_entries',
  'catalog_legacy_head',
  'catalog_owner_heads',
  'owner_capability_versions',
  'owner_capability_heads',
  'catalog_client_activity',
  'pda_handoffs',
  'pda_handoff_records',
  'pda_handoff_clients',
  'scan_facts',
  'scan_fact_context',
  'scan_submissions',
  'outbound_orders',
  'stock_journal',
  'operation_log',
  'idempotent_commands',
];
// Only disposable synthetic fixture preparation; never available from business routes or the sample seed.
export async function addV1Fixture(db: Database, entry: { barcode: string; product: string; tonnes: string }) {
  if (!/^maozhi_test_[a-f0-9]+$/.test(String((await db.get('SELECT DATABASE() AS n'))?.n)))
    throw new Error('Disposable test database required');
  await db.run(
    `INSERT INTO catalog_entries(version_id,barcode,legacy_product_code,source_spec,raw_weight_kg,weight_tonnes) VALUES(1,?,?,'合成规格',CAST(?*1000 AS CHAR),?)`,
    [entry.barcode, entry.product, entry.tonnes, entry.tonnes],
  );
  const entries = await readEntries(db, 1),
    bytes = Buffer.from(JSON.stringify(entries));
  await db.run(
    'UPDATE catalog_versions SET entry_count=?,spec_count=?,content_sha256=?,source_sha256=?,source_bytes=? WHERE version_id=1',
    [entries.length, new Set(entries.map((e) => e.sourceSpec)).size, contentHash(entries), bytesHash(bytes), bytes],
  );
  // P5-3：同时写入默认货主当前已发布目录，供按货主查码的写路径用例使用。
  if (!(await p53CatalogReady(db))) return;
  const current = await ownerHead(db, 'DEMO-SUPPLIER');
  if (!current) return;
  const product = await db.get(
    'SELECT id FROM master_products WHERE code=? AND owner_code=? AND source_del_flag=0',
    [entry.product, 'DEMO-SUPPLIER'],
  );
  await db.run(
    `INSERT INTO catalog_entries(version_id,barcode,source_spec,product_id,source_product_code,raw_weight_kg,weight_tonnes,legacy_product_code)
    VALUES(?,?,?,?,NULL,CAST(?*1000 AS CHAR),?,NULL)
    ON DUPLICATE KEY UPDATE source_spec=VALUES(source_spec),product_id=VALUES(product_id),
      raw_weight_kg=VALUES(raw_weight_kg),weight_tonnes=VALUES(weight_tonnes)`,
    [
      current.versionId,
      entry.barcode,
      '合成规格',
      product?.id == null ? null : String(product.id),
      entry.tonnes,
      entry.tonnes,
    ],
  );
  const ownerEntries = await readEntries(db, current.versionId);
  const ownerBytes = Buffer.from(JSON.stringify(ownerEntries));
  await db.run(
    'UPDATE catalog_versions SET entry_count=?,spec_count=?,content_sha256=?,source_sha256=?,source_bytes=? WHERE version_id=?',
    [
      ownerEntries.length,
      new Set(ownerEntries.map((e) => e.sourceSpec)).size,
      contentHash(ownerEntries),
      bytesHash(ownerBytes),
      ownerBytes,
      current.versionId,
    ],
  );
}

/** 为指定货主显式建立“旧目录复制”已发布目录（测试夹具；生产需 admin 走复制接口）。 */
export async function seedOwnerCatalogFor(db: Database, ownerCode: string): Promise<number | null> {
  const existing = await ownerHead(db, ownerCode);
  if (existing) return existing.versionId;
  const legacy = await head(db);
  if (!legacy) return null;
  const version = await getVersion(db, legacy.versionId);
  const source = await readEntries(db, legacy.versionId);
  const products = await db.all(
    'SELECT code,id FROM master_products WHERE owner_code=? AND source_del_flag=0',
    [ownerCode],
  );
  const productByCode = new Map(products.map((row) => [String(row.code), String(row.id)]));
  const entries = source.map((entry) => ({
    ...entry,
    productId: entry.legacyProductCode ? (productByCode.get(entry.legacyProductCode) ?? null) : null,
    sourceProductCode: null,
  }));
  const uploadId = randomUUID();
  const bytes = Buffer.from(JSON.stringify(entries));
  await db.run(
    `INSERT INTO catalog_versions(upload_uuid,owner_code,owner_version_no,is_legacy,capability_version_id,
    base_version_id,base_revision,status,source_kind,source_name,source_encoding,source_sha256,content_sha256,
    parser_version,source_bytes,entry_count,spec_count,diff_json,actor,created_at,published_at)
    VALUES(?,?,1,0,NULL,NULL,0,'published','legacy-copy',?,?,?,?,?,?,?,?,?,'fixture',UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))`,
    [
      uploadId,
      ownerCode,
      version.sourceName,
      'utf-8',
      bytesHash(bytes),
      contentHash(entries),
      'legacy-v1',
      bytes,
      entries.length,
      new Set(entries.map((entry) => entry.sourceSpec)).size,
      '{}',
    ],
  );
  const inserted = await db.get('SELECT version_id FROM catalog_versions WHERE upload_uuid=?', [uploadId]);
  const versionId = Number(inserted!.version_id);
  await insertEntries(db, versionId, entries);
  await db.run(
    'INSERT INTO catalog_owner_heads(owner_code,active_version_id,revision,updated_at) VALUES(?,?,1,UTC_TIMESTAMP(3))',
    [ownerCode, versionId],
  );
  return versionId;
}

/** 向指定货主当前已发布目录写入/更新一个夹具条码（只用于测试）。 */
export async function addOwnerEntry(
  db: Database,
  ownerCode: string,
  entry: { barcode: string; product: string; tonnes: string },
): Promise<void> {
  const versionId = await seedOwnerCatalogFor(db, ownerCode);
  if (versionId === null) throw new Error('目录夹具要求已初始化旧全局目录');
  const product = await db.get(
    'SELECT id FROM master_products WHERE code=? AND owner_code=? AND source_del_flag=0',
    [entry.product, ownerCode],
  );
  await db.run(
    `INSERT INTO catalog_entries(version_id,barcode,source_spec,product_id,source_product_code,raw_weight_kg,weight_tonnes,legacy_product_code)
    VALUES(?,?,?,?,NULL,CAST(?*1000 AS CHAR),?,NULL)
    ON DUPLICATE KEY UPDATE source_spec=VALUES(source_spec),product_id=VALUES(product_id),
      raw_weight_kg=VALUES(raw_weight_kg),weight_tonnes=VALUES(weight_tonnes)`,
    [versionId, entry.barcode, '合成规格', product?.id == null ? null : String(product.id), entry.tonnes, entry.tonnes],
  );
  const entries = await readEntries(db, versionId);
  const bytes = Buffer.from(JSON.stringify(entries));
  await db.run(
    'UPDATE catalog_versions SET entry_count=?,spec_count=?,content_sha256=?,source_sha256=?,source_bytes=? WHERE version_id=?',
    [
      entries.length,
      new Set(entries.map((item) => item.sourceSpec)).size,
      contentHash(entries),
      bytesHash(bytes),
      bytes,
      versionId,
    ],
  );
}

/**
 * 测试夹具：为写路径用例补一个条码。P5-3 起写路径按货主当前目录查码，
 * 已有 owner 目录时写 owner 版本；旧迁移库（<056）仍写 legacy v1。
 */
export async function addCatalogEntryForWrite(
  db: Database,
  entry: { barcode: string; sourceSpec: string; rawWeightKg: string; tonnes: string; productCode: string },
): Promise<void> {
  const ownerReady = Boolean(await db.get("SHOW TABLES LIKE 'catalog_owner_heads'"));
  const current = ownerReady ? await ownerHead(db, 'DEMO-SUPPLIER') : null;
  if (current) {
    const product = await db.get(
      'SELECT id FROM master_products WHERE code=? AND owner_code=? AND source_del_flag=0',
      [entry.productCode, 'DEMO-SUPPLIER'],
    );
    await db.run(
      `INSERT INTO catalog_entries(version_id,barcode,source_spec,product_id,source_product_code,raw_weight_kg,weight_tonnes,legacy_product_code)
      VALUES(?,?,?,?,NULL,?,?,?)`,
      [
        current.versionId,
        entry.barcode,
        entry.sourceSpec,
        product?.id == null ? null : String(product.id),
        entry.rawWeightKg,
        entry.tonnes,
        entry.productCode,
      ],
    );
    return;
  }
  await db.run(
    `INSERT INTO catalog_entries(version_id,barcode,source_spec,raw_weight_kg,weight_tonnes,legacy_product_code)
    VALUES(1,?,?,?,?,?)`,
    [entry.barcode, entry.sourceSpec, entry.rawWeightKg, entry.tonnes, entry.productCode],
  );
}
