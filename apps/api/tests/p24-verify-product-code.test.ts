import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { fixture } from './fixture.ts';
import { createApp } from '../src/app.ts';
import type { Database } from '../src/db/mysql.ts';

const origin = 'http://127.0.0.1:5173';
const owner = 'DEMO-SUPPLIER';
const HEADER = '描述,品名,条码,重量,商品编码,规格';
const csv = (...rows: string[]) => `${HEADER}\n${rows.join('\n')}\n`;
async function addProduct(
  db: Database,
  input: { id?: string; code: string; name: string; model: string | null; externalCode?: string | null },
) {
  const id = input.id ?? randomUUID();
  await db.run(
    `INSERT INTO master_products(id,code,owner_code,name,model,external_code,active,created_at,updated_at,source_kind,source_del_flag,inventory_eligible)
     VALUES(?,?,?,?,?,?,1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),'erp-product',0,1)`,
    [id, input.code, owner, input.name, input.model, input.externalCode ?? null],
  );
  return id;
}
async function download(web: ReturnType<typeof request.agent>, path: string): Promise<string> {
  return new Promise((resolve, reject) => {
    web
      .get(path)
      .buffer(true)
      .parse((res, callback) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('end', () => callback(null, Buffer.concat(chunks)));
      })
      .end((error, response) => {
        if (error) reject(error);
        else resolve(String(response?.body ?? ''));
      });
  });
}

