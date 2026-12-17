import { test } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { decimalToGrams } from '../src/db/weight.ts';
import { catalogFixture, catalogRowCounts, catalogSnapshot, publish, upload } from './catalog-fixture.ts';
import { fixture } from './fixture.ts';

type WebClient = ReturnType<typeof request.agent>;

test('目录只读查询支持搜索、规格聚合、候选轨迹和扫描测试', async () => {
  const fixture = await createReadFixture();
  try {
    const before = await catalogSnapshot(fixture.db);
    const counts = await catalogRowCounts(fixture.db);
    await assertSearch(fixture.web, fixture.currentVersionId, fixture.revision);
    await assertSummary(fixture.web, fixture.db, fixture.currentVersionId);
    await assertTrace(fixture.web, fixture.db, fixture.currentVersionId, fixture.candidateVersionId);
    await assertLookup(fixture.web, fixture.currentVersionId, fixture.revision);
    await assertVersionTimes(fixture.web, fixture.db);
    assert.deepEqual(await catalogRowCounts(fixture.db), counts);
    assert.deepEqual(await catalogSnapshot(fixture.db), before);
  } finally {
    await fixture.dispose();
  }
});

test('P23-14 旧库（未应用 056）轨迹回放：ownerVersionNo=null、时间 ISO、owner 查询仍 409', async () => {
  const { app, dispose } = await fixture('055_p53_owner_capability');
  try {
    const web = request.agent(app);
    await web
      .post('/api/v1/auth/login')
      .send({ username: 'owner', password: 'test-only-password', channel: 'web' })
      .expect(200);
    const trace = await web.get('/api/v1/catalog/barcode-trace').query({ barcode: 'DEMO-032-11' }).expect(200);
    const versions = trace.body.data.versions as Array<{
      versionId: number;
      ownerVersionNo?: unknown;
      createdAt: string;
      publishedAt: string | null;
    }>;
    assert.ok(versions.length >= 1);
    for (const version of versions) {
      assert.equal(version.ownerVersionNo, null, '旧库无 owner_version_no 列，ownerVersionNo=null');
      assert.equal(new Date(version.createdAt).toISOString(), version.createdAt, 'createdAt 为 ISO');
      assert.ok(version.publishedAt === null || new Date(version.publishedAt).toISOString() === version.publishedAt);
    }
    assert.ok(versions.every((version, index) => index === 0 || versions[index - 1]!.versionId <= version.versionId));
    const ownerTrace = await web
      .get('/api/v1/catalog/barcode-trace')
      .query({ barcode: 'DEMO-032-11', ownerCode: 'DEMO-SUPPLIER' })
      .expect(409);
    assert.equal(ownerTrace.body.code, 'SCHEMA_NOT_MIGRATED');
  } finally {
    await dispose();
  }
});

async function createReadFixture() {
  const { db, dispose, app } = await catalogFixture();
  try {
    const rows = Array.from({ length: 51 }, (_, index) => `PAGE SPEC PAGE-${String(index + 1).padStart(3, '0')} 400.0`);
    const current = await upload(
      db,
      [
        'H815B FIBER TRACE-BARCODE-001 300.0',
        'H815B FIBER TRACE-BARCODE-002 301.0',
        'N32 FIBER OTHER-BARCODE-003 350.0',
        ...rows,
      ].join('\n'),
    );
    await publish(db, current.version!.versionId);
    const candidate = await upload(db, 'H815B FIBER TRACE-BARCODE-001 302.0\nNEW FIBER CANDIDATE-BARCODE-004 500.0');
    const web = request.agent(app);
    await web
      .post('/api/v1/auth/login')
      .send({ username: 'owner', password: 'test-only-password', channel: 'web' })
      .expect(200);
    return {
      db,
      dispose,
      web,
      currentVersionId: current.version!.versionId,
      candidateVersionId: candidate.version!.versionId,
      revision: Number(
        (await db.get('SELECT revision FROM catalog_owner_heads WHERE owner_code=?', ['DEMO-SUPPLIER']))?.revision,
      ),
    };
  } catch (error) {
    await dispose();
    throw error;
  }
}

async function assertSearch(web: WebClient, currentVersionId: number, revision: number) {
    const exact = await web
      .get('/api/v1/catalog/search')
      .query({ ownerCode: 'DEMO-SUPPLIER', q: 'TRACE-BARCODE-001' })
      .expect(200);
  assert.equal(exact.body.data.total, 1);
  assert.equal(exact.body.data.items[0].barcode, 'TRACE-BARCODE-001');
  assert.deepEqual(exact.body.data.version, { versionId: currentVersionId, status: 'published', revision });
    const fragment = await web
      .get('/api/v1/catalog/search')
      .query({ ownerCode: 'DEMO-SUPPLIER', q: 'TRACE-BARCODE-00' })
      .expect(200);
  assert.equal(fragment.body.data.total, 2);
    const spec = await web.get('/api/v1/catalog/search').query({ ownerCode: 'DEMO-SUPPLIER', q: 'H815B' }).expect(200);
  assert.equal(spec.body.data.total, 2);
    const secondPage = await web
      .get('/api/v1/catalog/search')
      .query({ ownerCode: 'DEMO-SUPPLIER', q: 'PAGE-', page: 2, pageSize: 50 })
      .expect(200);
  assert.equal(secondPage.body.data.total, 51);
  assert.equal(secondPage.body.data.items.length, 1);
}

