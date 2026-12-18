import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { fixture } from './fixture.ts';
import { createApp } from '../src/app.ts';
import {
  matchCandidateProducts,
  resolveTemplateTarget,
  type ProductRecord,
} from '../src/features/catalog/p24/products.ts';

const origin = 'http://127.0.0.1:5173';
const owner = 'DEMO-SUPPLIER';

function ruleInput() {
  return {
    ownerCode: owner,
    format: 'csv_v1',
    fileOptions: { sheetName: null, hasHeader: true, headerRow: 1, encoding: 'utf-8', delimiter: ',' },
    columns: {
      barcode: 3,
      weight: 4,
      description: 1,
      productName: 2,
      productCode: 5,
      model: null,
      batch: null,
      grade: null,
      attributes: [],
    },
    weightUnit: 'kg',
    normalization: { descriptionWhitespace: 'preserve' },
    sourceKey: { keyVersion: 1, fields: ['productCode'] },
    note: '商品编码映射规则',
  };
}

const HEADER = '描述,品名,条码,重量,商品编码,规格';
const csv = (...rows: string[]) => `${HEADER}\n${rows.join('\n')}\n`;

async function setup() {
  const c = await fixture();
  const internalId = randomUUID();
  const products = [
    { id: randomUUID(), code: '003', name: '中新三号', model: null as string | null, external: null as string | null },
    { id: randomUUID(), code: '004', name: '中新四号', model: '1.5D' as string | null, external: 'EXT-4' as string | null },
    { id: internalId, code: internalId, name: '内部码商品', model: null as string | null, external: null as string | null },
  ];
  for (const product of products)
    await c.db.run(
      `INSERT INTO master_products(code,id,owner_code,name,model,external_code,active,created_at,updated_at,source_kind,source_del_flag,inventory_eligible)
       VALUES(?,?,?,?,?,?,1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),'erp-product',0,1)`,
      [product.code, product.id, owner, product.name, product.model, product.external],
    );
  const web = request.agent(createApp(c.db, [origin], true));
  await web.post('/api/v1/auth/login').send({ username: 'owner', password: 'test-only-password', channel: 'web' }).expect(200);
  const send = (path: string, body: object, key = randomUUID()) =>
    web.post(`/api/v1${path}`).set('Origin', origin).set('Idempotency-Key', key).send(body);
  const upload = (query: string, bytes: Buffer | string, key = randomUUID()) =>
    web
      .post(`/api/v1/catalog/uploads?${query}`)
      .set('Origin', origin)
      .set('Idempotency-Key', key)
      .set('Content-Type', 'application/octet-stream')
      .send(typeof bytes === 'string' ? Buffer.from(bytes) : bytes);
  const created = await send('/catalog/import-rules', ruleInput()).expect(200);
  const rule = created.body.data.rule;
  await send(`/catalog/import-rules/${rule.ruleId}/activate`, { expectedRevision: 0 }).expect(200);
  return { ...c, web, send, upload, products, rule, internalId };
}

async function download(web: ReturnType<typeof request.agent>, path: string): Promise<string> {
  const response = await web
    .get(path)
    .buffer(true)
    .parse((res, cb) => {
      const chunks: Buffer[] = [];
      res.on('data', (chunk: Buffer) => chunks.push(chunk));
      res.on('end', () => cb(null, Buffer.concat(chunks)));
    })
    .expect(200);
  return String(response.body);
}

test('P24 商品编码定位（纯函数）：非内部 master code 可作候选/模板目标；内部 UUID 不作为业务编码；与名称不一致冲突', () => {
  const products: ProductRecord[] = [
    { id: 'p003', code: '003', name: '中新三号', model: null, externalCode: null, ownerCode: owner, active: true, deleted: false },
    { id: 'p004', code: '004', name: '中新四号', model: '1.5D', externalCode: 'EXT-4', ownerCode: owner, active: true, deleted: false },
    { id: 'puuid', code: '11111111-2222-4333-8444-555555555555', name: '内部码商品', model: null, externalCode: null, ownerCode: owner, active: true, deleted: false },
  ];
  // 候选自动匹配：master code（非内部 UUID）与 external_code 都可命中
  assert.equal(matchCandidateProducts(products, { productCode: '003' }).products[0]?.id, 'p003');
  assert.equal(matchCandidateProducts(products, { productCode: 'EXT-4' }).products[0]?.id, 'p004');
  // 内部 UUID code 不作为业务编码匹配（既不按 code 命中，也不作为模板系统商品编码）
  assert.equal(matchCandidateProducts(products, { productCode: products[2]!.code }).products.length, 0);
  const internalTarget = resolveTemplateTarget(products, owner, {
    systemProductCode: products[2]!.code,
    externalCode: null,
    name: null,
    model: null,
  });
  assert.equal(internalTarget.ok, false);
  // 模板系统商品编码 003 成功；外部编码/名称/规格仍可用
  assert.equal(
    (resolveTemplateTarget(products, owner, { systemProductCode: '003', externalCode: null, name: null, model: null }) as { ok: true; product: ProductRecord }).product.id,
    'p003',
  );
  assert.equal(
    (resolveTemplateTarget(products, owner, { systemProductCode: null, externalCode: 'EXT-4', name: null, model: null }) as { ok: true; product: ProductRecord }).product.id,
    'p004',
  );
  assert.equal(
    (resolveTemplateTarget(products, owner, { systemProductCode: null, externalCode: null, name: '中新四号', model: '1.5D' }) as { ok: true; product: ProductRecord }).product.id,
    'p004',
  );
  // 同时填 003 与名称指向不同商品 → 冲突
  const conflict = resolveTemplateTarget(products, owner, {
    systemProductCode: '003',
    externalCode: null,
    name: '中新四号',
    model: '1.5D',
  });
  assert.equal(conflict.ok, false);
  if (!conflict.ok) assert.equal(conflict.code, 'CATALOG_TEMPLATE_CONFLICT');
  // 多法一致指向同一商品 → 成功
  const agreement = resolveTemplateTarget(products, owner, {
    systemProductCode: '004',
    externalCode: 'EXT-4',
    name: '中新四号',
    model: '1.5D',
  });
  assert.equal(agreement.ok, true);
});

