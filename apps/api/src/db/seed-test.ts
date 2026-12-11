import bcrypt from 'bcryptjs';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import type { Database } from './mysql.ts';
import { initializeCatalogV1 } from './catalog-bootstrap.ts';
import { decimalToGrams } from './weight.ts';
import { contentHash, type CatalogEntry } from '../features/catalog/hash.ts';
import { insertEntries } from '../features/catalog/repository.ts';
import { catalogDiff, diffCounts } from '../features/catalog/diff.ts';
import { backfillSeedSearchText } from '../features/master-data/search-text-backfill.ts';
import { stockReadTable } from './schema-support.ts';

// The test fixture keeps the historical DEMO-SUPPLIER code; after 032 that code is the default owner.
export async function seedDemo(db: Database, password: string): Promise<void> {
  const masterV2 = Boolean(await db.get("SHOW COLUMNS FROM master_products LIKE 'inventory_eligible'"));
  const ownerBase = Boolean(await db.get("SHOW TABLES LIKE 'master_owners'"));
  // 034 (P2-1) 之后商品必须有 UUID 身份与货主；旧库（through<034）仍按 code 身份播种。
  const productIdentity = Boolean(await db.get("SHOW COLUMNS FROM master_products LIKE 'owner_code'"));
  // 044 (P3-3b1) 之后单据行必须写 owner_code/product_id；旧库（through<044）仍按 code 身份播种。
  const lineIdentity = Boolean(await db.get("SHOW COLUMNS FROM inbound_lines LIKE 'owner_code'"));
  // 050 (P3-1) 之后聚合库存改名 stock_aggregate 且必须写 product_id；旧库（through<050）仍写 stock。
  const stockTable = await stockReadTable(db);
  const aggregateKey = stockTable === 'stock_aggregate';
  const passwordHash = await bcrypt.hash(password, 4);
  await db.transaction(async (tx) => {
    await tx.run('INSERT INTO app_meta(meta_key,value) VALUES(?,?)', ['identity', 'maozhi-local-mysql8-v1']);
    await tx.run('INSERT INTO owner(username,password_hash) VALUES(?,?)', ['owner', passwordHash]);
    await tx.run(
      'INSERT INTO master_warehouses(code,name,active,created_at,updated_at,source_del_flag) VALUES(?,?,?,?,?,?)',
      ['DEMO-WH', '合成仓库', 1, '2026-11-07 00:00:00.000', '2026-11-07 00:00:00.000', 0],
    );
    if (ownerBase)
      await tx.run(
        "UPDATE master_owners SET code='DEMO-SUPPLIER',name='合成货主',updated_at='2026-11-07 00:00:00.000' WHERE is_default=1",
      );
    else
      await tx.run(
        'INSERT INTO master_suppliers(code,name,active,created_at,updated_at,source_del_flag) VALUES(?,?,?,?,?,?)',
        ['DEMO-SUPPLIER', '合成货主', 1, '2026-11-07 00:00:00.000', '2026-11-07 00:00:00.000', 0],
      );
    // P11-2：058 之后种子库预置 baseline 计量单位（与既有 productUnitOptions 一致）。
    // 只补测试/演示基线，不迁移商品自由文本；存量映射仍由 admin 显式逐项执行。
    await seedBaselineOptions(tx);
    if (productIdentity)
      await tx.run(
        `INSERT INTO master_products(code,id,owner_code,name,active,created_at,updated_at,source_kind,source_del_flag)
        VALUES(?,UUID(),(SELECT code FROM master_owners WHERE is_default=1),?,1,?,?,?,0)`,
        ['ACR-032', '腈纶原料 · 合成样本', '2026-11-07 00:00:00.000', '2026-11-07 00:00:00.000', 'erp-product'],
      );
    else
      await tx.run(
        'INSERT INTO master_products(code,name,active,created_at,updated_at,source_kind,source_del_flag) VALUES(?,?,?,?,?,?,?)',
        ['ACR-032', '腈纶原料 · 合成样本', 1, '2026-11-07 00:00:00.000', '2026-11-07 00:00:00.000', 'erp-product', 0],
      );
    if (masterV2)
      await tx.run("UPDATE master_products SET origin_kind='legacy',inventory_eligible=1 WHERE code='ACR-032'");
    for (let n = 1; n <= 3; n++)
      await tx.run(
        'INSERT INTO master_customers(code,name,active,created_at,updated_at,source_del_flag) VALUES(?,?,?,?,?,?)',
        [`DEMO-CUST-${n}`, `合成客户 ${n}`, 1, '2026-11-07 00:00:00.000', '2026-11-07 00:00:00.000', 0],
      );
    if (aggregateKey) {
      const productId = String((await tx.get("SELECT id FROM master_products WHERE code='ACR-032'"))?.id);
      await tx.run(
        `INSERT INTO ${stockTable}(warehouse_code,owner_code,product_code,product_id,packages,weight_tonnes,source_del_flag)
        VALUES(?,?,?,?,?,?,?)`,
        ['DEMO-WH', 'DEMO-SUPPLIER', 'ACR-032', productId, 6, '1.8000', 0],
      );
    } else if (ownerBase)
      await tx.run(
        `INSERT INTO ${stockTable}(warehouse_code,owner_code,product_code,packages,weight_tonnes,source_del_flag) VALUES(?,?,?,?,?,?)`,
        ['DEMO-WH', 'DEMO-SUPPLIER', 'ACR-032', 6, '1.8000', 0],
      );
    else
      await tx.run(
        `INSERT INTO ${stockTable}(warehouse_code,product_code,packages,weight_tonnes,source_del_flag) VALUES(?,?,?,?,?)`,
        ['DEMO-WH', 'ACR-032', 6, '1.8000', 0],
      );
    const entries: CatalogEntry[] = [];
    for (let n = 1; n <= 3; n++) entries.push(...(await seedPlan(tx, n, ownerBase, lineIdentity)));
    await initializeCatalogV1(tx, entries);
    // P5-3 056：旧全局目录保持只读；另为合成默认货主显式复制一份已发布目录，
    // 让按“单据货主当前目录”查码的 Web 清点/扫码写路径在测试/E2E 种子下可用。
    await seedOwnerCatalog(tx, entries);
    await backfillSeedSearchText(tx);
  });
}

