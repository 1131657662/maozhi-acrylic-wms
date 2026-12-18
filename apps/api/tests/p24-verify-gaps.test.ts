import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { fixture } from './fixture.ts';
import { createApp } from '../src/app.ts';
import type { Database } from '../src/db/mysql.ts';

const origin = 'http://127.0.0.1:5173';
const ownerA = 'DEMO-SUPPLIER';

async function webAgent(c: Awaited<ReturnType<typeof fixture>>) {
  // 与 catalog-p24-flow 同口径：显式开启目录发布门禁（测试进程默认 CATALOG_PUBLISH_ENABLED 未设置）。
  const web = request.agent(createApp(c.db, [origin], true));
  await web
    .post('/api/v1/auth/login')
    .send({ username: 'owner', password: 'test-only-password', channel: 'web' })
    .expect(200);
  return web;
}
async function addProduct(
  db: Database,
  input: { code: string; ownerCode: string; name: string; model: string | null; externalCode: string | null },
): Promise<string> {
  const id = randomUUID();
  await db.run(
    `INSERT INTO master_products(id,code,owner_code,name,model,external_code,active,created_at,updated_at,source_kind,source_del_flag,inventory_eligible)
     VALUES(?,?,?,?,?,?,1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),'erp-product',0,1)`,
    [id, input.code, input.ownerCode, input.name, input.model, input.externalCode],
  );
  return id;
}
async function createOwner(web: ReturnType<typeof request.agent>, name: string): Promise<string> {
  const response = await web.post('/api/v1/master/owners').set('Origin', origin).send({ name });
  assert.equal(response.status, 200, JSON.stringify(response.body));
  return String(response.body.data.code);
}
const ruleBody = (ownerCode: string, columns: Record<string, unknown>, sourceKeyFields: string[]) => ({
  ownerCode,
  format: 'csv_v1',
  fileOptions: { encoding: 'utf-8', delimiter: ',', hasHeader: true, headerRow: 1 },
  columns,
  weightUnit: 'kg',
  normalization: { descriptionWhitespace: 'preserve' },
  sourceKey: { keyVersion: 1, fields: sourceKeyFields },
  note: 'P24 验证规则',
});
const FULL_COLUMNS = {
  barcode: 3,
  weight: 4,
  description: 1,
  productName: 2,
  productCode: 5,
  model: 6,
  batch: null,
  grade: null,
  attributes: [],
};
const HEADER = '描述,品名,条码,重量,商品编码,规格';
const csv = (...rows: string[]) => `${HEADER}\n${rows.join('\n')}\n`;
async function activeRule(
  web: ReturnType<typeof request.agent>,
  ownerCode: string,
  columns: Record<string, unknown> = FULL_COLUMNS,
  fields = ['productCode'],
) {
  const created = await web
    .post('/api/v1/catalog/import-rules')
    .set('Origin', origin)
    .set('Idempotency-Key', randomUUID())
    .send(ruleBody(ownerCode, columns, fields));
  assert.equal(created.status, 200, JSON.stringify(created.body));
  const rule = created.body.data.rule;
  await web
    .post(`/api/v1/catalog/import-rules/${rule.ruleId}/activate`)
    .set('Origin', origin)
    .set('Idempotency-Key', randomUUID())
    .send({ expectedRevision: created.body.data.headRevision })
    .expect(200);
  return rule;
}
async function upload(
  web: ReturnType<typeof request.agent>,
  ownerCode: string,
  ruleId: string,
  scope: 'full' | 'incremental',
  body: string,
  fileName = 'p24-verify.csv',
) {
  const response = await web
    .post(
      `/api/v1/catalog/uploads?ownerCode=${encodeURIComponent(ownerCode)}&fileName=${fileName}&ruleId=${ruleId}&importScope=${scope}`,
    )
    .set('Origin', origin)
    .set('Idempotency-Key', randomUUID())
    .set('Content-Type', 'application/octet-stream')
    .send(Buffer.from(body));
  assert.equal(response.status, 200, JSON.stringify(response.body));
  return response.body.data;
}
async function listGroups(web: ReturnType<typeof request.agent>, versionId: number, q = '') {
  const response = await web
    .get(`/api/v1/catalog/candidates/${versionId}/groups`)
    .query({ status: 'all', q, page: 1, pageSize: 100 })
    .expect(200);
  return response.body.data as {
    total: number;
    totalBarcodes: number;
    items: Array<{
      sourceKeySha256: string;
      status: string;
      sourceFields: Array<{ fieldKey: string; value: string | null }>;
      candidates: Array<{ id: string; name: string; externalCode: string | null }>;
      product: { id: string; name: string } | null;
      barcodeCount: number;
    }>;
  };
}
function groupByCode(groups: Awaited<ReturnType<typeof listGroups>>, productCode: string) {
  const found = groups.items.find((item) =>
    item.sourceFields.some((field) => field.fieldKey === 'productCode' && field.value === productCode),
  );
  assert.ok(found, `找不到来源组 productCode=${productCode}`);
  return found!;
}
async function mapGroups(
  web: ReturnType<typeof request.agent>,
  versionId: number,
  expectedRevision: number,
  items: Array<{ sourceKeySha256: string; productId: string }>,
) {
  const response = await web
    .post(`/api/v1/catalog/candidates/${versionId}/mappings`)
    .set('Origin', origin)
    .set('Idempotency-Key', randomUUID())
    .send({ expectedRevision, items });
  assert.equal(response.status, 200, JSON.stringify(response.body));
  return response.body.data;
}
async function candidateDetail(web: ReturnType<typeof request.agent>, versionId: number) {
  const response = await web.get(`/api/v1/catalog/candidates/${versionId}`).expect(200);
  return response.body.data;
}
async function publish(
  web: ReturnType<typeof request.agent>,
  versionId: number,
  kind: 'reference' | 'scan_ready',
) {
  const detail = await candidateDetail(web, versionId);
  const response = await web
    .post(`/api/v1/catalog/versions/${versionId}/publish`)
    .set('Origin', origin)
    .set('Idempotency-Key', randomUUID())
    .send({
      baseRevision: detail.headRevision,
      contentSha256: detail.version.contentSha256,
      publishKind: kind,
      expectedRevision: detail.candidateRevision,
    });
  assert.equal(response.status, 200, JSON.stringify(response.body));
  return response.body.data;
}
async function stockFingerprint(db: Database) {
  return {
    stock: await db.all(
      'SELECT warehouse_code,owner_code,product_code,packages,weight_tonnes FROM stock_aggregate ORDER BY warehouse_code,owner_code,product_code',
    ),
    journal: await db.get(
      'SELECT COUNT(*) AS rows_,COALESCE(SUM(packages_delta),0) AS packages,COALESCE(SUM(tonnes_delta),0) AS tonnes FROM stock_journal',
    ),
    facts: await db.get('SELECT COUNT(*) AS rows_ FROM scan_facts'),
  };
}

