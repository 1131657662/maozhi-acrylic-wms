import { test } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import type { Express } from 'express';
import { workbenchSchema } from '@wms/contracts';
import { fixture } from './fixture.ts';

async function login(app: Express) {
  const web = request.agent(app);
  await web
    .post('/api/v1/auth/login')
    .send({ username: 'owner', password: 'test-only-password', channel: 'web' })
    .expect(200);
  return web;
}

/**
 * 056 把旧全局 current 指针改名为 catalog_legacy_head；dashboard 目录块必须按迁移状态
 * 读 legacy head（T11）。两种 schema 都不得出现 failed/ER_NO_SUCH_TABLE，且目录块仍指 legacy v1。
 */
test('056 库 dashboard 200 且目录块 verified：读 catalog_legacy_head，不读 owner 目录', async () => {
  const c = await fixture();
  try {
    const web = await login(c.app);
    const response = await web.get('/api/v1/web/dashboard').expect(200);
    const dashboard = workbenchSchema.parse(response.body.data);
    assert.equal(dashboard.catalogHealth.verification, 'verified');
    assert.equal(dashboard.catalogHealth.reason, null);
    assert.equal(dashboard.catalogHealth.data?.version, 1);
    assert.equal(dashboard.catalogHealth.data?.entries.value, 6);
    assert.notEqual(dashboard.verification, 'failed');
    // 056 已把 legacy 指针移到 catalog_legacy_head；dashboard 仍只读 legacy 当前版。
    assert.ok(await c.db.get("SHOW TABLES LIKE 'catalog_legacy_head'"));
    assert.equal(await c.db.get("SHOW TABLES LIKE 'catalog_head'"), undefined);
    const owner = await c.db.get("SELECT active_version_id FROM catalog_owner_heads WHERE owner_code='DEMO-SUPPLIER'");
    assert.ok(owner, '056 测试库应有 owner 目录 head（fixture）');
    assert.notEqual(Number(owner!.active_version_id), dashboard.catalogHealth.data?.version);
    console.log(
      `P53_WORKBENCH_056 catalog_version=${dashboard.catalogHealth.data?.version} verification=${dashboard.catalogHealth.verification} owner_head=${Number(owner!.active_version_id)}`,
    );
  } finally {
    await c.dispose();
  }
});

test('053 旧库 dashboard 仍 200 且目录块 verified：读旧 catalog_head', async () => {
  const c = await fixture('053_p51_trips_plan_changes');
  try {
    assert.equal(await c.db.get("SHOW TABLES LIKE 'catalog_legacy_head'"), undefined);
    assert.ok(await c.db.get("SHOW TABLES LIKE 'catalog_head'"));
    const web = await login(c.app);
    const response = await web.get('/api/v1/web/dashboard').expect(200);
    const dashboard = workbenchSchema.parse(response.body.data);
    assert.equal(dashboard.catalogHealth.verification, 'verified');
    assert.equal(dashboard.catalogHealth.data?.version, 1);
    assert.notEqual(dashboard.verification, 'failed');
    console.log(
      `P53_WORKBENCH_053 catalog_version=${dashboard.catalogHealth.data?.version} verification=${dashboard.catalogHealth.verification}`,
    );
  } finally {
    await c.dispose();
  }
});
