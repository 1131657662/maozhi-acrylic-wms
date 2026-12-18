import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { fixture, actor } from './fixture.ts';
import { createApp } from '../src/app.ts';
import { createMasterItem } from '../src/features/master-data/service.ts';
import { readCatalogSource } from '../src/features/catalog/source.ts';
import type { Database } from '../src/db/mysql.ts';

const ownerA = 'DEMO-SUPPLIER';
const ownerB = 'S9001';
const origin = 'http://127.0.0.1:5173';

function upload(
  web: ReturnType<typeof request.agent>,
  ownerCode: string,
  text: string,
  fileName = 'sku.txt',
  rebuildOfVersionId?: number,
) {
  return web
    .post('/api/v1/catalog/uploads')
    .query({ ownerCode, encoding: 'utf-8', fileName, ...(rebuildOfVersionId ? { rebuildOfVersionId } : {}) })
    .set('Origin', origin)
    .set('Idempotency-Key', randomUUID())
    .set('Content-Type', 'application/octet-stream')
    .send(Buffer.from(text));
}
function publish(web: ReturnType<typeof request.agent>, versionId: number, baseRevision: number, sha: string) {
  return web
    .post(`/api/v1/catalog/versions/${versionId}/publish`)
    .set('Origin', origin)
    .set('Idempotency-Key', randomUUID())
    .send({ baseRevision, contentSha256: sha });
}
function capabilityConfig() {
  return {
    schemaVersion: 1,
    product: { fields: [], search: { resultFields: ['name', 'model'] } },
    measure: {
      defaultMode: 'package_tonne',
      allowedModes: ['package_tonne', 'piece_weight'],
      productOverrides: [],
    },
    siteWork: { defaultPickMode: 'manual' },
    catalog: {
      enabled: true,
      format: 'whitespace_txt_v1',
      columns: { spec: 1, barcode: 2, weight: 3, productCode: null as number | null },
      weightUnit: 'kg',
      barcodeMode: 'full_exact',
    },
  };
}
function saveCapability(web: ReturnType<typeof request.agent>, ownerCode: string, config: unknown, baseRevision: number) {
  return web
    .post(`/api/v1/master/owners/${ownerCode}/capability/versions`)
    .set('Origin', origin)
    .set('Idempotency-Key', randomUUID())
    .send({ config, baseRevision });
}
async function assertOwner(db: Database) {
  await db.run(
    `INSERT INTO master_owners(code,name,active,created_at,updated_at,source_del_flag)
     VALUES(?,?,1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),0)`,
    [ownerB, '第三家合成货主'],
  );
}
async function publishNew(web: ReturnType<typeof request.agent>, uploadBody: { version: { versionId: number; baseRevision: number; contentSha256: string } }) {
  return publish(web, uploadBody.version.versionId, uploadBody.version.baseRevision, uploadBody.version.contentSha256).expect(200);
}

