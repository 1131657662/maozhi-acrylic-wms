import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { fixture } from './fixture.ts';
import { createApp } from '../src/app.ts';
import { upload as legacyUpload, publish as legacyPublish, catalogFixture } from './catalog-fixture.ts';
import { sourceGroupKeyHash, sourceKeyDefinitionJson, type RuleConfig } from '../src/features/catalog/p24/source.ts';

const origin = 'http://127.0.0.1:5173';
const owner = 'DEMO-SUPPLIER';
const OP_PASS = 'Operator-pass-1';
const HEADER = '描述,品名,条码,重量,商品编码';
const csv = (...rows: string[]) => `${HEADER}\n${rows.join('\n')}\n`;

function ruleInput(sourceKeyFields: string[], note = 'P24 key migration rule') {
  return {
    ownerCode: owner,
    format: 'csv_v1',
    fileOptions: { sheetName: null, hasHeader: true, headerRow: 1, encoding: 'utf-8', delimiter: ',' },
    columns: {
      barcode: 3,
      weight: 4,
      description: 1,
      productName: 2,
      productCode: 5,
      model: null,
      batch: null,
      grade: null,
      attributes: [],
    },
    weightUnit: 'kg',
    normalization: { descriptionWhitespace: 'preserve' },
    sourceKey: { keyVersion: 1, fields: sourceKeyFields },
    note,
  };
}

const fieldOf = (item: { sourceFields: Array<{ fieldKey: string; value: string | null }> }, key: string) =>
  item.sourceFields.find((field) => field.fieldKey === key)?.value ?? null;

async function setup() {
  const c = await fixture();
  const app = createApp(c.db, [origin], true);
  const web = request.agent(app);
  await web.post('/api/v1/auth/login').send({ username: 'owner', password: 'test-only-password', channel: 'web' }).expect(200);
  const send = (path: string, body: object, key = randomUUID(), agent = web) =>
    agent.post(`/api/v1${path}`).set('Origin', origin).set('Idempotency-Key', key).send(body);
  const upload = (query: string, bytes: Buffer | string, key = randomUUID()) =>
    web
      .post(`/api/v1/catalog/uploads?${query}`)
      .set('Origin', origin)
      .set('Idempotency-Key', key)
      .set('Content-Type', 'application/octet-stream')
      .send(typeof bytes === 'string' ? Buffer.from(bytes) : bytes);
  const addProduct = async (input: { code: string; name: string; model?: string | null; external?: string | null; ownerCode?: string }) => {
    const id = randomUUID();
    await c.db.run(
      `INSERT INTO master_products(code,id,owner_code,name,model,external_code,active,created_at,updated_at,source_kind,source_del_flag,inventory_eligible)
       VALUES(?,?,?,?,?,?,1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),'erp-product',0,1)`,
      [input.code, id, input.ownerCode ?? owner, input.name, input.model ?? null, input.external ?? null],
    );
    return { id, code: input.code, name: input.name };
  };
  const r1 = (await send('/catalog/import-rules', ruleInput(['description', 'productName'], '旧规则')).expect(200)).body.data.rule;
  await send(`/catalog/import-rules/${r1.ruleId}/activate`, { expectedRevision: 0 }).expect(200);
  await send('/accounts', { username: 'op-key', password: OP_PASS }).expect(200);
  const operator = request.agent(app);
  await operator.post('/api/v1/auth/login').send({ username: 'op-key', password: OP_PASS, channel: 'web' }).expect(200);
  return { ...c, app, web, operator, send, upload, addProduct, r1 };
}

