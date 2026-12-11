import { test } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import {
  accountFixture,
  accountOrigin as origin,
  loginWeb,
  nextOperatorPassword,
  operatorPassword,
  role,
} from './account-fixture.ts';

test('041 管理员创建账号（默认仓管员）、停用即撤销会话、启用/重置密码后可重新登录', async () => {
  const c = await accountFixture();
  try {
    // 现有账号登录不变，鉴权返回 admin 角色。
    assert.equal((await c.web.get('/api/v1/auth/me').expect(200)).body.data.role, 'admin');
    const initial = (await c.web.get('/api/v1/accounts').expect(200)).body.data;
    assert.deepEqual(initial.map((account: { username: string }) => account.username), ['owner']);
    assert.equal(initial[0].role, 'admin');
    assert.equal(initial[0].disabledAt, null);

    const created = await c.web
      .post('/api/v1/accounts')
      .set('Origin', origin)
      .send({ username: 'wh1', displayName: ' 仓管一 ', password: operatorPassword })
      .expect(200);
    assert.equal(created.body.data.role, 'operator');
    assert.equal(created.body.data.displayName, '仓管一');
    assert.equal(created.body.data.disabledAt, null);
    assert.deepEqual(Object.keys(created.body.data).sort(), [
      'disabledAt',
      'displayName',
      'lastLoginAt',
      'miniappAvailable',
      'miniappBound',
      'miniappLastLoginAt',
      'role',
      'username',
    ]);

    // 仓管员能登录并读到自己的角色，但不能访问账号管理。
    const operator = await loginWeb(c.app, 'wh1', operatorPassword);
    assert.equal((await operator.get('/api/v1/auth/me').expect(200)).body.data.role, 'operator');
    const denied = await operator
      .get('/api/v1/accounts')
      .expect(403);
    assert.equal(denied.body.code, 'ROLE_NOT_ALLOWED');
    const deniedCreate = await operator
      .post('/api/v1/accounts')
      .set('Origin', origin)
      .send({ username: 'wh2', password: operatorPassword })
      .expect(403);
    assert.equal(deniedCreate.body.code, 'ROLE_NOT_ALLOWED');

    // PDA 与小程序登录同样返回角色（端侧只读取，本批不改页面）。
    const pda = await role(c.app, 'wh1', operatorPassword, 'pda');
    assert.equal(pda.role, 'operator');
    assert.equal(typeof pda.token, 'string');
    const miniapp = await role(c.app, 'wh1', operatorPassword, 'miniapp');
    assert.equal(miniapp.role, 'operator');
    const pdaMe = await c.api.get('/api/v1/auth/me').auth(pda.token!, { type: 'bearer' }).expect(200);
    assert.equal(pdaMe.body.data.role, 'operator');

    // 显式创建管理员。
    const admin2 = await c.web
      .post('/api/v1/accounts')
      .set('Origin', origin)
      .send({ username: 'admin2', password: 'Admin-pass-123', role: 'admin' })
      .expect(200);
    assert.equal(admin2.body.data.role, 'admin');

    // 停用：全部渠道会话立即失效；密码正确返回 403，密码错误仍 401（不暴露账号存在）。
    await c.web.post('/api/v1/accounts/wh1/disable').set('Origin', origin).expect(200);
    await operator.get('/api/v1/auth/me').expect(401);
    await c.api.get('/api/v1/auth/me').auth(pda.token!, { type: 'bearer' }).expect(401);
    const blocked = await request(c.app)
      .post('/api/v1/auth/login')
      .send({ username: 'wh1', password: operatorPassword, channel: 'web' })
      .expect(403);
    assert.equal(blocked.body.code, 'ACCOUNT_DISABLED');
    await request(c.app)
      .post('/api/v1/auth/login')
      .send({ username: 'wh1', password: 'wrong-password', channel: 'web' })
      .expect(401);
    const disabled = (await c.web.get('/api/v1/accounts').expect(200)).body.data.find(
      (account: { username: string }) => account.username === 'wh1',
    );
    assert.notEqual(disabled.disabledAt, null);

    // 启用后须重新登录，旧会话不会复活。
    await c.web.post('/api/v1/accounts/wh1/enable').set('Origin', origin).expect(200);
    await operator.get('/api/v1/auth/me').expect(401);
    const again = await loginWeb(c.app, 'wh1', operatorPassword);
    assert.equal((await again.get('/api/v1/auth/me').expect(200)).body.data.role, 'operator');

    // 重置密码：旧密码 401、旧会话 401，新密码可登录。
    await c.web
      .post('/api/v1/accounts/wh1/reset-password')
      .set('Origin', origin)
      .send({ password: nextOperatorPassword })
      .expect(200);
    await again.get('/api/v1/auth/me').expect(401);
    await request(c.app)
      .post('/api/v1/auth/login')
      .send({ username: 'wh1', password: operatorPassword, channel: 'web' })
      .expect(401);
    const reset = await loginWeb(c.app, 'wh1', nextOperatorPassword);
    assert.equal((await reset.get('/api/v1/auth/me').expect(200)).body.data.role, 'operator');

    // 列表按用户名排序且不返回密码/哈希字段。
    const accounts = (await c.web.get('/api/v1/accounts').expect(200)).body.data;
    assert.deepEqual(accounts.map((account: { username: string }) => account.username), ['admin2', 'owner', 'wh1']);
    for (const account of accounts) assert.ok(!('password' in account) && !('passwordHash' in account));
  } finally {
    await c.dispose();
  }
});

