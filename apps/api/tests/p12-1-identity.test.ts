import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import request, { type Agent } from 'supertest';
import type { Express } from 'express';
import { SESSION_TTL_MS } from '@wms/contracts';
import { createApp, localOrigins } from '../src/app.ts';
import { fixture } from './fixture.ts';
import {
  accountOrigin as origin,
  loginWeb,
  nextOperatorPassword,
  operatorPassword,
  ownerPassword,
} from './account-fixture.ts';
import type { WechatRuntime } from '../src/features/auth/wechat.ts';

const appid = 'wx-p12-test';
const hmacKey = 'p12-openid-hmac-test-key';

function runtime(): WechatRuntime {
  return {
    appid,
    hmacKey,
    // code 直接当 openid 用；测试不依赖真实微信网络或凭据。
    client: { code2Session: async (code: string) => code },
  };
}

function appWithWechat(db: Parameters<typeof createApp>[0]): Express {
  return createApp(db, localOrigins, false, undefined, runtime());
}

function expectedHash(openid: string): string {
  return createHmac('sha256', hmacKey).update(`${appid}:${openid}`).digest('hex');
}

async function createOperator(admin: Agent, username: string): Promise<void> {
  await admin
    .post('/api/v1/accounts')
    .set('Origin', origin)
    .send({ username, password: operatorPassword })
    .expect(200);
}

function mini(app: Express, action: 'login' | 'bind', body: object) {
  return request(app).post(`/api/v1/miniapp/${action}`).send(body);
}

test('P12-1 渠道会话 TTL：web/miniapp 8 小时、pda 30 天；过期/停用/epoch 不一致 401', async () => {
  const c = await fixture();
  const app = appWithWechat(c.db);
  try {
    for (const channel of ['web', 'miniapp', 'pda'] as const) {
      const now = Date.now();
      await request(app)
        .post('/api/v1/auth/login')
        .send({ username: 'owner', password: ownerPassword, channel })
        .expect(200);
      const row = await c.db.get(
        `SELECT expires_at FROM sessions WHERE username='owner' AND channel=?
        ORDER BY created_at DESC,id DESC LIMIT 1`,
        [channel],
      );
      const ttl = Number(row?.expires_at) - now;
      assert.ok(
        ttl <= SESSION_TTL_MS[channel] + 5_000 && ttl >= SESSION_TTL_MS[channel] - 120_000,
        `${channel} TTL=${ttl}`,
      );
    }
    assert.equal(SESSION_TTL_MS.web, 8 * 3_600_000);
    assert.equal(SESSION_TTL_MS.miniapp, 8 * 3_600_000);
    assert.equal(SESSION_TTL_MS.pda, 30 * 24 * 3_600_000);

    const web = await loginWeb(app, 'owner', ownerPassword);
    await c.db.run("UPDATE sessions SET expires_at=? WHERE username='owner' AND channel='web'", [Date.now() - 1]);
    await web.get('/api/v1/auth/me').expect(401);

    const pda = await request(app)
      .post('/api/v1/auth/login')
      .send({ username: 'owner', password: ownerPassword, channel: 'pda' })
      .expect(200);
    await c.db.run("UPDATE owner SET auth_epoch=auth_epoch+1 WHERE username='owner'");
    await request(app)
      .get('/api/v1/auth/me')
      .auth(pda.body.data.token, { type: 'bearer' })
      .expect(401);
    console.log('P12_1_TTL web=8h miniapp=8h pda=30d expired=401 epoch=401');
  } finally {
    await c.dispose();
  }
});

