import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import request, { type Agent, type Test } from 'supertest';
import { accountFixture, accountOrigin as origin, loginWeb, operatorPassword } from './account-fixture.ts';
import { fact } from './fixture.ts';
import { newPlan, newReceipt } from './numbering-fixture.ts';

async function operatorFixture() {
  const c = await accountFixture();
  await c.web
    .post('/api/v1/accounts')
    .set('Origin', origin)
    .send({ username: 'wh1', displayName: '仓管一', password: operatorPassword })
    .expect(200);
  const operator = await loginWeb(c.app, 'wh1', operatorPassword);
  return { ...c, operator };
}

function send(agent: Agent, method: string, path: string): Test {
  const calls: Record<string, (url: string) => Test> = {
    get: (url) => agent.get(url),
    post: (url) => agent.post(url),
    put: (url) => agent.put(url),
    patch: (url) => agent.patch(url),
    delete: (url) => agent.delete(url),
  };
  return calls[method]!(path);
}

// 每条都是 operator 必须被 403 的写路由；路径参数取合法形状，确保拒绝来自角色而不是路径校验。
const adminOnlyProbes: Array<[string, string, object | undefined]> = [
  ['post', '/api/v1/web/lifecycle/batch-reverse', {}],
  ['post', '/api/v1/inbound/DEMO-IN-001/reverse', {}],
  ['post', '/api/v1/outbound/DEMO-001/void', {}],
  ['post', '/api/v1/outbound/DEMO-001/short-close', {}],
  ['post', '/api/v1/inbound/DEMO-IN-001/corrections', {}],
  ['patch', '/api/v1/inbound/DEMO-IN-001/business-date', {}],
  ['post', '/api/v1/outbound/DEMO-001/date-corrections', {}],
  ['post', '/api/v1/stock/adjustments', {}],
  ['get', '/api/v1/master/import/products/template', undefined],
  ['post', '/api/v1/master/import/products/preview?fileName=a.csv', undefined],
  ['post', `/api/v1/master/import/products/${randomUUID()}/confirm`, {}],
  ['post', '/api/v1/master/products', {}],
  ['patch', '/api/v1/master/products/ACR-032', {}],
  ['post', '/api/v1/master/owners', {}],
  ['post', '/api/v1/master/contacts', {}],
  ['patch', `/api/v1/master/contacts/${randomUUID()}`, {}],
  ['put', `/api/v1/master/contacts/${randomUUID()}/default`, {}],
  ['delete', `/api/v1/master/contacts/${randomUUID()}`, undefined],
  ['post', '/api/v1/master/vehicles', {}],
  ['patch', `/api/v1/master/vehicles/${randomUUID()}`, {}],
  ['post', '/api/v1/master/batches', {}],
  ['patch', `/api/v1/master/batches/${randomUUID()}`, {}],
  ['post', '/api/v1/master/custom-fields', {}],
  ['patch', `/api/v1/master/custom-fields/${randomUUID()}`, {}],
  ['post', `/api/v1/master/custom-fields/${randomUUID()}/backfill`, {}],
  ['post', '/api/v1/accounting-periods/2026-11/close', {}],
  ['post', '/api/v1/accounting-periods/2026-11/reopen', {}],
  ['put', '/api/v1/document-numbering/inbound', {}],
  ['post', '/api/v1/catalog/versions/1/publish', {}],
  ['post', '/api/v1/catalog/versions/1/abandon', {}],
  ['post', '/api/v1/catalog/versions/1/rebuild', {}],
  ['post', '/api/v1/maintenance/backups', {}],
  ['get', '/api/v1/maintenance/jobs', undefined],
  ['get', '/api/v1/maintenance/health', undefined],
  ['get', '/api/v1/accounts', undefined],
  ['post', '/api/v1/accounts', { username: 'wh2', password: operatorPassword }],
  ['post', '/api/v1/accounts/owner/unbind-wechat', {}],
];

test('041 t2 仓管员调用纠正/主数据/关账/维护/账号等写路由一律 403 且记录失败尝试', async () => {
  const c = await operatorFixture();
  try {
    for (const [method, path, body] of adminOnlyProbes) {
      const response = await send(c.operator, method, path)
        .set('Origin', origin)
        .send(body ?? {})
        .expect(403);
      assert.equal(response.body.code, 'ROLE_NOT_ALLOWED', `${method.toUpperCase()} ${path}`);
    }
    // 403 不改写操作人：失败尝试按真实登录账号与路由动作落 operation_attempts。
    const attempt = await c.db.get(
      "SELECT actor,action,target_kind,error_code,result FROM operation_attempts WHERE actor='wh1' AND action='inbound.reverse' ORDER BY occurred_at DESC LIMIT 1",
    );
    assert.equal(attempt?.actor, 'wh1');
    assert.equal(attempt?.action, 'inbound.reverse');
    assert.equal(attempt?.target_kind, 'inbound');
    assert.equal(attempt?.error_code, 'ROLE_NOT_ALLOWED');
    assert.equal(attempt?.result, 'failed');
    // 仓管员被拒绝的所有写操作都不得产生成功审计。
    const writes = await c.db.all("SELECT action FROM operation_log WHERE actor='wh1' AND action NOT LIKE 'auth.%'");
    assert.deepEqual(writes, []);
  } finally {
    await c.dispose();
  }
});