test('P5-3 独立条码目录：同码跨货主并存、完整码精确、商品映射/单位、旧目录复制与权限', async () => {
  const { db, dispose } = await fixture();
  try {
    await assertOwner(db);
    const app = createApp(db, [origin], true);
    const web = request.agent(app);
    await web
      .post('/api/v1/auth/login')
      .send({ username: 'owner', password: 'test-only-password', channel: 'web' })
      .expect(200);

    // 两家货主各自上传同一完整码；整版隔离。
    const aUpload = (await upload(web, ownerA, '规格A 001A 300.5').expect(200)).body.data;
    const bUpload = (await upload(web, ownerB, '规格B 001A 400').expect(200)).body.data;
    assert.equal(aUpload.ownerCode, ownerA);
    // fixture 已把旧目录显式复制为默认货主 v1（测试夹具），首个上传是 v2。
    assert.equal(aUpload.ownerVersionNo, 2);
    assert.equal(bUpload.ownerVersionNo, 1);
    await publishNew(web, aUpload);
    await publishNew(web, bUpload);

    const aLookup = await web
      .get('/api/v1/catalog/lookup')
      .query({ ownerCode: ownerA, barcode: '001A' })
      .expect(200);
    assert.equal(aLookup.body.data.found, true);
    assert.equal(aLookup.body.data.entry.weightGrams, 300500);
    assert.equal(aLookup.body.data.ownerCode, ownerA);
    const bLookup = await web
      .get('/api/v1/catalog/lookup')
      .query({ ownerCode: ownerB, barcode: '001A' })
      .expect(200);
    assert.equal(bLookup.body.data.entry.weightGrams, 400000);

    // 本货主尚无已发布 head 时，仍要提示“条码属于其他货主”（F8）。
    await db.run(
      `INSERT INTO master_owners(code,name,active,created_at,updated_at,source_del_flag)
       VALUES('S9002','无目录货主',1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),0)`,
    );
    const noHeadLookup = await web
      .get('/api/v1/catalog/lookup')
      .query({ ownerCode: 'S9002', barcode: '001A' })
      .expect(422);
    assert.equal(noHeadLookup.body.code, 'BARCODE_OTHER_OWNER');

    // 完整码精确：大小写、前导零、前缀都不归一；他货主条码明确 422。
    for (const barcode of ['001a', '001', '01A']) {
      const miss = await web
        .get('/api/v1/catalog/lookup')
        .query({ ownerCode: ownerA, barcode })
        .expect(200);
      assert.equal(miss.body.data.found, false, `完整码不应命中 ${barcode}`);
    }
    // 省略 ownerCode 只回放 legacy，不跨货主汇总（F9）；指定 ownerCode 才按货主轨迹。
    const legacyTrace = await web
      .get('/api/v1/catalog/barcode-trace')
      .query({ barcode: 'DEMO-032-11' })
      .expect(200);
    assert.ok(legacyTrace.body.data.versions.every((item: { versionId: number }) => item.versionId === 1));
    // P23-14：旧全局轨迹 ownerVersionNo 恒为 null（K1），不拿全局 version_id 冒充；时间 ISO。
    assert.ok(legacyTrace.body.data.versions.every((item: { ownerVersionNo: unknown }) => item.ownerVersionNo === null));
    assert.ok(
      legacyTrace.body.data.versions.every(
        (item: { createdAt: string }) => new Date(item.createdAt).toISOString() === item.createdAt,
      ),
    );
    const ownerTrace = await web
      .get('/api/v1/catalog/barcode-trace')
      .query({ ownerCode: ownerA, barcode: 'DEMO-032-11' })
      .expect(200);
    const ownerVersionIds = (
      await db.all('SELECT version_id FROM catalog_versions WHERE owner_code=?', [ownerA])
    ).map((row) => Number(row.version_id));
    assert.ok(ownerTrace.body.data.versions.length >= 1);
    assert.ok(
      ownerTrace.body.data.versions.every((item: { versionId: number }) => ownerVersionIds.includes(item.versionId)),
    );
    const bOnly = (await upload(web, ownerB, '规格B B-ONLY 410').expect(200)).body.data;
    await publishNew(web, bOnly);
    const other = await web
      .get('/api/v1/catalog/lookup')
      .query({ ownerCode: ownerA, barcode: 'B-ONLY' })
      .expect(422);
    assert.equal(other.body.code, 'BARCODE_OTHER_OWNER');

    // 列映射 + 克单位 + 商品编码归属：按 owner+external_code 绑定商品。
    const bConfig = capabilityConfig();
    bConfig.catalog.columns.productCode = 4;
    bConfig.catalog.weightUnit = 'g';
    await saveCapability(web, ownerB, bConfig, 0).expect(200);
    const bProduct = await createMasterItem(
      db,
      'products',
      { name: '第三家合成商品', model: 'P5-3-B', ownerCode: ownerB, externalCode: 'B-EXT-1' },
      actor,
    );
    const mapped = (await upload(web, ownerB, '规格B 002B 305500 B-EXT-1').expect(200)).body.data;
    assert.equal(mapped.mappedCount, 1);
    assert.equal(mapped.unmappedCount, 0);
    assert.equal(mapped.ownerVersionNo, 3);
    await publishNew(web, mapped);
    const mappedLookup = await web
      .get('/api/v1/catalog/lookup')
      .query({ ownerCode: ownerB, barcode: '002B' })
      .expect(200);
    assert.equal(mappedLookup.body.data.entry.weightGrams, 305500);
    assert.equal(mappedLookup.body.data.product.name, bProduct.name);
    assert.equal(mappedLookup.body.data.attribution, 'catalog');

    // 跨货主商品编码整版拒绝；未映射行允许。
    const aProduct = await createMasterItem(
      db,
      'products',
      { name: 'A 家商品', model: 'P5-3-A', ownerCode: ownerA, externalCode: 'A-EXT-1' },
      actor,
    );
    assert.ok(aProduct.id);
    const cross = await upload(web, ownerB, '规格B 003B 300 A-EXT-1').expect(422);
    assert.equal(cross.body.code, 'CATALOG_OWNER_MISMATCH');
    const unmapped = (await upload(web, ownerB, '规格B 004B 300 UNKNOWN-X').expect(200)).body.data;
    assert.equal(unmapped.unmappedCount, 1);

    // 目录关闭后上传/发布 422；历史版本仍可查。
    const disabled = capabilityConfig();
    disabled.catalog.enabled = false;
    await saveCapability(web, ownerB, disabled, 1).expect(200);
    // P23 A-01：目录关闭时 overview 的 gate.allowed 必须为 false 且原因与上传/发布校验一致。
    const disabledOverview = (await web.get('/api/v1/catalog').query({ ownerCode: ownerB }).expect(200)).body.data;
    assert.equal(disabledOverview.ownerCatalogEnabled, false);
    assert.equal(disabledOverview.gate.allowed, false);
    assert.ok(disabledOverview.gate.reasons.includes('该货主已关闭条码目录'));
    const blocked = await upload(web, ownerB, '规格B 005B 300').expect(422);
    assert.equal(blocked.body.code, 'OWNER_CATALOG_DISABLED');
    const oldStill = await web
      .get('/api/v1/catalog/lookup')
      .query({ ownerCode: ownerB, barcode: '002B' })
      .expect(200);
    assert.equal(oldStill.body.data.found, true);
    await saveCapability(web, ownerB, bConfig, 2).expect(200);
    const restoredOverview = (await web.get('/api/v1/catalog').query({ ownerCode: ownerB }).expect(200)).body.data;
    assert.equal(restoredOverview.ownerCatalogEnabled, true);
    assert.equal(restoredOverview.gate.allowed, true);
    assert.ok(!restoredOverview.gate.reasons.includes('该货主已关闭条码目录'));

    // P23 A-01：货主停用同样进 gate（allowed=false + reason）；查码仍只读回放当前已发布版本。
    await db.run('UPDATE master_owners SET active=0 WHERE code=?', [ownerB]);
    const inactiveOverview = (await web.get('/api/v1/catalog').query({ ownerCode: ownerB }).expect(200)).body.data;
    assert.equal(inactiveOverview.ownerActive, false);
    assert.equal(inactiveOverview.gate.allowed, false);
    assert.ok(inactiveOverview.gate.reasons.includes('货主已停用，只能查看历史目录'));
    const inactiveLookup = await web
      .get('/api/v1/catalog/lookup')
      .query({ ownerCode: ownerB, barcode: '002B' })
      .expect(200);
    assert.equal(inactiveLookup.body.data.found, true);
    await db.run('UPDATE master_owners SET active=1 WHERE code=?', [ownerB]);

    // 旧全局目录：只读概况 + 原文件 + 显式复制为 A 的候选并发布。
    const legacy = await web.get('/api/v1/catalog/legacy/overview').expect(200);
    assert.equal(legacy.body.data.current.versionId, 1);
    assert.equal(legacy.body.data.current.isLegacy, true);
    const legacySourceFile = await readCatalogSource(db, 1);
    assert.ok(legacySourceFile.bytes.length > 0);
    const legacySource = await web.get('/api/v1/catalog/versions/1/source').expect(200);
    assert.match(String(legacySource.headers['content-disposition']), /attachment/);
    const copy = await web
      .post('/api/v1/catalog/legacy/versions/1/copy')
      .set('Origin', origin)
      .set('Idempotency-Key', randomUUID())
      .send({ ownerCode: ownerA })
      .expect(200);
    assert.equal(copy.body.data.sourceVersionId, 1);
    assert.equal(copy.body.data.entryCount, legacy.body.data.current.entryCount);
    assert.equal(copy.body.data.contentSha256, legacy.body.data.current.contentSha256);
    assert.equal(copy.body.data.version.isLegacy, false);
    assert.equal(copy.body.data.version.status, 'validated');
    await publishNew(web, copy.body.data);
    const legacyBarcode = await web
      .get('/api/v1/catalog/lookup')
      .query({ ownerCode: ownerA, barcode: 'DEMO-032-11' })
      .expect(200);
    assert.equal(legacyBarcode.body.data.found, true);
    assert.equal(legacyBarcode.body.data.version.versionId, copy.body.data.version.versionId);
    // 原 legacy 版本不变。
    const legacyAfter = await web.get('/api/v1/catalog/legacy/overview').expect(200);
    assert.deepEqual(legacyAfter.body.data.current, legacy.body.data.current);

    // 历史与权限：operator 可上传候选，发布/复制/放弃 403 且零写入。
    const history = await web.get('/api/v1/catalog/versions').query({ ownerCode: ownerB }).expect(200);
    assert.ok(history.body.data.items.every((item: { isLegacy: boolean }) => item.isLegacy === false));
    await db.run("UPDATE owner SET role='operator' WHERE username='owner'");
    const candidate = (await upload(web, ownerA, '规格A 900A 300').expect(200)).body.data;
    const ownerVersionsBefore = Number(
      (await db.get('SELECT COUNT(*) AS n FROM catalog_versions WHERE owner_code=?', [ownerA]))?.n,
    );
    const deniedRebuild = await upload(web, ownerA, '规格A 900A 300', 'sku.txt', candidate.version.versionId).expect(
      403,
    );
    assert.equal(deniedRebuild.body.code, 'ROLE_NOT_ALLOWED');
    assert.equal(
      Number((await db.get('SELECT COUNT(*) AS n FROM catalog_versions WHERE owner_code=?', [ownerA]))?.n),
      ownerVersionsBefore,
    );
    const deniedPublish = await publish(
      web,
      candidate.version.versionId,
      candidate.version.baseRevision,
      candidate.version.contentSha256,
    ).expect(403);
    assert.equal(deniedPublish.body.code, 'ROLE_NOT_ALLOWED');
    await web
      .post(`/api/v1/catalog/versions/${candidate.version.versionId}/abandon`)
      .set('Origin', origin)
      .set('Idempotency-Key', randomUUID())
      .send({ reason: '权限验证' })
      .expect(403);
    await web
      .post('/api/v1/catalog/legacy/versions/1/copy')
      .set('Origin', origin)
      .set('Idempotency-Key', randomUUID())
      .send({ ownerCode: ownerB })
      .expect(403);
    const versions = Number(
      (await db.get("SELECT COUNT(*) AS n FROM catalog_versions WHERE status='published' AND is_legacy=0"))?.n,
    );
    assert.equal(versions, 6);
    await db.run("UPDATE owner SET role='admin' WHERE username='owner'");
    const rebuilt = await upload(web, ownerA, '规格A 900A 300', 'sku.txt', candidate.version.versionId).expect(200);
    assert.equal(rebuilt.body.data.duplicate, false);
    assert.equal(
      Number((await db.get('SELECT COUNT(*) AS n FROM catalog_versions WHERE owner_code=?', [ownerA]))?.n),
      ownerVersionsBefore + 1,
    );

    // 商品导出按作业设置字段（B 未配置字段覆盖 → 默认可见/可导出列）。
    const csv = await web.get('/api/v1/master/exports/products').query({ ownerCode: ownerB }).expect(200);
    const lines = String(csv.text).split('\r\n');
    assert.ok(lines[0]!.includes('品名') && lines[0]!.includes('外部编码'));
    assert.ok(lines.some((line) => line.includes('B-EXT-1')));
    assert.ok(!String(csv.text).includes(ownerB));
    console.log(
      `P53_CATALOG same_code_two_owners=true lookup_exact=passed mapped=${mapped.mappedCount} legacy_copy=${copy.body.data.entryCount} operator_upload=200 publish_403=true`,
    );
  } finally {
    await dispose();
  }
});