test('P24 A04/A05/A07/A15/A18/A21/A30：跨货主同码独立、随机稳定码、唯一候选批量确认、全量删除、商品关系入摘要/差异、纠错、库存零变化', async () => {
  const c = await fixture();
  try {
    const web = await webAgent(c);
    const suffix = randomUUID().slice(0, 6);
    const ownerB = await createOwner(web, `P24验证货主B-${suffix}`);
    const extA1 = `EXT-A1-${suffix}`;
    const extB1 = `EXT-B1-${suffix}`;
    const extRandom = `rnd-${randomUUID()}`;
    const prodA1 = await addProduct(c.db, {
      code: `P24A1-${suffix}`,
      ownerCode: ownerA,
      name: `腈纶A1 ${suffix}`,
      model: '1.5D',
      externalCode: extA1,
    });
    const prodA2 = await addProduct(c.db, {
      code: `P24A2-${suffix}`,
      ownerCode: ownerA,
      name: `腈纶A2 ${suffix}`,
      model: '2.2D',
      externalCode: extRandom,
    });
    const prodB1 = await addProduct(c.db, {
      code: `P24B1-${suffix}`,
      ownerCode: ownerB,
      name: `腈纶B1 ${suffix}`,
      model: '3.3D',
      externalCode: extB1,
    });
    const ruleA = await activeRule(web, ownerA);
    const ruleB = await activeRule(web, ownerB);
    const stockBefore = await stockFingerprint(c.db);
    const barcode = `P24-SAME-${suffix}`;
    const barcodeR = `P24-RND-${suffix}`;
    const barcodeP = `P24-PRE-${suffix}`;

    // 首次上传：随机稳定编码唯一候选（A05，不解析编码含义）；前缀不匹配不推断（无候选）。
    const first = await upload(
      web,
      ownerA,
      ruleA.ruleId,
      'full',
      csv(
        `描述A1,品名A1,${barcode},300.5,${extA1},1.5D`,
        `描述R,品名R,${barcodeR},60.5,${extRandom},`,
        `描述P,品名P,${barcodeP},95,${extRandom.slice(0, 6)},`,
      ),
    );
    const versionId = first.version.versionId;
    const groups0 = await listGroups(web, versionId);
    assert.equal(groups0.total, 3);
    const groupR = groupByCode(groups0, extRandom);
    assert.equal(groupR.status, 'unique_candidate');
    assert.equal(groupR.candidates[0]!.id, prodA2);
    assert.equal(groupR.barcodeCount, 1);
    assert.equal(groupR.candidates[0]!.externalCode, extRandom);
    const groupPrefix = groupByCode(groups0, extRandom.slice(0, 6));
    assert.notEqual(groupPrefix.status, 'unique_candidate');
    assert.equal(groupPrefix.product, null);
    assert.equal(groupPrefix.candidates.some((candidate) => candidate.id === prodA2), false);
    const groupA1 = groupByCode(groups0, extA1);
    assert.equal(groupA1.status, 'unique_candidate');
    assert.equal(groupA1.candidates[0]!.id, prodA1);

    // 首次唯一候选批量确认：只写候选草稿，不写全局映射记忆，当前目录/库存不变（A07/A30）。
    const headBefore = await c.db.get('SELECT active_version_id FROM catalog_owner_heads WHERE owner_code=?', [ownerA]);
    const confirmed = await mapGroups(web, versionId, 0, [
      { sourceKeySha256: groupA1.sourceKeySha256, productId: prodA1 },
      { sourceKeySha256: groupR.sourceKeySha256, productId: prodA2 },
      { sourceKeySha256: groupPrefix.sourceKeySha256, productId: prodA1 },
    ]);
    assert.equal(confirmed.candidateRevision, 1);
    assert.equal(confirmed.counts.mappedGroups, 3);
    assert.equal(confirmed.counts.unmappedBarcodes, 0);
    assert.deepEqual(
      await c.db.get('SELECT active_version_id FROM catalog_owner_heads WHERE owner_code=?', [ownerA]),
      headBefore,
    );
    assert.equal(
      Number((await c.db.get('SELECT COUNT(*) AS n FROM catalog_group_mappings WHERE owner_code=?', [ownerA]))?.n),
      0,
    );
    assert.deepEqual(await stockFingerprint(c.db), stockBefore);

    // 发布扫码可用：写全局映射记忆与当前目录；同内容但商品关系不同进入摘要/差异（A18）。
    const publishedA = await publish(web, versionId, 'scan_ready');
    assert.equal(publishedA.activeVersion, versionId);
    assert.equal(publishedA.publishKind, 'scan_ready');
    assert.equal(
      Number((await c.db.get('SELECT COUNT(*) AS n FROM catalog_group_mappings WHERE owner_code=?', [ownerA]))?.n),
      3,
    );
    const version1 = await c.db.get('SELECT version_id,content_sha256 FROM catalog_versions WHERE version_id=?', [versionId]);
    const content1 = String(version1!.content_sha256);
    const lookA1 = await web.get('/api/v1/catalog/lookup').query({ ownerCode: ownerA, barcode }).expect(200);
    assert.equal(lookA1.body.data.found, true);
    assert.equal(lookA1.body.data.product?.name, `腈纶A1 ${suffix}`);
    assert.equal(lookA1.body.data.entry.weightGrams, 300500);
    assert.equal(lookA1.body.data.mappingStatus, 'mapped');
    assert.equal(lookA1.body.data.version.publishKind, 'scan_ready');
    const lookR = await web.get('/api/v1/catalog/lookup').query({ ownerCode: ownerA, barcode: barcodeR }).expect(200);
    assert.equal(lookR.body.data.found, true);
    assert.equal(lookR.body.data.product?.name, `腈纶A2 ${suffix}`);
    assert.equal(lookR.body.data.entry.weightGrams, 60500);

    // 全量遗漏旧码：显示删除数/样例，不改库存；不生成无变化版本。
    const second = await upload(web, ownerA, ruleA.ruleId, 'full', csv(`描述A1,品名A1,${barcode},300.5,${extA1},1.5D`));
    const version2 = second.version.versionId;
    const detail2 = await candidateDetail(web, version2);
    assert.equal(detail2.counts.mappedBarcodes, 1);
    assert.equal(detail2.counts.unmappedBarcodes, 0);
    assert.equal(detail2.version.diffCounts.removed, 2);
    assert.equal(detail2.removedBarcodeSamples.includes(barcodeR), true);
    assert.equal(detail2.removedBarcodeSamples.includes(barcodeP), true);
    assert.notEqual(detail2.version.contentSha256, content1);
    assert.equal(detail2.readiness.scanReady.eligible, true);
    const diff2 = await web
      .get(`/api/v1/catalog/versions/${version2}/diff`)
      .query({ against: versionId, kind: 'removed', afterBarcode: '', limit: 50 })
      .expect(200);
    assert.equal(diff2.body.data.total, 2);
    assert.ok(diff2.body.data.groupCounts);
    assert.equal(
      (await web.get('/api/v1/catalog/versions/' + version2 + '/diff').query({ against: versionId, kind: 'all', afterBarcode: '', limit: 50 })).body
        .data.items.some((item: { barcode: string; productChanged?: boolean }) => item.barcode === barcode && item.productChanged === true),
      false,
    );
    assert.deepEqual(await stockFingerprint(c.db), stockBefore);

    // 纠错：同文字/同重量但商品归属不同 → 新候选摘要不同，差异标出归属变化；旧版/旧事实不变（A18/A21）。
    const correctionCreate = await web
      .post(`/api/v1/catalog/versions/${versionId}/corrections`)
      .set('Origin', origin)
      .set('Idempotency-Key', randomUUID())
      .send({ reason: '验证纠错：同源内容改目标商品', scope: 'source_group', sourceKeySha256: groupA1.sourceKeySha256, newProductId: prodA2 });
    assert.equal(correctionCreate.status, 200, JSON.stringify(correctionCreate.body));
    const correction = correctionCreate.body.data;
    assert.equal(correction.impact.affectedGroups, 1);
    assert.equal(correction.impact.affectedBarcodes, 1);
    assert.equal(correction.impact.oldVersionUsageKnown, false);
    const correctionDetail = (await web.get(`/api/v1/catalog/corrections/${correction.correctionId}`).expect(200)).body.data;
    const correctionVersionId = Number(correctionDetail.version.versionId);
    const correctionCandidate = await candidateDetail(web, correctionVersionId);
    assert.notEqual(correctionCandidate.version.contentSha256, content1);
    const diffCorrection = await web
      .get(`/api/v1/catalog/versions/${correctionVersionId}/diff`)
      .query({ against: versionId, kind: 'changed', afterBarcode: '', limit: 50 })
      .expect(200);
    const changedRow = diffCorrection.body.data.items.find((item: { barcode: string }) => item.barcode === barcode);
    assert.ok(changedRow, '纠错差异必须列出受影响条码');
    assert.equal(changedRow.productChanged, true);
    assert.equal(changedRow.kind, 'changed');
    const oldV1 = await c.db.get('SELECT product_id FROM catalog_entries WHERE version_id=? AND barcode=?', [versionId, barcode]);
    assert.equal(String(oldV1?.product_id), prodA1);
    const newC = await c.db.get('SELECT product_id FROM catalog_entries WHERE version_id=? AND barcode=?', [correctionVersionId, barcode]);
    assert.equal(String(newC?.product_id), prodA2);
    await publish(web, correctionVersionId, 'scan_ready');
    const oldAfter = await c.db.get('SELECT product_id FROM catalog_entries WHERE version_id=? AND barcode=?', [versionId, barcode]);
    assert.equal(String(oldAfter?.product_id), prodA1);
    const lookAfterCorrection = await web.get('/api/v1/catalog/lookup').query({ ownerCode: ownerA, barcode }).expect(200);
    assert.equal(lookAfterCorrection.body.data.product?.name, `腈纶A2 ${suffix}`);
    assert.deepEqual(await stockFingerprint(c.db), stockBefore);

    // 跨货主同码：B 独立映射/发布，互不影响（A04）。
    const barcodeOnlyB = `P24-ONLY-B-${suffix}`;
    const uploadedB = await upload(
      web,
      ownerB,
      ruleB.ruleId,
      'full',
      csv(`描述B1,品名B1,${barcode},400.0,${extB1},3.3D`, `描述B2,品名B2,${barcodeOnlyB},410.0,${extB1},3.3D`),
    );
    const versionB = uploadedB.version.versionId;
    const groupsB = await listGroups(web, versionB);
    const groupB = groupByCode(groupsB, extB1);
    assert.equal(groupB.status, 'unique_candidate');
    assert.equal(groupB.candidates[0]!.id, prodB1);
    await mapGroups(web, versionB, 0, [{ sourceKeySha256: groupB.sourceKeySha256, productId: prodB1 }]);
    await publish(web, versionB, 'scan_ready');
    const lookB = await web.get('/api/v1/catalog/lookup').query({ ownerCode: ownerB, barcode }).expect(200);
    assert.equal(lookB.body.data.found, true);
    assert.equal(lookB.body.data.product?.id, prodB1);
    assert.equal(lookB.body.data.entry.weightGrams, 400000);
    const lookAStill = await web.get('/api/v1/catalog/lookup').query({ ownerCode: ownerA, barcode }).expect(200);
    assert.equal(lookAStill.body.data.product?.name, `腈纶A2 ${suffix}`);
    assert.equal(lookAStill.body.data.entry.weightGrams, 300500);
    // 其他货主同码查询：返回 BARCODE_OTHER_OWNER，不泄露他货主商品详情。
    const cross = await web.get('/api/v1/catalog/lookup').query({ ownerCode: ownerA, barcode: barcodeOnlyB });
    assert.equal(cross.status, 422);
    assert.equal(cross.body.code, 'BARCODE_OTHER_OWNER');
    assert.equal(JSON.stringify(cross.body).includes('腈纶B1'), false);
    assert.deepEqual(await stockFingerprint(c.db), stockBefore);
    console.log(
      `P24_VERIFY_GAPS same_code_owner=ok random_code=ok unique_batch=ok full_removed=2 product_hash_diff=ok correction=ok stock_unchanged=ok`,
    );
  } finally {
    await c.dispose();
  }
});

