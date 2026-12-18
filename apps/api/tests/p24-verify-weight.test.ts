import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { fixture } from './fixture.ts';
import { createApp } from '../src/app.ts';
import { parseP24CatalogFile } from '../src/features/catalog/p24/parse.ts';
import type { Database } from '../src/db/mysql.ts';

const origin = 'http://127.0.0.1:5173';
const owner = 'DEMO-SUPPLIER';
const HEADER = '描述,品名,条码,重量,商品编码';
const columns = {
  barcode: 3,
  weight: 4,
  description: 1,
  productName: 2,
  productCode: 5,
  model: null,
  batch: null,
  grade: null,
  attributes: [],
};
const ruleBody = (weightUnit: 'kg' | null) => ({
  ownerCode: owner,
  format: 'csv_v1',
  fileOptions: { encoding: 'utf-8', delimiter: ',', hasHeader: true, headerRow: 1 },
  columns,
  weightUnit,
  normalization: { descriptionWhitespace: 'preserve' },
  sourceKey: { keyVersion: 1, fields: ['productCode'] },
  note: 'P24 A14 单位草稿验证规则',
});
async function addProduct(db: Database, code: string, name: string, externalCode: string) {
  await db.run(
    `INSERT INTO master_products(id,code,owner_code,name,model,external_code,active,created_at,updated_at,source_kind,source_del_flag,inventory_eligible)
     VALUES(?,?,?,?,?,?,1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),'erp-product',0,1)`,
    [randomUUID(), code, owner, name, '1.5D', externalCode],
  );
}

