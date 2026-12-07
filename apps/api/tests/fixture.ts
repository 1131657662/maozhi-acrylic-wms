import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { seedDemo } from '../src/db/seed-test.ts';
import { createApp } from '../src/app.ts';
import { createTestDatabase } from '../../../scripts/mysql/test-database.ts';
import type { FactInput } from '@wms/contracts';
import { p53CatalogReady } from '../src/db/schema-support.ts';
import { catalogDiff, diffCounts } from '../src/features/catalog/diff.ts';
import { contentHash } from '../src/features/catalog/hash.ts';
import { getVersion, head, insertEntries, ownerHead, readEntries } from '../src/features/catalog/repository.ts';

export async function fixture(through?: string, options: { ownerCatalog?: boolean } = {}) {
  const { db, dispose } = await createTestDatabase(through);
  try {
    await seedDemo(db, 'test-only-password');
    // P5-3 合成测试夹具：旧全局目录不自动归属，但测试显式复制为默认货主已发布目录，
    // 让既有扫码/写路径用例继续按货主当前目录工作（产品代码生产路径不做自动归属）。
    // through<006 的旧库还没有 catalog_versions；p53CatalogReady 的 SHOW COLUMNS 会抛缺表。
    if (
      options.ownerCatalog !== false &&
      (await db.get("SHOW TABLES LIKE 'catalog_versions'")) &&
      (await p53CatalogReady(db))
    )
      await seedOwnerCatalog(db);
  } catch (error) {
    await dispose();
    throw error;
  }
  const app = createApp(db);
  return { db, dispose, app, api: request(app) };
}

async function seedOwnerCatalog(db: import('../src/db/mysql.ts').Database): Promise<void> {
  const ownerCode = 'DEMO-SUPPLIER';
  if (await ownerHead(db, ownerCode)) return;
  const legacy = await head(db);
  if (!legacy) return;
  const version = await getVersion(db, legacy.versionId);
  const entries = await readEntries(db, legacy.versionId);
  const products = await db.all(
    'SELECT code,id FROM master_products WHERE owner_code=? AND source_del_flag=0',
    [ownerCode],
  );
  const productByCode = new Map(products.map((row) => [String(row.code), String(row.id)]));
  const mapped = entries.map((entry) => ({
    ...entry,
    productId: entry.legacyProductCode ? (productByCode.get(entry.legacyProductCode) ?? null) : null,
  }));
  const uploadId = randomUUID();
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
      version.sourceSha256,
      contentHash(mapped),
      'legacy-v1',
      Buffer.from('[]'),
      mapped.length,
      new Set(mapped.map((entry) => entry.sourceSpec)).size,
      JSON.stringify(diffCounts(catalogDiff([], mapped))),
    ],
  );
  const inserted = await db.get('SELECT version_id FROM catalog_versions WHERE upload_uuid=?', [uploadId]);
  const versionId = Number(inserted!.version_id);
  await insertEntries(db, versionId, mapped);
  await db.run(
    'INSERT INTO catalog_owner_heads(owner_code,active_version_id,revision,updated_at) VALUES(?,?,1,UTC_TIMESTAMP(3))',
    [ownerCode, versionId],
  );
}
export function fact(overrides: Partial<FactInput> = {}): FactInput {
  return {
    id: randomUUID(),
    barcode: 'DEMO-032-11',
    weightGrams: 302500,
    catalogVersion: 1,
    weightSource: 'catalog',
    deviceId: 'test-device',
    scannedAt: new Date().toISOString(),
    planVersion: 1,
    ...overrides,
  };
}
export const actor = { username: 'owner', traceId: 'test-trace' };

// Legacy scenarios explicitly accept scanner quantities as the manual form values.
export async function confirmScannedFixture(
  db: import('../src/db/mysql.ts').Database,
  command: import('../src/shared/command.ts').PlanCommand,
) {
  const { getOrder } = await import('../src/features/outbound/repository.ts');
  const { confirmOutbound } = await import('../src/features/outbound/confirm.ts');
  const order = await getOrder(db, command.planId);
  return confirmOutbound(db, {
    ...command,
    lines: order.lines.map((line) => ({
      lineId: line.id,
      actualPackages: line.scanPackages ?? 0,
      actualWeightGrams: line.scanWeightGrams ?? 0,
      ...((line.scanPackages ?? 0) > line.plannedPackages || (line.scanWeightGrams ?? 0) > line.plannedWeightGrams
        ? { overageReason: '合成验收：明确接受扫码预填的溢发量' }
        : {}),
    })),
  });
}
