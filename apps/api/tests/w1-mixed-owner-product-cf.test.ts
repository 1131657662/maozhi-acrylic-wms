import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { fixture, actor } from './fixture.ts';
import { createMasterItem } from '../src/features/master-data/service.ts';
import { createCustomField } from '../src/features/custom-fields/service.ts';
import { settleCustomFieldBackfill } from '../src/features/custom-fields/backfill.ts';
import { saveOwnerCapability } from '../src/features/owner-capability/service.ts';
import type { Database } from '../src/db/mysql.ts';

const ownerA = 'DEMO-SUPPLIER';
const ownerB = 'W1-OWNER-B';
const ownerC = 'W1-OWNER-C';
const ownerD = 'W1-OWNER-D';
const ownerE = 'W1-OWNER-E';
const origin = 'http://127.0.0.1:5173';
const ACTOR = { username: actor.username, traceId: 'w1-test', channel: 'web' as const };

function capabilityConfig(fields: { fieldKey: string; visible: boolean; searchable: boolean }[]) {
  return {
    product: {
      fields: fields.map((field) => ({
        ...field,
        required: false,
        exportable: field.visible,
        sortOrder: 50,
      })),
      search: { resultFields: ['name', 'model'] },
    },
  };
}

async function configureOwner(
  db: Database,
  ownerCode: string,
  fields: { fieldKey: string; visible: boolean; searchable: boolean }[],
) {
  await saveOwnerCapability(db, {
    ownerCode,
    input: { config: capabilityConfig(fields), note: null, baseRevision: 0 },
    key: randomUUID(),
    actor: ACTOR,
  });
}

async function addOwner(db: Database, code: string, name: string) {
  await db.run(
    `INSERT INTO master_owners(code,name,active,created_at,updated_at,source_del_flag,is_default)
     VALUES(?,?,1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),0,0)`,
    [code, name],
  );
}

async function addProduct(db: Database, ownerCode: string, name: string, color: string) {
  return createMasterItem(
    db,
    'products',
    { name, model: 'W1-M', ownerCode, customFields: { w1_color: color } },
    ACTOR,
  );
}

async function loginWeb(app: Parameters<typeof request>[0]) {
  const web = request.agent(app);
  await web
    .post('/api/v1/auth/login')
    .send({ username: 'owner', password: 'test-only-password', channel: 'web' })
    .expect(200);
  return web;
}

function ownerCodes(items: { ownerCode?: string }[]): string[] {
  return items.map((item) => String(item.ownerCode)).sort();
}

