import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import {
  accountFixture,
  accountOrigin as origin,
  loginWeb,
  operatorPassword,
  ownerPassword,
  role,
} from './account-fixture.ts';
import { fixture } from './fixture.ts';
import { customFieldPageSchema } from '@wms/contracts';
import { openApiDocument, operations } from '../src/openapi.ts';

const MINI_ENDPOINT = '/api/v1/miniapp/custom-fields';
const WEB_ENDPOINT = '/api/v1/master/custom-fields';
const ITEM_KEYS = [
  'active',
  'dataType',
  'decimalPlaces',
  'description',
  'exportable',
  'fieldKey',
  'id',
  'label',
  'objectType',
  'options',
  'required',
  'searchable',
  'sortOrder',
  'unit',
  'updatedAt',
];

type TestDb = import('../src/db/mysql.ts').Database;

interface DefinitionSeed {
  objectType: string;
  fieldKey: string;
  label: string;
  dataType: string;
  unit?: string | null;
  decimalPlaces?: number | null;
  required?: boolean;
  searchable?: boolean;
  exportable?: boolean;
  options?: string[];
  sortOrder?: number;
  active?: boolean;
  description?: string | null;
}

async function insertDefinition(db: TestDb, seed: DefinitionSeed): Promise<string> {
  const id = randomUUID();
  await db.run(
    `INSERT INTO custom_field_defs
      (id,object_type,field_key,label,data_type,unit,decimal_places,\`required\`,searchable,exportable,
       options_json,sort_order,active,description,created_at,updated_at)
     VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))`,
    [
      id,
      seed.objectType,
      seed.fieldKey,
      seed.label,
      seed.dataType,
      seed.unit ?? null,
      seed.decimalPlaces ?? null,
      Number(seed.required ?? false),
      Number(seed.searchable ?? false),
      Number(seed.exportable ?? false),
      seed.dataType === 'select' ? JSON.stringify(seed.options ?? []) : null,
      seed.sortOrder ?? 0,
      Number(seed.active ?? true),
      seed.description ?? null,
    ],
  );
  return id;
}

async function seedDefinitions(db: TestDb) {
  await insertDefinition(db, {
    objectType: 'inbound_header',
    fieldKey: 'contract_no',
    label: '合同号',
    dataType: 'text',
    searchable: true,
    sortOrder: 10,
  });
  await insertDefinition(db, {
    objectType: 'outbound_line',
    fieldKey: 'urgent',
    label: '是否加急',
    dataType: 'boolean',
    sortOrder: 10,
  });
  await insertDefinition(db, {
    objectType: 'product',
    fieldKey: 'color_no',
    label: '色号',
    dataType: 'select',
    options: ['本白', '黑色'],
    sortOrder: 10,
  });
  await insertDefinition(db, {
    objectType: 'product',
    fieldKey: 'dtex',
    label: '旦数',
    dataType: 'number',
    unit: 'dtex',
    decimalPlaces: 2,
    required: true,
    searchable: true,
    exportable: true,
    sortOrder: 20,
    description: '纤维纤度',
  });
  await insertDefinition(db, {
    objectType: 'product',
    fieldKey: 'legacy_note',
    label: '旧备注',
    dataType: 'text',
    sortOrder: 30,
    active: false,
  });
  await insertDefinition(db, {
    objectType: 'batch',
    fieldKey: 'grade',
    label: '等级',
    dataType: 'select',
    options: ['优等品', '一等品'],
    sortOrder: 5,
  });
  await insertDefinition(db, {
    objectType: 'owner',
    fieldKey: 'owner_note',
    label: '货主备注',
    dataType: 'text',
    sortOrder: 10,
  });
}

async function readOnlyState(db: TestDb) {
  return {
    definitions: await db.all(
      `SELECT id,object_type,field_key,label,data_type,unit,decimal_places,\`required\`,searchable,exportable,
        options_json,sort_order,active,description,created_at,updated_at
       FROM custom_field_defs ORDER BY id`,
    ),
    indexRows: await db.all(
      `SELECT object_type,object_id,field_key,value_text,value_number,value_date,value_bool,updated_at
       FROM custom_field_index ORDER BY object_type,object_id,field_key`,
    ),
    jobs: await db.all(
      `SELECT id,object_type,field_key,status,total,processed,attempts,error,requested_by,created_at,updated_at
       FROM custom_field_index_jobs ORDER BY id`,
    ),
    audit: await db.all('SELECT id,action,target_id,actor,created_at FROM operation_log ORDER BY id'),
  };
}