test('F-05 预览与 confirmKeyMigration：分裂/合并/冲突/安全组/无映射/不可计算；安全迁移、冲突不迁移、旧键保留、新上传复用安全组、幂等/审计', async () => {
  const c = await setup();
  try {
    const p1 = await c.addProduct({ code: '101', name: '商品一' });
    const p2 = await c.addProduct({ code: '102', name: '商品二' });
    const p3 = await c.addProduct({ code: '103', name: '商品三' });
    const p4 = await c.addProduct({ code: '104', name: '商品四' });
    // 当前已发布目录：旧规则键 = 描述+品名；目标规则键 = 描述+商品编码
    const uploaded = await c
      .upload(
        `ownerCode=${owner}&fileName=old.csv&ruleId=${c.r1.ruleId}&importScope=full`,
        csv(
          'D1,N1,B1,300.5,C1', // G1→P1（拆分为 D1/C1、D1/C2）
          'D1,N1,B2,300.5,C2',
          'D2,N2,B3,300.5,C3', // G2→P2，与 G3 合并到 D2/C3 → 商品冲突
          'D2,N3,B4,300.5,C3', // G3→P3
          'D4,N6,B7,300.5,C6', // G4→P1，与未映射 G5 合并 → mixed_mapping
          'D4,N7,B8,300.5,C6', // G5 未映射
          'D5,N8,B9,300.5,C7', // G6→P4（稍后停用 → invalid_target）
          'D6,N9,B10,300.5,C8', // G7 未映射 → unmapped
          'D7,N10,B11,300.5,C9', // G8 未映射 + 跨货主旧记忆 → invalid_target
          'DM,NM1,B12,300.5,C10', // G9→P1，与 G10 安全合并到 DM/C10
          'DM,NM2,B13,300.5,C10', // G10→P1
        ),
      )
      .expect(200);
    const oldVersionId = uploaded.body.data.version.versionId;
    const oldGroups = await c.web.get(`/api/v1/catalog/candidates/${oldVersionId}/groups`).expect(200);
    const oldGroup = (desc: string, name: string) =>
      oldGroups.body.data.items.find((item: { sourceFields: unknown }) => {
        const typed = item as { sourceFields: Array<{ fieldKey: string; value: string | null }> };
        return fieldOf(typed, 'description') === desc && fieldOf(typed, 'productName') === name;
      });
    const mappedTargets: Array<[string, string, string]> = [
      ['D1', 'N1', p1.id],
      ['D2', 'N2', p2.id],
      ['D2', 'N3', p3.id],
      ['D4', 'N6', p1.id],
      ['D5', 'N8', p4.id],
      ['DM', 'NM1', p1.id],
      ['DM', 'NM2', p1.id],
    ];
    const mappingItems = mappedTargets.map(([desc, name, productId]) => {
      const group = oldGroup(desc, name);
      assert.ok(group, `旧组 ${desc}/${name} 存在`);
      return { sourceKeySha256: group.sourceKeySha256 as string, productId };
    });
    await c
      .send(`/catalog/candidates/${oldVersionId}/mappings`, { expectedRevision: 0, items: mappingItems })
      .expect(200);
    const oldDetail = await c.web.get(`/api/v1/catalog/candidates/${oldVersionId}`).expect(200);
    assert.equal(oldDetail.body.data.readiness.reference.eligible, true);
    await c
      .send(`/catalog/versions/${oldVersionId}/publish`, {
        baseRevision: oldDetail.body.data.headRevision,
        contentSha256: oldDetail.body.data.version.contentSha256,
        publishKind: 'reference',
        expectedRevision: 1,
      })
      .expect(200);

    // 停用 P4 → 新键组 invalid_target
    await c.db.run('UPDATE master_products SET active=0 WHERE id=?', [p4.id]);
    // 跨货主旧记忆（G8 旧键）→ 新键组 invalid_target，不得迁移
    const otherOwner = (await c.web.post('/api/v1/master/owners').set('Origin', origin).send({ name: '其他货主' })).body.data.code as string;
    const crossProduct = await c.addProduct({ code: 'X1', name: '他主商品', ownerCode: otherOwner });
    const r1Config = c.r1 as unknown as RuleConfig;
    const g8Fields = { description: 'D7', productName: 'N10', productCode: 'C9' };
    const g8Key = sourceGroupKeyHash(r1Config.sourceKey, r1Config.normalization, g8Fields);
    await c.db.run(
      `INSERT INTO catalog_group_mappings(owner_code,source_key_sha256,source_key_json,product_id,mapping_status,mapping_source,confirmed_by,confirmed_at,confirmed_version_id,revision)
       VALUES(?,?,?,?,'confirmed','publish','owner',UTC_TIMESTAMP(3),?,1)`,
      [owner, g8Key, sourceKeyDefinitionJson(r1Config.sourceKey, r1Config.normalization, g8Fields), crossProduct.id, oldVersionId],
    );

    const r2 = (await c.send('/catalog/import-rules', ruleInput(['description', 'productCode'], '新规则')).expect(200)).body.data.rule;
    const memoryBefore = Number((await c.db.get('SELECT COUNT(*) AS n FROM catalog_group_mappings WHERE owner_code=?', [owner]))?.n);
    const entriesBefore = Number((await c.db.get('SELECT COUNT(*) AS n FROM catalog_entries'))?.n);
    const impact = await c.web
      .get(`/api/v1/catalog/import-rules/${r2.ruleId}/key-impact`)
      .query({ ownerCode: owner })
      .expect(200);
    const k = impact.body.data;
    assert.equal(k.ruleId, r2.ruleId);
    assert.equal(k.currentVersionId, oldVersionId);
    assert.ok(k.currentOwnerVersionNo >= 1);
    assert.equal(k.previousRuleId, c.r1.ruleId);
    assert.equal(k.sourceKeyDefinitionChanged, true);
    assert.equal(k.requiresKeyMigrationConfirmation, true);
    assert.equal(k.totalOldGroups, 10);
    assert.equal(k.totalBarcodes, 11);
    assert.equal(k.totalNewGroups, 8);
    assert.equal(k.computableOldGroups, 10);
    assert.deepEqual(k.splits, { oldGroups: 1, newGroups: 2, barcodes: 2 });
    assert.deepEqual(k.merges, { newGroups: 3, oldGroups: 6, barcodes: 6 });
    assert.equal(k.safeGroups, 3);
    assert.equal(k.safeBarcodes, 4);
    assert.equal(k.conflictGroups, 4);
    assert.equal(k.conflictBarcodes, 6);
    assert.equal(k.unmappedGroups, 1);
    assert.equal(k.unmappedBarcodes, 1);
    assert.equal(k.unmappableGroups, 0);
    assert.equal(k.unmappableBarcodes, 0);
    const reasons = k.conflicts.map((item: { reason: string }) => item.reason).sort();
    assert.deepEqual(reasons, ['invalid_target', 'invalid_target', 'mixed_mapping', 'product_conflict']);
    // 预演只读：不写映射、不改条目
    assert.equal(
      Number((await c.db.get('SELECT COUNT(*) AS n FROM catalog_group_mappings WHERE owner_code=?', [owner]))?.n),
      memoryBefore,
    );
    assert.equal(Number((await c.db.get('SELECT COUNT(*) AS n FROM catalog_entries'))?.n), entriesBefore);
    // 预览为登录态读：operator 可看，但 activate 仍 admin（t23 已覆盖）
    await c.operator.get(`/api/v1/catalog/import-rules/${r2.ruleId}/key-impact`).query({ ownerCode: owner }).expect(200);
    // 跨货主 / 不存在规则：预览校验
    await c.web.get(`/api/v1/catalog/import-rules/${r2.ruleId}/key-impact`).query({ ownerCode: 'OTHER' }).expect(422);

    // 启用并确认迁移：仅安全组写入新键
    const activateKey = randomUUID();
    const activated = await c
      .send(`/catalog/import-rules/${r2.ruleId}/activate`, { expectedRevision: 1, confirmKeyMigration: true }, activateKey)
      .expect(200);
    const km = activated.body.data.mappingImpact.keyMigration;
    assert.equal(activated.body.data.mappingImpact.sourceKeyDefinitionChanged, true);
    assert.equal(km.confirmRequested, true);
    assert.equal(km.executed, true);
    assert.equal(km.safeGroups, 3);
    assert.equal(km.safeBarcodes, 4);
    assert.equal(km.migratedGroups, 3);
    assert.equal(km.migratedBarcodes, 4);
    assert.equal(km.skippedGroups, 0);
    assert.equal(km.skippedBarcodes, 0);
    assert.equal(km.conflictGroups, 4);
    assert.equal(km.conflictBarcodes, 6);
    assert.equal(km.unmappedGroups, 1);
    assert.equal(km.unmappedBarcodes, 1);
    assert.equal(km.unmappableGroups, 0);
    assert.equal(km.unmappableBarcodes, 0);

    const r2Config = r2 as unknown as RuleConfig;
    const keyFor = (description: string, productCode: string) =>
      sourceGroupKeyHash(r2Config.sourceKey, r2Config.normalization, { description, productCode, productName: null });
    const safeKeys = [keyFor('D1', 'C1'), keyFor('D1', 'C2'), keyFor('DM', 'C10')];
    const safeKey0 = safeKeys[0]!;
    const conflictKeys = [
      keyFor('D2', 'C3'),
      keyFor('D4', 'C6'),
      keyFor('D5', 'C7'),
      keyFor('D7', 'C9'),
    ];
    const unmappedKey = keyFor('D6', 'C8');
    const migratedRows = await c.db.all(
      `SELECT source_key_sha256,product_id,mapping_source,confirmed_version_id FROM catalog_group_mappings
       WHERE owner_code=? AND source_key_sha256 IN (${safeKeys.map(() => '?').join(',')})`,
      [owner, ...safeKeys],
    );
    assert.equal(migratedRows.length, 3);
    for (const row of migratedRows) {
      assert.equal(String(row.product_id), p1.id);
      assert.equal(String(row.mapping_source), 'key_migration');
      assert.equal(Number(row.confirmed_version_id), oldVersionId);
    }
    const blockedRows = await c.db.all(
      `SELECT source_key_sha256 FROM catalog_group_mappings WHERE owner_code=? AND source_key_sha256 IN (${[...conflictKeys, unmappedKey].map(() => '?').join(',')})`,
      [owner, ...conflictKeys, unmappedKey],
    );
    assert.equal(blockedRows.length, 0);
    // 旧键记忆保留（含跨货主旧键），不被删除/改写
    const oldKeyRows = await c.db.all(
      `SELECT source_key_sha256,product_id,mapping_source FROM catalog_group_mappings
       WHERE owner_code=? AND source_key_sha256 IN (${[g8Key, ...mappingItems.map((item) => item.sourceKeySha256)].map(() => '?').join(',')})`,
      [owner, g8Key, ...mappingItems.map((item) => item.sourceKeySha256)],
    );
    assert.equal(oldKeyRows.length, 8);
    const g8Row = oldKeyRows.find((row) => String(row.source_key_sha256) === g8Key);
    assert.equal(String(g8Row?.product_id), crossProduct.id);
    assert.equal(String(g8Row?.mapping_source), 'publish');

    // 审计 catalog.rule.activate 记录 keyMigration 结果
    const auditRow = await c.db.get(
      "SELECT after_json FROM operation_log WHERE action='catalog.rule.activate' ORDER BY id DESC LIMIT 1",
    );
    const auditAfter = typeof auditRow?.after_json === 'string' ? JSON.parse(auditRow.after_json) : auditRow?.after_json;
    assert.equal(auditAfter.keyMigration.executed, true);
    assert.equal(auditAfter.keyMigration.migratedGroups, 3);
    assert.equal(auditAfter.keyMigration.migratedBarcodes, 4);
    assert.equal(auditAfter.keyMigration.conflictGroups, 4);

    // 幂等重放：同键同输入返回原结果，不重复迁移/审计
    const auditCountBefore = Number(
      (await c.db.get("SELECT COUNT(*) AS n FROM operation_log WHERE action='catalog.rule.activate'"))?.n,
    );
    const safeRowBefore = await c.db.get('SELECT revision FROM catalog_group_mappings WHERE owner_code=? AND source_key_sha256=?', [
      owner,
      safeKey0,
    ]);
    const replay = await c
      .send(`/catalog/import-rules/${r2.ruleId}/activate`, { expectedRevision: 1, confirmKeyMigration: true }, activateKey)
      .expect(200);
    assert.deepEqual(replay.body.data.mappingImpact.keyMigration, km);
    assert.equal(
      Number((await c.db.get('SELECT COUNT(*) AS n FROM operation_log WHERE action=\'catalog.rule.activate\''))?.n),
      auditCountBefore,
    );
    const safeRowAfter = await c.db.get('SELECT revision FROM catalog_group_mappings WHERE owner_code=? AND source_key_sha256=?', [
      owner,
      safeKey0,
    ]);
    assert.equal(Number(safeRowAfter?.revision), Number(safeRowBefore?.revision));

    // 新上传使用新规则：安全组复用已迁移映射；冲突组需人工（conflict/invalid/未映射），不静默套用
    const reuse = await c
      .upload(
        `ownerCode=${owner}&fileName=new.csv&importScope=full`,
        csv(
          'D1,N1,B1,300.5,C1',
          'D1,N1,B2,300.5,C2',
          'DM,NM1,B12,300.5,C10',
          'DM,NM2,B13,300.5,C10',
          'D2,N2,B3,300.5,C3',
          'D2,N3,B4,300.5,C3',
          'D5,N8,B9,300.5,C7',
          'D6,N9,B10,300.5,C8',
        ),
      )
      .expect(200);
    const reuseVersion = reuse.body.data.version.versionId;
    const reuseGroups = await c.web.get(`/api/v1/catalog/candidates/${reuseVersion}/groups`).expect(200);
    const newGroup = (description: string, productCode: string) =>
      reuseGroups.body.data.items.find((item: { sourceFields: unknown }) => {
        const typed = item as { sourceFields: Array<{ fieldKey: string; value: string | null }> };
        return fieldOf(typed, 'description') === description && fieldOf(typed, 'productCode') === productCode;
      });
    for (const [desc, code] of [
      ['D1', 'C1'],
      ['D1', 'C2'],
      ['DM', 'C10'],
    ] as const) {
      const group = newGroup(desc, code);
      assert.equal(group.status, 'mapped', `安全组 ${desc}/${code} 应复用迁移映射`);
      assert.equal(String(group.product.id), p1.id);
    }
    const conflictGroup = newGroup('D2', 'C3');
    assert.equal(conflictGroup.status, 'conflict');
    assert.equal(conflictGroup.product, null);
    const invalidGroup = newGroup('D5', 'C7');
    assert.equal(invalidGroup.status, 'invalid');
    assert.equal(String(invalidGroup.product?.id), p4.id);
    assert.equal(invalidGroup.product?.active, false);
    const noMapGroup = newGroup('D6', 'C8');
    assert.notEqual(noMapGroup.status, 'mapped');
    assert.equal(noMapGroup.product, null);
    const conflictEntry = await c.db.get(
      "SELECT product_id FROM catalog_entries WHERE version_id=? AND barcode='B3'",
      [reuseVersion],
    );
    assert.equal(conflictEntry?.product_id, null);
    console.log('F05_KEY_MIGRATION preview=ok splits=1 merges=3 safe=3 conflict=4 migrated=3 old_keys_kept=ok reuse_safe=ok conflict_manual=ok audit=ok idempotent=ok');
  } finally {
    await c.dispose();
  }
});