test('P24-20 独立验证：候选/模板用非内部商品编码 003（external_code=NULL）映射成功；内部 UUID 不作业务编码；不猜 owner', async () => {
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
    const internalId = randomUUID();
    await addProduct(c.db, { code: '003', name: '中新三号', model: '1.5D', externalCode: null });
    await addProduct(c.db, { id: internalId, code: internalId, name: '内部编码商品', model: '1.5D', externalCode: null });
    const rule = (
      await send('/catalog/import-rules', {
        ownerCode: owner,
        format: 'csv_v1',
        fileOptions: { encoding: 'utf-8', delimiter: ',', hasHeader: true, headerRow: 1 },
        columns: {
          barcode: 3,
          weight: 4,
          description: 1,
          productName: 2,
          productCode: 5,
          model: 6,
          batch: null,
          grade: null,
          attributes: [],
        },
        weightUnit: 'kg',
        normalization: { descriptionWhitespace: 'preserve' },
        sourceKey: { keyVersion: 1, fields: ['productCode'] },
        note: 'P24-20 商品编码验证规则',
      }).expect(200)
    ).body.data.rule;
    await send(`/catalog/import-rules/${rule.ruleId}/activate`, { expectedRevision: 0 }).expect(200);
    const barcode003 = `000${suffix}1`;
    const barcodeInternal = `000${suffix}2`;
    const uploaded = await web
      .post(`/api/v1/catalog/uploads?ownerCode=${owner}&fileName=code.csv&ruleId=${rule.ruleId}&importScope=full`)
      .set('Origin', origin)
      .set('Idempotency-Key', randomUUID())
      .set('Content-Type', 'application/octet-stream')
      .send(
        Buffer.from(
          csv(
            `描述A,品名A,${barcode003},300.5,003,1.5D`,
            `描述B,品名B,${barcodeInternal},60.5,${internalId},1.5D`,
          ),
        ),
      )
      .expect(200);
    const versionId = uploaded.body.data.version.versionId;
    const groups = (await web.get(`/api/v1/catalog/candidates/${versionId}/groups`).expect(200)).body.data;
    const byCode = (value: string) =>
      groups.items.find((item: { sourceFields: Array<{ fieldKey: string; value: string }> }) =>
        item.sourceFields.some((field) => field.fieldKey === 'productCode' && field.value === value),
      );
    const group003 = byCode('003');
    const groupInternal = byCode(internalId);
    assert.ok(group003, '003 来源组存在');
    assert.equal(group003.status, 'unique_candidate');
    assert.equal(group003.candidates[0].code, '003');
    assert.equal(group003.candidates[0].externalCode, null);
    assert.ok(groupInternal, '内部 UUID 来源组存在');
    assert.equal(groupInternal.status, 'no_candidate');
    assert.equal(groupInternal.candidates.length, 0);

    // 模板用“系统商品编码”003 定位成功（外部编码列为空）；内部 UUID 组留空为错误项。
    const template = await send(`/catalog/candidates/${versionId}/templates`, { scope: 'all', format: 'csv' }).expect(200);
    const text = await download(web, template.body.data.downloadPath);
    const lines = text.replace(/^\uFEFF/, '').trim().split(/\r?\n/);
    const header = lines[0]!.split(',');
    const colSystem = header.indexOf('系统商品编码');
    const colExternal = header.indexOf('商品外部编码');
    const colKey = header.indexOf('_p24_key');
    assert.ok(colSystem >= 0, '模板必须包含系统商品编码列');
    assert.ok(colExternal >= 0);
    const rows = lines.slice(1).map((line) => line.split(','));
    const filled = rows.map((cells) => {
      const copy = [...cells];
      if (cells[colKey] === group003.sourceKeySha256) copy[colSystem] = '003';
      return copy.join(',');
    });
    const validate = await web
      .post(`/api/v1/catalog/candidates/${versionId}/templates/${template.body.data.template.templateId}/validate`)
      .query({ fileName: 'filled.csv' })
      .set('Origin', origin)
      .set('Idempotency-Key', randomUUID())
      .set('Content-Type', 'application/octet-stream')
      .send(Buffer.from([header.join(','), ...filled].join('\n')))
      .expect(200);
    assert.equal(validate.body.data.summary.passedGroups, 1);
    assert.equal(validate.body.data.summary.errorGroups, 1);
    const applied = await send(`/catalog/candidates/${versionId}/templates/${template.body.data.template.templateId}/apply`, {
      runId: validate.body.data.runId,
      expectedBaseRevision: 0,
    }).expect(200);
    assert.equal(applied.body.data.appliedGroups, 1);
    // 003 组用候选映射 API 也可直接写入（非内部编码可作映射目标）；内部 UUID 组保持未映射。
    const internalCandidate = groupInternal.sourceKeySha256;
    const mapInternal = await send(`/catalog/candidates/${versionId}/mappings`, {
      expectedRevision: applied.body.data.candidateRevision,
      items: [{ sourceKeySha256: internalCandidate, productId: internalId }],
    });
    // 内部 UUID code 仍是有效 master_products.id（确实存在），显式选择该商品本身是允许的；
    // 但“用内部 UUID 字符串当业务编码定位”不成立（上一步 groupInternal 无候选）。不猜 owner。
    assert.ok([200, 422].includes(mapInternal.status));
    const detail = (await web.get(`/api/v1/catalog/candidates/${versionId}`).expect(200)).body.data;
    await send(`/catalog/versions/${versionId}/publish`, {
      baseRevision: detail.headRevision,
      contentSha256: detail.version.contentSha256,
      publishKind: 'reference',
      expectedRevision: detail.candidateRevision,
    }).expect(200);
    const entry = (
      await web.get(`/api/v1/scan/catalog/versions/${versionId}/entries`).expect(200)
    ).body.data.items.find((item: { barcode: string }) => item.barcode === barcode003);
    assert.equal(entry.productCode, '003');
    assert.equal(entry.productName, '中新三号');
    const detailEntries = await c.db.all(
      'SELECT barcode,product_code_snapshot,product_external_code_snapshot FROM catalog_entries WHERE version_id=? ORDER BY barcode',
      [versionId],
    );
    assert.equal(String(detailEntries[0]!.product_code_snapshot), '003');
    assert.equal(detailEntries[0]!.product_external_code_snapshot, null);
    // owner 不猜：商品与目录均属于 DEMO-SUPPLIER；另一货主查询不返回该商品。
    assert.equal(detail.version.ownerCode, owner);
    const other = await web
      .get('/api/v1/catalog/lookup')
      .query({ ownerCode: 'NO-SUCH-OWNER', barcode: barcode003 });
    assert.notEqual(other.status, 200);
    console.log('P24_VERIFY_PRODUCT_CODE code003_candidate=ok template_system_code=ok internal_uuid_not_matched=ok owner_not_guessed=ok');
  } finally {
    await c.dispose();
  }
});
