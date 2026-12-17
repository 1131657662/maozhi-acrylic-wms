import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { catalogFixture, fact, catalogSnapshot } from './catalog-fixture.ts';
import { createApp } from '../src/app.ts';

const origin = 'http://127.0.0.1:5173';
test('目录 HTTP：鉴权、空快照、旧协议计数持久门禁', async () => {
  const { db, dispose } = await catalogFixture();
  try {
    const app = createApp(db, [origin], true),
      web = request.agent(app);
    await web
      .post('/api/v1/auth/login')
      .send({ username: 'owner', password: 'test-only-password', channel: 'web' })
      .expect(200);
    const empty = await web
      .post('/api/v1/catalog/uploads?ownerCode=DEMO-SUPPLIER&encoding=utf-8&fileName=sku.txt')
      .set('Origin', origin)
      .set('Idempotency-Key', randomUUID())
      .set('Content-Type', 'application/octet-stream')
      .send(Buffer.alloc(0))
      .expect(200);
    assert.equal(empty.body.data.version.entryCount, 0);
    for (const channel of ['pda', 'miniapp']) {
      const login = await request(app)
        .post('/api/v1/auth/login')
        .send({ username: 'owner', password: 'test-only-password', channel })
        .expect(200);
      const token = String(login.body.data.token),
        before = await catalogSnapshot(db);
      await request(app)
        .post('/api/v1/catalog/uploads?ownerCode=DEMO-SUPPLIER&encoding=utf-8&fileName=sku.txt')
        .auth(token, { type: 'bearer' })
        .set('Content-Type', 'application/octet-stream')
        .send('规格 A 300')
        .expect(403);
      await request(app)
        .post('/api/v1/catalog/versions/2/publish')
        .auth(token, { type: 'bearer' })
        .send({})
        .expect(403);
      assert.deepEqual(await catalogSnapshot(db), before);
      if (channel === 'pda')
        await request(app)
          .post('/api/v1/scan/plans/DEMO-001/facts')
          .auth(token, { type: 'bearer' })
          .send(fact())
          .expect(200);
    }
    const gate = (await web.get('/api/v1/catalog').expect(200)).body.data.gate;
    assert.equal(gate.allowed, false);
    assert.equal(gate.legacyRequests, 1);
    const version = empty.body.data.version,
      before = await catalogSnapshot(db);
    const rejected = await web
      .post(`/api/v1/catalog/versions/${version.versionId}/publish`)
      .set('Origin', origin)
      .set('Idempotency-Key', randomUUID())
      .send({ baseRevision: version.baseRevision, contentSha256: version.contentSha256 })
      .expect(409);
    assert.equal(rejected.body.code, 'CATALOG_PUBLISH_BLOCKED');
    assert.deepEqual(await catalogSnapshot(db), before);
    console.log(
      'B1C1_HTTP empty_snapshot=accepted pda_upload_publish=403 miniapp_upload_publish=403 legacy_gate=409 unchanged=true',
    );
  } finally {
    await dispose();
  }
});

