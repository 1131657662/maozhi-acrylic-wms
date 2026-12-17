import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { fixture, actor } from './fixture.ts';
import { createInbound } from '../src/features/inbound/create.ts';
import { createMasterItem } from '../src/features/master-data/service.ts';
import { createCustomField } from '../src/features/custom-fields/service.ts';
import { effectiveOwnerCapability } from '../src/features/owner-capability/service.ts';
import type { Database } from '../src/db/mysql.ts';
import type { CreateInbound } from '@wms/contracts';

const owner = 'DEMO-SUPPLIER';
const origin = 'http://127.0.0.1:5173';

type Config = ReturnType<typeof baseConfig>;
function baseConfig() {
  return {
    schemaVersion: 1 as const,
    product: {
      fields: [] as {
        fieldKey: string;
        visible?: boolean;
        required?: boolean;
        searchable?: boolean;
        exportable?: boolean;
        sortOrder?: number;
      }[],
      search: { resultFields: ['name', 'model'] },
    },
    measure: {
      defaultMode: 'package_tonne' as 'package_tonne' | 'piece_weight' | null,
      allowedModes: ['package_tonne', 'piece_weight'] as ('package_tonne' | 'piece_weight')[],
      productOverrides: [] as { productId: string; defaultMode: string | null; allowedModes: string[] }[],
    },
    siteWork: { defaultPickMode: 'manual' as 'scan' | 'manual' | null },
    catalog: {
      enabled: true,
      format: 'whitespace_txt_v1' as const,
      columns: { spec: 1, barcode: 2, weight: 3, productCode: null as number | null },
      weightUnit: 'kg' as 'kg' | 'g' | 't',
      barcodeMode: 'full_exact' as const,
    },
  };
}
function save(
  web: ReturnType<typeof request.agent>,
  baseRevision: number,
  config: Config,
  key = randomUUID(),
) {
  return web
    .post(`/api/v1/master/owners/${owner}/capability/versions`)
    .set('Origin', origin)
    .set('Idempotency-Key', key)
    .send({ config, baseRevision });
}
function inboundLine(overrides: Record<string, unknown>): CreateInbound {
  return {
    ownerCode: owner,
    warehouseCode: 'DEMO-WH',
    billType: 'purchase',
    lines: [
      {
        productCode: 'ACR-032',
        packages: 1,
        weightGrams: 100000,
        measureMode: 'package_tonne',
        ...overrides,
      },
    ],
  } as CreateInbound;
}
async function inbound(db: Database, payload: CreateInbound) {
  return createInbound(db, payload, randomUUID(), actor);
}
async function capVersion(db: Database, receiptId: string) {
  return (await db.get('SELECT capability_version_id FROM inbound_receipts WHERE id=?', [receiptId]))
    ?.capability_version_id as string | null;
}