test('041 t2 仓管员保留建单/扫码/确认发货/盘点，渠道不改变角色', async () => {
  const c = await operatorFixture();
  try {
    // 建单：入库登记、出库计划。
    await c.operator
      .post('/api/v1/inbound')
      .set('Origin', origin)
      .set('Idempotency-Key', randomUUID())
      .send(newReceipt())
      .expect(200);
    await c.operator
      .post('/api/v1/outbound')
      .set('Origin', origin)
      .set('Idempotency-Key', randomUUID())
      .send(newPlan())
      .expect(200);
    // 扫码/清点：PDA 渠道回传两条事实并结束扫码。
    const pdaLogin = await request(c.app)
      .post('/api/v1/auth/login')
      .send({ username: 'wh1', password: operatorPassword, channel: 'pda' })
      .expect(200);
    assert.equal(pdaLogin.body.data.role, 'operator');
    const token = pdaLogin.body.data.token as string;
    for (const input of [fact(), fact({ barcode: 'DEMO-032-12', weightGrams: 297500 })])
      await c.api.post('/api/v1/scan/plans/DEMO-001/facts').auth(token, { type: 'bearer' }).send(input).expect(200);
    const detail = (await c.api.get('/api/v1/scan/plans/DEMO-001').auth(token, { type: 'bearer' })).body.data;
    const frozen = (
      await c.api
        .post('/api/v1/scan/plans/DEMO-001/submit')
        .auth(token, { type: 'bearer' })
        .set('Idempotency-Key', randomUUID())
        .send({ revision: detail.revision, digest: detail.digest })
        .expect(200)
    ).body.data;
    // 确认发货：Web 渠道由仓管员完成。
    await c.operator
      .post('/api/v1/outbound/DEMO-001/confirm')
      .set('Origin', origin)
      .set('Idempotency-Key', randomUUID())
      .send({
        revision: frozen.revision,
        digest: frozen.digest,
        lines: frozen.lines.map((line: { id: string; actualPackages: number; actualWeightGrams: number }) => ({
          lineId: line.id,
          actualPackages: line.actualPackages,
          actualWeightGrams: line.actualWeightGrams,
        })),
      })
      .expect(200);
    // 盘点建单：仓管员保留盘点全流程（放在确认发货之后，避免盘点锁仓拦截出库确认）。
    await c.operator
      .post('/api/v1/stocktakes')
      .set('Origin', origin)
      .set('Idempotency-Key', randomUUID())
      .send({ warehouseCode: 'DEMO-WH' })
      .expect(200);
    // 成功动作审计记真实操作人。
    for (const action of ['inbound.create', 'outbound.plan.create', 'stocktake.create', 'outbound.confirm']) {
      const row = await c.db.get('SELECT actor FROM operation_log WHERE action=? ORDER BY id DESC LIMIT 1', [action]);
      assert.equal(row?.actor, 'wh1', action);
    }
    // 渠道只改变客户端能力：同一账号在 web/pda/miniapp 的 role 相同。
    const webSession = await loginWeb(c.app, 'wh1', operatorPassword);
    assert.equal((await webSession.get('/api/v1/auth/me').expect(200)).body.data.role, 'operator');
    for (const channel of ['pda', 'miniapp'] as const) {
      const login = await request(c.app)
        .post('/api/v1/auth/login')
        .send({ username: 'wh1', password: operatorPassword, channel })
        .expect(200);
      assert.equal(login.body.data.role, 'operator', channel);
      const me = await c.api
        .get('/api/v1/auth/me')
        .auth(login.body.data.token as string, { type: 'bearer' })
        .expect(200);
      assert.equal(me.body.data.role, 'operator', channel);
    }
    const adminLogin = await request(c.app)
      .post('/api/v1/auth/login')
      .send({ username: 'owner', password: 'test-only-password', channel: 'pda' })
      .expect(200);
    assert.equal(adminLogin.body.data.role, 'admin');
  } finally {
    await c.dispose();
  }
});

test('041 t2 管理员通过同一批 admin-only 路由（不是 403）并可读取维护状态', async () => {
  const c = await operatorFixture();
  try {
    const probes: Array<[string, string, object]> = [
      ['post', '/api/v1/stock/adjustments', {}],
      ['put', '/api/v1/document-numbering/inbound', {}],
      ['post', '/api/v1/accounting-periods/2026-11/close', {}],
      ['post', '/api/v1/master/custom-fields', {}],
      ['post', '/api/v1/inbound/DEMO-IN-001/reverse', {}],
      ['post', '/api/v1/catalog/versions/1/publish', {}],
    ];
    for (const [method, path, body] of probes) {
      const response = await send(c.web, method, path).set('Origin', origin).send(body);
      assert.notEqual(response.status, 403, `${method.toUpperCase()} ${path}`);
    }
    await c.web.get('/api/v1/maintenance/jobs').expect(200);
    await c.web.get('/api/v1/maintenance/health').expect(200);
    await c.web.get('/api/v1/accounts').expect(200);
  } finally {
    await c.dispose();
  }
});
