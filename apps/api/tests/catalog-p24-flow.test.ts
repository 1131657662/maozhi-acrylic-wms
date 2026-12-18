import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { fixture } from './fixture.ts';
import { createApp } from '../src/app.ts';

const origin = 'http://127.0.0.1:5173';
const owner = 'DEMO-SUPPLIER';

async function setup() {
  const c = await fixture();
  const products = [
    { id: randomUUID(), code: 'P24-A', name: '腈纶纤维A', model: '1.5D', external: 'EXT-A' },
    { id: randomUUID(), code: 'P24-B', name: '腈纶纤维B', model: null as string | null, external: 'EXT-B' },
  ];
  for (const product of products)
    await c.db.run(
      `INSERT INTO master_products(code,id,owner_code,name,model,external_code,active,created_at,updated_at,source_kind,source_del_flag,inventory_eligible)
       VALUES(?,?,?,?,?,?,1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),'erp-product',0,1)`,
      [product.code, product.id, owner, product.name, product.model, product.external],
    );
  const web = request.agent(createApp(c.db, [origin], true));
  await web
    .post('/api/v1/auth/login')
    .send({ username: 'owner', password: 'test-only-password', channel: 'web' })
    .expect(200);
  const send = (path: string, body: object, key = randomUUID(), method: 'post' | 'get' = 'post') =>
    web[method](`/api/v1${path}`).set('Origin', origin).set('Idempotency-Key', key).send(body);
  const upload = (query: string, bytes: Buffer | string, key = randomUUID()) =>
    web
      .post(`/api/v1/catalog/uploads?${query}`)
      .set('Origin', origin)
      .set('Idempotency-Key', key)
      .set('Content-Type', 'application/octet-stream')
      .send(typeof bytes === 'string' ? Buffer.from(bytes) : bytes);
  return { ...c, web, send, upload, products };
}

const csvRule = (sourceKeyFields: string[] = ['productCode']) => ({
  ownerCode: owner,
  format: 'csv_v1',
  fileOptions: { encoding: 'utf-8', delimiter: ',', hasHeader: true, headerRow: 1 },
  columns: { barcode: 3, weight: 4, description: 1, productName: 2, productCode: 5, model: 6 },
  weightUnit: 'kg',
  normalization: { descriptionWhitespace: 'preserve' },
  sourceKey: { keyVersion: 1, fields: sourceKeyFields },
  note: 'P24 测试规则',
});

const CSV_HEADER = '描述,品名,条码,重量,商品编码,规格';
const csv = (...rows: string[]) => `${CSV_HEADER}\n${rows.join('\n')}\n`;