test('P12-1 OpenID 绑定：首次/静默登录、唯一冲突、列表脱敏、审计不含 OpenID/密码/令牌', async () => {
  const c = await fixture();
  const app = appWithWechat(c.db);
  try {
    const admin = await loginWeb(app, 'owner', ownerPassword);
    await createOperator(admin, 'wh1');
    await createOperator(admin, 'wh2');

    const missing = await mini(app, 'login', { code: 'openid-wh1' }).expect(409);
    assert.equal(missing.body.code, 'MINIAPP_BIND_REQUIRED');
    const wrong = await mini(app, 'bind', {
      code: 'openid-wh1',
      username: 'wh1',
      password: 'wrong-password-1',
    }).expect(401);
    assert.equal(wrong.body.code, 'INVALID_CREDENTIALS');

    const bound = await mini(app, 'bind', {
      code: 'openid-wh1',
      username: 'wh1',
      password: operatorPassword,
    }).expect(200);
    assert.equal(bound.body.data.channel, 'miniapp');
    assert.equal(bound.body.data.role, 'operator');
    const firstToken = String(bound.body.data.token);
    const me = await request(app)
      .get('/api/v1/auth/me')
      .auth(firstToken, { type: 'bearer' })
      .expect(200);
    assert.equal(me.body.data.channel, 'miniapp');

    const silent = await mini(app, 'login', { code: 'openid-wh1' }).expect(200);
    assert.equal(silent.body.data.channel, 'miniapp');
    assert.equal(silent.body.data.username, 'wh1');

    const accounts = (await admin.get('/api/v1/accounts').expect(200)).body.data as Array<Record<string, unknown>>;
    const wh1 = accounts.find((account) => account.username === 'wh1')!;
    assert.equal(wh1.miniappAvailable, true);
    assert.equal(wh1.miniappBound, true);
    assert.notEqual(wh1.miniappLastLoginAt, null);
    const publicJson = JSON.stringify(accounts);
    assert.ok(!publicJson.includes('openid-wh1'));
    assert.ok(!publicJson.includes(expectedHash('openid-wh1')));
    assert.ok(!publicJson.includes('appid'));

    const otherAccount = await mini(app, 'bind', {
      code: 'openid-wh1',
      username: 'wh2',
      password: operatorPassword,
    }).expect(409);
    assert.equal(otherAccount.body.code, 'WECHAT_ALREADY_BOUND');
    const otherOpenid = await mini(app, 'bind', {
      code: 'openid-wh1-second',
      username: 'wh1',
      password: operatorPassword,
    }).expect(409);
    assert.equal(otherOpenid.body.code, 'ACCOUNT_ALREADY_BOUND');

    const rows = await c.db.all(
      "SELECT owner_id,status,openid_hash,unbound_at FROM account_wechat_binding WHERE owner_id='wh1'",
    );
    assert.equal(rows.length, 1);
    assert.equal(rows[0]!.status, 'active');
    assert.equal(rows[0]!.openid_hash, expectedHash('openid-wh1'));
    assert.equal(rows[0]!.unbound_at, null);

    const auditRows = await c.db.all(
      `SELECT action,actor,after_json FROM operation_log
      WHERE action IN ('account.wechat.bind','auth.login') AND actor='wh1' ORDER BY id`,
    );
    assert.deepEqual(
      auditRows.map((row) => row.action),
      ['account.wechat.bind', 'auth.login', 'auth.login'],
    );
    const auditJson = JSON.stringify(auditRows);
    assert.ok(!auditJson.includes('openid-wh1'));
    assert.ok(!auditJson.includes(expectedHash('openid-wh1')));
    assert.ok(!auditJson.includes(operatorPassword));
    assert.ok(!auditJson.includes(firstToken));
    assert.deepEqual(JSON.parse(String(auditRows[1]!.after_json)).method, 'wechat');
    console.log('P12_1_BIND first=ok silent=ok unique=ok list_redacted=ok audit_redacted=ok');
  } finally {
    await c.dispose();
  }
});

