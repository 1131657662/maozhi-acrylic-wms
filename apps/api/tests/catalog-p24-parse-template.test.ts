import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import ExcelJS from 'exceljs';
import { fixture } from './fixture.ts';
import { createApp } from '../src/app.ts';
import { parseP24CatalogFile, previewP24CatalogFile } from '../src/features/catalog/p24/parse.ts';
import { sourceKeyDefinitionSha256 } from '../src/features/catalog/p24/source.ts';
import { matchCandidateProducts, resolveTemplateTarget, type ProductRecord } from '../src/features/catalog/p24/products.ts';

const origin = 'http://127.0.0.1:5173';
const owner = 'DEMO-SUPPLIER';
const sha = (c: string) => c.repeat(64);

function csvRule(overrides: Record<string, unknown> = {}) {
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
    ...overrides,
  };
}

function parseRule(overrides: Record<string, unknown> = {}) {
  const base = csvRule(overrides);
  return {
    format: base.format as 'xlsx_v1' | 'csv_v1' | 'delimited_txt_v1',
    fileOptions: base.fileOptions as never,
    columns: base.columns as never,
    weightUnit: base.weightUnit as never,
    normalization: base.normalization as never,
    sourceKey: base.sourceKey as never,
  };
}

test('P24 解析：XLSX/CSV 文本条码保留前导零、数值重量、公式/宏拒绝、十进制 100g 精度与单位守卫、CSV 引号换行', async () => {
  // CSV：前导零保留、100g 精度（kg 0.1 位）与十进制解析
  const csv = '描述,品名,条码,重量,商品编码,规格\n描述A,品名A,000123,300.5,EXT-A,1.5D\n描述B,品名B,000124,60.5,EXT-B,\n';
  const parsed = await parseP24CatalogFile({ fileName: 'a.csv', bytes: Buffer.from(csv), rule: parseRule() });
  assert.equal(parsed.length, 2);
  assert.equal(parsed[0]!.barcode, '000123');
  assert.equal(parsed[0]!.weightGrams, 300500);
  assert.equal(parsed[0]!.rawWeightValue, '300.5');
  assert.equal(parsed[0]!.weightUnit, 'kg');
  assert.equal(parsed[1]!.weightGrams, 60500);
  assert.equal(parsed[0]!.sourceSpec, '描述A');
  // 来源键结构化：EXT-A 两行同组，按字段值+规范化计算
  const keyDefSha = sourceKeyDefinitionSha256(parseRule().sourceKey as never, parseRule().normalization as never);
  assert.equal(keyDefSha.length, 64);
  const dup = await parseP24CatalogFile({
    fileName: 'dup.csv',
    bytes: Buffer.from('描述,品名,条码,重量,商品编码,规格\nA,A,000123,300.5,EXT-A,\nA,A,000123,300.5,EXT-A,\n'),
    rule: parseRule(),
  }).catch((error) => error);
  assert.equal((dup as { code?: string }).code, 'CATALOG_IMPORT_INVALID');

  // 300.55 kg 精度不合格（禁止舍入）
  const precision = await parseP24CatalogFile({
    fileName: 'bad.csv',
    bytes: Buffer.from('描述,品名,条码,重量,商品编码,规格\nA,A,0001,300.55,EXT-A,\n'),
    rule: parseRule(),
  }).catch((error) => error);
  assert.equal((precision as { code?: string }).code, 'CATALOG_IMPORT_INVALID');
  const precisionData = (precision as { data?: { errors?: Array<{ reason: string }> } }).data;
  assert.match(precisionData?.errors?.[0]?.reason ?? '', /精度/);

  // 单位未确认：允许保留草稿——不换算、不猜单位，原始重量按文本保留；精度（100g）暂不判定
  const unknownUnit = await parseP24CatalogFile({
    fileName: 'a.csv',
    bytes: Buffer.from(csv),
    rule: parseRule({ weightUnit: null }),
  });
  assert.equal(unknownUnit.length, 2);
  assert.equal(unknownUnit[0]!.weightGrams, null);
  assert.equal(unknownUnit[0]!.weightUnit, null);
  assert.equal(unknownUnit[0]!.rawWeightValue, '300.5');
  const draftPrecision = await parseP24CatalogFile({
    fileName: 'p.csv',
    bytes: Buffer.from('描述,品名,条码,重量,商品编码,规格\nA,A,0001,300.55,EXT-A,\n'),
    rule: parseRule({ weightUnit: null }),
  });
  assert.equal(draftPrecision[0]!.weightGrams, null);
  assert.equal(draftPrecision[0]!.rawWeightValue, '300.55');
  // 语法非法/零/负重量在单位未确认时仍拒绝
  for (const bad of ['0', '-1', 'abc', '1e3']) {
    const rejected = await parseP24CatalogFile({
      fileName: 'bad.csv',
      bytes: Buffer.from(`描述,品名,条码,重量,商品编码,规格\nA,A,0001,${bad},EXT-A,\n`),
      rule: parseRule({ weightUnit: null }),
    }).catch((error) => error);
    assert.equal((rejected as { code?: string }).code, 'CATALOG_IMPORT_INVALID', `重量 ${bad} 仍须拒绝`);
  }

  // 宏/不支持格式
  const macro = await parseP24CatalogFile({
    fileName: 'a.xlsm',
    bytes: Buffer.from('x'),
    rule: parseRule({ format: 'xlsx_v1' }),
  }).catch((error) => error);
  assert.equal((macro as { code?: string }).code, 'CATALOG_FILE_UNSUPPORTED');

  // TXT 明确分隔符（tab）与 CSV 引号/换行
  const txt = await parseP24CatalogFile({
    fileName: 'a.txt',
    bytes: Buffer.from('描述\t品名\t0009\t300.5\tEXT-A\n'),
    rule: parseRule({
      format: 'delimited_txt_v1',
      fileOptions: { sheetName: null, hasHeader: false, headerRow: null, encoding: 'utf-8', delimiter: '\t' },
    }),
  });
  assert.equal(txt[0]!.barcode, '0009');
  // 旧 whitespace_txt_v1 只读/纯解析（A01/A02 样本链）：整段描述（含空格）保留为一个来源字段，单位未确认保留草稿
  const whitespace = await parseP24CatalogFile({
    fileName: 'sample.txt',
    bytes: Buffer.from('腈纶 1.5D 纤维 A 描述 000123 60.5\n腈纶 1.5D 纤维 A 描述 000124 61\n腈纶 3D 纤维 B 描述 000125 62.5\n'),
    rule: parseRule({
      format: 'whitespace_txt_v1',
      fileOptions: { sheetName: null, hasHeader: false, headerRow: null, encoding: 'utf-8', delimiter: null },
      columns: {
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
      sourceKey: { keyVersion: 1, fields: ['description'] },
      weightUnit: null,
    }),
  });
  assert.equal(whitespace.length, 3);
  assert.equal(whitespace[0]!.sourceFields.description, '腈纶 1.5D 纤维 A 描述');
  assert.equal(whitespace[0]!.barcode, '000123');
  assert.equal(whitespace[0]!.rawWeightValue, '60.5');
  assert.equal(whitespace[0]!.weightGrams, null);
  assert.equal(new Set(whitespace.map((row) => row.sourceGroupKey)).size, 2);
  assert.equal(new Set(whitespace.map((row) => row.barcode)).size, 3);
  const quoted = await parseP24CatalogFile({
    fileName: 'q.csv',
    bytes: Buffer.from('描述,品名,条码,重量,商品编码,规格\n"多行\n描述,含逗号",品名,0010,300.5,EXT-A,\n'),
    rule: parseRule(),
  });
  assert.equal(quoted.length, 1);
  assert.match(quoted[0]!.sourceFields.description ?? '', /多行\n描述,含逗号/);

  // XLSX：工作表/表头/列角色；文本前导零、数值重量；公式单元格拒绝
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('目录');
  sheet.addRow(['描述', '品名', '条码', '重量', '编码', '规格']);
  sheet.addRow(['描述A', '品名A', '000123', 300.5, 'EXT-A', '1.5D']);
  const bytes = Buffer.from((await workbook.xlsx.writeBuffer()) as ArrayBuffer);
  const xlsxRule = parseRule({
    format: 'xlsx_v1',
    fileOptions: { sheetName: '目录', hasHeader: true, headerRow: 1, encoding: null, delimiter: null },
  });
  const preview = await previewP24CatalogFile({ fileName: 'a.xlsx', bytes, rule: xlsxRule });
  assert.equal(preview.rows.length, 1);
  assert.equal(preview.rows[0]!.barcode, '000123');
  assert.equal(preview.rows[0]!.weightGrams, 300500);
  assert.equal(preview.groupCount, 1);

  const formulaBook = new ExcelJS.Workbook();
  const formulaSheet = formulaBook.addWorksheet('目录');
  formulaSheet.addRow(['描述', '品名', '条码', '重量', '编码', '规格']);
  formulaSheet.addRow(['描述A', '品名A', { formula: '"000"&"123"', result: '000123' } as never, 300.5, 'EXT-A', '']);
  const formulaBytes = Buffer.from((await formulaBook.xlsx.writeBuffer()) as ArrayBuffer);
  const formulaError = await parseP24CatalogFile({ fileName: 'f.xlsx', bytes: formulaBytes, rule: xlsxRule }).catch(
    (error) => error,
  );
  assert.equal((formulaError as { code?: string }).code, 'CATALOG_IMPORT_INVALID');
  assert.match((formulaError as { message?: string }).message ?? '', /公式/);
});

test('P24 商品候选与模板目标：空规格只匹配空规格、编码与名称两法一致/矛盾、跨货主/停用拒绝', () => {
  const products: ProductRecord[] = [
    { id: 'p1', code: 'C1', name: '商品甲', model: null, externalCode: 'E1', ownerCode: owner, active: true, deleted: false },
    { id: 'p2', code: 'C2', name: '商品甲', model: '1.5D', externalCode: 'E2', ownerCode: owner, active: true, deleted: false },
    { id: 'p3', code: 'C3', name: '停用商品', model: null, externalCode: 'E3', ownerCode: owner, active: false, deleted: false },
    { id: 'p4', code: 'C4', name: '其他货主商品', model: null, externalCode: 'E4', ownerCode: 'OTHER', active: true, deleted: false },
  ];
  // 空规格精确匹配空规格：名称命中 p1；显式空 model 同理；不误配 p2
  assert.equal(matchCandidateProducts(products, { productName: '商品甲', model: '' }).products[0]?.id, 'p1');
  assert.equal(matchCandidateProducts(products, { productName: '商品甲' }).products.length, 2);
  // 规格非空精确命中 p2
  assert.equal(matchCandidateProducts(products, { productName: '商品甲', model: '1.5D' }).products[0]?.id, 'p2');
  // 稳定编码精确命中 p1
  assert.equal(matchCandidateProducts(products, { productCode: 'E1' }).products[0]?.id, 'p1');
  // 编码与名称指向不同商品 → 歧义（不自动选）
  assert.equal(matchCandidateProducts(products, { productCode: 'E1', productName: '商品甲', model: '1.5D' }).products.length, 2);
  // 模板：空规格只匹配空规格；两法同时填写必须一致
  assert.equal(resolveTemplateTarget(products, owner, { externalCode: null, name: '商品甲', model: null }).ok, true);
  const mismatch = resolveTemplateTarget(products, owner, { externalCode: 'E2', name: '商品甲', model: null });
  assert.equal(mismatch.ok, false);
  if (!mismatch.ok) assert.equal(mismatch.code, 'CATALOG_TEMPLATE_CONFLICT');
  // 跨货主 / 停用 / 不存在分项拒绝
  const cross = resolveTemplateTarget(products, owner, { externalCode: 'E4', name: null, model: null });
  assert.equal(cross.ok, false);
  if (!cross.ok) assert.match(cross.reason, /其他货主/);
  const inactive = resolveTemplateTarget(products, owner, { externalCode: 'E3', name: null, model: null });
  assert.equal(inactive.ok, false);
  if (!inactive.ok) assert.match(inactive.reason, /停用/);
  const missing = resolveTemplateTarget(products, owner, { externalCode: 'NOPE', name: null, model: null });
  assert.equal(missing.ok, false);
  const empty = resolveTemplateTarget(products, owner, { externalCode: '', name: '', model: '' });
  assert.equal(empty.ok, false);
  if (!empty.ok) assert.equal(empty.code, 'CATALOG_TEMPLATE_TARGET_REQUIRED');
});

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
  const send = (path: string, body: object, key = randomUUID()) =>
    web.post(`/api/v1${path}`).set('Origin', origin).set('Idempotency-Key', key).send(body);
  const upload = (query: string, bytes: Buffer | string, key = randomUUID()) =>
    web
      .post(`/api/v1/catalog/uploads?${query}`)
      .set('Origin', origin)
      .set('Idempotency-Key', key)
      .set('Content-Type', 'application/octet-stream')
      .send(typeof bytes === 'string' ? Buffer.from(bytes) : bytes);
  const createRule = async (input = csvRule()) => {
    const created = await send('/catalog/import-rules', input);
    assert.equal(created.status, 200, JSON.stringify(created.body));
    const rule = created.body.data.rule;
    await send(`/catalog/import-rules/${rule.ruleId}/activate`, { expectedRevision: 0 }).expect(200);
    return rule;
  };
  return { ...c, web, send, upload, products, createRule };
}