test('Phase 1B R1 渠道/鉴权矩阵：仅 miniapp admin/operator 可读，Web/PDA 403、未登录 401，master 守卫不变', async () => {
  const c = await accountFixture();
  try {
    await c.web
      .post('/api/v1/accounts')
      .set('Origin', origin)
      .send({ username: 'wh1', displayName: '仓管一', password: operatorPassword })
      .expect(200);
    const webOperator = await loginWeb(c.app, 'wh1', operatorPassword);
    const miniappAdmin = await role(c.app, 'owner', ownerPassword, 'miniapp');
    const miniappOperator = await role(c.app, 'wh1', operatorPassword, 'miniapp');
    const pdaAdmin = await role(c.app, 'owner', ownerPassword, 'pda');
    const pdaOperator = await role(c.app, 'wh1', operatorPassword, 'pda');
    assert.equal(miniappAdmin.role, 'admin');
    assert.equal(miniappOperator.role, 'operator');
    assert.equal(typeof miniappAdmin.token, 'string');
    assert.equal(typeof miniappOperator.token, 'string');

    await seedDefinitions(c.db);
    const before = await readOnlyState(c.db);

    // 未登录：既有鉴权规则 401。
    const anonymous = await c.api.get(MINI_ENDPOINT);
    assert.equal(anonymous.status, 401);
    assert.equal(anonymous.body.code, 'UNAUTHORIZED');

    // Web 会话（含 admin/operator）不可调用 miniapp 专属路径。
    for (const web of [c.web, webOperator]) {
      const denied = await web.get(MINI_ENDPOINT);
      assert.equal(denied.status, 403);
      assert.equal(denied.body.code, 'CLIENT_NOT_ALLOWED');
    }

    // PDA 会话（含 admin/operator）不可调用 miniapp 专属路径。
    for (const pda of [pdaAdmin, pdaOperator]) {
      const denied = await c.api.get(MINI_ENDPOINT).auth(pda.token!, { type: 'bearer' });
      assert.equal(denied.status, 403);
      assert.equal(denied.body.code, 'CLIENT_NOT_ALLOWED');
    }

    // miniapp admin/operator 均可读；wire 响应保持既有 customFieldPageSchema 原样。
    for (const session of [miniappAdmin, miniappOperator]) {
      const response = await c.api
        .get(MINI_ENDPOINT)
        .query({ page: 1, pageSize: 200 })
        .auth(session.token!, { type: 'bearer' });
      assert.equal(response.status, 200);
      assert.equal(response.body.code, 'OK');
      assert.deepEqual(Object.keys(response.body.data).sort(), ['items', 'page', 'pageSize', 'total']);
      const page = customFieldPageSchema.parse(response.body.data);
      assert.equal(page.total, 7);
      assert.equal(page.items.length, 7);
      for (const item of page.items) assert.deepEqual(Object.keys(item).sort(), ITEM_KEYS);
      const raw = JSON.stringify(response.body.data);
      assert.equal(raw.includes('customFields'), false);
      assert.equal(raw.includes('ownerCode'), false);
      assert.equal(raw.includes('token'), false);
    }

    // /master/custom-fields 的 web 门禁保持：miniapp 仍 403，Web admin/operator 仍 200。
    for (const session of [miniappAdmin, miniappOperator]) {
      const denied = await c.api
        .get(WEB_ENDPOINT)
        .auth(session.token!, { type: 'bearer' });
      assert.equal(denied.status, 403);
      assert.equal(denied.body.code, 'CLIENT_NOT_ALLOWED');
    }
    for (const web of [c.web, webOperator]) {
      const response = await web.get(`${WEB_ENDPOINT}?pageSize=200`);
      assert.equal(response.status, 200);
      assert.equal(response.body.code, 'OK');
      const page = customFieldPageSchema.parse(response.body.data);
      assert.equal(page.total, 7);
    }

    // 只读 GET 前后：定义/索引/任务/成功审计均不变，也不因可搜索字段触发回填任务。
    assert.deepEqual(await readOnlyState(c.db), before);
    assert.equal(before.jobs.length, 0);

    // 该 miniapp 路径没有写、回填、单条/导出方法（落到既有 NOT_FOUND）。
    const definitionsBeforeWrite = await readOnlyState(c.db);
    const miniId = before.definitions[0]!.id as string;
    const probes: Array<{ method: 'post' | 'patch' | 'delete'; path: string; body?: object }> = [
      {
        method: 'post',
        path: MINI_ENDPOINT,
        body: { objectType: 'product', fieldKey: 'illegal_write', label: '非法写入', dataType: 'text' },
      },
      { method: 'patch', path: `${MINI_ENDPOINT}/${miniId}`, body: { label: '非法修改' } },
      { method: 'delete', path: `${MINI_ENDPOINT}/${miniId}` },
      { method: 'post', path: `${MINI_ENDPOINT}/${miniId}/backfill`, body: {} },
    ];
    for (const probe of probes) {
      let request = c.api[probe.method](probe.path).auth(miniappAdmin.token!, { type: 'bearer' });
      if (probe.body !== undefined) request = request.send(probe.body);
      const response = await request;
      assert.equal(response.status, 404, `${probe.method.toUpperCase()} ${probe.path}`);
      assert.equal(response.body.code, 'NOT_FOUND');
    }
    const single = await c.api
      .get(`${MINI_ENDPOINT}/${miniId}`)
      .auth(miniappAdmin.token!, { type: 'bearer' });
    assert.equal(single.status, 404);
    assert.equal(single.body.code, 'NOT_FOUND');
    assert.deepEqual(await readOnlyState(c.db), definitionsBeforeWrite);
  } finally {
    await c.dispose();
  }
});