test('W1-B 混合货主商品 cf.*：未选 owner 按每行 owner 有效 visible&&searchable 收紧（列表/COUNT/分页/导出同一谓词）', async () => {
  const { db, app, dispose } = await fixture();
  try {
    const web = await loginWeb(app);
    const field = await createCustomField(
      db,
      {
        objectType: 'product',
        fieldKey: 'w1_color',
        label: 'W1颜色',
        dataType: 'text',
        searchable: true,
        exportable: true,
        active: true,
      },
      ACTOR,
    );
    await settleCustomFieldBackfill(db);
    const job = await db.get(
      "SELECT status FROM custom_field_index_jobs WHERE object_type='product' AND field_key='w1_color'",
    );
    assert.equal(String(job?.status), 'succeeded');

    await addOwner(db, ownerB, 'W1乙货主');
    await addOwner(db, ownerC, 'W1丙货主');
    await addOwner(db, ownerD, 'W1丁货主');
    await addOwner(db, ownerE, 'W1戊货主');
    const cfKey = `cf:${field.fieldKey}`;
    // A：可见且可搜；B：可见但不可搜；D：不可见但可搜（visible&&searchable 必须同时满足）；
    // E：已配置能力但未列出该字段（沿用全局默认）；C：合法未配置能力（无 head/version）。
    await configureOwner(db, ownerA, [{ fieldKey: cfKey, visible: true, searchable: true }]);
    await configureOwner(db, ownerB, [{ fieldKey: cfKey, visible: true, searchable: false }]);
    await configureOwner(db, ownerD, [{ fieldKey: cfKey, visible: false, searchable: true }]);
    await configureOwner(db, ownerE, []);

    await addProduct(db, ownerA, 'W1甲红', '红');
    await addProduct(db, ownerA, 'W1甲蓝', '蓝');
    await addProduct(db, ownerB, 'W1乙红', '红');
    await addProduct(db, ownerC, 'W1丙红', '红');
    await addProduct(db, ownerD, 'W1丁绿', '绿');
    await addProduct(db, ownerE, 'W1戊红', '红');

    // 无显式 owner + cf.*：A/C/E 命中；B（不可搜）、D（不可见）不命中。
    const red = await web
      .get('/api/v1/master/products')
      .query({ 'cf.w1_color': '红', pageSize: 50 })
      .set('Origin', origin)
      .expect(200);
    assert.equal(red.body.data.total, 3);
    assert.equal(red.body.data.items.length, 3);
    assert.deepEqual(ownerCodes(red.body.data.items), [ownerA, ownerC, ownerE].sort());
    assert.equal(
      red.body.data.items.some((item: { name: string }) => item.name === 'W1乙红' || item.name === 'W1丁绿'),
      false,
    );

    // 只匹配 B 值的 cf.*：B 被权限关闭 → 0 命中（不得泄漏）；A 蓝仍可命中（允许的货主）。
    const blue = await web
      .get('/api/v1/master/products')
      .query({ 'cf.w1_color': '蓝', pageSize: 50 })
      .set('Origin', origin)
      .expect(200);
    assert.equal(blue.body.data.total, 1);
    assert.deepEqual(
      blue.body.data.items.map((item: { name: string }) => item.name),
      ['W1甲蓝'],
    );
    const green = await web
      .get('/api/v1/master/products')
      .query({ 'cf.w1_color': '绿', pageSize: 50 })
      .set('Origin', origin)
      .expect(200);
    assert.equal(green.body.data.total, 0);
    assert.deepEqual(green.body.data.items, []);

    // COUNT/分页/items 同一谓词：每页 total 相同且跨页无 B/D 行、不重不漏。
    const pageOwners: string[] = [];
    for (const page of [1, 2, 3]) {
      const paged = await web
        .get('/api/v1/master/products')
        .query({ 'cf.w1_color': '红', page, pageSize: 1 })
        .set('Origin', origin)
        .expect(200);
      assert.equal(paged.body.data.total, 3);
      assert.equal(paged.body.data.items.length, 1);
      pageOwners.push(...ownerCodes(paged.body.data.items));
    }
    assert.deepEqual(pageOwners.sort(), [ownerA, ownerC, ownerE].sort());
    const beyond = await web
      .get('/api/v1/master/products')
      .query({ 'cf.w1_color': '红', page: 4, pageSize: 1 })
      .set('Origin', origin)
      .expect(200);
    assert.equal(beyond.body.data.total, 3);
    assert.deepEqual(beyond.body.data.items, []);

    // 导出复用同一筛选谓词：红只导出 A/C/E，不导出 B/D；绿/蓝不泄漏被关闭货主的行。
    const csvRed = await web
      .get('/api/v1/master/products/export')
      .query({ 'cf.w1_color': '红' })
      .set('Origin', origin)
      .expect(200);
    const textRed = String(csvRed.text);
    for (const name of ['W1甲红', 'W1丙红', 'W1戊红'])
      assert.ok(textRed.includes(name), `导出应包含 ${name}`);
    for (const name of ['W1乙红', 'W1丁绿', 'W1甲蓝'])
      assert.equal(textRed.includes(name), false, `导出不应包含 ${name}`);
    assert.equal(textRed.replace('\uFEFF', '').split('\r\n').filter(Boolean).length, 4);
    const csvGreen = await web
      .get('/api/v1/master/products/export')
      .query({ 'cf.w1_color': '绿' })
      .set('Origin', origin)
      .expect(200);
    assert.equal(String(csvGreen.text).replace('\uFEFF', '').split('\r\n').filter(Boolean).length, 1);
    assert.equal(String(csvGreen.text).includes('W1丁绿'), false);
    const csvBlue = await web
      .get('/api/v1/master/products/export')
      .query({ 'cf.w1_color': '蓝' })
      .set('Origin', origin)
      .expect(200);
    assert.ok(String(csvBlue.text).includes('W1甲蓝'));
    assert.equal(String(csvBlue.text).includes('W1乙红'), false);

    // 显式 owner 行为保持：A 允许 → 200 只返回 A；B 关闭 cf 搜索 → 既有 422（列表与导出一致）。
    const explicitA = await web
      .get('/api/v1/master/products')
      .query({ owner: ownerA, 'cf.w1_color': '蓝', pageSize: 50 })
      .set('Origin', origin)
      .expect(200);
    assert.equal(explicitA.body.data.total, 1);
    assert.deepEqual(
      explicitA.body.data.items.map((item: { name: string }) => item.name),
      ['W1甲蓝'],
    );
    const explicitB = await web
      .get('/api/v1/master/products')
      .query({ owner: ownerB, 'cf.w1_color': '红' })
      .set('Origin', origin)
      .expect(422);
    assert.equal(explicitB.body.code, 'OWNER_FIELD_NOT_SEARCHABLE');
    const exportB = await web
      .get('/api/v1/master/products/export')
      .query({ owner: ownerB, 'cf.w1_color': '红' })
      .set('Origin', origin)
      .expect(422);
    assert.equal(exportB.body.code, 'OWNER_FIELD_NOT_SEARCHABLE');
    // 显式 owner C（合法未配置）沿用全局口径：200。
    const explicitC = await web
      .get('/api/v1/master/products')
      .query({ owner: ownerC, 'cf.w1_color': '红' })
      .set('Origin', origin)
      .expect(200);
    assert.equal(explicitC.body.data.total, 1);
    assert.equal(explicitC.body.data.items[0].ownerCode, ownerC);

    // 自由 keyword 不因 W1-B 改动：keyword=W1乙红 仍可命中 B 的商品（只收紧显式 cf.*）。
    const keyword = await web
      .get('/api/v1/master/products')
      .query({ keyword: 'W1乙红', pageSize: 50 })
      .set('Origin', origin)
      .expect(200);
    assert.ok(keyword.body.data.items.some((item: { name: string }) => item.name === 'W1乙红'));
  } finally {
    await dispose();
  }
});

test('W1-B 旧库回退：P53 能力表未就绪时不附加 owner 收紧，沿用全局默认可搜索口径', async () => {
  const { db, app, dispose } = await fixture('054_p52_owner_statements');
  try {
    const web = await loginWeb(app);
    const field = await createCustomField(
      db,
      {
        objectType: 'product',
        fieldKey: 'w1_color',
        label: 'W1颜色',
        dataType: 'text',
        searchable: true,
        exportable: true,
        active: true,
      },
      ACTOR,
    );
    await settleCustomFieldBackfill(db);
    await addOwner(db, ownerB, 'W1乙货主');
    await addProduct(db, ownerA, 'W1甲红', '红');
    await addProduct(db, ownerB, 'W1乙红', '红');

    const list = await web
      .get('/api/v1/master/products')
      .query({ [`cf.${field.fieldKey}`]: '红', pageSize: 50 })
      .set('Origin', origin)
      .expect(200);
    assert.equal(list.body.data.total, 2);
    assert.deepEqual(ownerCodes(list.body.data.items), [ownerA, ownerB].sort());
  } finally {
    await dispose();
  }
});