test('P12-1 重置/停用/解绑联动：撤销会话、重置解绑、停用保留绑定、解绑只终止 miniapp 会话', async () => {
  const c = await fixture();
  const app = appWithWechat(c.db);
  try {
    const admin = await loginWeb(app, 'owner', ownerPassword);
    await createOperator(admin, 'wh1');
    const bind = async (code: string) =>
      (
        await mini(app, 'bind', { code, username: 'wh1', password: operatorPassword }).expect(200)
      ).body.data.token as string;

    const firstToken = await bind('openid-wh1');
    await request(app)
      .post('/api/v1/miniapp/unbind')
      .auth(firstToken, { type: 'bearer' })
      .expect(200);
    await request(app)
      .get('/api/v1/auth/me')
      .auth(firstToken, { type: 'bearer' })
      .expect(401);
    assert.equal((await mini(app, 'login', { code: 'openid-wh1' }).expect(409)).body.code, 'MINIAPP_BIND_REQUIRED');
    let row = await c.db.get(
      "SELECT status,openid_hash,unbound_at FROM account_wechat_binding WHERE owner_id='wh1'",
    );
    assert.equal(row?.status, 'revoked');
    assert.equal(row?.openid_hash, null);
    assert.notEqual(row?.unbound_at, null);

    // 同账号同 appid 重新绑定复用原行；管理员解绑只撤销 miniapp 会话。
    await bind('openid-wh1');
    assert.equal(
      Number((await c.db.get("SELECT COUNT(*) AS n FROM account_wechat_binding WHERE owner_id='wh1'"))?.n),
      1,
    );
    const operatorWeb = await loginWeb(app, 'wh1', operatorPassword);
    await admin
      .post('/api/v1/accounts/wh1/unbind-wechat')
      .set('Origin', origin)
      .expect(200);
    assert.equal((await mini(app, 'login', { code: 'openid-wh1' }).expect(409)).body.code, 'MINIAPP_BIND_REQUIRED');
    await operatorWeb.get('/api/v1/auth/me').expect(200);

    // 停用：删除全部会话但保留绑定；静默登录 403，启用后可再次静默登录。
    const disabledToken = await bind('openid-wh1');
    await admin.post('/api/v1/accounts/wh1/disable').set('Origin', origin).expect(200);
    await request(app)
      .get('/api/v1/auth/me')
      .auth(disabledToken, { type: 'bearer' })
      .expect(401);
    assert.equal((await mini(app, 'login', { code: 'openid-wh1' }).expect(403)).body.code, 'ACCOUNT_DISABLED');
    row = await c.db.get("SELECT status FROM account_wechat_binding WHERE owner_id='wh1'");
    assert.equal(row?.status, 'active');
    await admin.post('/api/v1/accounts/wh1/enable').set('Origin', origin).expect(200);
    await mini(app, 'login', { code: 'openid-wh1' }).expect(200);

    // 重置：撤销 Web/miniapp 全部会话并解绑；旧令牌 401，小程序回到 BIND_REQUIRED。
    const resetToken = await bind('openid-wh1');
    const webAfterEnable = await loginWeb(app, 'wh1', operatorPassword);
    await webAfterEnable.get('/api/v1/auth/me').expect(200);
    await admin
      .post('/api/v1/accounts/wh1/reset-password')
      .set('Origin', origin)
      .send({ password: nextOperatorPassword })
      .expect(200);
    await request(app)
      .get('/api/v1/auth/me')
      .auth(resetToken, { type: 'bearer' })
      .expect(401);
    await webAfterEnable.get('/api/v1/auth/me').expect(401);
    assert.equal((await mini(app, 'login', { code: 'openid-wh1' }).expect(409)).body.code, 'MINIAPP_BIND_REQUIRED');
    row = await c.db.get("SELECT status,openid_hash,unbound_at FROM account_wechat_binding WHERE owner_id='wh1'");
    assert.equal(row?.status, 'revoked');
    assert.equal(row?.openid_hash, null);
    assert.notEqual(row?.unbound_at, null);

    const resetAudit = await c.db.get(
      `SELECT actor,after_json FROM operation_log
      WHERE action='account.password-reset' AND target_id='wh1' ORDER BY id DESC LIMIT 1`,
    );
    assert.equal(resetAudit?.actor, 'owner');
    const after = JSON.parse(String(resetAudit?.after_json)) as Record<string, unknown>;
    assert.equal(after.sessionsRevoked, true);
    assert.equal(after.wechatBindingRevoked, true);
    assert.ok(!JSON.stringify(resetAudit).includes(nextOperatorPassword));
    assert.ok(!JSON.stringify(resetAudit).includes(expectedHash('openid-wh1')));
    console.log('P12_1_LINK reset=revoke_session+unbind disable=keep_binding unbind=miniapp_only audit=ok');
  } finally {
    await c.dispose();
  }
});

test('P12-1 旧库（059 未应用）：列表 miniappAvailable=false、重置/解绑/小程序 409，基础账号 CRUD 保持可用', async () => {
  const c = await fixture('058_master_config');
  const app = appWithWechat(c.db);
  try {
    const admin = await loginWeb(app, 'owner', ownerPassword);
    const accounts = (await admin.get('/api/v1/accounts').expect(200)).body.data as Array<Record<string, unknown>>;
    const owner = accounts.find((account) => account.username === 'owner')!;
    assert.equal(owner.miniappAvailable, false);
    assert.equal(owner.miniappBound, false);
    assert.equal(owner.miniappLastLoginAt, null);
    await createOperator(admin, 'wh1');

    const reset = await admin
      .post('/api/v1/accounts/wh1/reset-password')
      .set('Origin', origin)
      .send({ password: nextOperatorPassword })
      .expect(409);
    assert.equal(reset.body.code, 'SCHEMA_NOT_MIGRATED');
    const unbind = await admin
      .post('/api/v1/accounts/wh1/unbind-wechat')
      .set('Origin', origin)
      .expect(409);
    assert.equal(unbind.body.code, 'SCHEMA_NOT_MIGRATED');
    const miniLogin = await mini(app, 'login', { code: 'openid-wh1' }).expect(409);
    assert.equal(miniLogin.body.code, 'SCHEMA_NOT_MIGRATED');
    const miniBind = await mini(app, 'bind', {
      code: 'openid-wh1',
      username: 'wh1',
      password: operatorPassword,
    }).expect(409);
    assert.equal(miniBind.body.code, 'SCHEMA_NOT_MIGRATED');

    await admin.post('/api/v1/accounts/wh1/disable').set('Origin', origin).expect(200);
    await admin.post('/api/v1/accounts/wh1/enable').set('Origin', origin).expect(200);
    await admin
      .patch('/api/v1/accounts/wh1')
      .set('Origin', origin)
      .send({ role: 'admin' })
      .expect(200);
    console.log('P12_1_OLD_DB list=available_false reset=409 unbind=409 miniapp=409 crud=ok');
  } finally {
    await c.dispose();
  }
});