async function assertSummary(web: WebClient, db: Awaited<ReturnType<typeof catalogFixture>>['db'], versionId: number) {
    const result = await web.get('/api/v1/catalog/spec-summary').query({ ownerCode: 'DEMO-SUPPLIER' }).expect(200);
  const summary = result.body.data.items.find((item: { sourceSpec: string }) => item.sourceSpec === 'H815B FIBER');
  assert.equal(result.body.data.version.versionId, versionId);
  assert.equal(summary.barcodeCount, 2);
  assert.equal(summary.totalWeightGrams, 601000);
  assert.equal(summary.minWeightGrams, 300000);
  assert.equal(summary.maxWeightGrams, 301000);
  assert.equal(summary.averageWeightGrams, 300500);
  const entries = await db.all('SELECT weight_tonnes FROM catalog_entries WHERE version_id=? AND source_spec=?', [
    versionId,
    'H815B FIBER',
  ]);
  const total = entries.reduce((sum, row) => sum + decimalToGrams(row.weight_tonnes), 0);
  assert.equal(summary.totalWeightGrams, total);
}

async function assertTrace(
  web: WebClient,
  db: Awaited<ReturnType<typeof catalogFixture>>['db'],
  currentVersionId: number,
  candidateVersionId: number,
) {
    const result = await web
      .get('/api/v1/catalog/barcode-trace')
      .query({ ownerCode: 'DEMO-SUPPLIER', barcode: 'TRACE-BARCODE-001' })
      .expect(200);
  const trace = result.body.data;
  assert.deepEqual(
    trace.versions.map((version: { versionId: number }) => version.versionId),
    [currentVersionId, candidateVersionId],
  );
  assert.deepEqual(
    trace.versions.map((version: { status: string }) => version.status),
    ['published', 'validated'],
  );
  assert.equal(trace.firstVersionId, currentVersionId);
  assert.equal(trace.lastVersionId, candidateVersionId);
  // P23-14（K1）：每行带该货主内版本号（与库内 owner_version_no 一致），时间统一 ISO（UTC）。
  const stored = new Map(
    (
      await db.all('SELECT version_id,owner_version_no FROM catalog_versions WHERE version_id IN (?,?)', [
        currentVersionId,
        candidateVersionId,
      ])
    ).map((row) => [Number(row.version_id), Number(row.owner_version_no)]),
  );
  for (const version of trace.versions as Array<{
    versionId: number;
    ownerVersionNo: number | null;
    createdAt: string;
    publishedAt: string | null;
  }>) {
    assert.equal(version.ownerVersionNo, stored.get(version.versionId), 'ownerVersionNo 取货主内版本号');
    assert.equal(new Date(version.createdAt).toISOString(), version.createdAt, 'createdAt 为 ISO');
    assert.ok(version.publishedAt === null || new Date(version.publishedAt).toISOString() === version.publishedAt);
  }
  assert.equal((trace.versions[0] as { ownerVersionNo: number | null }).ownerVersionNo, 1);
  assert.equal((trace.versions[1] as { ownerVersionNo: number | null }).ownerVersionNo, 2);
}

async function assertVersionTimes(web: WebClient, db: Awaited<ReturnType<typeof catalogFixture>>['db']) {
  const overview = (await web.get('/api/v1/catalog').query({ ownerCode: 'DEMO-SUPPLIER' }).expect(200)).body.data as {
    current: { versionId: number; createdAt: string; publishedAt: string | null };
  };
  const history = (
    await web.get('/api/v1/catalog/versions').query({ ownerCode: 'DEMO-SUPPLIER' }).expect(200)
  ).body.data as { items: Array<{ versionId: number; createdAt: string; publishedAt: string | null }> };
  assert.ok(overview.current.createdAt.endsWith('Z') && new Date(overview.current.createdAt).toISOString() === overview.current.createdAt);
  assert.ok(
    overview.current.publishedAt !== null &&
      new Date(overview.current.publishedAt).toISOString() === overview.current.publishedAt,
  );
  for (const item of history.items) {
    assert.equal(new Date(item.createdAt).toISOString(), item.createdAt);
    assert.ok(item.publishedAt === null || new Date(item.publishedAt).toISOString() === item.publishedAt);
  }
  // 与库内 UTC 文本对应：ISO 解析后是同一时刻。
  const raw = await db.get('SELECT created_at,published_at FROM catalog_versions WHERE version_id=?', [
    overview.current.versionId,
  ]);
  assert.equal(
    new Date(overview.current.createdAt).toISOString(),
    new Date(`${String(raw?.created_at).replace(' ', 'T')}Z`).toISOString(),
  );
}

async function assertLookup(web: WebClient, currentVersionId: number, revision: number) {
    const found = await web
      .get('/api/v1/catalog/lookup')
      .query({ ownerCode: 'DEMO-SUPPLIER', barcode: 'TRACE-BARCODE-001' })
      .expect(200);
  assert.deepEqual(found.body.data, {
    found: true,
    barcode: 'TRACE-BARCODE-001',
    version: { versionId: currentVersionId, status: 'published', revision },
    entry: { sourceSpec: 'H815B FIBER', weightGrams: 300000 },
    ownerCode: 'DEMO-SUPPLIER',
    attribution: 'unmapped',
    product: null,
  });
    const missing = await web
      .get('/api/v1/catalog/lookup')
      .query({ ownerCode: 'DEMO-SUPPLIER', barcode: 'ABSENT-BARCODE' })
      .expect(200);
  assert.deepEqual(missing.body.data, {
    found: false,
    barcode: 'ABSENT-BARCODE',
    version: { versionId: currentVersionId, status: 'published', revision },
    entry: null,
    ownerCode: 'DEMO-SUPPLIER',
    otherOwner: false,
  });
}