const CSV_HEADER = '描述,品名,条码,重量,商品编码,规格';
const csv = (...rows: string[]) => `${CSV_HEADER}\n${rows.join('\n')}\n`;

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

test('P24 模板：同组不同目标全冲突、重复行合并、空目标不清空、硬上下文过期、错误清单与错误补丁、修订变化后可重新校验应用', async () => {
  const c = await setup();
  try {
    const rule = await c.createRule();
    const uploaded = await c
      .upload(
        `ownerCode=${owner}&fileName=groups.csv&ruleId=${rule.ruleId}&importScope=full`,
        csv(
          '描述A,品名A,001,300.5,EXT-A,',
          '描述A,品名A,002,301,EXT-A,',
          '描述B,品名B,003,60.5,EXT-B,',
          '描述C,品名C,004,60.5,EXT-X,',
        ),
      )
      .expect(200);
    const versionId = uploaded.body.data.version.versionId;
    const template = await c.send(`/catalog/candidates/${versionId}/templates`, { scope: 'pending', format: 'csv' }).expect(200);
    assert.equal(template.body.data.template.rowCount, 3);
    const text = await download(c.web, template.body.data.downloadPath);
    const lines = text.replace(/^\uFEFF/, '').trim().split(/\r?\n/);
    const header = lines[0]!.split(',');
    const targetCol = header.indexOf('商品外部编码');
    const keyCol = header.indexOf('_p24_key');
    const ctxCol = header.indexOf('_p24_ctx');
    const rows = lines.slice(1).map((line) => line.split(','));
    const rowA = rows.find((cells) => cells[header.indexOf('来源编码')] === 'EXT-A')!;
    const rowB = rows.find((cells) => cells[header.indexOf('来源编码')] === 'EXT-B')!;
    const rowC = rows.find((cells) => cells[header.indexOf('来源编码')] === 'EXT-X')!;
    // 同组不同目标（A 组两行不同目标）→ 全部冲突；B 组重复相同行 → 合并一次；C 组空目标 → 错误且不清空
    const conflictRowA = [...rowA];
    conflictRowA[targetCol] = 'EXT-B';
    const duplicateB = [...rowB];
    duplicateB[targetCol] = 'EXT-B';
    const filled = [
      header.join(','),
      rowA.map((cell, index) => (index === targetCol ? 'EXT-A' : cell)).join(','),
      conflictRowA.join(','),
      duplicateB.join(','),
      rowB.map((cell, index) => (index === targetCol ? 'EXT-B' : cell)).join(','),
      rowC.join(','),
    ];
    const validate = await c.web
      .post(`/api/v1/catalog/candidates/${versionId}/templates/${template.body.data.template.templateId}/validate`)
      .query({ fileName: 'filled.csv' })
      .set('Origin', origin)
      .set('Idempotency-Key', randomUUID())
      .set('Content-Type', 'application/octet-stream')
      .send(Buffer.from(filled.join('\n')))
      .expect(200);
    const run = validate.body.data;
    assert.equal(run.summary.totalRows, 5);
    assert.equal(run.summary.uniqueGroups, 3);
    assert.equal(run.summary.conflictGroups, 1);
    assert.equal(run.summary.passedGroups, 1);
    assert.equal(run.summary.passedBarcodes, 1);
    assert.equal(run.summary.errorGroups, 1);
    assert.equal(run.summary.duplicateRows, 1);
    assert.equal(run.errors[0].code, 'CATALOG_TEMPLATE_TARGET_REQUIRED');
    assert.equal(run.conflicts[0].sourceKeySha256, rowA[keyCol]);
    assert.equal(run.canApply, true);
    // 错误清单 JSON 与补丁文件
    const errorsJson = await c.web
      .get(`/api/v1/catalog/candidates/${versionId}/template-runs/${run.runId}/errors`)
      .expect(200);
    assert.equal(errorsJson.body.data.errors.length, 1);
    assert.equal(errorsJson.body.data.conflicts.length, 1);
    const patchBuffer = await c.web
      .get(`/api/v1/catalog/candidates/${versionId}/template-runs/${run.runId}/errors`)
      .query({ format: 'csv' })
      .buffer(true)
      .parse((res, cb) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('end', () => cb(null, Buffer.concat(chunks)));
      })
      .expect(200);
    assert.match(String(patchBuffer.body), /错误原因/);
    // 应用只写通过项（B 组），冲突/错误组保持未映射
    const apply = await c
      .send(`/catalog/candidates/${versionId}/templates/${template.body.data.template.templateId}/apply`, {
        runId: run.runId,
        expectedBaseRevision: 0,
      })
      .expect(200);
    assert.equal(apply.body.data.appliedGroups, 1);
    assert.equal(apply.body.data.appliedBarcodes, 1);
    assert.equal(apply.body.data.candidateRevision, 1);
    const afterApply = await c.web.get(`/api/v1/catalog/candidates/${versionId}`).expect(200);
    assert.equal(afterApply.body.data.counts.mappedGroups, 1);
    assert.equal(afterApply.body.data.counts.unmappedBarcodes, 3);
    assert.equal(afterApply.body.data.version.sourceSnapshotSha256, uploaded.body.data.version.sourceSnapshotSha256);
    // 同一模板上下文仍有效：仅候选修订变化，重新校验后可用（不要求重下模板）
    const secondValidate = await c.web
      .post(`/api/v1/catalog/candidates/${versionId}/templates/${template.body.data.template.templateId}/validate`)
      .query({ fileName: 'filled2.csv' })
      .set('Origin', origin)
      .set('Idempotency-Key', randomUUID())
      .set('Content-Type', 'application/octet-stream')
      .send(
        Buffer.from(
          [
            header.join(','),
            rowC.map((cell, index) => (index === targetCol ? 'EXT-A' : cell)).join(','),
          ].join('\n'),
        ),
      )
      .expect(200);
    assert.equal(secondValidate.body.data.baseRevision, 1);
    assert.equal(secondValidate.body.data.summary.passedGroups, 1);
    const secondApply = await c
      .send(`/catalog/candidates/${versionId}/templates/${template.body.data.template.templateId}/apply`, {
        runId: secondValidate.body.data.runId,
        expectedBaseRevision: 1,
      })
      .expect(200);
    assert.equal(secondApply.body.data.candidateRevision, 2);
    assert.equal(secondApply.body.data.counts.mappedGroups, 2);
    // 硬上下文过期（货主/模板记录不符）→ 409 CATALOG_TEMPLATE_STALE
    const stale = [...filled];
    const staleRow = rowC.map((cell, index) => (index === ctxCol ? `p24-template-v1|OTHER|${sha('a')}|${sha('b')}|p24-map-v1|${randomUUID()}` : cell));
    stale.push(staleRow.join(','));
    const staleResult = await c.web
      .post(`/api/v1/catalog/candidates/${versionId}/templates/${template.body.data.template.templateId}/validate`)
      .query({ fileName: 'stale.csv' })
      .set('Origin', origin)
      .set('Idempotency-Key', randomUUID())
      .set('Content-Type', 'application/octet-stream')
      .send(Buffer.from(stale.join('\n')))
      .expect(409);
    assert.equal(staleResult.body.code, 'CATALOG_TEMPLATE_STALE');
    console.log('P24_TEMPLATE conflict=ok duplicate=ok empty=ok patch=ok stale=ok revalidate_apply=ok');
  } finally {
    await c.dispose();
  }
});

