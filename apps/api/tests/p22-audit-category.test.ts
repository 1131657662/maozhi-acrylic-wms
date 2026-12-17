import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import ExcelJS from 'exceljs';
import {
  AUDIT_CATEGORIES,
  auditAction,
  auditActionCategory,
  auditActions,
  auditCategorySchema,
  auditCategoryText,
  listFields,
  webAuditQuerySchema,
  type AuditStatistics,
} from '@wms/contracts';
import { auditQueryFixture } from './audit-query-fixture.ts';
import { webExports } from '../src/features/web-exports/service.ts';
import { openApiDocument } from '../src/openapi.ts';
import { actor } from './fixture.ts';
import { accountFixture, accountOrigin, loginWeb, operatorPassword } from './account-fixture.ts';

const base = '/api/v1/web/lists/audit';
const SAFE = /traceId|trace_id|beforeJson|afterJson|before_json|after_json|input_summary|error_code|SECRET-|STATE_CODE/;
const safe = (value: unknown) => assert.doesNotMatch(JSON.stringify(value), SAFE);

interface AuditItem {
  id: string;
  action: string;
  category: string;
  actor: string;
  result: string;
}
interface AuditListData {
  items: AuditItem[];
  total: number;
  statistics: AuditStatistics;
}

test('P22 分类枚举与注册表映射：全量动作各属一类，未知/历史稳定归 business，actor 唯一参数', () => {
  const entries = Object.entries(auditActions);
  const counts: Record<string, number> = { business: 0, identity: 0, configuration: 0 };
  for (const [action, definition] of entries) {
    assert.ok(
      (AUDIT_CATEGORIES as readonly string[]).includes(definition.category),
      `${action} 分类必须在枚举内`,
    );
    assert.equal(auditActionCategory(action), definition.category, `${action} 查询映射与注册表一致`);
    assert.equal(auditAction(action).category, definition.category, `${action} 投影映射与注册表一致`);
    counts[definition.category] = (counts[definition.category] ?? 0) + 1;
  }
  assert.equal(counts.business! + counts.identity! + counts.configuration!, entries.length);
  assert.ok(counts.identity! > 0 && counts.configuration! > 0 && counts.business! > 0);

  const expected: Record<string, string[]> = {
    identity: [
      'auth.login',
      'auth.logout',
      'auth.profile',
      'auth.password',
      'auth.session.revoke',
      'auth.sessions',
      'auth.me',
      'account.read',
      'account.create',
      'account.disable',
      'account.enable',
      'account.password-reset',
      'account.role',
      'account.wechat.bind',
      'account.wechat.unbind',
    ],
    configuration: [
      'master.create',
      'master.update',
      'master.import',
      'master.delete',
      'master.read',
      'master.option.create',
      'master.option.update',
      'master.options.legacy-map',
      'owner.capability.save',
      'contact.create',
      'contact.read',
      'contact.update',
      'contact.default',
      'contact.delete',
      'vehicle.create',
      'vehicle.auto-create',
      'vehicle.update',
      'vehicle.read',
      'vehicle.delete',
      'catalog.upload',
      'catalog.publish',
      'catalog.copy_legacy',
      'catalog.abandon',
      'catalog.rebuild',
      'product-batch.create',
      'product-batch.update',
      'custom-field.create',
      'custom-field.update',
      'stock.display_plan.save',
      'stock.bucket_switch.create',
      'stock.bucket_switch.promote',
      'stock.bucket_switch.abort',
      'stock.bucket_switch.supersede',
      'stock.rough_location.update',
    ],
    business: [
      'inbound.create',
      'inbound.confirm',
      'inbound.reverse',
      'inbound.void',
      'inbound.read',
      'outbound.plan.create',
      'outbound.confirm',
      'outbound.reverse',
      'outbound.void',
      'outbound.read',
      'scan.record',
      'scan.revoke',
      'scan.freeze',
      'scan.reopen',
      'work-list.create',
      'work-list.save',
      'stock.adjust',
      'stock.correct',
      'stocktake.create',
      'stocktake.post',
      'cycle_count.post',
      'exception_package.create',
      'accounting-period.close',
      'accounting-period.reopen',
      'statement.generate',
      'statement.print',
      'maintenance.backup',
      'maintenance.restore',
      'maintenance.retention',
      'export.generated',
      'export.failed',
      'message.read',
      'message.read_all',
      'batch.reverse',
      'catalog.handoff.register',
      'catalog.handoff.link',
      'catalog.handoff.bind',
      'catalog.handoff.confirm',
      'catalog.handoff.records',
      'request.read',
      'request.write',
      'outbound-trip.date-correction',
      'business-date.inbound',
      'date-correction.outbound',
    ],
  };
  for (const [category, actions] of Object.entries(expected))
    for (const action of actions) {
      assert.ok(Object.hasOwn(auditActions, action), `${action} 必须已登记`);
      assert.equal(auditActionCategory(action), category, `${action} => ${category}`);
    }

  for (const unknown of ['legacy.import.audit', 'history.unknown', '__proto__', 'constructor'])
    assert.equal(auditActionCategory(unknown), 'business', `${unknown} 稳定归 business`);
  const legacy = auditAction('legacy.import.audit');
  assert.equal(legacy.label, '未识别');
  assert.equal(legacy.category, 'business');
  assert.equal(legacy.dangerous, false);
  assert.equal(auditCategoryText('business'), '业务操作');
  assert.equal(auditCategoryText('identity'), '账号与安全');
  assert.equal(auditCategoryText('configuration'), '配置变更');
  assert.equal(auditCategoryText('other'), '未识别');
  assert.equal(auditCategoryText(null), '未记录');
  assert.deepEqual([...AUDIT_CATEGORIES], ['business', 'identity', 'configuration']);
  assert.deepEqual([...auditCategorySchema.options], [...AUDIT_CATEGORIES]);

  const defaults = webAuditQuerySchema.parse({});
  assert.equal(defaults.category, undefined);
  assert.equal(defaults.actor, '');
  const parsed = webAuditQuerySchema.parse({ category: 'configuration', actor: '  auditor  ' });
  assert.equal(parsed.category, 'configuration');
  assert.equal(parsed.actor, 'auditor');
  assert.equal(webAuditQuerySchema.parse({ actor: '   ' }).actor, '');
  // 保存/默认视图回填形状（含 P10 既有参数）可被契约接受；旧视图无两项仍有效。
  assert.equal(
    webAuditQuerySchema.safeParse({
      category: 'business',
      actor: 'owner',
      from: '2026-12-01T00:00:00+08:00',
      to: '2026-12-17T23:59:59.999+08:00',
      page: '1',
      pageSize: '50',
      sortBy: 'createdAt',
      direction: 'desc',
    }).success,
    true,
  );
  assert.equal(webAuditQuerySchema.safeParse({ action: '确认入库', result: 'failed' }).success, true);
  for (const invalid of [
    { category: 'all' },
    { category: 'security' },
    { operator: 'owner' },
    { actor: 'x'.repeat(201) },
  ])
    assert.equal(webAuditQuerySchema.safeParse(invalid).success, false, JSON.stringify(invalid));

  // 查询进入 OpenAPI 生成物：列表与时间线均声明 category 枚举与 actor（可选、maxLength 200）。
  const document = openApiDocument() as {
    paths: Record<string, Record<string, { parameters?: { in?: string; name?: string; schema?: { $ref?: string } }[] }>>;
    components: { schemas: Record<string, unknown> };
  };
  const resolve = (schema: { $ref?: string } | undefined): { enum?: string[]; maxLength?: number } | undefined =>
    schema?.$ref
      ? (document.components.schemas[schema.$ref.split('/').at(-1)!] as { enum?: string[]; maxLength?: number })
      : (schema as { enum?: string[]; maxLength?: number } | undefined);
  for (const path of ['/web/lists/audit', '/web/lists/audit/timeline', '/audit/timeline']) {
    const parameters = document.paths[path]?.get?.parameters ?? [];
    const category = parameters.find((item) => item.in === 'query' && item.name === 'category');
    const actorParam = parameters.find((item) => item.in === 'query' && item.name === 'actor');
    assert.deepEqual(resolve(category?.schema)?.enum, ['business', 'identity', 'configuration'], `${path} category`);
    assert.equal(resolve(actorParam?.schema)?.maxLength, 200, `${path} actor maxLength`);
    assert.equal(parameters.some((item) => item.name === 'operator'), false, `${path} 无重复操作人参数`);
  }
  console.log(
    `P22_AUDIT_CONTRACT actions=${entries.length} business=${counts.business} identity=${counts.identity} configuration=${counts.configuration} unknown=business params=category+actor openapi=aligned`,
  );
});

