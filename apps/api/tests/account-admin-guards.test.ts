import { test } from 'node:test';
import assert from 'node:assert/strict';
import { accountFixture, accountOrigin as origin, loginWeb, operatorPassword } from './account-fixture.ts';

test('041 账号管理守卫：停用自己、最后管理员、重复状态与输入规则', async () => {
  const c = await accountFixture();
  try {
    // 只有一个启用管理员时：不能停用自己，也不能降级自己。
    const selfDisable = await c.web.post('/api/v1/accounts/owner/disable').set('Origin', origin).expect(409);
    assert.equal(selfDisable.body.code, 'ACCOUNT_SELF_DISABLE');
    const lastAdmin = await c.web.patch('/api/v1/accounts/owner').set('Origin', origin).send({ role: 'operator' }).expect(409);
    assert.equal(lastAdmin.body.code, 'ACCOUNT_LAST_ADMIN');

    // 第二个管理员：降级立即生效（无需重新登录），随后仍只剩一个管理员。
    await c.web
      .post('/api/v1/accounts')
      .set('Origin', origin)
      .send({ username: 'admin2', password: 'Admin-pass-123', role: 'admin' })
      .expect(200);
    const admin2 = await loginWeb(c.app, 'admin2', 'Admin-pass-123');
    await admin2.get('/api/v1/accounts').expect(200);
    await c.web.patch('/api/v1/accounts/admin2').set('Origin', origin).send({ role: 'operator' }).expect(200);
    await admin2.get('/api/v1/accounts').expect(403);

    // 重复状态与角色未变化：明确 409，而不是静默成功。
    await c.web.patch('/api/v1/accounts/admin2').set('Origin', origin).send({ role: 'operator' }).expect(409);
    await c.web.patch('/api/v1/accounts/admin2').set('Origin', origin).send({ role: 'admin' }).expect(200);
    await c.web.post('/api/v1/accounts/admin2/enable').set('Origin', origin).expect(409);
    await c.web.post('/api/v1/accounts/admin2/disable').set('Origin', origin).expect(200);
    await c.web.post('/api/v1/accounts/admin2/disable').set('Origin', origin).expect(409);
    await c.web.post('/api/v1/accounts/admin2/enable').set('Origin', origin).expect(200);
    await admin2.get('/api/v1/auth/me').expect(401);

    // 目标账号不存在：停用/启用/改角色/重置密码都是 404。
    for (const path of ['disable', 'enable', 'reset-password']) {
      const response = await c.web
        .post(`/api/v1/accounts/ghost/${path}`)
        .set('Origin', origin)
        .send({ password: operatorPassword })
        .expect(404);
      assert.equal(response.body.code, 'ACCOUNT_NOT_FOUND');
    }
    await c.web.patch('/api/v1/accounts/ghost').set('Origin', origin).send({ role: 'operator' }).expect(404);

    // 用户名与密码规则：422 且不落账号。
    for (const username of ['a', 'bad name', '-bad', 'x'.repeat(33)]) {
      const response = await c.web
        .post('/api/v1/accounts')
        .set('Origin', origin)
        .send({ username, password: operatorPassword })
        .expect(422);
      assert.equal(response.body.code, 'USERNAME_RULE');
    }
    for (const password of ['short1', 'nodigits-password', 'a'.repeat(73) + '1']) {
      const response = await c.web
        .post('/api/v1/accounts')
        .set('Origin', origin)
        .send({ username: 'wh9', password })
        .expect(422);
      assert.equal(response.body.code, 'PASSWORD_RULE');
    }
    const duplicate = await c.web
      .post('/api/v1/accounts')
      .set('Origin', origin)
      .send({ username: 'owner', password: operatorPassword })
      .expect(409);
    assert.equal(duplicate.body.code, 'ACCOUNT_EXISTS');
    assert.equal(Number((await c.db.get("SELECT COUNT(*) AS n FROM owner WHERE username='wh9'"))?.n), 0);

    // 管理员重置自己的密码：当前 Cookie 立即失效，旧密码不可用。
    await c.web
      .post('/api/v1/accounts/owner/reset-password')
      .set('Origin', origin)
      .send({ password: 'Owner-new-pass-1' })
      .expect(200);
    await c.web.get('/api/v1/auth/me').expect(401);
    await c.api
      .post('/api/v1/auth/login')
      .send({ username: 'owner', password: 'test-only-password', channel: 'web' })
      .expect(401);
    const owner = await loginWeb(c.app, 'owner', 'Owner-new-pass-1');
    assert.equal((await owner.get('/api/v1/auth/me').expect(200)).body.data.role, 'admin');
  } finally {
    await c.dispose();
  }
});

test('041 两个管理员并发互相降级时只有一个成功，至少保留一个启用管理员', async () => {
  const c = await accountFixture();
  try {
    await c.web
      .post('/api/v1/accounts')
      .set('Origin', origin)
      .send({ username: 'admin2', password: 'Admin-pass-123', role: 'admin' })
      .expect(200);
    const admin2 = await loginWeb(c.app, 'admin2', 'Admin-pass-123');
    const [demoteAdmin2, demoteOwner] = await Promise.all([
      c.web.patch('/api/v1/accounts/admin2').set('Origin', origin).send({ role: 'operator' }),
      admin2.patch('/api/v1/accounts/owner').set('Origin', origin).send({ role: 'operator' }),
    ]);
    // 并发互降：先提交的一方成功；另一方可能命中最后管理员守卫（409），
    // 也可能因第一方已把其降为 operator、本次请求的实时角色检查先返回 403。
    // 两种拒绝都满足“只成功一个且至少保留一个启用管理员”，不把调度顺序当成业务断言。
    const statuses = [demoteAdmin2.status, demoteOwner.status].sort((left, right) => left - right);
    assert.equal(statuses[0], 200);
    assert.ok([403, 409].includes(statuses[1]!));
    const failed = demoteAdmin2.status === 200 ? demoteOwner : demoteAdmin2;
    assert.ok([403, 409].includes(failed.status));
    assert.ok(['ROLE_NOT_ALLOWED', 'ACCOUNT_LAST_ADMIN'].includes(String(failed.body.code)));
    const active = await c.db.get("SELECT COUNT(*) AS n FROM owner WHERE role='admin' AND disabled_at IS NULL");
    assert.equal(Number(active?.n), 1);
  } finally {
    await c.dispose();
  }
});