test('P5-3 货主作业设置：版本化、新单绑定、旧单不回改、权限/审计/幂等/计量策略', async () => {
  const { db, app, dispose } = await fixture();
  try {
    const web = request.agent(app);
    await web
      .post('/api/v1/auth/login')
      .send({ username: 'owner', password: 'test-only-password', channel: 'web' })
      .expect(200);
    const initial = await web.get(`/api/v1/master/owners/${owner}/capability`).expect(200);
    assert.equal(initial.body.data.configured, false);
    assert.equal(initial.body.data.revision, 0);

    // v1：默认包吨、允许两项。
    const v1 = await save(web, 0, baseConfig()).expect(200);
    assert.equal(v1.body.data.version.versionNo, 1);
    assert.equal(v1.body.data.version.configSha256.length, 64);
    const current = await web.get(`/api/v1/master/owners/${owner}/capability`).expect(200);
    assert.equal(current.body.data.configured, true);
    assert.equal(current.body.data.revision, 1);
    assert.equal(current.body.data.current.versionNo, 1);

    // 新单绑定 v1；件重批必须显式选择（默认包吨不阻断）。
    const first = await inbound(db, inboundLine({ packages: 20, weightGrams: 6_100_000 }));
    assert.equal(await capVersion(db, first.id), v1.body.data.version.id);

    // v2：默认件重；新单绑定 v2，旧单仍是 v1。
    const v2Config = baseConfig();
    v2Config.measure.defaultMode = 'piece_weight';
    const v2 = await save(web, 1, v2Config).expect(200);
    assert.equal(v2.body.data.version.versionNo, 2);
    const second = await inbound(
      db,
      inboundLine({ measureMode: undefined, packages: 2, weightGrams: 611000, pieceWeightsGrams: [305500, 305500] }),
    );
    assert.equal(await capVersion(db, second.id), v2.body.data.version.id);
    assert.equal(await capVersion(db, first.id), v1.body.data.version.id);
    const oldDetail = await web.get(`/api/v1/inbound/${first.id}`).expect(200);
    assert.equal(oldDetail.body.data.lines[0].measureMode, 'package_tonne');

    // v3：允许仅包吨；显式件重新行 422。
    const v3Config = baseConfig();
    v3Config.measure.allowedModes = ['package_tonne'];
    await save(web, 2, v3Config).expect(200);
    await assert.rejects(
      inbound(db, inboundLine({ measureMode: 'piece_weight', packages: 1, weightGrams: 305500, pieceWeightsGrams: [305500] })),
      { code: 'MEASURE_MODE_NOT_ALLOWED', status: 422 },
    );

    // v4：商品外部编码必填；新建商品缺值 422，补齐 200。
    const v4Config = baseConfig();
    v4Config.product.fields = [
      { fieldKey: 'externalCode', visible: true, required: true, searchable: true, exportable: true, sortOrder: 30 },
    ];
    await save(web, 3, v4Config).expect(200);
    await assert.rejects(
      createMasterItem(
        db,
        'products',
        { name: '作业设置必填样本', model: 'P5-3-A', ownerCode: owner },
        actor,
      ),
      { code: 'OWNER_FIELD_REQUIRED', status: 422 },
    );
    const product = await createMasterItem(
      db,
      'products',
      { name: '作业设置必填样本', model: 'P5-3-A', ownerCode: owner, externalCode: 'P53-EXT-1' },
      actor,
    );
    assert.equal(product.externalCode, 'P53-EXT-1');

    // v5：商品覆盖件重（默认仍包吨）；未传模式按覆盖解析。
    const productId = String((await db.get("SELECT id FROM master_products WHERE code='ACR-032'"))?.id);
    const v5Config = baseConfig();
    v5Config.measure.productOverrides = [
      { productId, defaultMode: 'piece_weight', allowedModes: ['piece_weight'] },
    ];
    const v5 = await save(web, 4, v5Config).expect(200);
    const overridden = await inbound(
      db,
      inboundLine({ measureMode: undefined, packages: 1, weightGrams: 305500, pieceWeightsGrams: [305500] }),
    );
    assert.equal(await capVersion(db, overridden.id), v5.body.data.version.id);
    assert.equal(
      (await db.get('SELECT measure_mode FROM inbound_lines WHERE receipt_id=?', [overridden.id]))?.measure_mode,
      'piece_weight',
    );

    // 相同配置不产生空版本；过期 baseRevision 409。
    const unchanged = await save(web, 5, v5Config).expect(422);
    assert.equal(unchanged.body.code, 'CAPABILITY_UNCHANGED');
    const stale = await save(web, 1, baseConfig()).expect(409);
    assert.equal(stale.body.code, 'CAPABILITY_BASE_CHANGED');
    assert.equal(
      Number((await db.get("SELECT COUNT(*) AS n FROM owner_capability_versions WHERE owner_code=?", [owner]))?.n),
      5,
    );

    // 幂等重放返回同一版本；历史列表可查。
    const v6Config = baseConfig();
    v6Config.siteWork.defaultPickMode = 'scan';
    v6Config.product.fields = [
      { fieldKey: 'externalCode', visible: true, required: true, searchable: false, exportable: false, sortOrder: 30 },
    ];
    const key = randomUUID();
    const v6 = await save(web, 5, v6Config, key).expect(200);
    const replay = await save(web, 5, v6Config, key).expect(200);
    assert.equal(replay.body.data.version.id, v6.body.data.version.id);
    assert.equal(
      Number((await db.get("SELECT COUNT(*) AS n FROM owner_capability_versions WHERE owner_code=?", [owner]))?.n),
      6,
    );
    const history = await web.get(`/api/v1/master/owners/${owner}/capability/versions`).expect(200);
    assert.equal(history.body.data.total, 6);
    assert.equal(history.body.data.items[0].versionNo, 6);

    // 身份字段必须可见且必填：隐藏 name/model 在归一化前 422（SPEC §4.2#4/B2）。
    const hiddenName = baseConfig();
    hiddenName.product.fields = [
      { fieldKey: 'name', visible: false, required: false, searchable: true, exportable: true, sortOrder: 10 },
    ];
    const hidden = await save(web, 6, hiddenName).expect(422);
    assert.equal(hidden.body.code, 'CAPABILITY_CONFIG_INVALID');
    assert.match(hidden.body.message, /身份字段|必须可见/);
    assert.equal(
      Number((await db.get("SELECT COUNT(*) AS n FROM owner_capability_versions WHERE owner_code=?", [owner]))?.n),
      6,
    );

    // 自定义字段未在作业设置中列出时沿用全局 searchable/exportable；全局 AND 货主。
    const customField = await createCustomField(
      db,
      {
        objectType: 'product',
        fieldKey: 'p53_fineness',
        label: '细度',
        dataType: 'number',
        unit: 'dtex',
        searchable: true,
        exportable: true,
        active: true,
      },
      actor,
    );
    for (const [label, effective] of [
      ['legacy-defaults', await effectiveOwnerCapability(db, owner, { versionId: null })],
      ['configured-not-listed', await effectiveOwnerCapability(db, owner)],
    ] as const) {
      const field = effective.fields.find((item) => item.fieldKey === 'cf:p53_fineness');
      assert.ok(field, `${label} 应包含自定义字段`);
      assert.equal(field.searchable, true, `${label} 未列出时沿用全局可搜索`);
      assert.equal(field.exportable, true, `${label} 未列出时沿用全局可导出`);
    }
    await db.run(
      `INSERT INTO custom_field_index_jobs(id,object_type,field_key,status,total,processed,created_at,updated_at)
      VALUES(UUID(),'product',?, 'succeeded',0,0,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))
      ON DUPLICATE KEY UPDATE status='succeeded',total=0,processed=0,updated_at=UTC_TIMESTAMP(3)`,
      [customField.fieldKey],
    );
    await web.get('/api/v1/master/products').query({ owner, 'cf.p53_fineness': '1' }).expect(200);
    const customCsv = await web.get('/api/v1/master/exports/products').query({ ownerCode: owner }).expect(200);
    assert.ok(String(customCsv.text).split('\r\n')[0]!.includes('细度'));

    // 有效配置：字段来源/顺序、计量默认与允许、现场、目录。
    const effective = await web
      .get(`/api/v1/master/owners/${owner}/capability/effective`)
      .query({ productId })
      .expect(200);
    assert.equal(effective.body.data.configured, true);
    assert.equal(effective.body.data.measure.defaultMode, 'package_tonne');
    assert.deepEqual(effective.body.data.measure.allowedModes, ['package_tonne', 'piece_weight']);
    assert.equal(effective.body.data.siteWork.defaultPickMode, 'scan');
    const external = effective.body.data.fields.find(
      (field: { fieldKey: string }) => field.fieldKey === 'externalCode',
    );
    assert.equal(external.required, true);
    assert.equal(external.visible, true);
    assert.equal(external.searchable, false);
    assert.equal(external.exportable, false);
    // 关闭字段的显式结构化筛选 422；商品导出不含已关闭字段。
    const deniedFilter = await web
      .get('/api/v1/master/products')
      .query({ owner, externalCode: 'P53-EXT' })
      .expect(422);
    assert.equal(deniedFilter.body.code, 'OWNER_FIELD_NOT_SEARCHABLE');
    // P23-07/11：导出与列表同一筛选校验（不得列表 422、导出 200）。
    const deniedExport = await web
      .get('/api/v1/master/products/export')
      .query({ owner, externalCode: 'P53-EXT' })
      .expect(422);
    assert.equal(deniedExport.body.code, 'OWNER_FIELD_NOT_SEARCHABLE');
    const csv = await web.get('/api/v1/master/exports/products').query({ ownerCode: owner }).expect(200);
    const header = String(csv.text).split('\r\n')[0]!;
    assert.ok(header.includes('品名'));
    assert.ok(!header.includes('外部编码'));

    // 审计可查（只记录前后版本/哈希/变更段，不落完整配置）。
    const audits = await db.all(
      "SELECT action,target_id,before_json,after_json FROM operation_log WHERE action='owner.capability.save' ORDER BY id",
    );
    assert.equal(audits.length, 6);
    assert.ok(String(audits[0]!.after_json).includes('changedSections'));
    assert.ok(!String(audits[0]!.after_json).includes('productOverrides'));

    // operator 只读：读 200、写 403 且零写入。
    await db.run("UPDATE owner SET role='operator' WHERE username='owner'");
    await web.get(`/api/v1/master/owners/${owner}/capability`).expect(200);
    const denied = await save(web, 6, baseConfig()).expect(403);
    assert.equal(denied.body.code, 'ROLE_NOT_ALLOWED');
    assert.equal(
      Number((await db.get("SELECT COUNT(*) AS n FROM owner_capability_versions WHERE owner_code=?", [owner]))?.n),
      6,
    );
    await db.run("UPDATE owner SET role='admin' WHERE username='owner'");
    console.log(
      'P53_CAPABILITY versions=6 new_doc_binding=true old_doc_unchanged=true measure_allowed=passed required_field=passed audit=6 operator_write=403 idempotent=true',
    );
  } finally {
    await dispose();
  }
});