test('F-05 无 confirmKeyMigration 时不自动迁移：返回 skipped 计数，旧键保留、新键不写入', async () => {
  const c = await setup();
  try {
    const p1 = await c.addProduct({ code: '101', name: '商品一' });
    const p2 = await c.addProduct({ code: '102', name: '商品二' });
    const uploaded = await c
      .upload(
        `ownerCode=${owner}&fileName=noconfirm.csv&ruleId=${c.r1.ruleId}&importScope=full`,
        csv('D1,N1,B1,300.5,C1', 'D2,N2,B2,300.5,C2', 'D2,N3,B3,300.5,C2'),
      )
      .expect(200);
    const versionId = uploaded.body.data.version.versionId;
    const groups = await c.web.get(`/api/v1/catalog/candidates/${versionId}/groups`).expect(200);
    const g = (desc: string, name: string) =>
      groups.body.data.items.find((item: { sourceFields: unknown }) => {
        const typed = item as { sourceFields: Array<{ fieldKey: string; value: string | null }> };
        return fieldOf(typed, 'description') === desc && fieldOf(typed, 'productName') === name;
      });
    await c
      .send(`/catalog/candidates/${versionId}/mappings`, {
        expectedRevision: 0,
        items: [
          { sourceKeySha256: g('D1', 'N1').sourceKeySha256, productId: p1.id },
          { sourceKeySha256: g('D2', 'N2').sourceKeySha256, productId: p2.id },
          { sourceKeySha256: g('D2', 'N3').sourceKeySha256, productId: p1.id },
        ],
      })
      .expect(200);
    const detail = await c.web.get(`/api/v1/catalog/candidates/${versionId}`).expect(200);
    await c
      .send(`/catalog/versions/${versionId}/publish`, {
        baseRevision: detail.body.data.headRevision,
        contentSha256: detail.body.data.version.contentSha256,
        publishKind: 'reference',
        expectedRevision: 1,
      })
      .expect(200);
    const r2 = (await c.send('/catalog/import-rules', ruleInput(['description', 'productCode'], '新规则无确认')).expect(200)).body.data.rule;
    const impact = await c.web.get(`/api/v1/catalog/import-rules/${r2.ruleId}/key-impact`).query({ ownerCode: owner }).expect(200);
    assert.equal(impact.body.data.safeGroups, 1);
    assert.equal(impact.body.data.conflictGroups, 1);
    const memoryBefore = Number((await c.db.get('SELECT COUNT(*) AS n FROM catalog_group_mappings WHERE owner_code=?', [owner]))?.n);
    const r2Config = r2 as unknown as RuleConfig;
    const safeKey = sourceGroupKeyHash(r2Config.sourceKey, r2Config.normalization, { description: 'D1', productCode: 'C1' });
    const activated = await c
      .send(`/catalog/import-rules/${r2.ruleId}/activate`, { expectedRevision: 1 })
      .expect(200);
    const km = activated.body.data.mappingImpact.keyMigration;
    assert.equal(activated.body.data.mappingImpact.sourceKeyDefinitionChanged, true);
    assert.equal(km.confirmRequested, false);
    assert.equal(km.executed, false);
    assert.equal(km.safeGroups, 1);
    assert.equal(km.safeBarcodes, 1);
    assert.equal(km.migratedGroups, 0);
    assert.equal(km.migratedBarcodes, 0);
    assert.equal(km.skippedGroups, 1);
    assert.equal(km.skippedBarcodes, 1);
    assert.equal(km.conflictGroups, 1);
    assert.equal(km.conflictBarcodes, 2);
    assert.equal(
      Number((await c.db.get('SELECT COUNT(*) AS n FROM catalog_group_mappings WHERE owner_code=?', [owner]))?.n),
      memoryBefore,
    );
    assert.equal(await c.db.get('SELECT 1 AS hit FROM catalog_group_mappings WHERE owner_code=? AND source_key_sha256=?', [owner, safeKey]), undefined);
    // 旧键仍在
    const oldKeys = groups.body.data.items.map((item: { sourceKeySha256: string }) => item.sourceKeySha256);
    assert.equal(
      Number(
        (await c.db.get(
          `SELECT COUNT(*) AS n FROM catalog_group_mappings WHERE owner_code=? AND source_key_sha256 IN (${oldKeys.map(() => '?').join(',')})`,
          [owner, ...oldKeys],
        ))?.n,
      ),
      3,
    );
    console.log('F05_NO_CONFIRM executed=false safe=1 skipped=1 migrated=0 old_keys=kept new_key=absent');
  } finally {
    await c.dispose();
  }
});

