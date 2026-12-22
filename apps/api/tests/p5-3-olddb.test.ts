import { test } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { fixture } from './fixture.ts';
import { ownerHistory } from '../src/features/catalog/repository.ts';
import { legacyOverview } from '../src/features/catalog/legacy.ts';
import { lookupCatalogBarcode, searchCatalog, traceCatalogBarcode } from '../src/features/catalog/query.ts';

const owner = 'DEMO-SUPPLIER';
const origin = 'http://127.0.0.1:5173';

/** 未应用 055/056 的旧库：新 owner/legacy 接口必须 409 SCHEMA_NOT_MIGRATED，不能 500 或静默 200。 */
test('053/054 旧库：owner-scoped / legacy 新接口统一 409；既有 legacy 读兼容不 500', async () => {
  const c = await fixture('054_p52_owner_statements');
  try {
    assert.equal(await c.db.get("SHOW TABLES LIKE 'catalog_owner_heads'"), undefined);
    await assert.rejects(ownerHistory(c.db, owner, 1), { code: 'SCHEMA_NOT_MIGRATED', status: 409 });
    await assert.rejects(legacyOverview(c.db), { code: 'SCHEMA_NOT_MIGRATED', status: 409 });
    await assert.rejects(
      searchCatalog(c.db, { ownerCode: owner, q: '', page: 1, pageSize: 50 }),
      { code: 'SCHEMA_NOT_MIGRATED', status: 409 },
    );
    await assert.rejects(lookupCatalogBarcode(c.db, 'DEMO-032-11', owner), {
      code: 'SCHEMA_NOT_MIGRATED',
      status: 409,
    });
    await assert.rejects(traceCatalogBarcode(c.db, 'DEMO-032-11', { ownerCode: owner }), {
      code: 'SCHEMA_NOT_MIGRATED',
      status: 409,
    });
    // 没有 ownerCode 的既有 legacy 读兼容仍可用（非新 owner-scoped 语义）。
    const legacySearch = await searchCatalog(c.db, { q: 'DEMO-032', page: 1, pageSize: 50 });
    assert.equal(legacySearch.total, 6);

    const web = request.agent(c.app);
    await web
      .post('/api/v1/auth/login')
      .send({ username: 'owner', password: 'test-only-password', channel: 'web' })
      .expect(200);
    for (const path of [
      `/api/v1/catalog?ownerCode=${owner}`,
      '/api/v1/catalog/legacy/overview',
      '/api/v1/catalog/legacy/versions',
      '/api/v1/catalog/versions/1/source',
      `/api/v1/catalog/search?ownerCode=${owner}`,
      `/api/v1/catalog/lookup?ownerCode=${owner}&barcode=DEMO-032-11`,
      `/api/v1/catalog/barcode-trace?ownerCode=${owner}&barcode=DEMO-032-11`,
    ]) {
      const response = await web.get(path).set('Origin', origin).expect(409);
      assert.equal(response.body.code, 'SCHEMA_NOT_MIGRATED', path);
      // R1 F25/F26 安全错误合同：统一通用安全文案，不暴露迁移编号/内部细节。
      assert.equal(response.body.message, '该功能暂未就绪，系统还需完成升级后才能使用，请联系管理员处理', path);
      assert.doesNotMatch(String(response.body.message), /迁移|055|056/, path);
    }
    console.log('P53_OLDDB owner/legacy_guards=409 legacy_search=' + legacySearch.total);
  } finally {
    await c.dispose();
  }
});