test('P23-19 K1b 兼容（T8 F-01）：旧格式 upload/copy 持久化幂等结果仍可读取/重放，时间 ISO 且无重复写入', async () => {
  const { db, dispose } = await catalogFixture();
  try {
    const app = createApp(db, [origin], true),
      web = request.agent(app);
    await web
      .post('/api/v1/auth/login')
      .send({ username: 'owner', password: 'test-only-password', channel: 'web' })
      .expect(200);
    // P23 之前的持久化格式：库内 UTC 文本 `YYYY-MM-DD HH:MM:SS.mmm`（非 ISO）。
    const toLegacyDbText = (iso: string) => new Date(iso).toISOString().replace('T', ' ').replace('Z', '');
    const legacyText = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}\.\d{3}$/;

    // ---- catalog.upload：旧 result_json 的 version.createdAt/publishedAt 为库内文本
    const uploadKey = randomUUID();
    const uploadQuery = { ownerCode: 'DEMO-SUPPLIER', encoding: 'utf-8', fileName: 'p23-old-result.txt' };
    const uploaded = await web
      .post('/api/v1/catalog/uploads')
      .query(uploadQuery)
      .set('Origin', origin)
      .set('Idempotency-Key', uploadKey)
      .set('Content-Type', 'application/octet-stream')
      .send(Buffer.from('P23OLD FIBER P23-OLD-001 300.0'))
      .expect(200);
    const uploadedVersion = uploaded.body.data.version as {
      versionId: number;
      createdAt: string;
      publishedAt: string | null;
    };
    assert.match(uploadedVersion.createdAt, /^\d{4}-\d{2}-\d{2}T.*Z$/);
    const uploadCommandKey = `catalog.upload:owner:${uploadKey}`;
    const uploadResultRow = await db.get('SELECT result_json FROM idempotent_commands WHERE command_key=?', [uploadCommandKey]);
    const oldUploadResult = JSON.parse(String(uploadResultRow?.result_json)) as {
      version: { createdAt: string; publishedAt: string | null };
    };
    oldUploadResult.version.createdAt = toLegacyDbText(uploadedVersion.createdAt);
    oldUploadResult.version.publishedAt = toLegacyDbText(new Date().toISOString());
    assert.match(oldUploadResult.version.createdAt, legacyText);
    assert.match(String(oldUploadResult.version.publishedAt), legacyText);
    await db.run('UPDATE idempotent_commands SET result_json=? WHERE command_key=?', [
      JSON.stringify(oldUploadResult),
      uploadCommandKey,
    ]);
    const versionsBeforeUploadReplay = Number((await db.get('SELECT COUNT(*) AS n FROM catalog_versions'))?.n);
    const entriesBeforeUploadReplay = Number((await db.get('SELECT COUNT(*) AS n FROM catalog_entries'))?.n);

    // 读取旧结果：GET /catalog/uploads/:id 200，时间 ISO（重新水合当前版本），不只读旧文本。
    const readBack = await web.get(`/api/v1/catalog/uploads/${uploadKey}`).set('Origin', origin).expect(200);
    const readVersion = readBack.body.data.version as {
      versionId: number;
      createdAt: string;
      publishedAt: string | null;
    };
    assert.equal(readVersion.versionId, uploadedVersion.versionId);
    assert.equal(readVersion.createdAt, uploadedVersion.createdAt);
    assert.equal(readVersion.publishedAt, uploadedVersion.publishedAt);
    assert.equal(new Date(readVersion.createdAt).toISOString(), readVersion.createdAt);

    // 同幂等键重放：200 返回旧结果（时间 ISO），无重复版本/条目写入。
    const uploadReplay = await web
      .post('/api/v1/catalog/uploads')
      .query(uploadQuery)
      .set('Origin', origin)
      .set('Idempotency-Key', uploadKey)
      .set('Content-Type', 'application/octet-stream')
      .send(Buffer.from('P23OLD FIBER P23-OLD-001 300.0'))
      .expect(200);
    assert.equal(uploadReplay.body.data.version.versionId, uploadedVersion.versionId);
    assert.equal(uploadReplay.body.data.version.createdAt, uploadedVersion.createdAt);
    assert.equal(
      Number((await db.get('SELECT COUNT(*) AS n FROM catalog_versions'))?.n),
      versionsBeforeUploadReplay,
      'upload 旧幂等重放不新建版本',
    );
    assert.equal(
      Number((await db.get('SELECT COUNT(*) AS n FROM catalog_entries'))?.n),
      entriesBeforeUploadReplay,
      'upload 旧幂等重放不重复写条目',
    );

    // ---- catalog.copy_legacy：旧 result_json 的 version.createdAt/publishedAt 为库内文本
    const copyKey = randomUUID();
    const copyBody = { ownerCode: 'DEMO-SUPPLIER', note: 'P23 old copy result' };
    const copied = await web
      .post('/api/v1/catalog/legacy/versions/1/copy')
      .set('Origin', origin)
      .set('Idempotency-Key', copyKey)
      .send(copyBody)
      .expect(200);
    const copiedVersion = copied.body.data.version as {
      versionId: number;
      createdAt: string;
      publishedAt: string | null;
    };
    assert.match(copiedVersion.createdAt, /^\d{4}-\d{2}-\d{2}T.*Z$/);
    assert.equal(copiedVersion.publishedAt, null);
    const copyCommandKey = `catalog.copy_legacy:owner:${copyKey}`;
    const copyResultRow = await db.get('SELECT result_json FROM idempotent_commands WHERE command_key=?', [copyCommandKey]);
    const oldCopyResult = JSON.parse(String(copyResultRow?.result_json)) as {
      version: { createdAt: string; publishedAt: string | null };
    };
    oldCopyResult.version.createdAt = toLegacyDbText(copiedVersion.createdAt);
    oldCopyResult.version.publishedAt = toLegacyDbText(new Date().toISOString());
    await db.run('UPDATE idempotent_commands SET result_json=? WHERE command_key=?', [
      JSON.stringify(oldCopyResult),
      copyCommandKey,
    ]);
    const versionsBeforeCopyReplay = Number((await db.get('SELECT COUNT(*) AS n FROM catalog_versions'))?.n);
    const entriesBeforeCopyReplay = Number((await db.get('SELECT COUNT(*) AS n FROM catalog_entries'))?.n);
    const copyReplay = await web
      .post('/api/v1/catalog/legacy/versions/1/copy')
      .set('Origin', origin)
      .set('Idempotency-Key', copyKey)
      .send(copyBody)
      .expect(200);
    const replayVersion = copyReplay.body.data.version as {
      versionId: number;
      createdAt: string;
      publishedAt: string | null;
    };
    assert.equal(replayVersion.versionId, copiedVersion.versionId);
    assert.equal(replayVersion.createdAt, copiedVersion.createdAt);
    assert.equal(new Date(replayVersion.createdAt).toISOString(), replayVersion.createdAt);
    assert.ok(replayVersion.publishedAt !== null);
    assert.equal(new Date(replayVersion.publishedAt).toISOString(), replayVersion.publishedAt);
    assert.equal(
      Number((await db.get('SELECT COUNT(*) AS n FROM catalog_versions'))?.n),
      versionsBeforeCopyReplay,
      'copy 旧幂等重放不新建版本',
    );
    assert.equal(
      Number((await db.get('SELECT COUNT(*) AS n FROM catalog_entries'))?.n),
      entriesBeforeCopyReplay,
      'copy 旧幂等重放不重复写条目',
    );
    console.log('P23_OLD_RESULT_REPLAY_OK', JSON.stringify({ upload: uploadedVersion.versionId, copy: copiedVersion.versionId }));
  } finally {
    await dispose();
  }
});