test('P24 发布门禁与规则失效：参考发布允许未映射、扫码可用拒绝未映射、规则被取代后候选不可发布、XLSX 上传闭环', async () => {
  const c = await setup();
  try {
    // XLSX 上传（工作表/表头/文本前导零/数值重量/稳定编码）
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('目录');
    sheet.addRow(['描述', '品名', '条码', '重量', '商品编码', '规格']);
    sheet.addRow(['描述A', '品名A', '000123', 300.5, 'EXT-A', '1.5D']);
    sheet.addRow(['描述Z', '品名Z', '000124', 61, 'EXT-Z', '']);
    // 注意：当前规则为 CSV 格式；另建 XLSX 规则并启用（列/来源键等价）
    const xlsxRuleInput = {
      ...csvRule(),
      format: 'xlsx_v1',
      fileOptions: { sheetName: '目录', hasHeader: true, headerRow: 1, encoding: null, delimiter: null },
    };
    const created2 = await c.send('/catalog/import-rules', xlsxRuleInput).expect(200);
    await c
      .send(`/catalog/import-rules/${created2.body.data.rule.ruleId}/activate`, {
        expectedRevision: 0,
        confirmEquivalent: true,
      })
      .expect(200);
    const xlsxBytes = Buffer.from((await workbook.xlsx.writeBuffer()) as ArrayBuffer);
    const uploaded = await c
      .upload(
        `ownerCode=${owner}&fileName=dir.xlsx&ruleId=${created2.body.data.rule.ruleId}&importScope=full`,
        xlsxBytes,
      )
      .expect(200);
    const versionId = uploaded.body.data.version.versionId;
    assert.equal(uploaded.body.data.version.entryCount, 2);
    assert.equal(uploaded.body.data.mappedCount, 0);
    const detail = await c.web.get(`/api/v1/catalog/candidates/${versionId}`).expect(200);
    assert.equal(detail.body.data.counts.uniqueCandidateGroups, 1);
    assert.equal(detail.body.data.counts.noCandidateGroups, 1);
    assert.equal(detail.body.data.readiness.reference.eligible, true);
    assert.equal(detail.body.data.readiness.scanReady.eligible, false);
    // 参考发布允许未映射
    const refPublish = await c
      .send(`/catalog/versions/${versionId}/publish`, {
        baseRevision: detail.body.data.headRevision,
        contentSha256: detail.body.data.version.contentSha256,
        publishKind: 'reference',
        expectedRevision: 0,
      })
      .expect(200);
    assert.equal(refPublish.body.data.publishKind, 'reference');
    assert.equal(refPublish.body.data.mappedCount, 0);
    assert.equal(refPublish.body.data.unmappedCount, 2);
    const manifest = await c.web.get('/api/v1/scan/catalog/manifest').query({ ownerCode: owner }).expect(200);
    assert.equal(manifest.body.data.publishKind, 'reference');
    assert.equal(manifest.body.data.unmappedCount, 2);
    // lookup 未映射不成功；product 为空、mappingStatus=unmapped
    const lookup = await c.web.get('/api/v1/catalog/lookup').query({ ownerCode: owner, barcode: '000123' }).expect(200);
    assert.equal(lookup.body.data.attribution, 'unmapped');
    assert.equal(lookup.body.data.mappingStatus, 'unmapped');
    assert.equal(lookup.body.data.product, null);

    // 新上传（增量新增一个未映射码）→ 全量映射前扫码可用发布被拒
    const wb2 = new ExcelJS.Workbook();
    const s2 = wb2.addWorksheet('目录');
    s2.addRow(['描述', '品名', '条码', '重量', '商品编码', '规格']);
    s2.addRow(['描述Z', '品名Z', '000125', 61, 'EXT-Z', '']);
    const inc = await c
      .upload(
        `ownerCode=${owner}&fileName=inc2.xlsx&ruleId=${created2.body.data.rule.ruleId}&importScope=incremental`,
        Buffer.from((await wb2.xlsx.writeBuffer()) as ArrayBuffer),
      )
      .expect(200);
    const incVersion = inc.body.data.version.versionId;
    const incDetail = await c.web.get(`/api/v1/catalog/candidates/${incVersion}`).expect(200);
    assert.equal(incDetail.body.data.counts.totalBarcodes, 3);
    assert.equal(incDetail.body.data.readiness.scanReady.eligible, false);
    const scanRejected = await c
      .send(`/catalog/versions/${incVersion}/publish`, {
        baseRevision: incDetail.body.data.headRevision,
        contentSha256: incDetail.body.data.version.contentSha256,
        publishKind: 'scan_ready',
        expectedRevision: 0,
      })
      .expect(422);
    assert.equal(scanRejected.body.code, 'CATALOG_SCAN_NOT_READY');

    // 规则被取代后候选不可发布
    const third = await c
      .send('/catalog/import-rules', {
        ...xlsxRuleInput,
        note: '替换规则',
        normalization: { descriptionWhitespace: 'trim' },
      })
      .expect(200);
    const thirdRule = third.body.data.rule;
    await c
      .send(`/catalog/import-rules/${thirdRule.ruleId}/activate`, {
        expectedRevision: 1,
        confirmEquivalent: true,
      })
      .expect(200);
    const ruleBlocked = await c
      .send(`/catalog/versions/${incVersion}/publish`, {
        baseRevision: incDetail.body.data.headRevision,
        contentSha256: incDetail.body.data.version.contentSha256,
        publishKind: 'reference',
        expectedRevision: 0,
      })
      .expect(409);
    assert.equal(ruleBlocked.body.code, 'CATALOG_RULE_INACTIVE');
    // 解析失败/中断任务持久化：失败任务可按幂等键查询（含错误定位），重放同键保持失败不重复建任务
    const failKey = randomUUID();
    const failedUpload = await c
      .upload(
        `ownerCode=${owner}&fileName=bad.xlsx&ruleId=${thirdRule.ruleId}&importScope=full`,
        Buffer.from('not-an-xlsx'),
        failKey,
      )
      .expect(422);
    assert.equal(failedUpload.body.code, 'CATALOG_IMPORT_INVALID');
    const failedTask = await c.web.get(`/api/v1/catalog/uploads/${failKey}`).expect(200);
    assert.equal(failedTask.body.data.task.status, 'failed');
    assert.ok(failedTask.body.data.task.error.errors.length > 0);
    const failedReplay = await c
      .upload(
        `ownerCode=${owner}&fileName=bad.xlsx&ruleId=${thirdRule.ruleId}&importScope=full`,
        Buffer.from('not-an-xlsx'),
        failKey,
      )
      .expect(422);
    assert.equal(failedReplay.body.code, 'CATALOG_IMPORT_INVALID');
    assert.equal(
      Number((await c.db.get('SELECT COUNT(*) AS n FROM catalog_import_tasks WHERE idempotency_key=?', [failKey]))?.n),
      1,
    );
    console.log('P24_GATES reference_unmapped=ok scan_ready_unmapped=rejected rule_superseded=blocked xlsx_upload=ok');
  } finally {
    await c.dispose();
  }
});

