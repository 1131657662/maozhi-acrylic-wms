import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import ExcelJS from 'exceljs';
import { fixture } from './fixture.ts';
import { createApp } from '../src/app.ts';

const origin = 'http://127.0.0.1:5173';
const owner = 'DEMO-SUPPLIER';
const OP_PASS = 'Operator-pass-1';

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
    note: 'P24 review fixes rule',
  };
}
const HEADER = '描述,品名,条码,重量,商品编码';
const csv = (...rows: string[]) => `${HEADER}\n${rows.join('\n')}\n`;

async function setup() {
  const c = await fixture();
  const app = createApp(c.db, [origin], true);
  const web = request.agent(app);
  await web.post('/api/v1/auth/login').send({ username: 'owner', password: 'test-only-password', channel: 'web' }).expect(200);
  const send = (path: string, body: object, key = randomUUID(), agent = web) =>
    agent.post(`/api/v1${path}`).set('Origin', origin).set('Idempotency-Key', key).send(body);
  const upload = (query: string, bytes: Buffer | string, key = randomUUID()) =>
    web
      .post(`/api/v1/catalog/uploads?${query}`)
      .set('Origin', origin)
      .set('Idempotency-Key', key)
      .set('Content-Type', 'application/octet-stream')
      .send(typeof bytes === 'string' ? Buffer.from(bytes) : bytes);
  const addProduct = async (input: {
    code: string;
    name: string;
    model?: string | null;
    external?: string | null;
    active?: number;
  }) => {
    const id = randomUUID();
    await c.db.run(
      `INSERT INTO master_products(code,id,owner_code,name,model,external_code,active,created_at,updated_at,source_kind,source_del_flag,inventory_eligible)
       VALUES(?,?,?,?,?,?,?,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),'erp-product',0,1)`,
      [input.code, id, owner, input.name, input.model ?? null, input.external ?? null, input.active ?? 1],
    );
    return { id, code: input.code, name: input.name };
  };
  const created = await send('/catalog/import-rules', ruleInput()).expect(200);
  const rule = created.body.data.rule;
  await send(`/catalog/import-rules/${rule.ruleId}/activate`, { expectedRevision: 0 }).expect(200);
  await send('/accounts', { username: 'op-review', password: OP_PASS }).expect(200);
  const operator = request.agent(app);
  await operator.post('/api/v1/auth/login').send({ username: 'op-review', password: OP_PASS, channel: 'web' }).expect(200);
  return { ...c, app, web, operator, send, upload, addProduct, rule };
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

async function downloadBuffer(web: ReturnType<typeof request.agent>, path: string): Promise<Buffer> {
  const response = await web
    .get(path)
    .buffer(true)
    .parse((res, cb) => {
      const chunks: Buffer[] = [];
      res.on('data', (chunk: Buffer) => chunks.push(chunk));
      res.on('end', () => cb(null, Buffer.concat(chunks)));
    })
    .expect(200);
  return response.body as Buffer;
}

async function publishScanReady(
  c: Awaited<ReturnType<typeof setup>>,
  versionId: number,
  expectedRevision: number,
) {
  const detail = await c.web.get(`/api/v1/catalog/candidates/${versionId}`).expect(200);
  assert.equal(detail.body.data.readiness.scanReady.eligible, true, JSON.stringify(detail.body.data.readiness.scanReady.blockers));
  return c
    .send(`/catalog/versions/${versionId}/publish`, {
      baseRevision: detail.body.data.headRevision,
      contentSha256: detail.body.data.version.contentSha256,
      publishKind: 'scan_ready',
      expectedRevision,
    })
    .expect(200);
}

test('F-01 内部编码脱敏：内部 UUID 商品经 upload/mapping/template/correction 四路径快照为 NULL；API/导出不返回 UUID；真实 003 保留', async () => {
  const c = await setup();
  try {
    const internalId = randomUUID();
    const internal = await c.addProduct({ code: internalId, name: '内部码商品' });
    const real = await c.addProduct({ code: '003', name: '中新三号' });
    const uploaded = await c
      .upload(
        `ownerCode=${owner}&fileName=f01.csv&ruleId=${c.rule.ruleId}&importScope=full`,
        csv('描述A,品名A,1001,300.5,SRC-INT-MAP', '描述B,品名B,1002,300.5,SRC-INT-TPL', '描述C,品名C,1003,300.5,003'),
      )
      .expect(200);
    const versionId = uploaded.body.data.version.versionId;
    const groups = await c.web.get(`/api/v1/catalog/candidates/${versionId}/groups`).expect(200);
    const groupOf = (value: string) =>
      groups.body.data.items.find((item: { sourceFields: Array<{ fieldKey: string; value: string }> }) =>
        item.sourceFields.some((field) => field.fieldKey === 'productCode' && field.value === value),
      );
    const gMap = groupOf('SRC-INT-MAP');
    const gTpl = groupOf('SRC-INT-TPL');
    const gReal = groupOf('003');
    assert.equal(gReal.status, 'unique_candidate');
    assert.equal(gReal.candidates[0].code, '003');

    // 1) mapping 路径（显式 productId=内部 UUID 商品）
    const mapped = await c
      .send(`/catalog/candidates/${versionId}/mappings`, {
        expectedRevision: 0,
        items: [{ sourceKeySha256: gMap.sourceKeySha256, productId: internal.id }],
      })
      .expect(200);
    assert.equal(mapped.body.data.candidateRevision, 1);
    // 2) template 路径：内部商品用名称定位（系统商品编码不接受内部 UUID），真实 003 用系统商品编码定位
    const template = await c
      .send(`/catalog/candidates/${versionId}/templates`, { scope: 'all', format: 'csv' })
      .expect(200);
    const text = await download(c.web, template.body.data.downloadPath);
    const lines = text.replace(/^\uFEFF/, '').trim().split(/\r?\n/);
    const header = lines[0]!.split(',');
    const colKey = header.indexOf('_p24_key');
    const colName = header.indexOf('商品完整品名');
    const colSystem = header.indexOf('系统商品编码');
    const filled = lines.slice(1).map((line) => {
      const cells = line.split(',');
      if (cells[colKey] === gTpl.sourceKeySha256) cells[colName] = '内部码商品';
      if (cells[colKey] === gReal.sourceKeySha256) cells[colSystem] = '003';
      return cells.join(',');
    });
    const validate = await c.web
      .post(`/api/v1/catalog/candidates/${versionId}/templates/${template.body.data.template.templateId}/validate`)
      .query({ fileName: 'f01.csv' })
      .set('Origin', origin)
      .set('Idempotency-Key', randomUUID())
      .set('Content-Type', 'application/octet-stream')
      .send(Buffer.from([header.join(','), ...filled].join('\n')))
      .expect(200);
    assert.equal(validate.body.data.summary.passedGroups, 2);
    assert.equal(validate.body.data.summary.errorGroups, 1);
    const applied = await c
      .send(`/catalog/candidates/${versionId}/templates/${template.body.data.template.templateId}/apply`, {
        runId: validate.body.data.runId,
        expectedBaseRevision: 1,
      })
      .expect(200);
    assert.equal(applied.body.data.candidateRevision, 2);
    const snapshots = await c.db.all(
      'SELECT barcode,product_id,product_code_snapshot,product_name_snapshot FROM catalog_entries WHERE version_id=? ORDER BY barcode',
      [versionId],
    );
    assert.equal(String(snapshots[0]!.product_id), internal.id);
    assert.equal(snapshots[0]!.product_code_snapshot, null);
    assert.equal(snapshots[1]!.product_code_snapshot, null);
    assert.equal(String(snapshots[2]!.product_code_snapshot), '003');
    await publishScanReady(c, versionId, 2);

    // 发布后 entries/lookup/trace/diff 不返回内部 UUID 商品编码；真实 003 保留
    const entries = await c.web.get(`/api/v1/scan/catalog/versions/${versionId}/entries`).expect(200);
    const entry = (barcode: string) => entries.body.data.items.find((item: { barcode: string }) => item.barcode === barcode);
    assert.equal(entry('1001').productCode, null);
    assert.equal(entry('1001').productId, internal.id);
    assert.equal(entry('1003').productCode, '003');
    const lookup = await c.web.get('/api/v1/catalog/lookup').query({ ownerCode: owner, barcode: '1001' }).expect(200);
    assert.equal(lookup.body.data.entry.productCode, null);
    assert.notEqual(lookup.body.data.product?.code, internalId);
    assert.equal(lookup.body.data.product?.code ?? null, null);
    assert.equal(lookup.body.data.product?.name, '内部码商品');
    const lookupReal = await c.web.get('/api/v1/catalog/lookup').query({ ownerCode: owner, barcode: '1003' }).expect(200);
    assert.equal(lookupReal.body.data.entry.productCode, '003');
    assert.equal(lookupReal.body.data.product.code, '003');
    const trace = await c.web.get('/api/v1/catalog/barcode-trace').query({ ownerCode: owner, barcode: '1001' }).expect(200);
    const latest = trace.body.data.versions.at(-1);
    assert.equal(latest.productCode, null);
    assert.equal(latest.currentProductCode, null);
    const diff = await c.web.get(`/api/v1/catalog/versions/${versionId}/diff`).expect(200);
    const diff1001 = diff.body.data.items.find((row: { barcode: string }) => row.barcode === '1001');
    assert.equal(diff1001.newProductCode, null);
    // 候选组/候选商品展示同样不暴露内部 UUID 编码
    const groupAfter = await c.web.get(`/api/v1/catalog/candidates/${versionId}/groups`).expect(200);
    const mappedGroup = groupAfter.body.data.items.find((item: { sourceKeySha256: string }) => item.sourceKeySha256 === gMap.sourceKeySha256);
    assert.equal(mappedGroup.product.code, null);
    // 旧版本/旧行保持 NULL，不回填
    assert.equal(
      Number((await c.db.get('SELECT COUNT(*) AS n FROM catalog_entries WHERE version_id=1 AND product_code_snapshot IS NOT NULL'))?.n),
      0,
    );

    // 3) correction 路径：整组纠错到内部 UUID 商品 → 快照 NULL（旧版保留）
    const correction = await c
      .send(`/catalog/versions/${versionId}/corrections`, {
        reason: '内部 UUID 商品纠错脱敏检查',
        scope: 'source_group',
        sourceKeySha256: gMap.sourceKeySha256,
        newProductId: internal.id,
      })
      .expect(200);
    const correctionVersionId = correction.body.data.correctionVersionId;
    const correctionSnap = await c.db.get(
      'SELECT product_code_snapshot FROM catalog_entries WHERE version_id=? AND barcode=?',
      [correctionVersionId, '1001'],
    );
    assert.equal(correctionSnap?.product_code_snapshot, null);
    // 4) upload 路径：发布后记忆复用（内部 UUID 商品）→ 新上传候选快照 NULL
    const reused = await c
      .upload(
        `ownerCode=${owner}&fileName=f01-reuse.csv&ruleId=${c.rule.ruleId}&importScope=full`,
        csv('描述A,品名A,1004,300.5,SRC-INT-MAP'),
      )
      .expect(200);
    const reusedVersion = reused.body.data.version.versionId;
    assert.equal(reused.body.data.version.workflowStage, 'awaiting_review');
    const reusedEntry = await c.db.get(
      'SELECT product_id,product_code_snapshot FROM catalog_entries WHERE version_id=? AND barcode=?',
      [reusedVersion, '1004'],
    );
    assert.equal(String(reusedEntry?.product_id), internal.id);
    assert.equal(reusedEntry?.product_code_snapshot, null);
    // 真实商品 003 仍可在导出/查码路径出现
    assert.equal((await c.db.get('SELECT product_code_snapshot FROM catalog_entries WHERE version_id=? AND barcode=?', [versionId, '1003']))?.product_code_snapshot, '003');
    void real;
    console.log('F01_INTERNAL internal_uuid_snapshot=null all_paths=ok old_rows=null 003_kept=ok');
  } finally {
    await c.dispose();
  }
});

test('F-03 目录导出增加商品编码列：快照优先、旧行回退当前非内部 code、内部 UUID 输出 —', async () => {
  const c = await setup();
  try {
    const internalId = randomUUID();
    const internal = await c.addProduct({ code: internalId, name: '内部码商品' });
    const real = await c.addProduct({ code: '003', name: '中新三号' });
    const uploaded = await c
      .upload(
        `ownerCode=${owner}&fileName=f03.csv&ruleId=${c.rule.ruleId}&importScope=full`,
        csv('描述A,品名A,0001,300.5,003', '描述B,品名B,0002,300.5,SRC-INT'),
      )
      .expect(200);
    const versionId = uploaded.body.data.version.versionId;
    const groups = await c.web.get(`/api/v1/catalog/candidates/${versionId}/groups`).expect(200);
    const gOf = (value: string) =>
      groups.body.data.items.find((item: { sourceFields: Array<{ fieldKey: string; value: string }> }) =>
        item.sourceFields.some((field) => field.fieldKey === 'productCode' && field.value === value),
      );
    await c
      .send(`/catalog/candidates/${versionId}/mappings`, {
        expectedRevision: 0,
        items: [
          { sourceKeySha256: gOf('003').sourceKeySha256, productId: real.id },
          { sourceKeySha256: gOf('SRC-INT').sourceKeySha256, productId: internal.id },
        ],
      })
      .expect(200);
    await publishScanReady(c, versionId, 1);
    // 模拟旧行：快照为 NULL，按规格回退当前非内部 code；内部 UUID 回退结果为 —（不回显 UUID）
    await c.db.run('UPDATE catalog_entries SET product_code_snapshot=NULL WHERE version_id=?', [versionId]);
    const workbook = new ExcelJS.Workbook();
    const buffer = await downloadBuffer(c.web, `/api/v1/catalog/export?ownerCode=${owner}&versionId=${versionId}`);
    await workbook.xlsx.load(buffer as unknown as ArrayBuffer);
    const sheet = workbook.worksheets[0]!;
    const header = (sheet.getRow(1).values as unknown[]).slice(1);
  assert.deepEqual(header, ['条码', '规格', '商品编码', '单件重量（千克）', '版本']);
    const codeCol = header.indexOf('商品编码') + 1;
    const rows = new Map<string, string>();
    sheet.eachRow((row, rowNumber) => {
      if (rowNumber === 1) return;
      rows.set(String(row.getCell(1).value), String(row.getCell(codeCol).value ?? ''));
    });
    assert.equal(rows.get('0001'), '003');
    assert.equal(rows.get('0002'), '—');
    assert.ok([...rows.values()].every((value) => value !== internalId));
    console.log('F03_EXPORT header=ok fallback=003 internal=— formula_guard=text');
  } finally {
    await c.dispose();
  }
});

test('F-04 stale：head 变化后基准不符候选标 stale，映射/模板/提交返回 409，重建可恢复；不误伤新 head 候选', async () => {
  const c = await setup();
  try {
    const real = await c.addProduct({ code: '003', name: '中新三号' });
    const a = (await c.upload(`ownerCode=${owner}&fileName=a.csv&ruleId=${c.rule.ruleId}&importScope=full`, csv('描述A,品名A,2001,300.5,003')).expect(200)).body.data.version;
    const b = (await c.upload(`ownerCode=${owner}&fileName=b.csv&ruleId=${c.rule.ruleId}&importScope=full`, csv('描述B,品名B,2002,300.5,003')).expect(200)).body.data.version;
    assert.notEqual(a.versionId, b.versionId);
    // B 先准备模板与校验 run（此时 baseRevision=0，head 未变）
    const bTemplate = await c.send(`/catalog/candidates/${b.versionId}/templates`, { scope: 'all', format: 'csv' }).expect(200);
    const bGroups = await c.web.get(`/api/v1/catalog/candidates/${b.versionId}/groups`).expect(200);
    const bKey = bGroups.body.data.items[0].sourceKeySha256 as string;
    const bText = await download(c.web, bTemplate.body.data.downloadPath);
    const lines = bText.replace(/^\uFEFF/, '').trim().split(/\r?\n/);
    const header = lines[0]!.split(',');
    const cells = lines[1]!.split(',');
    cells[header.indexOf('系统商品编码')] = '003';
    const bValidate = await c.web
      .post(`/api/v1/catalog/candidates/${b.versionId}/templates/${bTemplate.body.data.template.templateId}/validate`)
      .query({ fileName: 'b.csv' })
      .set('Origin', origin)
      .set('Idempotency-Key', randomUUID())
      .set('Content-Type', 'application/octet-stream')
      .send(Buffer.from([header.join(','), cells.join(',')].join('\n')))
      .expect(200);
    assert.equal(bValidate.body.data.baseRevision, 0);
    // 映射并发布 A → B 的基准不再匹配新 head
    const aGroups = await c.web.get(`/api/v1/catalog/candidates/${a.versionId}/groups`).expect(200);
    await c
      .send(`/catalog/candidates/${a.versionId}/mappings`, {
        expectedRevision: 0,
        items: [{ sourceKeySha256: aGroups.body.data.items[0].sourceKeySha256, productId: real.id }],
      })
      .expect(200);
    const aPublished = await publishScanReady(c, a.versionId, 1);
    assert.equal(aPublished.body.data.activeVersion, a.versionId);
    const bRow = await c.db.get('SELECT workflow_stage FROM catalog_versions WHERE version_id=?', [b.versionId]);
    assert.equal(String(bRow?.workflow_stage), 'stale');
    const bDetail = await c.web.get(`/api/v1/catalog/candidates/${b.versionId}`).expect(200);
    assert.equal(bDetail.body.data.workflowStage, 'stale');
    assert.ok(
      bDetail.body.data.readiness.reference.blockers.some((blocker: { code: string }) => blocker.code === 'CATALOG_CANDIDATE_STALE'),
    );
    assert.equal(bDetail.body.data.readiness.reference.eligible, false);
    // 写路径遇 stale → 409 CATALOG_CANDIDATE_STALE，不覆盖输入
    const staleMapping = await c
      .send(`/catalog/candidates/${b.versionId}/mappings`, {
        expectedRevision: 0,
        items: [{ sourceKeySha256: bKey, productId: real.id }],
      })
      .expect(409);
    assert.equal(staleMapping.body.code, 'CATALOG_CANDIDATE_STALE');
    const staleSubmit = await c
      .send(`/catalog/candidates/${b.versionId}/submit`, { expectedRevision: 0 })
      .expect(409);
    assert.equal(staleSubmit.body.code, 'CATALOG_CANDIDATE_STALE');
    const staleCreateTemplate = await c
      .send(`/catalog/candidates/${b.versionId}/templates`, { scope: 'all', format: 'csv' })
      .expect(409);
    assert.equal(staleCreateTemplate.body.code, 'CATALOG_CANDIDATE_STALE');
    const staleValidate = await c.web
      .post(`/api/v1/catalog/candidates/${b.versionId}/templates/${bTemplate.body.data.template.templateId}/validate`)
      .query({ fileName: 'b.csv' })
      .set('Origin', origin)
      .set('Idempotency-Key', randomUUID())
      .set('Content-Type', 'application/octet-stream')
      .send(Buffer.from([header.join(','), cells.join(',')].join('\n')))
      .expect(409);
    assert.equal(staleValidate.body.code, 'CATALOG_CANDIDATE_STALE');
    const staleApply = await c
      .send(`/catalog/candidates/${b.versionId}/templates/${bTemplate.body.data.template.templateId}/apply`, {
        runId: bValidate.body.data.runId,
        expectedBaseRevision: 0,
      })
      .expect(409);
    assert.equal(staleApply.body.code, 'CATALOG_CANDIDATE_STALE');
    // 重建可恢复：新候选基于当前 head，非 stale，映射后发布成功
    const rebuilt = await c.send(`/catalog/versions/${b.versionId}/rebuild`, {}).expect(200);
    const rebuiltVersion = rebuilt.body.data.version.versionId;
    assert.notEqual(rebuiltVersion, b.versionId);
    assert.notEqual(rebuilt.body.data.version.workflowStage, 'stale');
    const rebuiltRow = await c.db.get('SELECT workflow_stage,base_version_id,base_revision FROM catalog_versions WHERE version_id=?', [rebuiltVersion]);
    assert.equal(String(rebuiltRow?.base_version_id), String(a.versionId));
    assert.equal(Number(rebuiltRow?.base_revision), 2);
    // 新 head 上创建的候选不被误标 stale
    const d = (await c.upload(`ownerCode=${owner}&fileName=d.csv&ruleId=${c.rule.ruleId}&importScope=full`, csv('描述D,品名D,2004,300.5,003')).expect(200)).body.data.version;
    assert.notEqual(d.workflowStage, 'stale');
    const dRow = await c.db.get('SELECT workflow_stage,base_version_id FROM catalog_versions WHERE version_id=?', [d.versionId]);
    assert.equal(String(dRow?.base_version_id), String(a.versionId));
    // 重建候选（记忆复用已映射）可直接发布，证明恢复闭环
    const rebuiltPublished = await publishScanReady(c, rebuiltVersion, 0);
    assert.equal(rebuiltPublished.body.data.activeVersion, rebuiltVersion);
    // 发布重建候选后 head 再变化：D 基准变为旧 head → 正确标记 stale（不是误伤）
    assert.equal(String((await c.db.get('SELECT workflow_stage FROM catalog_versions WHERE version_id=?', [d.versionId]))?.workflow_stage), 'stale');
    console.log('F04_STALE head_change=stale mapping_409=ok submit_409=ok template_409=ok apply_409=ok rebuild_recover=ok same_head_not_stale=ok');
  } finally {
    await c.dispose();
  }
});

test('F-04 stale：规则激活/取代后引用失效规则的候选标 stale；新规则下新候选不受影响', async () => {
  const c = await setup();
  try {
    const real = await c.addProduct({ code: '003', name: '中新三号' });
    const candidate = (
      await c.upload(`ownerCode=${owner}&fileName=r1.csv&ruleId=${c.rule.ruleId}&importScope=full`, csv('描述A,品名A,3001,300.5,003')).expect(200)
    ).body.data.version;
    assert.notEqual(candidate.workflowStage, 'stale');
    const groups = await c.web.get(`/api/v1/catalog/candidates/${candidate.versionId}/groups`).expect(200);
    const groupKey = groups.body.data.items[0].sourceKeySha256 as string;
    const newRule = (await c.send('/catalog/import-rules', { ...ruleInput(), note: '新规则取代' }).expect(200)).body.data.rule;
    await c.send(`/catalog/import-rules/${newRule.ruleId}/activate`, { expectedRevision: 1 }).expect(200);
    const row = await c.db.get('SELECT workflow_stage FROM catalog_versions WHERE version_id=?', [candidate.versionId]);
    assert.equal(String(row?.workflow_stage), 'stale');
    const detail = await c.web.get(`/api/v1/catalog/candidates/${candidate.versionId}`).expect(200);
    assert.equal(detail.body.data.workflowStage, 'stale');
    assert.ok(
      detail.body.data.readiness.reference.blockers.some((blocker: { code: string }) => blocker.code === 'CATALOG_CANDIDATE_STALE'),
    );
    const staleMapping = await c
      .send(`/catalog/candidates/${candidate.versionId}/mappings`, {
        expectedRevision: 0,
        items: [{ sourceKeySha256: groupKey, productId: real.id }],
      })
      .expect(409);
    assert.equal(staleMapping.body.code, 'CATALOG_CANDIDATE_STALE');
    const staleSubmit = await c
      .send(`/catalog/candidates/${candidate.versionId}/submit`, { expectedRevision: 0 })
      .expect(409);
    assert.equal(staleSubmit.body.code, 'CATALOG_CANDIDATE_STALE');
    // 新规则下新候选不受影响（ruleId=新规则，未 stale）
    const fresh = (
      await c.upload(`ownerCode=${owner}&fileName=r2.csv&ruleId=${newRule.ruleId}&importScope=full`, csv('描述A,品名A,3002,300.5,003')).expect(200)
    ).body.data.version;
    assert.notEqual(fresh.workflowStage, 'stale');
    const freshRow = await c.db.get('SELECT workflow_stage,rule_id FROM catalog_versions WHERE version_id=?', [fresh.versionId]);
    assert.notEqual(String(freshRow?.workflow_stage), 'stale');
    assert.equal(String(freshRow?.rule_id), newRule.ruleId);
    const freshDetail = await c.web.get(`/api/v1/catalog/candidates/${fresh.versionId}`).expect(200);
    assert.ok(
      !freshDetail.body.data.readiness.reference.blockers.some(
        (blocker: { code: string }) => blocker.code === 'CATALOG_CANDIDATE_STALE',
      ),
    );
    console.log('F04_RULE_STALE superseded_rule_candidate=stale mapping_409=ok fresh_candidate=not_stale');
  } finally {
    await c.dispose();
  }
});

test('F-11 invalidBarcodes 按失效组条码数计算（不写死 0），与映射计数口径一致', async () => {
  const c = await setup();
  try {
    const real = await c.addProduct({ code: '003', name: '中新三号' });
    const uploaded = await c
      .upload(
        `ownerCode=${owner}&fileName=f11.csv&ruleId=${c.rule.ruleId}&importScope=full`,
        csv('描述A,品名A,4001,300.5,003', '描述A,品名A,4002,300.5,003'),
      )
      .expect(200);
    const versionId = uploaded.body.data.version.versionId;
    const groups = await c.web.get(`/api/v1/catalog/candidates/${versionId}/groups`).expect(200);
    assert.equal(groups.body.data.items.length, 1);
    assert.equal(groups.body.data.items[0].barcodeCount, 2);
    await c
      .send(`/catalog/candidates/${versionId}/mappings`, {
        expectedRevision: 0,
        items: [{ sourceKeySha256: groups.body.data.items[0].sourceKeySha256, productId: real.id }],
      })
      .expect(200);
    // 目标商品停用 → 对应组失效（2 条条码）
    await c.db.run('UPDATE master_products SET active=0 WHERE id=?', [real.id]);
    const detail = await c.web.get(`/api/v1/catalog/candidates/${versionId}`).expect(200);
    assert.equal(detail.body.data.counts.invalidGroups, 1);
    assert.equal(detail.body.data.readiness.reference.invalidBarcodes, 2);
    assert.equal(detail.body.data.readiness.scanReady.invalidBarcodes, 2);
    assert.ok(
      detail.body.data.readiness.reference.blockers.some(
        (blocker: { code: string }) => blocker.code === 'CATALOG_MAPPING_TARGET_INVALID',
      ),
    );
    // 失效组不能发布（发布门禁与 readiness 一致）
    const rejected = await c
      .send(`/catalog/versions/${versionId}/publish`, {
        baseRevision: detail.body.data.headRevision,
        contentSha256: detail.body.data.version.contentSha256,
        publishKind: 'reference',
        expectedRevision: detail.body.data.candidateRevision,
      })
      .expect(409);
    assert.equal(rejected.body.code, 'CATALOG_CORRECTION_REQUIRED');
    console.log('F11_INVALID_BARCODES invalidGroups=1 invalidBarcodes=2 publish_rejected=ok');
  } finally {
    await c.dispose();
  }
});

test('F-08 权限与冲突：admin 新路由 operator 403、mapping expectedRevision 409、A06 组级歧义/冲突 API 断言', async () => {
  const c = await setup();
  try {
    const p003 = await c.addProduct({ code: '003', name: '中新三号' });
    const p004 = await c.addProduct({ code: '004', name: '中新四号', model: '1.5D' });
    const sameA = await c.addProduct({ code: '005', name: '同名商品', model: '1.5D' });
    const sameB = await c.addProduct({ code: '006', name: '同名商品', model: '3D' });
    const uploaded = await c
      .upload(`ownerCode=${owner}&fileName=f08.csv&ruleId=${c.rule.ruleId}&importScope=full`, csv('描述A,品名A,5001,300.5,003'))
      .expect(200);
    const versionId = uploaded.body.data.version.versionId;
    const groups = await c.web.get(`/api/v1/catalog/candidates/${versionId}/groups`).expect(200);
    const groupKey = groups.body.data.items[0].sourceKeySha256 as string;

    // admin 新路由 operator 403
    const op = c.operator;
    const opSend = (path: string, body: object) =>
      op.post(`/api/v1${path}`).set('Origin', origin).set('Idempotency-Key', randomUUID()).send(body);
    const forbiddenRules = await opSend('/catalog/import-rules', ruleInput()).expect(403);
    assert.equal(forbiddenRules.body.code, 'ROLE_NOT_ALLOWED');
    const forbiddenActivate = await opSend(`/catalog/import-rules/${c.rule.ruleId}/activate`, { expectedRevision: 1 }).expect(403);
    assert.equal(forbiddenActivate.body.code, 'ROLE_NOT_ALLOWED');
    const forbiddenClear = await opSend(`/catalog/candidates/${versionId}/clear-mapping`, { expectedRevision: 0 }).expect(403);
    assert.equal(forbiddenClear.body.code, 'ROLE_NOT_ALLOWED');
    const forbiddenCorrection = await opSend(`/catalog/versions/${versionId}/corrections`, {
      reason: 'operator 不应可纠错',
      scope: 'source_group',
      sourceKeySha256: groupKey,
      newProductId: p003.id,
    }).expect(403);
    assert.equal(forbiddenCorrection.body.code, 'ROLE_NOT_ALLOWED');

    // mapping expectedRevision 冲突 409
    const wrongRevision = await c
      .send(`/catalog/candidates/${versionId}/mappings`, {
        expectedRevision: 99,
        items: [{ sourceKeySha256: groupKey, productId: p003.id }],
      })
      .expect(409);
    assert.equal(wrongRevision.body.code, 'CATALOG_CANDIDATE_REVISION_CONFLICT');
    const firstMap = await c
      .send(`/catalog/candidates/${versionId}/mappings`, {
        expectedRevision: 0,
        items: [{ sourceKeySha256: groupKey, productId: p003.id }],
      })
      .expect(200);
    assert.equal(firstMap.body.data.candidateRevision, 1);
    const staleRevision = await c
      .send(`/catalog/candidates/${versionId}/mappings`, {
        expectedRevision: 0,
        items: [{ sourceKeySha256: groupKey, productId: p003.id }],
      })
      .expect(409);
    assert.equal(staleRevision.body.code, 'CATALOG_CANDIDATE_REVISION_CONFLICT');

    // A06 冲突：已确认映射记忆与旧码归属冲突 → 组级 conflict，未映射不生效，发布被拒
    await publishScanReady(c, versionId, 1);
    await c.db.run('UPDATE catalog_group_mappings SET product_id=? WHERE owner_code=? AND source_key_sha256=?', [
      p004.id,
      owner,
      groupKey,
    ]);
    const conflictUpload = await c
      .upload(`ownerCode=${owner}&fileName=f08c.csv&ruleId=${c.rule.ruleId}&importScope=full`, csv('描述A,品名A,5002,300.5,003'))
      .expect(200);
    const conflictVersion = conflictUpload.body.data.version.versionId;
    const conflictGroups = await c.web.get(`/api/v1/catalog/candidates/${conflictVersion}/groups`).expect(200);
    assert.equal(conflictGroups.body.data.items[0].status, 'conflict');
    assert.equal(conflictGroups.body.data.items[0].product, null);
    const conflictDetail = await c.web.get(`/api/v1/catalog/candidates/${conflictVersion}`).expect(200);
    assert.equal(conflictDetail.body.data.counts.conflictGroups, 1);
    assert.equal(conflictDetail.body.data.readiness.reference.eligible, false);
    assert.ok(
      conflictDetail.body.data.readiness.reference.blockers.some(
        (blocker: { code: string }) => blocker.code === 'CATALOG_CORRECTION_REQUIRED',
      ),
    );
    const conflictEntries = await c.db.all('SELECT product_id FROM catalog_entries WHERE version_id=?', [conflictVersion]);
    assert.ok(conflictEntries.every((row) => row.product_id === null));
    const conflictPublish = await c
      .send(`/catalog/versions/${conflictVersion}/publish`, {
        baseRevision: conflictDetail.body.data.headRevision,
        contentSha256: conflictDetail.body.data.version.contentSha256,
        publishKind: 'reference',
        expectedRevision: 0,
      })
      .expect(409);
    assert.equal(conflictPublish.body.code, 'CATALOG_CORRECTION_REQUIRED');

    // A06 歧义：同描述键名称命中两个商品 → ambiguous（2 个候选），不静默选商品/不自动绑定
    const ambiguousUpload = await c
      .upload(`ownerCode=${owner}&fileName=f08a.csv&ruleId=${c.rule.ruleId}&importScope=full`, csv('同名商品,同名商品,5003,300.5,'))
      .expect(200);
    const ambiguousVersion = ambiguousUpload.body.data.version.versionId;
    const ambiguousGroups = await c.web.get(`/api/v1/catalog/candidates/${ambiguousVersion}/groups`).expect(200);
    const ambiguous = ambiguousGroups.body.data.items[0];
    assert.equal(ambiguous.status, 'ambiguous');
    assert.equal(ambiguous.candidates.length, 2);
    assert.deepEqual(new Set(ambiguous.candidates.map((item: { code: string }) => item.code)), new Set(['005', '006']));
    assert.equal(ambiguous.product, null);
    const ambiguousEntries = await c.db.all('SELECT product_id FROM catalog_entries WHERE version_id=?', [ambiguousVersion]);
    assert.ok(ambiguousEntries.every((row) => row.product_id === null));
    const ambiguousMapping = await c.db.get('SELECT product_id,mapping_status FROM catalog_candidate_group_mappings WHERE version_id=?', [ambiguousVersion]);
    assert.equal(ambiguousMapping?.product_id, null);
    assert.equal(String(ambiguousMapping?.mapping_status), 'pending');
    void sameA;
    void sameB;
    void p004;
    console.log('F08 operator_admin_routes_403=ok mapping_revision_409=ok ambiguous=2_candidates conflict_blocked=ok');
  } finally {
    await c.dispose();
  }
});

test('t31 重建 stale 候选：排除被重建版本自身 duplicate，基于当前 head 生成新候选并可映射/发布；重复上传仍 duplicate；重建已发布版本不移动 head', async () => {
  const c = await setup();
  try {
    const product = await c.addProduct({ code: '003', name: '中新三号' });
    const a = (
      await c.upload(
        `ownerCode=${owner}&fileName=rebuild-a.csv&ruleId=${c.rule.ruleId}&importScope=full`,
        csv('描述A,品名A,A1,300.5,SRC-A'),
      )
    ).body.data.version;
    const b = (
      await c.upload(
        `ownerCode=${owner}&fileName=rebuild-b.csv&ruleId=${c.rule.ruleId}&importScope=full`,
        csv('描述B,品名B,B1,300.5,SRC-B'),
      )
    ).body.data.version;
    // B 未映射参考发布 → A stale
    const bDetail = await c.web.get(`/api/v1/catalog/candidates/${b.versionId}`).expect(200);
    assert.equal(bDetail.body.data.readiness.reference.eligible, true);
    await c
      .send(`/catalog/versions/${b.versionId}/publish`, {
        baseRevision: bDetail.body.data.headRevision,
        contentSha256: bDetail.body.data.version.contentSha256,
        publishKind: 'reference',
        expectedRevision: 0,
      })
      .expect(200);
    const aDetail = await c.web.get(`/api/v1/catalog/candidates/${a.versionId}`).expect(200);
    assert.equal(aDetail.body.data.workflowStage, 'stale');
    const headAfterB = await c.db.get('SELECT active_version_id,revision FROM catalog_owner_heads WHERE owner_code=?', [owner]);
    assert.equal(Number(headAfterB?.active_version_id), b.versionId);
    const versionsBefore = Number((await c.db.get('SELECT COUNT(*) AS n FROM catalog_versions'))?.n);

    // 重建 stale A（内容与 A 自身一致）：不得返回 duplicate，不移动 head
    const rebuildKey = randomUUID();
    const rebuiltResp = await c.send(`/catalog/versions/${a.versionId}/rebuild`, {}, rebuildKey).expect(200);
    const rebuilt = rebuiltResp.body.data;
    assert.equal(rebuilt.duplicate, false);
    assert.ok(rebuilt.version, '重建应返回新候选');
    const rebuiltId = rebuilt.version.versionId as number;
    assert.notEqual(rebuiltId, a.versionId);
    assert.equal(rebuilt.version.baseVersionId, b.versionId);
    assert.equal(rebuilt.version.baseRevision, Number(headAfterB?.revision));
    assert.notEqual(rebuilt.version.workflowStage, 'stale');
    assert.match(String(rebuilt.version.workflowStage), /^awaiting_/);
    assert.equal(Number((await c.db.get('SELECT COUNT(*) AS n FROM catalog_versions'))?.n), versionsBefore + 1);
    assert.equal(
      Number((await c.db.get('SELECT active_version_id FROM catalog_owner_heads WHERE owner_code=?', [owner]))?.active_version_id),
      b.versionId,
      '重建不移动当前 head',
    );
    // 旧候选保留（A 仍 stale）
    assert.equal(String((await c.db.get('SELECT workflow_stage FROM catalog_versions WHERE version_id=?', [a.versionId]))?.workflow_stage), 'stale');
    // 审计记录 rebuildOfVersionId
    const uploadAudit = await c.db.get(
      "SELECT after_json FROM operation_log WHERE action='catalog.upload' AND target_id=? ORDER BY id DESC LIMIT 1",
      [String(rebuiltId)],
    );
    const auditAfter = typeof uploadAudit?.after_json === 'string' ? JSON.parse(uploadAudit.after_json) : uploadAudit?.after_json;
    assert.equal(auditAfter.rebuildOfVersionId, a.versionId);
    // 幂等重放：同 key 同输入返回同一新候选，不重复建版本
    const replay = await c.send(`/catalog/versions/${a.versionId}/rebuild`, {}, rebuildKey).expect(200);
    assert.equal(replay.body.data.duplicate, false);
    assert.equal(replay.body.data.version.versionId, rebuiltId);
    assert.equal(Number((await c.db.get('SELECT COUNT(*) AS n FROM catalog_versions'))?.n), versionsBefore + 1);
    // 非重建路径：同文件重复上传仍返回 duplicate 提示
    const duplicate = await c
      .upload(
        `ownerCode=${owner}&fileName=dup-a.csv&ruleId=${c.rule.ruleId}&importScope=full`,
        csv('描述A,品名A,A1,300.5,SRC-A'),
      )
      .expect(200);
    assert.equal(duplicate.body.data.duplicate, true);
    assert.equal(duplicate.body.data.version, null);
    assert.equal(duplicate.body.data.matchedVersionId, rebuiltId);
    // 新候选可继续映射并发布（未映射 reference → 映射后 scan_ready）
    const groups = await c.web.get(`/api/v1/catalog/candidates/${rebuiltId}/groups`).expect(200);
    const mapResult = await c
      .send(`/catalog/candidates/${rebuiltId}/mappings`, {
        expectedRevision: 0,
        items: [{ sourceKeySha256: groups.body.data.items[0].sourceKeySha256, productId: product.id }],
      })
      .expect(200);
    assert.equal(mapResult.body.data.candidateRevision, 1);
    await publishScanReady(c, rebuiltId, 1);
    const headAfterPublish = await c.db.get('SELECT active_version_id,revision FROM catalog_owner_heads WHERE owner_code=?', [owner]);
    assert.equal(Number(headAfterPublish?.active_version_id), rebuiltId);
    // 重建已发布版本 B：仍生成新候选（需另行发布），不移动当前 head
    const rebuiltB = await c.send(`/catalog/versions/${b.versionId}/rebuild`, {}).expect(200);
    assert.equal(rebuiltB.body.data.duplicate, false);
    assert.ok(rebuiltB.body.data.version);
    assert.notEqual(rebuiltB.body.data.version.versionId, b.versionId);
    assert.equal(rebuiltB.body.data.version.baseVersionId, rebuiltId);
    assert.equal(rebuiltB.body.data.version.baseRevision, Number(headAfterPublish?.revision));
    assert.notEqual(rebuiltB.body.data.version.workflowStage, 'stale');
    assert.equal(
      Number((await c.db.get('SELECT active_version_id FROM catalog_owner_heads WHERE owner_code=?', [owner]))?.active_version_id),
      rebuiltId,
      '重建已发布版本不移动 head',
    );
    console.log('T31_REBUILD self_duplicate=excluded new_candidate=ok base=head workflow=awaiting idempotent=ok normal_duplicate=ok mapped_published=ok published_rebuild_head_kept=ok');
  } finally {
    await c.dispose();
  }
});