test('041 账号写操作落审计：actor/目标正确且不含密码或哈希', async () => {
  const c = await accountFixture();
  try {
    await c.web
      .post('/api/v1/accounts')
      .set('Origin', origin)
      .send({ username: 'wh1', displayName: '仓管一', password: operatorPassword })
      .expect(200);
    await c.web.post('/api/v1/accounts/wh1/reset-password').set('Origin', origin).send({ password: nextOperatorPassword }).expect(200);
    await c.web.patch('/api/v1/accounts/wh1').set('Origin', origin).send({ role: 'admin' }).expect(200);
    await c.web.post('/api/v1/accounts/wh1/disable').set('Origin', origin).expect(200);
    // 重复停用是失败尝试：进 operation_attempts，不进成功审计。
    const conflict = await c.web.post('/api/v1/accounts/wh1/disable').set('Origin', origin).expect(409);
    assert.equal(conflict.body.code, 'ACCOUNT_ALREADY_DISABLED');

    const auditRows = await c.db.all(
      "SELECT action,actor,target_id,before_json,after_json,projection_json,target_kind,target_no FROM operation_log WHERE action LIKE 'account.%' ORDER BY id",
    );
    assert.deepEqual(
      auditRows.map((row) => row.action),
      ['account.create', 'account.password-reset', 'account.role', 'account.disable'],
    );
    for (const row of auditRows) {
      assert.equal(row.actor, 'owner');
      assert.equal(row.target_id, 'wh1');
      assert.equal(row.target_kind, 'account');
      assert.equal(row.target_no, 'wh1');
      const raw = JSON.stringify(row);
      assert.ok(!raw.includes(operatorPassword) && !raw.includes(nextOperatorPassword) && !/\$2[aby]\$/.test(raw), raw);
    }
    assert.match(JSON.stringify(auditRows[0]!.projection_json), /管理员|仓管员/);
    assert.match(JSON.stringify(auditRows[3]!.projection_json), /已撤销/);
    const attempt = await c.db.get(
      "SELECT action,target_kind,target_id,result,error_code FROM operation_attempts WHERE action='account.disable'",
    );
    assert.equal(attempt?.target_kind, 'account');
    assert.equal(attempt?.target_id, 'wh1');
    assert.equal(attempt?.result, 'failed');
  } finally {
    await c.dispose();
  }
});