test('P24 单位未确认：保留候选草稿（不换算/不猜单位），映射与模板可用，发布拒绝；补单位后重建并发布成功', async () => {
  const c = await setup();
  try {
    const rule = await c.createRule(csvRule({ weightUnit: null }));
    const draftKey = randomUUID();
    const uploaded = await c
      .upload(
        `ownerCode=${owner}&fileName=draft.csv&ruleId=${rule.ruleId}&importScope=full`,
        csv('描述A,品名A,001,300.5,EXT-A,', '描述B,品名B,002,60.5,EXT-B,'),
        draftKey,
      )
      .expect(200);
    const draftVersion = uploaded.body.data.version.versionId;
    assert.equal(uploaded.body.data.version.entryCount, 2);
    assert.equal(uploaded.body.data.version.workflowStage, 'awaiting_mapping');
    // 原始重量按文本保存；不换算、不猜单位
    const rawEntries = await c.db.all(
      'SELECT barcode,weight_grams,weight_tonnes,weight_unit,raw_weight_value,raw_weight_kg FROM catalog_entries WHERE version_id=? ORDER BY barcode',
      [draftVersion],
    );
    assert.equal(rawEntries.length, 2);
    for (const entry of rawEntries) {
      assert.equal(entry.weight_grams, null);
      assert.equal(entry.weight_tonnes, null);
      assert.equal(entry.weight_unit, null);
      assert.ok(String(entry.raw_weight_value).length > 0);
      assert.equal(String(entry.raw_weight_kg), String(entry.raw_weight_value));
    }
    assert.equal(rawEntries[0]!.raw_weight_value, '300.5');
    assert.equal(rawEntries[1]!.raw_weight_value, '60.5');
    // 候选详情/来源组仍可用；参考与扫码可用发布均被重量未确认阻断
    const detail = await c.web.get(`/api/v1/catalog/candidates/${draftVersion}`).expect(200);
    assert.equal(detail.body.data.counts.totalGroups, 2);
    assert.equal(detail.body.data.counts.uniqueCandidateGroups, 2);
    assert.equal(detail.body.data.readiness.reference.eligible, false);
    assert.ok(
      detail.body.data.readiness.reference.blockers.some((blocker: { code: string }) => blocker.code === 'CATALOG_WEIGHT_UNIT_UNKNOWN'),
    );
    assert.ok(
      detail.body.data.readiness.scanReady.blockers.some((blocker: { code: string }) => blocker.code === 'CATALOG_WEIGHT_UNIT_UNKNOWN'),
    );
    const groups = await c.web.get(`/api/v1/catalog/candidates/${draftVersion}/groups`).expect(200);
    assert.equal(groups.body.data.total, 2);
    // 映射草稿与模板生成仍可工作（不依赖重量）
    const mapped = await c
      .send(`/catalog/candidates/${draftVersion}/mappings`, {
        expectedRevision: 0,
        items: groups.body.data.items.map((item: { sourceKeySha256: string; candidates: Array<{ id: string }> }) => ({
          sourceKeySha256: item.sourceKeySha256,
          productId: item.candidates[0]!.id,
        })),
      })
      .expect(200);
    assert.equal(mapped.body.data.candidateRevision, 1);
    assert.equal(mapped.body.data.counts.mappedGroups, 2);
    const template = await c
      .send(`/catalog/candidates/${draftVersion}/templates`, { scope: 'all', format: 'csv' })
      .expect(200);
    assert.equal(template.body.data.template.rowCount, 2);
    const templateText = await download(c.web, template.body.data.downloadPath);
    assert.match(templateText, /_p24_ctx/);
    // 发布（参考与扫码可用）均拒绝重量未确认
    const detailAfterMap = await c.web.get(`/api/v1/catalog/candidates/${draftVersion}`).expect(200);
    for (const publishKind of ['reference', 'scan_ready']) {
      const rejected = await c
        .send(`/catalog/versions/${draftVersion}/publish`, {
          baseRevision: detailAfterMap.body.data.headRevision,
          contentSha256: detailAfterMap.body.data.version.contentSha256,
          publishKind,
          expectedRevision: 1,
        })
        .expect(422);
      assert.equal(rejected.body.code, 'CATALOG_WEIGHT_UNIT_UNKNOWN');
    }
    assert.equal((await c.db.get('SELECT active_version_id FROM catalog_owner_heads WHERE owner_code=?', [owner]))?.active_version_id !== draftVersion, true);
    // 管理员确认单位：新建同来源键规则并启用（仅单位变化需确认等价）；旧草稿不变
    const unitRule = (await c.send('/catalog/import-rules', csvRule({ weightUnit: 'kg' })).expect(200)).body.data.rule;
    await c
      .send(`/catalog/import-rules/${unitRule.ruleId}/activate`, { expectedRevision: 1, confirmEquivalent: true })
      .expect(200);
    // 重建候选：按当前生效规则（已确认 kg）重新解析原始文件 → 重量换算为精确克重
    const rebuilt = await c
      .send(`/catalog/versions/${draftVersion}/rebuild`, {}, randomUUID())
      .expect(200);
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
    // 旧草稿保持原样（未改写）
    const oldDraftEntries = await c.db.all('SELECT weight_grams,weight_tonnes FROM catalog_entries WHERE version_id=?', [draftVersion]);
    assert.ok(oldDraftEntries.every((entry) => entry.weight_grams === null && entry.weight_tonnes === null));
    // 重建候选完成映射并发布扫码可用
    const rebuiltDetail = await c.web.get(`/api/v1/catalog/candidates/${rebuiltVersion}`).expect(200);
    assert.equal(rebuiltDetail.body.data.readiness.reference.eligible, true);
    const rebuiltGroups = await c.web.get(`/api/v1/catalog/candidates/${rebuiltVersion}/groups`).expect(200);
    const rebuiltMapped = await c
      .send(`/catalog/candidates/${rebuiltVersion}/mappings`, {
        expectedRevision: 0,
        items: rebuiltGroups.body.data.items.map((item: { sourceKeySha256: string; candidates: Array<{ id: string }> }) => ({
          sourceKeySha256: item.sourceKeySha256,
          productId: item.candidates[0]!.id,
        })),
      })
      .expect(200);
    const rebuiltReady = await c.web.get(`/api/v1/catalog/candidates/${rebuiltVersion}`).expect(200);
    assert.equal(rebuiltReady.body.data.readiness.scanReady.eligible, true);
    const published = await c
      .send(`/catalog/versions/${rebuiltVersion}/publish`, {
        baseRevision: rebuiltReady.body.data.headRevision,
        contentSha256: rebuiltReady.body.data.version.contentSha256,
        publishKind: 'scan_ready',
        expectedRevision: rebuiltMapped.body.data.candidateRevision,
      })
      .expect(200);
    assert.equal(published.body.data.publishKind, 'scan_ready');
    assert.equal(published.body.data.mappedCount, 2);
    const manifest = await c.web.get('/api/v1/scan/catalog/manifest').query({ ownerCode: owner }).expect(200);
    assert.equal(manifest.body.data.publishKind, 'scan_ready');
    assert.equal(manifest.body.data.versionId, rebuiltVersion);
    const lookup = await c.web.get('/api/v1/catalog/lookup').query({ ownerCode: owner, barcode: '001' }).expect(200);
    assert.equal(lookup.body.data.entry.weightGrams, 300500);
    console.log('P24_WEIGHT_DRAFT unknown_unit=ok raw_saved=ok publish_blocked=ok unit_confirmed=ok rebuild_publish=ok');
  } finally {
    await c.dispose();
  }
});