test('P24 商品编码闭环：候选/模板用 003 定位成功、内部 UUID 不匹配、快照/查码/轨迹/差异保留 003', async () => {
  const c = await setup();
  try {
    const uploaded = await c
      .upload(
        `ownerCode=${owner}&fileName=code.csv&ruleId=${c.rule.ruleId}&importScope=full`,
        csv(
          '描述A,品名A,0001,300.5,003,',
          `描述B,品名B,0002,60.5,${c.internalId},`,
          '描述C,品名C,0003,61,EXT-4,',
        ),
      )
      .expect(200);
    const versionId = uploaded.body.data.version.versionId;
    const groups = await c.web.get(`/api/v1/catalog/candidates/${versionId}/groups`).expect(200);
    const byCode = (value: string) =>
      groups.body.data.items.find((item: { sourceFields: Array<{ fieldKey: string; value: string }> }) =>
        item.sourceFields.some((field) => field.fieldKey === 'productCode' && field.value === value),
      );
    const group003 = byCode('003');
    const groupInternal = byCode(c.internalId);
    const groupExternal = byCode('EXT-4');
    // 003 通过 master_products.code 命中（external_code 为空）
    assert.equal(group003.status, 'unique_candidate');
    assert.equal(group003.candidates[0].code, '003');
    assert.equal(group003.candidates[0].externalCode, null);
    // 内部 UUID code 不作为业务编码匹配
    assert.equal(groupInternal.status, 'no_candidate');
    assert.equal(groupInternal.candidates.length, 0);
    // external_code 仍可命中
    assert.equal(groupExternal.status, 'unique_candidate');
    assert.equal(groupExternal.candidates[0].code, '004');

    // 模板：新增“系统商品编码”列；003、004 分别用系统商品编码定位，外部编码列仍兼容
    const template = await c
      .send(`/catalog/candidates/${versionId}/templates`, { scope: 'all', format: 'csv' })
      .expect(200);
    const text = await download(c.web, template.body.data.downloadPath);
    const lines = text.replace(/^\uFEFF/, '').trim().split(/\r?\n/);
    const header = lines[0]!.split(',');
    assert.ok(header.includes('系统商品编码'));
    const colSystem = header.indexOf('系统商品编码');
    const colExternal = header.indexOf('商品外部编码');
    const colName = header.indexOf('商品完整品名');
    const colModel = header.indexOf('商品规格/型号');
    const colKey = header.indexOf('_p24_key');
    const rows = lines.slice(1).map((line) => line.split(','));
    const rowOf = (key: string) => rows.find((cells) => cells[colKey] === key)!;
    const filledRows = rows.map((cells) => {
      const copy = [...cells];
      if (cells[colKey] === group003.sourceKeySha256) copy[colSystem] = '003';
      else if (cells[colKey] === groupInternal.sourceKeySha256) copy[colSystem] = '004';
      else if (cells[colKey] === groupExternal.sourceKeySha256) copy[colExternal] = 'EXT-4';
      return copy.join(',');
    });
    // 冲突校验：同组 003 与名称“中新四号/1.5D”指向不同商品 → CATALOG_TEMPLATE_CONFLICT，不写入
    const conflictCells = [...rowOf(group003.sourceKeySha256)];
    conflictCells[colSystem] = '003';
    conflictCells[colName] = '中新四号';
    conflictCells[colModel] = '1.5D';
    const conflictValidate = await c.web
      .post(`/api/v1/catalog/candidates/${versionId}/templates/${template.body.data.template.templateId}/validate`)
      .query({ fileName: 'conflict.csv' })
      .set('Origin', origin)
      .set('Idempotency-Key', randomUUID())
      .set('Content-Type', 'application/octet-stream')
      .send(Buffer.from([header.join(','), conflictCells.join(',')].join('\n')))
      .expect(200);
    assert.equal(conflictValidate.body.data.summary.passedGroups, 0);
    assert.equal(conflictValidate.body.data.canApply, false);
    assert.equal(conflictValidate.body.data.errors[0].code, 'CATALOG_TEMPLATE_CONFLICT');
    assert.equal(conflictValidate.body.data.errors[0].target.systemProductCode, '003');
    assert.equal(conflictValidate.body.data.errors[0].target.name, '中新四号');
    // 正常校验并应用
    const validate = await c.web
      .post(`/api/v1/catalog/candidates/${versionId}/templates/${template.body.data.template.templateId}/validate`)
      .query({ fileName: 'filled.csv' })
      .set('Origin', origin)
      .set('Idempotency-Key', randomUUID())
      .set('Content-Type', 'application/octet-stream')
      .send(Buffer.from([header.join(','), ...filledRows].join('\n')))
      .expect(200);
    assert.equal(validate.body.data.summary.passedGroups, 3);
    assert.equal(validate.body.data.summary.passedBarcodes, 3);
    const applied = await c
      .send(`/catalog/candidates/${versionId}/templates/${template.body.data.template.templateId}/apply`, {
        runId: validate.body.data.runId,
        expectedBaseRevision: 0,
      })
      .expect(200);
    assert.equal(applied.body.data.appliedGroups, 3);
    const detail = await c.web.get(`/api/v1/catalog/candidates/${versionId}`).expect(200);
    assert.equal(detail.body.data.readiness.scanReady.eligible, true);
    // 发布扫码可用
    const published = await c
      .send(`/catalog/versions/${versionId}/publish`, {
        baseRevision: detail.body.data.headRevision,
        contentSha256: detail.body.data.version.contentSha256,
        publishKind: 'scan_ready',
        expectedRevision: applied.body.data.candidateRevision,
      })
      .expect(200);
    assert.equal(published.body.data.publishKind, 'scan_ready');

    // 历史快照写入商品 code=003/004；旧行保持 NULL
    const snapshotRows = await c.db.all(
      'SELECT barcode,product_id,product_code_snapshot,product_external_code_snapshot,product_name_snapshot FROM catalog_entries WHERE version_id=? ORDER BY barcode',
      [versionId],
    );
    assert.equal(String(snapshotRows[0]!.product_code_snapshot), '003');
    assert.equal(snapshotRows[0]!.product_external_code_snapshot, null);
    assert.equal(String(snapshotRows[0]!.product_name_snapshot), '中新三号');
    assert.equal(String(snapshotRows[1]!.product_code_snapshot), '004');
    assert.equal(
      Number((await c.db.get("SELECT COUNT(*) AS n FROM catalog_entries WHERE version_id=1 AND product_code_snapshot IS NOT NULL"))?.n),
      0,
    );

    // 设备条目页、查码、轨迹、差异均显示/保留商品编码 003
    const entries = await c.web.get(`/api/v1/scan/catalog/versions/${versionId}/entries`).expect(200);
    const entry0001 = entries.body.data.items.find((item: { barcode: string }) => item.barcode === '0001');
    assert.equal(entry0001.productCode, '003');
    assert.equal(entry0001.productName, '中新三号');
    const lookup = await c.web.get('/api/v1/catalog/lookup').query({ ownerCode: owner, barcode: '0001' }).expect(200);
    assert.equal(lookup.body.data.entry.productCode, '003');
    assert.equal(lookup.body.data.product.code, '003');
    assert.equal(lookup.body.data.product.externalCode, null);
    const trace = await c.web.get('/api/v1/catalog/barcode-trace').query({ ownerCode: owner, barcode: '0001' }).expect(200);
    const latestTrace = trace.body.data.versions.at(-1);
    assert.equal(latestTrace.productCode, '003');
    assert.equal(latestTrace.currentProductCode, '003');
    const diff = await c.web.get(`/api/v1/catalog/versions/${versionId}/diff`).expect(200);
    const diff0001 = diff.body.data.items.find((row: { barcode: string }) => row.barcode === '0001');
    assert.equal(diff0001.newProductCode, '003');
    assert.equal(diff0001.productChanged, false);
    // 头部/查码/候选展示的候选商品含 code（不引入条码前缀推断：仅按完整码/来源字段）
    assert.equal(group003.candidates[0].code, '003');
    console.log('P24_PRODUCT_CODE candidate_code=ok template_system_code=ok internal_uuid=not_matched conflict=ok snapshot=ok lookup_trace_diff=ok');
  } finally {
    await c.dispose();
  }
});