test('Phase 1B R1 查询语义：空库、objectType/status/dataType/keyword、分页与非法参数 422', async () => {
  const empty = await fixture();
  try {
    assert.equal(Number((await empty.db.get('SELECT COUNT(*) AS n FROM custom_field_defs'))?.n), 0);
    const session = await role(empty.app, 'owner', ownerPassword, 'miniapp');
    const response = await empty.api
      .get(MINI_ENDPOINT)
      .auth(session.token!, { type: 'bearer' });
    assert.equal(response.status, 200);
    assert.deepEqual(customFieldPageSchema.parse(response.body.data), {
      items: [],
      total: 0,
      page: 1,
      pageSize: 20,
    });
  } finally {
    await empty.dispose();
  }

  const c = await fixture();
  try {
    await seedDefinitions(c.db);
    const session = await role(c.app, 'owner', ownerPassword, 'miniapp');
    const get = (query: Record<string, string | number>) =>
      c.api.get(MINI_ENDPOINT).query(query).auth(session.token!, { type: 'bearer' });

    const all = await get({ pageSize: 200 });
    assert.equal(all.status, 200);
    const allPage = customFieldPageSchema.parse(all.body.data);
    assert.equal(allPage.total, 7);
    assert.deepEqual(
      allPage.items.map((item) => `${item.objectType}:${item.fieldKey}`),
      [
        'inbound_header:contract_no',
        'outbound_line:urgent',
        'product:color_no',
        'product:dtex',
        'product:legacy_note',
        'batch:grade',
        'owner:owner_note',
      ],
    );
    assert.deepEqual(
      allPage.items.find((item) => item.fieldKey === 'dtex'),
      {
        id: allPage.items.find((item) => item.fieldKey === 'dtex')!.id,
        objectType: 'product',
        fieldKey: 'dtex',
        label: '旦数',
        dataType: 'number',
        unit: 'dtex',
        decimalPlaces: 2,
        required: true,
        searchable: true,
        exportable: true,
        options: [],
        sortOrder: 20,
        active: true,
        description: '纤维纤度',
        updatedAt: allPage.items.find((item) => item.fieldKey === 'dtex')!.updatedAt,
      },
    );
    assert.equal(allPage.items.find((item) => item.fieldKey === 'legacy_note')?.active, false);

    const active = await get({ status: 'active', pageSize: 200 });
    assert.equal(active.status, 200);
    const activePage = customFieldPageSchema.parse(active.body.data);
    assert.equal(activePage.total, 6);
    assert.equal(activePage.items.some((item) => item.fieldKey === 'legacy_note'), false);

    const inactive = await get({ status: 'inactive' });
    assert.equal(inactive.status, 200);
    const inactivePage = customFieldPageSchema.parse(inactive.body.data);
    assert.equal(inactivePage.total, 1);
    assert.equal(inactivePage.items[0]?.fieldKey, 'legacy_note');

    const productSelect = await get({
      objectType: 'product',
      dataType: 'select',
      status: 'active',
      pageSize: 200,
    });
    assert.equal(productSelect.status, 200);
    const selectPage = customFieldPageSchema.parse(productSelect.body.data);
    assert.equal(selectPage.total, 1);
    assert.equal(selectPage.items[0]?.fieldKey, 'color_no');
    assert.deepEqual(selectPage.items[0]?.options, ['本白', '黑色']);

    const keywordLabel = await get({ keyword: '旦数', pageSize: 200 });
    assert.equal(keywordLabel.status, 200);
    assert.deepEqual(
      customFieldPageSchema.parse(keywordLabel.body.data).items.map((item) => item.fieldKey),
      ['dtex'],
    );
    const keywordKey = await get({ keyword: 'color', pageSize: 200 });
    assert.equal(keywordKey.status, 200);
    assert.deepEqual(
      customFieldPageSchema.parse(keywordKey.body.data).items.map((item) => item.fieldKey),
      ['color_no'],
    );

    const page1 = await get({ objectType: 'product', page: 1, pageSize: 2 });
    assert.equal(page1.status, 200);
    const first = customFieldPageSchema.parse(page1.body.data);
    assert.equal(first.total, 3);
    assert.equal(first.page, 1);
    assert.equal(first.pageSize, 2);
    assert.deepEqual(first.items.map((item) => item.fieldKey), ['color_no', 'dtex']);
    const page2 = await get({ objectType: 'product', page: 2, pageSize: 2 });
    assert.equal(page2.status, 200);
    const second = customFieldPageSchema.parse(page2.body.data);
    assert.equal(second.total, 3);
    assert.equal(second.page, 2);
    assert.deepEqual(second.items.map((item) => item.fieldKey), ['legacy_note']);

    const invalidQueries: Array<Record<string, string | number>> = [
      { page: 0 },
      { pageSize: 0 },
      { pageSize: 201 },
      { pageSize: 'abc' },
      { objectType: 'customer' },
      { dataType: 'json' },
      { status: 'unknown' },
      { ownerCode: 'DEMO-SUPPLIER' },
    ];
    for (const query of invalidQueries) {
      const invalid = await get(query);
      assert.equal(invalid.status, 422, JSON.stringify(query));
      assert.equal(invalid.body.code, 'VALIDATION_ERROR', JSON.stringify(query));
    }
  } finally {
    await c.dispose();
  }
});

test('Phase 1B R1 OpenAPI：miniapp 定义列表登记 miniapp channel、复用查询/响应契约', () => {
  const operation = operations.find(
    (item) => item.method === 'get' && item.path === '/miniapp/custom-fields',
  );
  assert.ok(operation);
  assert.equal(operation.channel, 'miniapp');
  assert.ok(operation.query);
  assert.ok(operation.response);
  assert.equal(operation.query.safeParse({ objectType: 'product', status: 'active', pageSize: 200 }).success, true);
  assert.equal(operation.query.safeParse({ pageSize: 201 }).success, false);
  assert.equal(operation.query.safeParse({ token: 'not-allowed' }).success, false);
  assert.equal(operation.response.safeParse({ items: [], total: 0, page: 1, pageSize: 20 }).success, true);
  assert.match(operation.summary, /只读/);
  assert.match(operation.summary, /miniapp/);
  const document = openApiDocument() as { paths: Record<string, { get?: unknown; post?: unknown }> };
  assert.ok(document.paths['/miniapp/custom-fields']?.get);
  assert.equal(document.paths['/miniapp/custom-fields']?.post, undefined);
});