test('P24 A14 独立验证：单位未确认保留原始重量草稿（不换算/不舍入），映射/模板可用，参考与扫码发布均拒绝；补单位等价规则后重建发布成功', async () => {
  const c = await fixture();
  try {
    const web = request.agent(createApp(c.db, [origin], true));
    await web
      .post('/api/v1/auth/login')
      .send({ username: 'owner', password: 'test-only-password', channel: 'web' })
      .expect(200);
    const send = (path: string, body: object, key = randomUUID()) =>
      web.post(`/api/v1${path}`).set('Origin', origin).set('Idempotency-Key', key).send(body);
    const suffix = randomUUID().slice(0, 6);
    const extA = `W-A-${suffix}`;
    const extB = `W-B-${suffix}`;
    await addProduct(c.db, `WA-${suffix}`, `重量商品A-${suffix}`, extA);
    await addProduct(c.db, `WB-${suffix}`, `重量商品B-${suffix}`, extB);
    // 纯解析：单位未知时非法/零/负重量仍拒绝，合理小数保留原值不判精度。
    const rule = {
      format: 'csv_v1' as const,
      fileOptions: { sheetName: null, hasHeader: true, headerRow: 1, encoding: 'utf-8', delimiter: ',' },
      columns,
      weightUnit: null,
      normalization: { descriptionWhitespace: 'preserve' as const },
      sourceKey: { keyVersion: 1, fields: ['productCode'] },
    };
    const invalid = await parseP24CatalogFile({
      fileName: 'bad.csv',
      bytes: Buffer.from(`${HEADER}\n描述,品名,0001,0,${extA}\n`),
      rule: rule as never,
    }).catch((error) => error);
    assert.equal((invalid as { code?: string }).code, 'CATALOG_IMPORT_INVALID');
    const kept = await parseP24CatalogFile({
      fileName: 'draft.csv',
      bytes: Buffer.from(`${HEADER}\n描述,品名,0001,300.55,${extA}\n`),
      rule: rule as never,
    });
    assert.equal(kept[0]!.rawWeightValue, '300.55');
    assert.equal(kept[0]!.weightGrams, null);
    assert.equal(kept[0]!.weightUnit, null);

    // 规则（单位未确认）草稿创建并激活：允许上传草稿候选。
    const created = await send('/catalog/import-rules', ruleBody(null)).expect(200);
    const draftRule = created.body.data.rule;
    await send(`/catalog/import-rules/${draftRule.ruleId}/activate`, { expectedRevision: 0 }).expect(200);
    const body = `${HEADER}\n描述A,品名A,000${suffix}1,300.5,${extA}\n描述B,品名B,000${suffix}2,60.5,${extB}\n`;
    const uploaded = await web
      .post(`/api/v1/catalog/uploads?ownerCode=${owner}&fileName=weight.csv&ruleId=${draftRule.ruleId}&importScope=full`)
      .set('Origin', origin)
      .set('Idempotency-Key', randomUUID())
      .set('Content-Type', 'application/octet-stream')
      .send(Buffer.from(body))
      .expect(200);
    const draftVersion = uploaded.body.data.version.versionId;
    assert.equal(uploaded.body.data.version.entryCount, 2);
    const draftEntries = await c.db.all(
      'SELECT barcode,weight_grams,weight_tonnes,weight_unit,raw_weight_value FROM catalog_entries WHERE version_id=? ORDER BY barcode',
      [draftVersion],
    );
    assert.equal(draftEntries.length, 2);
    for (const entry of draftEntries) {
      assert.equal(entry.weight_grams, null);
      assert.equal(entry.weight_tonnes, null);
      assert.equal(entry.weight_unit, null);
    }
    assert.equal(String(draftEntries[0]!.raw_weight_value), '300.5');
    assert.equal(String(draftEntries[1]!.raw_weight_value), '60.5');
    const detail = (await web.get(`/api/v1/catalog/candidates/${draftVersion}`).expect(200)).body.data;
    assert.equal(detail.readiness.reference.eligible, false);
    assert.equal(detail.readiness.scanReady.eligible, false);
    for (const blocker of detail.readiness.reference.blockers)
      assert.equal(blocker.code, 'CATALOG_WEIGHT_UNIT_UNKNOWN');
    assert.equal(detail.counts.totalGroups, 2);
    const groups = (await web.get(`/api/v1/catalog/candidates/${draftVersion}/groups`).expect(200)).body.data;
    const mapped = await send(`/catalog/candidates/${draftVersion}/mappings`, {
      expectedRevision: 0,
      items: groups.items.map((item: { sourceKeySha256: string; candidates: Array<{ id: string }> }) => ({
        sourceKeySha256: item.sourceKeySha256,
        productId: item.candidates[0]!.id,
      })),
    }).expect(200);
    assert.equal(mapped.body.data.counts.mappedGroups, 2);
    // 模板生成在重量未确认草稿上仍可用（不依赖重量发布）。
    const template = await send(`/catalog/candidates/${draftVersion}/templates`, { scope: 'all', format: 'csv' }).expect(200);
    assert.equal(template.body.data.template.rowCount, 2);
    const detail2 = (await web.get(`/api/v1/catalog/candidates/${draftVersion}`).expect(200)).body.data;
    for (const publishKind of ['reference', 'scan_ready']) {
      const rejected = await send(`/catalog/versions/${draftVersion}/publish`, {
        baseRevision: detail2.headRevision,
        contentSha256: detail2.version.contentSha256,
        publishKind,
        expectedRevision: 1,
      }).expect(422);
      assert.equal(rejected.body.code, 'CATALOG_WEIGHT_UNIT_UNKNOWN');
    }
    const headBefore = (await c.db.get('SELECT active_version_id FROM catalog_owner_heads WHERE owner_code=?', [owner]))!
      .active_version_id;
    assert.notEqual(Number(headBefore), draftVersion);

    // 补单位：新建 kg 规则并确认来源键等价后激活；旧草稿不重解析。
    const kgRule = (await send('/catalog/import-rules', ruleBody('kg')).expect(200)).body.data.rule;
    await send(`/catalog/import-rules/${kgRule.ruleId}/activate`, { expectedRevision: 1, confirmEquivalent: true }).expect(200);
    // 重建候选按当前生效规则重解析原文件：重量换算成整数克、单位 kg。
    const rebuilt = await send(`/catalog/versions/${draftVersion}/rebuild`, {}).expect(200);
    const rebuiltVersion = rebuilt.body.data.version.versionId;
    assert.notEqual(rebuiltVersion, draftVersion);
    const rebuiltEntries = await c.db.all(
      'SELECT barcode,weight_grams,weight_tonnes,weight_unit,raw_weight_value FROM catalog_entries WHERE version_id=? ORDER BY barcode',
      [rebuiltVersion],
    );
    assert.equal(Number(rebuiltEntries[0]!.weight_grams), 300500);
    assert.equal(Number(rebuiltEntries[1]!.weight_grams), 60500);
    assert.equal(String(rebuiltEntries[0]!.weight_unit), 'kg');
    assert.equal(Number(rebuiltEntries[0]!.weight_tonnes), 0.3005);
    const oldDraft = await c.db.all(
      'SELECT weight_grams,weight_tonnes,weight_unit FROM catalog_entries WHERE version_id=?',
      [draftVersion],
    );
    assert.ok(oldDraft.every((entry) => entry.weight_grams === null && entry.weight_tonnes === null && entry.weight_unit === null));
    // 重建候选映射并发布扫码可用。
    const rebuiltGroups = (await web.get(`/api/v1/catalog/candidates/${rebuiltVersion}/groups`).expect(200)).body.data;
    const rebuiltMapped = await send(`/catalog/candidates/${rebuiltVersion}/mappings`, {
      expectedRevision: 0,
      items: rebuiltGroups.items.map((item: { sourceKeySha256: string; candidates: Array<{ id: string }> }) => ({
        sourceKeySha256: item.sourceKeySha256,
        productId: item.candidates[0]!.id,
      })),
    }).expect(200);
    const rebuiltDetail = (await web.get(`/api/v1/catalog/candidates/${rebuiltVersion}`).expect(200)).body.data;
    assert.equal(rebuiltDetail.readiness.scanReady.eligible, true);
    const published = await send(`/catalog/versions/${rebuiltVersion}/publish`, {
      baseRevision: rebuiltDetail.headRevision,
      contentSha256: rebuiltDetail.version.contentSha256,
      publishKind: 'scan_ready',
      expectedRevision: rebuiltMapped.body.data.candidateRevision,
    }).expect(200);
    assert.equal(published.body.data.publishKind, 'scan_ready');
    const lookup = await web
      .get('/api/v1/catalog/lookup')
      .query({ ownerCode: owner, barcode: `000${suffix}1` })
      .expect(200);
    assert.equal(lookup.body.data.entry.weightGrams, 300500);
    assert.equal(lookup.body.data.mappingStatus, 'mapped');
    console.log('P24_VERIFY_WEIGHT draft=raw_saved_separately publish_blocked=422 unit_confirm_rebuild_publish=ok');
  } finally {
    await c.dispose();
  }
});