test('P22 分类+操作人按完整查询范围：列表/统计/时间线/导出同谓词，跨页/组合/未知历史不丢行', async () => {
  const c = await auditQueryFixture(55);
  try {
    const events = await c.db.all('SELECT id FROM operation_log WHERE trace_id=? ORDER BY id', [c.trace]);
    assert.equal(events.length, 55);
    const ids = events.map((row) => String(row.id));
    const marks = (list: string[]) => list.map(() => '?').join(',');
    const identityIds = ids.slice(0, 25);
    const configIds = ids.slice(25, 35);
    await c.db.run(
      `UPDATE operation_log SET action='auth.login',actor='wh1',target_kind='account',target_id='wh1',
      target_no='wh1',target_label='wh1' WHERE id IN (${marks(identityIds)})`,
      identityIds,
    );
    await c.db.run(
      `UPDATE operation_log SET action='master.update',actor='auditor',target_kind='master',target_id='M1',
      target_no='M1',target_label='M1' WHERE id IN (${marks(configIds.slice(0, 9))})`,
      configIds.slice(0, 9),
    );
    await c.db.run(
      `UPDATE operation_log SET action='catalog.publish',actor='auditor',target_kind='catalog',target_id='C1',
      target_no='C1',target_label='C1' WHERE id=?`,
      [configIds[9]!],
    );
    await c.db.run(
      `UPDATE operation_log SET action='legacy.import.audit',actor='legacy',target_kind='legacy_kind',
      target_id='L1',target_no='L1',target_label='L1' WHERE id=?`,
      [ids[54]!],
    );

    const sql: string[] = [];
    const withConnection = c.db.withConnection.bind(c.db);
    c.db.withConnection = (work) =>
      withConnection(async (tx) => {
        const all = tx.all.bind(tx),
          get = tx.get.bind(tx);
        tx.all = (query, values) => {
          sql.push(query);
          return all(query, values);
        };
        tx.get = (query, values) => {
          sql.push(query);
          return get(query, values);
        };
        return work(tx);
      });
    const read = async (params: Record<string, string>): Promise<AuditListData> => {
      const response = await c.web.get(base).query(params).expect(200);
      safe(response.body);
      const data = response.body.data as AuditListData;
      assert.equal(data.statistics.records, data.total, `统计与列表总数一致 ${JSON.stringify(params)}`);
      return data;
    };

    // 跨页：每种分类均按完整范围计数，page=2 的统计与 page=1 相同。
    const business = await read({ category: 'business', pageSize: '20' });
    assert.equal(business.total, 21);
    assert.equal(business.items.length, 20);
    assert.deepEqual(business.statistics, { records: 21, failures: 1, objects: 1, dangerous: 0, today: false });
    const businessPage2 = await read({ category: 'business', pageSize: '20', page: '2' });
    assert.equal(businessPage2.items.length, 1);
    assert.deepEqual(businessPage2.statistics, business.statistics);
    const allBusiness = [...business.items, ...businessPage2.items];
    assert.equal(new Set(allBusiness.map((row) => row.id)).size, 21);
    assert.ok(allBusiness.every((row) => row.category === 'business'));
    assert.equal(allBusiness.filter((row) => row.action === '未识别').length, 1);

    const identity = await read({ category: 'identity', pageSize: '20' });
    // 25 条 wh1 登录 + numberingFixture 的 owner 登录 1 条（actor=owner，同属 identity）。
    assert.equal(identity.total, 26);
    assert.equal(identity.items.length, 20);
    assert.deepEqual(identity.statistics, { records: 26, failures: 0, objects: 2, dangerous: 0, today: false });
    assert.ok(identity.items.every((row) => row.category === 'identity' && row.action === '登录'));
    const identityPage2 = await read({ category: 'identity', pageSize: '20', page: '2' });
    assert.equal(identityPage2.items.length, 6);
    assert.deepEqual(identityPage2.statistics, identity.statistics);
    const identityWh1 = await read({ category: 'identity', actor: 'wh1', pageSize: '20' });
    assert.equal(identityWh1.total, 25);
    assert.equal(identityWh1.items.length, 20);
    assert.deepEqual(identityWh1.statistics, { records: 25, failures: 0, objects: 1, dangerous: 0, today: false });
    assert.ok(identityWh1.items.every((row) => row.actor === 'wh1' && row.category === 'identity'));
    const identityWh1Page2 = await read({ category: 'identity', actor: 'wh1', pageSize: '20', page: '2' });
    assert.equal(identityWh1Page2.items.length, 5);
    assert.deepEqual(identityWh1Page2.statistics, identityWh1.statistics);

    const configuration = await read({ category: 'configuration', pageSize: '20' });
    assert.equal(configuration.total, 10);
    assert.deepEqual(configuration.statistics, { records: 10, failures: 0, objects: 2, dangerous: 1, today: false });
    assert.ok(configuration.items.every((row) => row.category === 'configuration' && row.actor === 'auditor'));
    assert.equal(configuration.items.filter((row) => row.action === '发布条码目录').length, 1);

    // 操作人唯一参数 actor：精确匹配，跨分类生效。
    const owner = await read({ actor: 'owner', pageSize: '20' });
    assert.equal(owner.total, 21);
    assert.equal(owner.statistics.failures, 1);
    assert.equal(owner.statistics.objects, 2);
    assert.ok(owner.items.every((row) => row.actor === 'owner'));
    const ownerPage2 = await read({ actor: 'owner', pageSize: '20', page: '2' });
    assert.equal(ownerPage2.items.length, 1);
    assert.deepEqual(ownerPage2.statistics, owner.statistics);
    const ownerAll = [...owner.items, ...ownerPage2.items];
    assert.equal(ownerAll.filter((row) => row.category === 'business').length, 20);
    assert.equal(ownerAll.filter((row) => row.category === 'identity').length, 1);
    assert.equal((await read({ actor: 'wh1' })).total, 25);
    assert.equal((await read({ actor: 'auditor' })).total, 10);
    assert.equal((await read({ actor: 'nobody' })).total, 0);

    // 组合条件 AND；未知/历史动作归 business 且不丢行。
    const combo = await read({ category: 'configuration', dangerous: 'true' });
    assert.equal(combo.total, 1);
    assert.deepEqual(combo.statistics, { records: 1, failures: 0, objects: 1, dangerous: 1, today: false });
    assert.equal(combo.items[0]!.action, '发布条码目录');
    const failed = await read({ category: 'business', actor: 'owner', result: 'failed' });
    assert.equal(failed.total, 1);
    assert.deepEqual(failed.statistics, { records: 1, failures: 1, objects: 1, dangerous: 0, today: false });
    assert.equal(failed.items[0]!.result, '失败');
    assert.equal((await read({ category: 'identity', actor: 'owner' })).total, 1);
    const history = await read({ category: 'business', actor: 'legacy' });
    assert.equal(history.total, 1);
    assert.equal(history.items[0]!.action, '未识别');
    assert.equal(history.items[0]!.category, 'business');
    assert.equal(history.statistics.objects, 0);
    assert.equal((await read({ category: 'identity', actor: 'legacy' })).total, 0);
    assert.equal((await read({ category: 'configuration', actor: 'legacy' })).total, 0);

    // 时间线：对象选择与统计使用同一谓词。
    const timelineIdentity = (
      await c.web.get(`${base}/timeline`).query({ category: 'identity', actor: 'wh1' }).expect(200)
    ).body.data;
    safe(timelineIdentity);
    assert.equal(timelineIdentity.total, 1);
    assert.equal(timelineIdentity.statistics.records, 25);
    assert.equal(timelineIdentity.items.length, 1);
    assert.equal(timelineIdentity.items[0].objectType, '账号');
    assert.equal(timelineIdentity.items[0].events.total, 25);
    const timelineConfig = (
      await c.web.get(`${base}/timeline`).query({ category: 'configuration', dangerous: 'true' }).expect(200)
    ).body.data;
    assert.equal(timelineConfig.total, 1);
    assert.deepEqual(timelineConfig.statistics, combo.statistics);
    assert.equal(timelineConfig.items[0].objectType, '条码目录');
    const timelineLegacy = (
      await c.web.get(`${base}/timeline`).query({ category: 'business', actor: 'legacy' }).expect(200)
    ).body.data;
    assert.equal(timelineLegacy.total, 1);
    assert.equal(timelineLegacy.items[0].objectType, '未识别');
    const timelineFailed = (
      await c.web.get(`${base}/timeline`).query({ category: 'business', actor: 'owner', result: 'failed' }).expect(200)
    ).body.data;
    assert.deepEqual(timelineFailed.statistics, failed.statistics);

    // 分类/操作人过滤不读取原始 JSON 列。
    assert.ok(sql.length > 0);
    assert.doesNotMatch(sql.join('\n'), /before_json|after_json|input_summary|trace_id|error_code|projection_json/);
    c.db.withConnection = withConnection;

    // 导出：与列表同一谓词、跨页完整（25 条 > 页大小 20），未知历史不丢行。
    const service = await webExports(c.db);
    const fields = listFields.audit;
    const columns = fields.map((field) => field.key);
    const actionColumn = fields.findIndex((field) => field.key === 'action') + 1;
    const actorColumn = fields.findIndex((field) => field.key === 'actor') + 1;
    const waitJob = async (id: string) => {
      for (let index = 0; index < 1000; index++) {
        if ((await service.get(id)).state !== 'running' && !(await service.current())) return service.get(id);
        await new Promise((resolve) => setTimeout(resolve, 10));
      }
      throw new Error('导出测试超时');
    };

    const identityList = await c.web
      .get(base)
      .query({ category: 'identity', actor: 'wh1', pageSize: '20' })
      .expect(200);
    const exportJob = await service.create(
      {
        kind: 'audit',
        requestId: randomUUID(),
        query: { category: 'identity', actor: 'wh1', pageSize: '20' },
        scope: 'all',
        selected: [],
        columns,
        viewToken: identityList.body.data.viewToken,
      },
      actor,
    );
    assert.equal((await waitJob(exportJob.id)).state, 'ready');
    const file = await service.download(exportJob.id);
    const book = new ExcelJS.Workbook();
    await book.xlsx.readFile(file.path);
    const sheet = book.worksheets[0]!;
    assert.equal(sheet.rowCount, 25 + 2);
    for (let row = 2; row < 2 + 25; row++) {
      assert.equal(sheet.getCell(row, actionColumn).value, '登录');
      assert.equal(sheet.getCell(row, actorColumn).value, 'wh1');
    }
    assert.doesNotMatch(
      JSON.stringify(sheet.getSheetValues()),
      /trace|raw|SECRET-|STATE_CODE|error_code|before_json|after_json|identity|configuration/,
    );

    const legacyList = await c.web.get(base).query({ category: 'business', actor: 'legacy' }).expect(200);
    const legacyJob = await service.create(
      {
        kind: 'audit',
        requestId: randomUUID(),
        query: { category: 'business', actor: 'legacy' },
        scope: 'all',
        selected: [],
        columns,
        viewToken: legacyList.body.data.viewToken,
      },
      actor,
    );
    assert.equal((await waitJob(legacyJob.id)).state, 'ready');
    const legacyFile = await service.download(legacyJob.id);
    const legacyBook = new ExcelJS.Workbook();
    await legacyBook.xlsx.readFile(legacyFile.path);
    const legacySheet = legacyBook.worksheets[0]!;
    assert.equal(legacySheet.rowCount, 1 + 2);
    assert.equal(legacySheet.getCell(2, actionColumn).value, '未识别');
    assert.equal(legacySheet.getCell(2, actorColumn).value, 'legacy');

    // 原始数据/追踪号保护不变：列表与详情安全投影、raw 仅 Web 登录 + no-store + 脱敏。
    const detail = await c.web.get(`${base}/${identityWh1.items[0]!.id}`).expect(200);
    safe(detail.body);
    await request(c.app).get(`${base}/${c.attemptId}/raw`).expect(401);
    const mobile = await request(c.app)
      .post('/api/v1/auth/login')
      .send({ username: 'owner', password: 'test-only-password', channel: 'pda' });
    await request(c.app)
      .get(`${base}/${c.attemptId}/raw`)
      .set('Authorization', `Bearer ${mobile.body.data.token}`)
      .expect(403);
    const raw = await c.web.get(`${base}/${c.attemptId}/raw`).expect(200);
    assert.match(String(raw.headers['cache-control']), /no-store/);
    assert.doesNotMatch(JSON.stringify(raw.body), /SECRET-/);
    assert.equal(raw.body.data.items[0].record.input_summary.data.token, '[已隐藏]');

    console.log(
      `P22_AUDIT_SCOPE business=21 identity=26(wh1=25) configuration=10 actor_owner=21 pages=2/2 export_rows=25+1 unknown_rows=1 timeline_stats=same raw=protected`,
    );
  } finally {
    await c.dispose();
  }
});

