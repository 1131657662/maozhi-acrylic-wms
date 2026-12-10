import { test } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { fixture } from './fixture.ts';

const origin = 'http://127.0.0.1:5173';
const ownerMessage = '未识别的货主筛选';

async function loginWeb(app: Parameters<typeof request.agent>[0]) {
  const web = request.agent(app);
  await web
    .post('/api/v1/auth/login')
    .send({ username: 'owner', password: 'test-only-password', channel: 'web' })
    .expect(200);
  return web;
}

test('P1_2 列表/报表/看板货主过滤：未知编码 422、默认启用货主、显式停用货主可查', async () => {
  const { db, app, dispose } = await fixture();
  try {
    const web = await loginWeb(app);
    const defaultCode = String((await db.get('SELECT code FROM master_owners WHERE is_default=1'))?.code);
    const second = (
      await web.post('/api/v1/master/owners').set('Origin', origin).send({ name: '第二货主' }).expect(200)
    ).body.data as { code: string };
    // 044 起行商品必须属于单头货主：停用货主也要有自己的商品才能造行。
    const secondProduct = (
      await web
        .post('/api/v1/master/products')
        .set('Origin', origin)
        .send({ ownerCode: second.code, name: '第二货主商品', model: '规格A' })
        .expect(200)
    ).body.data as { code: string };
    await db.run(
      `INSERT INTO inbound_receipts(id,receipt_no,owner_code,owner_name_snapshot,warehouse_code,created_by,created_at,status,posting_state,business_date)
      VALUES('P12-IN-2','P12-IN-2',?,?,'DEMO-WH','owner','2026-11-20 00:00:00.000','pending','pending','2026-11-20')`,
      [second.code, '第二货主'],
    );
    await db.run(
      `INSERT INTO inbound_lines(id,receipt_id,owner_code,product_code,product_id,packages,weight_tonnes)
      VALUES('P12-IN-2-1','P12-IN-2',?,?,(SELECT id FROM master_products WHERE code=?),2,'0.6000')`,
      [second.code, secondProduct.code, secondProduct.code],
    );
    await db.run('UPDATE master_owners SET active=0 WHERE code=?', [second.code]);

    const plain = await web.get('/api/v1/web/lists/inbound?pageSize=200').expect(200);
    assert.equal(
      plain.body.data.items.some((row: { id: string }) => row.id === 'P12-IN-2'),
      false,
      '默认范围只含启用货主',
    );

    const explicit = await web.get(`/api/v1/web/lists/inbound?owner=${second.code}&pageSize=200`).expect(200);
    assert.deepEqual(
      explicit.body.data.items.map((row: { id: string }) => row.id),
      ['P12-IN-2'],
      'URL 显式带停用货主编码时照常查询',
    );
    assert.equal(explicit.body.data.items[0].ownerName, '第二货主');

    const multi = await web
      .get(`/api/v1/web/lists/inbound?owner=${defaultCode},${second.code}&pageSize=200`)
      .expect(200);
    assert.ok(multi.body.data.items.length >= 1);

    for (const path of [
      '/api/v1/web/lists/inbound?owner=NOPE',
      '/api/v1/web/lists/outbound?owner=NOPE',
      '/api/v1/web/lists/stock?scope=inventory&owner=NOPE',
      '/api/v1/stock/movements?owner=NOPE',
      '/api/v1/web/reports/details?scope=inventory&fromDay=2026-11-01&toDay=2026-11-20&page=1&pageSize=20&sortBy=postedAt&direction=asc&owner=NOPE',
      '/api/v1/web/reports/stock-summary?scope=inventory&fromDay=2026-11-01&toDay=2026-11-20&page=1&pageSize=20&sortBy=period&direction=asc&owner=NOPE',
      '/api/v1/web/reports/turnover?scope=inventory&fromDay=2026-11-01&toDay=2026-11-20&page=1&pageSize=20&sortBy=warehouseCode&direction=asc&owner=NOPE',
      '/api/v1/web/reports/aging?scope=inventory&fromDay=2026-11-01&toDay=2026-11-20&cutoffDay=2026-11-20&page=1&pageSize=20&sortBy=warehouseCode&direction=asc&owner=NOPE',
      '/api/v1/web/analysis?fromDay=2026-11-01&toDay=2026-11-20&owner=NOPE',
    ]) {
      const response = await web.get(path).expect(422);
      assert.equal(response.body.code, 'OWNER_NOT_FOUND', path);
      assert.equal(response.body.message, ownerMessage, path);
    }

    const stock = await web.get('/api/v1/web/lists/stock?scope=inventory&pageSize=50').expect(200);
    assert.ok(stock.body.data.items.every((row: { ownerName?: string }) => Boolean(row.ownerName)));
    const outbound = await web.get('/api/v1/web/lists/outbound?pageSize=20').expect(200);
    assert.ok(outbound.body.data.items.every((row: { ownerName?: string }) => Boolean(row.ownerName)));
    assert.ok(outbound.body.data.items.every((row: { ownerCode?: string }) => row.ownerCode === defaultCode));

    const details = await web
      .get(
        '/api/v1/web/reports/details?scope=inventory&fromDay=2026-11-01&toDay=2026-11-20&page=1&pageSize=20&sortBy=postedAt&direction=asc',
      )
      .expect(200);
    assert.ok(
      details.body.data.items.every((row: { ownerName?: string }) => Boolean(row.ownerName)),
      '报表明细显示货主名称',
    );

    await db.run('UPDATE master_owners SET active=1 WHERE code=?', [second.code]);
    const candidates = await web
      .get('/api/v1/master/owners?status=active&selectableForNewDocuments=true&pageSize=50')
      .expect(200);
    const candidateCodes = candidates.body.data.items.map((row: { code: string }) => row.code);
    assert.ok(candidateCodes.includes(defaultCode));
    assert.ok(candidateCodes.includes(second.code), 'P1-3：新单候选返回全部启用货主');
    assert.ok(
      candidates.body.data.items.every((row: { active: boolean }) => row.active),
      '候选只含启用货主',
    );
    await db.run('UPDATE master_owners SET active=0 WHERE code=?', [second.code]);
    const all = await web.get('/api/v1/master/owners?status=all&pageSize=50').expect(200);
    assert.ok(all.body.data.items.some((row: { code: string }) => row.code === second.code));
  } finally {
    await dispose();
  }
});