test('F-05 无 source_fields 的旧条目不可计算、不迁移（legacy head）', async () => {
  const c = await catalogFixture();
  const app = createApp(c.db, [origin], true);
  const web = request.agent(app);
  try {
    await web.post('/api/v1/auth/login').send({ username: 'owner', password: 'test-only-password', channel: 'web' }).expect(200);
    const send = (path: string, body: object, key = randomUUID()) =>
      web.post(`/api/v1${path}`).set('Origin', origin).set('Idempotency-Key', key).send(body);
    const legacy = await legacyUpload(c.db, '旧规格 L1 300.0\n旧规格 L2 300.0');
    await legacyPublish(c.db, legacy.version!.versionId);
    const r1 = (await send('/catalog/import-rules', ruleInput(['description', 'productName'], '旧规则')).expect(200)).body.data.rule;
    await send(`/catalog/import-rules/${r1.ruleId}/activate`, { expectedRevision: 0 }).expect(200);
    const r2 = (await send('/catalog/import-rules', ruleInput(['description', 'productCode'], '新规则')).expect(200)).body.data.rule;
    const impact = await web.get(`/api/v1/catalog/import-rules/${r2.ruleId}/key-impact`).query({ ownerCode: owner }).expect(200);
    const k = impact.body.data;
    assert.equal(k.sourceKeyDefinitionChanged, true);
    assert.equal(k.totalOldGroups, 2);
    assert.equal(k.totalBarcodes, 2);
    assert.equal(k.unmappableGroups, 2);
    assert.equal(k.unmappableBarcodes, 2);
    assert.equal(k.computableOldGroups, 0);
    assert.equal(k.totalNewGroups, 0);
    assert.equal(k.safeGroups, 0);
    assert.equal(k.conflictGroups, 0);
    assert.equal(k.unmappedGroups, 0);
    const activated = await send(`/catalog/import-rules/${r2.ruleId}/activate`, {
      expectedRevision: 1,
      confirmKeyMigration: true,
    }).expect(200);
    const km = activated.body.data.mappingImpact.keyMigration;
    assert.equal(km.executed, true);
    assert.equal(km.safeGroups, 0);
    assert.equal(km.migratedGroups, 0);
    assert.equal(km.unmappableGroups, 2);
    assert.equal(km.unmappableBarcodes, 2);
    assert.equal(
      Number((await c.db.get('SELECT COUNT(*) AS n FROM catalog_group_mappings WHERE owner_code=?', [owner]))?.n),
      0,
    );
    console.log('F05_UNMAPPABLE legacy_groups=2 safe=0 migrated=0 unmappable=2');
  } finally {
    await c.dispose();
  }
});