test('P22 operator 只读权限不变：分类/操作人列表、时间线、导出可用，原始数据仍按 Web 登录保护', async () => {
  const c = await accountFixture();
  try {
    await c.web
      .post('/api/v1/accounts')
      .set('Origin', accountOrigin)
      .send({ username: 'wh1', displayName: '仓管一', password: operatorPassword })
      .expect(200);
    const operator = await loginWeb(c.app, 'wh1', operatorPassword);
    const list = await operator
      .get(base)
      .query({ category: 'identity', actor: 'owner', pageSize: '20' })
      .expect(200);
    safe(list.body);
    const data = list.body.data as AuditListData;
    assert.ok(data.total >= 2, 'owner 登录与账号安全事件应可由仓管员只读查询');
    assert.equal(data.statistics.records, data.total);
    assert.ok(data.items.every((row) => row.actor === 'owner' && row.category === 'identity'));
    const timeline = await operator
      .get(`${base}/timeline`)
      .query({ category: 'identity', actor: 'owner' })
      .expect(200);
    assert.equal(timeline.body.data.statistics.records, data.total);

    const created = await operator
      .post('/api/v1/web/exports')
      .set('Origin', accountOrigin)
      .send({
        requestId: randomUUID(),
        kind: 'audit',
        scope: 'all',
        query: { category: 'identity', actor: 'owner', pageSize: '20' },
        columns: listFields.audit.map((field) => field.key),
        viewToken: (list.body.data as { viewToken: string }).viewToken,
        selected: [],
      })
      .expect(202);
    const service = await webExports(c.db);
    for (let index = 0; index < 1000; index++) {
      if (
        (await service.get(created.body.data.id)).state !== 'running' &&
        !(await service.current())
      )
        break;
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    const job = await service.get(created.body.data.id);
    assert.equal(job.state, 'ready');
    assert.equal(job.total, data.total);

    // 角色边界不变：账号管理仍仅管理员；审计读取（含原始数据）沿用 041/P12 现状，不收紧。
    await operator.get('/api/v1/accounts').expect(403);
    const raw = await operator.get(`${base}/${data.items[0]!.id}/raw`).expect(200);
    assert.match(String(raw.headers['cache-control']), /no-store/);
    await request(c.app).get(`${base}/${data.items[0]!.id}/raw`).expect(401);
    console.log(`P22_AUDIT_OPERATOR records=${data.total} timeline=${timeline.body.data.total} export=ready account_write=403 raw=protected read=allowed`);
  } finally {
    await c.dispose();
  }
});