async function seedBaselineOptions(db: Database): Promise<void> {
  if (!(await db.get("SHOW TABLES LIKE 'master_options'"))) return;
  // 只给 E2E 临时库补 baseline（P5-3 表单需要可选 KG）；API 单测库保持字典为空，
  // 避免 058 down 守卫把种子行当成「字典业务证据」而拒绝旧迁移链演练。
  if (!(await isRecordedE2eDatabase(db))) return;
  for (const [name, displayOrder] of [['KG', 10], ['件', 20]] as const)
    await db.run(
      `INSERT INTO master_options(id,type,name,display_order,active,memo,created_at,updated_at)
       VALUES(?,?,?,?,1,NULL,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))
       ON DUPLICATE KEY UPDATE id=id`,
      [randomUUID(), 'unit', name, displayOrder],
    );
}

async function seedOwnerCatalog(db: Database, legacyEntries: CatalogEntry[]): Promise<void> {
  // 旧库（through<056）没有 owner 目录结构；旧库测试继续只读 legacy。
  if (!(await db.get("SHOW TABLES LIKE 'catalog_owner_heads'"))) return;
  // 仅 E2E 种子库补 owner 目录：scripts/e2e-api.ts 在 seedDemo 前把本轮临时库写入
  // `.local/e2e-database.json`。API 单测的临时库不在该指针上，继续只用 legacy 目录，
  // 避免改变既有 catalog 版本计数/回放夹具的语义。
  if (!(await isRecordedE2eDatabase(db))) return;
  const ownerCode = 'DEMO-SUPPLIER';
  if (!(await db.get('SELECT code FROM master_owners WHERE code=? AND source_del_flag=0', [ownerCode]))) return;
  if (await db.get('SELECT owner_code FROM catalog_owner_heads WHERE owner_code=?', [ownerCode])) return;
  const legacy = await db.get(
    `SELECT source_name,source_encoding,source_sha256,parser_version,source_bytes FROM catalog_versions
    WHERE version_id=1`,
  );
  if (!legacy) return;
  const products = await db.all(
    'SELECT code,id FROM master_products WHERE owner_code=? AND source_del_flag=0',
    [ownerCode],
  );
  const productIdByCode = new Map(products.map((row) => [String(row.code), String(row.id)]));
  const entries = legacyEntries.map((entry) => ({
    ...entry,
    productId: entry.legacyProductCode ? (productIdByCode.get(entry.legacyProductCode) ?? null) : null,
    sourceProductCode: null,
  }));
  const uploadId = randomUUID();
  await db.run(
    `INSERT INTO catalog_versions(upload_uuid,owner_code,owner_version_no,is_legacy,capability_version_id,
    base_version_id,base_revision,status,source_kind,source_name,source_encoding,source_sha256,content_sha256,
    parser_version,source_bytes,entry_count,spec_count,diff_json,actor,created_at,published_at)
    VALUES(?,?,1,0,NULL,NULL,0,'published','legacy-copy',?,?,?,?,?,?,?,?,?,'seed',UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))`,
    [
      uploadId,
      ownerCode,
      String(legacy.source_name),
      String(legacy.source_encoding),
      String(legacy.source_sha256),
      contentHash(entries),
      String(legacy.parser_version),
      legacy.source_bytes as Buffer,
      entries.length,
      new Set(entries.map((entry) => entry.sourceSpec)).size,
      JSON.stringify(diffCounts(catalogDiff([], entries))),
    ],
  );
  const inserted = await db.get('SELECT version_id FROM catalog_versions WHERE upload_uuid=?', [uploadId]);
  const versionId = Number(inserted!.version_id);
  await insertEntries(db, versionId, entries);
  await db.run(
    'INSERT INTO catalog_owner_heads(owner_code,active_version_id,revision,updated_at) VALUES(?,?,1,UTC_TIMESTAMP(3))',
    [ownerCode, versionId],
  );
}

