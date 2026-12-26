import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { fixture } from './fixture.ts';

const origin = 'http://127.0.0.1:5173';

async function loginWeb(app: Parameters<typeof request.agent>[0]) {
  const web = request.agent(app);
  await web
    .post('/api/v1/auth/login')
    .send({ username: 'owner', password: 'test-only-password', channel: 'web' })
    .expect(200);
  return web;
}

test('PDA/小程序会话写权限保持 Web-only；miniapp 仅按 P13 基线放行入库只读（PDA 仍 403）', async () => {
  const { api, dispose } = await fixture();
  try {
    for (const channel of ['pda', 'miniapp'] as const) {
      const login = await api
        .post('/api/v1/auth/login')
        .send({ username: 'owner', password: 'test-only-password', channel })
        .expect(200);
      const token = login.body.data.token as string;

      // P13 基线 41dd4fe8 将 GET /inbound（及 GET /inbound/:id）改为 requireWebOrMiniapp：
      // 仅 miniapp 获准只读，PDA 仍 403；入库创建/确认与其它写入口仍全部 web-only。
      if (channel === 'miniapp') {
        const inboundRead = await api
          .get('/api/v1/inbound')
          .auth(token, { type: 'bearer' })
          .expect(200);
        assert.equal(inboundRead.body.code, 'OK');
        assert.ok(Array.isArray(inboundRead.body.data.items));
      } else {
        await api.get('/api/v1/inbound').auth(token, { type: 'bearer' }).expect(403);
      }

      // 主数据与以下业务写入/确认/调整入口均不因 miniapp 入库只读放行而放宽。
      await api.get('/api/v1/master-data/products').auth(token, { type: 'bearer' }).expect(403);
      await api.post('/api/v1/inbound').auth(token, { type: 'bearer' }).send({}).expect(403);
      await api.post('/api/v1/inbound/anything/confirm').auth(token, { type: 'bearer' }).send({}).expect(403);
      await api.post('/api/v1/outbound/DEMO-001/confirm').auth(token, { type: 'bearer' }).send({}).expect(403);
      await api.post('/api/v1/stock/adjustments').auth(token, { type: 'bearer' }).send({}).expect(403);
      await api.post('/api/v1/outbound').auth(token, { type: 'bearer' }).send({}).expect(403);
      await api.patch('/api/v1/outbound/DEMO-001').auth(token, { type: 'bearer' }).send({}).expect(403);
    }
  } finally {
    await dispose();
  }
});

test('Web 同源会话可创建入库和出库计划并查询主数据', async () => {
  const { app, dispose } = await fixture();
  try {
    const web = await loginWeb(app);
    const master = await web
      .post('/api/v1/master-data/customers')
      .set('Origin', origin)
      .send({ name: 'HTTP 合成客户' })
      .expect(200);
    assert.equal(master.body.data.active, true);
    const masters = await web.get('/api/v1/master-data/customers').expect(200);
    assert.ok(masters.body.data.items.some((item: { code: string }) => item.code === master.body.data.code));

    const inbound = await web
      .post('/api/v1/inbound')
      .set('Origin', origin)
      .set('Idempotency-Key', randomUUID())
      .send({
        receiptNo: 'IN-HTTP-001',
        supplierCode: 'DEMO-SUPPLIER',
        warehouseCode: 'DEMO-WH',
        billType: 'purchase',
        lines: [{ productCode: 'ACR-032', packages: 2, weightGrams: 701200, memo: '入库行备注' }],
      })
      .expect(200);
    assert.equal(inbound.body.data.packages, 2);
    assert.equal(inbound.body.data.weightGrams, 701200);
    assert.equal(inbound.body.data.billType, 'purchase');
    assert.equal(inbound.body.data.lines[0].memo, '入库行备注');
    assert.equal(
      (await web.get(`/api/v1/inbound/${inbound.body.data.id}`).expect(200)).body.data.lines[0].weightGrams,
      701200,
    );

    const planInput = {
      orderNo: 'OUT-HTTP-001',
      customerCode: 'DEMO-CUST-1',
      ownerCode: 'DEMO-SUPPLIER',
      warehouseCode: 'DEMO-WH',
      vehicleNo: 'HTTP-TEST',
      billType: 'sales',
      containerNo: '柜-HTTP',
      lines: [
        {
          productCode: 'ACR-032',
          plannedPackages: 1,
          plannedWeightGrams: 302500,
          contractNo: 'HT-HTTP',
          memo: '出库行备注',
        },
      ],
    };
    const plan = (
      await web
        .post('/api/v1/outbound')
        .set('Origin', origin)
        .set('Idempotency-Key', randomUUID())
        .send(planInput)
        .expect(200)
    ).body.data;
    const edited = await web
      .patch(`/api/v1/outbound/${plan.id}`)
      .set('Origin', origin)
      .set('Idempotency-Key', randomUUID())
      .send({ revision: plan.revision, digest: plan.digest, plan: { ...planInput, vehicleNo: 'HTTP-UPDATED' } })
      .expect(200);
    assert.equal(edited.body.data.vehicleNo, 'HTTP-UPDATED');
    const stock = await web.get('/api/v1/stock').expect(200);
    assert.equal(stock.body.data[0].packages, 6);
  } finally {
    await dispose();
  }
});

test('Web 写请求拒绝跨源或缺少同源校验', async () => {
  const { app, dispose } = await fixture();
  try {
    const web = await loginWeb(app);
    const body = { code: 'EVIL-CUST', name: '不应保存' };
    await web.post('/api/v1/master-data/customers').send(body).expect(403);
    await web.post('/api/v1/master-data/customers').set('Origin', 'https://example.invalid').send(body).expect(403);
  } finally {
    await dispose();
  }
});