test('P24 A32/G-19：30,000 行大文件服务端解析/聚合/分页与资源耗时记录（库存零变化）', async () => {
  const c = await fixture();
  try {
    const web = await webAgent(c);
    const suffix = randomUUID().slice(0, 6);
    const rule = await activeRule(
      web,
      ownerA,
      {
        barcode: 2,
        weight: 3,
        description: 1,
        productName: null,
        productCode: null,
        model: null,
        batch: null,
        grade: null,
        attributes: [],
      },
      ['description'],
    );
    const rows: string[] = [];
    for (let group = 0; group < 1000; group += 1) {
      const description = `P24大文件描述-${String(group).padStart(4, '0')}`;
      for (let index = 0; index < 30; index += 1) {
        const barcode = `BIG-${String(group).padStart(4, '0')}-${String(index).padStart(2, '0')}`;
        rows.push(`${description},${barcode},300.5`);
      }
    }
    const body = `描述,条码,重量\n${rows.join('\n')}\n`;
    assert.equal(rows.length, 30000);
    const stockBefore = await stockFingerprint(c.db);
    const started = Date.now();
    const uploaded = await upload(web, ownerA, rule.ruleId, 'full', body, `big-${suffix}.csv`);
    const uploadMs = Date.now() - started;
    const versionId = uploaded.version.versionId;
    assert.equal(uploaded.version.entryCount, 30000);
    const entries = Number(
      (await c.db.get('SELECT COUNT(*) AS n FROM catalog_entries WHERE version_id=?', [versionId]))?.n,
    );
    assert.equal(entries, 30000);
    const pageStarted = Date.now();
    const page1 = await web
      .get(`/api/v1/catalog/candidates/${versionId}/groups`)
      .query({ status: 'all', q: '', page: 1, pageSize: 50 })
      .expect(200);
    assert.equal(page1.body.data.total, 1000);
    assert.equal(page1.body.data.totalBarcodes, 30000);
    assert.equal(page1.body.data.items.length, 50);
    const page2 = await web
      .get(`/api/v1/catalog/candidates/${versionId}/groups`)
      .query({ status: 'all', q: '', page: 2, pageSize: 50 })
      .expect(200);
    assert.equal(page2.body.data.items.length, 50);
    assert.notEqual(page2.body.data.items[0].sourceKeySha256, page1.body.data.items[0].sourceKeySha256);
    const search = await web
      .get(`/api/v1/catalog/candidates/${versionId}/groups`)
      .query({ status: 'all', q: '描述-0999', page: 1, pageSize: 50 })
      .expect(200);
    assert.equal(search.body.data.total, 1);
    assert.equal(search.body.data.items[0].barcodeCount, 30);
    const pageMs = Date.now() - pageStarted;
    assert.deepEqual(await stockFingerprint(c.db), stockBefore);
    const detail = await candidateDetail(web, versionId);
    assert.equal(detail.counts.totalGroups, 1000);
    assert.equal(detail.counts.totalBarcodes, 30000);
    console.log(
      `P24_BIG_FILE rows=30000 groups=1000 uploadMs=${uploadMs} pagesSearchMs=${pageMs} serverPaged=50/50 searchHit=1 stock_unchanged=true`,
    );
  } finally {
    await c.dispose();
  }
});