test('P24 后端：规则/上传/来源组/模板校验应用/发布/记忆复用/增量/纠错/设备清单闭环', async () => {
  const c = await setup();
  try {
    // 1) 创建规则（admin）→ 草稿；启用后生效
    const created = await c.send('/catalog/import-rules', csvRule());
    if (created.status !== 200) console.log('RULE_ERR', created.status, JSON.stringify(created.body));
    assert.equal(created.status, 200);
    const rule = created.body.data.rule;
    assert.equal(rule.status, 'draft');
    assert.equal(rule.ruleVersion, 1);
    assert.equal(created.body.data.headRevision, 0);
    assert.equal(rule.sourceKeyDefSha256.length, 64);
    await c.send(`/catalog/import-rules/${rule.ruleId}/activate`, { expectedRevision: 0 }).expect(200);
    const rules = await c.web.get('/api/v1/catalog/import-rules').query({ ownerCode: owner }).expect(200);
    assert.equal(rules.body.data.activeRuleId, rule.ruleId);
    assert.equal(rules.body.data.items[0].status, 'active');

    // 2) 首次上传（CSV、XLSX/CSV 兼容、前导零保留、100g 重量、任务持久化、来源组）
    const firstKey = randomUUID();
    const firstCsv = csv('描述A,品名A,000123,300.5,EXT-A,1.5D', '描述A,品名A,000124,301,EXT-A,1.5D', '描述B,品名B,000125,60.5,EXT-B,');
    const uploaded = await c
      .upload(`ownerCode=${owner}&fileName=first.csv&ruleId=${rule.ruleId}&importScope=full`, firstCsv, firstKey)
      .expect(200);
    const uploadData = uploaded.body.data;
    assert.equal(uploadData.duplicate, false);
    assert.equal(uploadData.task.status, 'candidate_created');
    const versionId = uploadData.version.versionId;
    assert.equal(uploadData.version.entryCount, 3);
    assert.equal(uploadData.version.importScope, 'full');
    assert.equal(uploadData.version.ruleId, rule.ruleId);
    assert.equal(uploadData.version.workflowStage, 'awaiting_mapping');
    assert.equal(uploadData.version.sourceSnapshotSha256.length, 64);
    assert.equal(uploadData.mappedCount, 0);
    const taskBack = await c.web.get(`/api/v1/catalog/uploads/${firstKey}`).expect(200);
    assert.equal(taskBack.body.data.task.status, 'candidate_created');
    const tasks = await c.web.get('/api/v1/catalog/uploads').query({ ownerCode: owner }).expect(200);
    assert.equal(tasks.body.data.items.length, 1);
    const entries = await c.db.all(
      "SELECT barcode,weight_grams,weight_unit,product_external_code_snapshot FROM catalog_entries WHERE version_id=? ORDER BY barcode",
      [versionId],
    );
    assert.deepEqual(entries.map((row) => String(row.barcode)), ['000123', '000124', '000125']);
    assert.equal(Number(entries[0]!.weight_grams), 300500);
    assert.equal(Number(entries[2]!.weight_grams), 60500);

    // 3) 重复同文件上传 → 不生成新版本
    const dup = await c
      .upload(`ownerCode=${owner}&fileName=first.csv&ruleId=${rule.ruleId}&importScope=full`, firstCsv, randomUUID())
      .expect(200);
    assert.equal(dup.body.data.duplicate, true);
    assert.equal(dup.body.data.matchedVersionId, versionId);
    assert.equal(Number((await c.db.get('SELECT COUNT(*) AS n FROM catalog_versions'))?.n), 3); // legacy + seed owner + 本次

    // 4) 候选详情与来源组：首次唯一候选（稳定编码精确命中）
    const detail0 = await c.web.get(`/api/v1/catalog/candidates/${versionId}`).expect(200);
    assert.equal(detail0.body.data.counts.totalGroups, 2);
    assert.equal(detail0.body.data.counts.totalBarcodes, 3);
    assert.equal(detail0.body.data.counts.uniqueCandidateGroups, 2);
    assert.equal(detail0.body.data.readiness.reference.eligible, true);
    assert.equal(detail0.body.data.readiness.scanReady.eligible, false);
    const groups0 = await c.web.get(`/api/v1/catalog/candidates/${versionId}/groups`).expect(200);
    assert.equal(groups0.body.data.total, 2);
    const groupA = groups0.body.data.items.find((item: { sourceFields: Array<{ fieldKey: string; value: string }> }) =>
      item.sourceFields.some((field) => field.fieldKey === 'productCode' && field.value === 'EXT-A'),
    );
    const groupB = groups0.body.data.items.find((item: { sourceFields: Array<{ fieldKey: string; value: string }> }) =>
      item.sourceFields.some((field) => field.fieldKey === 'productCode' && field.value === 'EXT-B'),
    );
    assert.equal(groupA.status, 'unique_candidate');
    assert.equal(groupA.barcodeCount, 2);
    assert.equal(groupA.candidates[0].externalCode, 'EXT-A');
    assert.equal(groupB.status, 'unique_candidate');

    // 5) 模板：生成（硬上下文）→ 填目标 → 校验预览（不写候选）→ 应用通过项
    const templateCreated = await c
      .send(`/catalog/candidates/${versionId}/templates`, { scope: 'pending', format: 'csv' })
      .expect(200);
    const template = templateCreated.body.data.template;
    assert.equal(template.rowCount, 2);
    assert.equal(template.candidateRevision, 0);
    const templateCsv = await c.web
      .get(templateCreated.body.data.downloadPath)
      .buffer(true)
      .parse((res, cb) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('end', () => cb(null, Buffer.concat(chunks)));
      })
      .expect(200);
    const lines = String(templateCsv.body).replace(/^\uFEFF/, '').trim().split(/\r?\n/);
    assert.equal(lines.length, 3);
    const header = lines[0]!.split(',');
    const targetCol = header.indexOf('商品外部编码');
    const filled = [
      header.join(','),
      ...lines.slice(1).map((line) => {
        const cells = line.split(',');
        const key = cells[header.indexOf('_p24_key')];
        cells[targetCol] = key === groupA.sourceKeySha256 ? 'EXT-A' : 'EXT-B';
        return cells.join(',');
      }),
    ].join('\n');
    const validation = await c
      .web.post(`/api/v1/catalog/candidates/${versionId}/templates/${template.templateId}/validate`)
      .query({ fileName: 'filled.csv' })
      .set('Origin', origin)
      .set('Idempotency-Key', randomUUID())
      .set('Content-Type', 'application/octet-stream')
      .send(Buffer.from(filled))
      .expect(200);
    const run = validation.body.data;
    assert.equal(run.baseRevision, 0);
    assert.equal(run.summary.passedGroups, 2);
    assert.equal(run.summary.passedBarcodes, 3);
    assert.equal(run.canApply, true);
    // 校验预览不写候选
    assert.equal(Number((await c.db.get('SELECT candidate_revision FROM catalog_versions WHERE version_id=?', [versionId]))?.candidate_revision), 0);
    const applied = await c
      .send(`/catalog/candidates/${versionId}/templates/${template.templateId}/apply`, {
        runId: run.runId,
        expectedBaseRevision: 0,
      })
      .expect(200);
    assert.equal(applied.body.data.appliedGroups, 2);
    assert.equal(applied.body.data.appliedBarcodes, 3);
    assert.equal(applied.body.data.candidateRevision, 1);
    assert.equal(applied.body.data.counts.mappedGroups, 2);
    // 同 runId 再次应用 → 修订冲突 409
    const conflict = await c
      .send(`/catalog/candidates/${versionId}/templates/${template.templateId}/apply`, {
        runId: run.runId,
        expectedBaseRevision: 0,
      })
      .expect(409);
    assert.equal(conflict.body.code, 'CATALOG_CANDIDATE_REVISION_CONFLICT');
    const detail1 = await c.web.get(`/api/v1/catalog/candidates/${versionId}`).expect(200);
    assert.equal(detail1.body.data.candidateRevision, 1);
    assert.equal(detail1.body.data.readiness.scanReady.eligible, true);
    assert.equal(detail1.body.data.workflowStage, 'awaiting_review');
    assert.equal(detail1.body.data.headRevision, 1);

    // 6) 发布（商品扫码可用）：写全局映射记忆、切换 head、审计
    const publish = await c
      .send(`/catalog/versions/${versionId}/publish`, {
        baseRevision: detail1.body.data.headRevision,
        contentSha256: detail1.body.data.version.contentSha256,
        publishKind: 'scan_ready',
        expectedRevision: 1,
      })
      .expect(200);
    assert.equal(publish.body.data.activeVersion, versionId);
    assert.equal(publish.body.data.publishKind, 'scan_ready');
    assert.equal(publish.body.data.mappedCount, 3);
    assert.equal(publish.body.data.unmappedCount, 0);
    const memory = await c.db.all('SELECT source_key_sha256,product_id,mapping_source FROM catalog_group_mappings WHERE owner_code=?', [owner]);
    assert.equal(memory.length, 2);
    assert.ok(memory.every((row) => String(row.mapping_source) === 'publish'));

    // 7) 设备 manifest / entries / 查码
    const manifest = await c.web.get('/api/v1/scan/catalog/manifest').query({ ownerCode: owner }).expect(200);
    assert.equal(manifest.body.data.versionId, versionId);
    assert.equal(manifest.body.data.publishKind, 'scan_ready');
    assert.equal(manifest.body.data.entriesSha256.length, 64);
    assert.equal(manifest.body.data.mappedCount, 3);
    assert.equal(manifest.body.data.unmappedCount, 0);
    const ownerEntries = await c.web.get(`/api/v1/scan/catalog/versions/${versionId}/entries`).expect(200);
    const item = ownerEntries.body.data.items.find((entry: { barcode: string }) => entry.barcode === '000123');
    assert.equal(item.mappingStatus, 'mapped');
    assert.equal(item.productCode, 'P24-A');
    assert.equal(item.productName, '腈纶纤维A');
    assert.equal(item.productExternalCode, 'EXT-A');
    assert.equal(item.weightGrams, 300500);
    const lookup = await c.web.get('/api/v1/catalog/lookup').query({ ownerCode: owner, barcode: '000123' }).expect(200);
    assert.equal(lookup.body.data.found, true);
    assert.equal(lookup.body.data.version.publishKind, 'scan_ready');
    assert.equal(lookup.body.data.mappingStatus, 'mapped');
    assert.equal(lookup.body.data.product.name, '腈纶纤维A');
    assert.equal(lookup.body.data.entry.weightGrams, 300500);
    const legacyManifest = await c.web.get('/api/v1/scan/catalog/legacy/manifest').expect(200);
    assert.equal(legacyManifest.body.data.ownerCode, null);

    // 8) 映射记忆复用：新上传同来源组新条码直接复用已确认映射
    const second = await c
      .upload(
        `ownerCode=${owner}&fileName=second.csv&ruleId=${rule.ruleId}&importScope=full`,
        csv('描述A,品名A,000126,300.5,EXT-A,1.5D'),
      )
      .expect(200);
    const secondVersion = second.body.data.version.versionId;
    assert.equal(second.body.data.version.workflowStage, 'awaiting_review');
    assert.equal(second.body.data.mappedCount, 1);
    const secondDetail = await c.web.get(`/api/v1/catalog/candidates/${secondVersion}`).expect(200);
    assert.equal(secondDetail.body.data.counts.mappedGroups, 1);
    assert.equal(secondDetail.body.data.counts.unmappedBarcodes, 0);
    // 尚未发布，当前 head 仍是上一版
    assert.equal((await c.db.get('SELECT active_version_id FROM catalog_owner_heads WHERE owner_code=?', [owner]))?.active_version_id, versionId);

    // 9) 增量：只传新增条码，旧码保留，完整快照=合并后 4 条
    const incremental = await c
      .upload(
        `ownerCode=${owner}&fileName=inc.csv&ruleId=${rule.ruleId}&importScope=incremental`,
        csv('描述B,品名B,000127,61,EXT-B,'),
      )
      .expect(200);
    const incVersion = incremental.body.data.version.versionId;
    assert.equal(incremental.body.data.version.importScope, 'incremental');
    assert.equal(incremental.body.data.version.entryCount, 4);
    assert.equal(incremental.body.data.version.mergedBaseVersionId, versionId);
    const incEntries = await c.db.all('SELECT barcode,product_id FROM catalog_entries WHERE version_id=? ORDER BY barcode', [incVersion]);
    assert.deepEqual(incEntries.map((row) => String(row.barcode)), ['000123', '000124', '000125', '000127']);
    assert.ok(incEntries.every((row) => row.product_id !== null));
    const incDetail = await c.web.get(`/api/v1/catalog/candidates/${incVersion}`).expect(200);
    assert.equal(incDetail.body.data.readiness.scanReady.eligible, true);

    // 10) 纠错：整组来源组改绑新目标 → 新候选/旧版不变/正常门禁发布
    const correction = await c
      .send(`/catalog/versions/${versionId}/corrections`, {
        reason: '来源编码对应错误，整组纠正到商品A',
        scope: 'source_group',
        sourceKeySha256: groupB.sourceKeySha256,
        newProductId: c.products[0]!.id,
      })
      .expect(200);
    const correctionData = correction.body.data;
    assert.equal(correctionData.baseVersionId, versionId);
    assert.equal(correctionData.impact.affectedGroups, 1);
    assert.equal(correctionData.impact.affectedBarcodes, 1);
    assert.equal(correctionData.impact.oldVersionUsageKnown, false);
    const correctionVersionId = correctionData.correctionVersionId;
    const correctionDetail = await c.web.get(`/api/v1/catalog/corrections/${correctionData.correctionId}`).expect(200);
    assert.equal(correctionDetail.body.data.version.correctionOfVersionId, versionId);
    assert.equal(correctionDetail.body.data.version.correctionReason, '来源编码对应错误，整组纠正到商品A');
    // 旧发布版条目不变
    const oldEntry = await c.db.get("SELECT product_id FROM catalog_entries WHERE version_id=? AND barcode='000125'", [versionId]);
    assert.equal(String(oldEntry?.product_id), c.products[1]!.id);
    const newEntry = await c.db.get("SELECT product_id FROM catalog_entries WHERE version_id=? AND barcode='000125'", [correctionVersionId]);
    assert.equal(String(newEntry?.product_id), c.products[0]!.id);
    const correctionPublish = await c
      .send(`/catalog/versions/${correctionVersionId}/publish`, {
        baseRevision: 2,
        contentSha256: correctionDetail.body.data.version.contentSha256,
        publishKind: 'reference',
        expectedRevision: 0,
      })
      .expect(200);
    assert.equal(correctionPublish.body.data.publishKind, 'reference');
    assert.equal(correctionPublish.body.data.activeVersion, correctionVersionId);
    // 旧版条目仍保持旧商品归属
    const oldEntryAfter = await c.db.get("SELECT product_id FROM catalog_entries WHERE version_id=? AND barcode='000125'", [versionId]);
    assert.equal(String(oldEntryAfter?.product_id), c.products[1]!.id);
    const corrections = await c.web.get(`/api/v1/catalog/versions/${versionId}/corrections`).expect(200);
    assert.equal(corrections.body.data.total, 1);
    console.log('P24_FLOW rule=ok upload=ok groups=ok template=ok publish=ok manifest=ok memory=ok incremental=ok correction=ok');
  } finally {
    await c.dispose();
  }
});