async function isRecordedE2eDatabase(db: Database): Promise<boolean> {
  try {
    const current = String((await db.get('SELECT DATABASE() AS name'))?.name ?? '');
    const recorded: unknown = JSON.parse(readFileSync('.local/e2e-database.json', 'utf8')).name;
    return typeof recorded === 'string' && recorded !== '' && recorded === current;
  } catch {
    return false;
  }
}

async function seedPlan(db: Database, n: number, ownerBase: boolean, lineIdentity: boolean): Promise<CatalogEntry[]> {
  const id = `DEMO-00${n}`;
  if (ownerBase)
    await db.run(
      `INSERT INTO outbound_orders(id,order_no,customer_name,customer_code,owner_code,owner_name_snapshot,warehouse_code,vehicle_no,created_at,status,source_del_flag)
      VALUES(?,?,?,?,?,?,?,?,?,?,?)`,
      [
        id,
        `DEMO-OUT-20261107-00${n}`,
        `合成客户 ${n}`,
        `DEMO-CUST-${n}`,
        'DEMO-SUPPLIER',
        '合成货主',
        'DEMO-WH',
        `测试车辆 ${n}`,
        '2026-11-07 00:00:00.000',
        'open',
        0,
      ],
    );
  else
    await db.run(
      `INSERT INTO outbound_orders(id,order_no,customer_name,customer_code,warehouse_code,vehicle_no,created_at,status,source_del_flag)
      VALUES(?,?,?,?,?,?,?,?,?)`,
      [
        id,
        `DEMO-OUT-20261107-00${n}`,
        `合成客户 ${n}`,
        `DEMO-CUST-${n}`,
        'DEMO-WH',
        `测试车辆 ${n}`,
        '2026-11-07 00:00:00.000',
        'open',
        0,
      ],
    );
  if (lineIdentity)
    await db.run(
      `INSERT INTO outbound_lines
      (id,order_id,owner_code,product_code,product_id,product_name,planned_packages,planned_weight_tonnes,source_del_flag)
      VALUES(?,?,(SELECT code FROM master_owners WHERE is_default=1),?,(SELECT id FROM master_products WHERE code='ACR-032'),?,?,?,?)`,
      [`${id}-L1`, id, 'ACR-032', '腈纶原料 · 合成样本', 2, '0.6000', 0],
    );
  else
    await db.run(
      `INSERT INTO outbound_lines(id,order_id,product_code,product_name,planned_packages,planned_weight_tonnes,source_del_flag)
      VALUES(?,?,?,?,?,?,?)`,
      [`${id}-L1`, id, 'ACR-032', '腈纶原料 · 合成样本', 2, '0.6000', 0],
    );
  const weights = [
    ['0.3025', '0.2975'],
    ['0.2800', '0.3200'],
    ['0.3100', '0.2900'],
  ][n - 1]!;
  return weights.map((weight, index) => ({
    barcode: `DEMO-032-${n}${index + 1}`,
    legacyProductCode: 'ACR-032',
    sourceSpec: '合成规格',
    rawWeightKg: String(decimalToGrams(weight) / 1000),
    weightGrams: decimalToGrams(weight),
  }));
}
