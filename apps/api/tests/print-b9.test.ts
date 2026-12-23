import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import request from 'supertest';
import ExcelJS from 'exceljs';
import {
  PRINT_TEXT,
  catalogRequiredFields,
  printJobListSchema,
  printJobSchema,
  reportDetailsSchema,
  shanghaiToday,
  statementGenerateResponseSchema,
  type PrintButtonKey,
  type PrintJob,
  type PrintJobAccepted,
} from '@wms/contracts';
import { createApp, localOrigins } from '../src/app.ts';
import { createTestDatabase } from '../../../scripts/mysql/test-database.ts';
import { seedDemo } from '../src/db/seed-test.ts';
import { loginWeb } from './account-fixture.ts';
import {
  PrintJimuError,
  buildJimuExportQuery,
  parseJimuReportMetadata,
  validateJimuResponse,
  type JimuClient,
  type JimuExportRequest,
  type JimuExportResult,
  type JimuReportInfo,
} from '../src/features/print/jimu.ts';
import { cleanupExpiredSnapshots, readSnapshot, utcMillis } from '../src/features/print/snapshots.ts';
import { createPrintContext } from '../src/features/print/runtime.ts';
import { runPrintMaintenance, startPrintMaintenance } from '../src/features/print/jobs.ts';
import { applyReadModels, provisionReadonly, READ_MODEL_VIEWS } from '../../../scripts/print/provision-readonly.ts';
import { adminConfig } from '../../../scripts/mysql/local-config.ts';
import { openDatabase } from '../src/db/mysql.ts';
import type { Database } from '../src/db/mysql.ts';

const origin = 'http://127.0.0.1:5173';
const operatorPassword = 'Operator-pass-1';

const binaryParser = (
  res: { on: (event: 'data' | 'end', handler: (chunk?: Buffer) => void) => void },
  callback: (error: Error | null, body: Buffer) => void,
) => {
  const chunks: Buffer[] = [];
  res.on('data', (chunk) => {
    if (chunk) chunks.push(Buffer.from(chunk));
  });
  res.on('end', () => callback(null, Buffer.concat(chunks)));
};

function fakePdf(marker: string): Buffer {
  const content = `BT /F1 12 Tf 72 720 Td (${marker}) Tj ET`;
  const streams = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 /MediaBox [0 0 595 842] >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << >> >>',
    `<< /Length ${Buffer.byteLength(content, 'latin1')} >>\nstream\n${content}\nendstream`,
  ];
  const chunks: Buffer[] = [Buffer.from('%PDF-1.4\n', 'latin1')];
  let length = chunks[0]!.length;
  const offsets: number[] = [];
  streams.forEach((body, index) => {
    offsets.push(length);
    const chunk = Buffer.from(`${index + 1} 0 obj\n${body}\nendobj\n`, 'latin1');
    chunks.push(chunk);
    length += chunk.length;
  });
  const xrefOffset = length;
  const xref = [
    `xref\n0 ${streams.length + 1}\n`,
    '0000000000 65535 f \n',
    ...offsets.map((offset) => `${String(offset).padStart(10, '0')} 00000 n \n`),
  ].join('');
  chunks.push(
    Buffer.from(
      `${xref}trailer\n<< /Size ${streams.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`,
      'latin1',
    ),
  );
  return Buffer.concat(chunks);
}

let cachedXlsx: Promise<Buffer> | null = null;
function fakeXlsx(): Promise<Buffer> {
  cachedXlsx ??= (async () => {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('模板');
    sheet.addRow(['单据号', '货主']);
    sheet.addRow(['SYNTH-001', '合成货主']);
    return Buffer.from(await workbook.xlsx.writeBuffer());
  })();
  return cachedXlsx;
}

class FakeJimu implements JimuClient {
  configured = { exportBaseUrl: true, apiToken: true };
  readerConfigured = true;
  healthReportId: string | null = '900';
  healthOk = true;
  reports = new Map<string, JimuReportInfo>();
  calls: Array<{ reportId: string; snapshotKey: string; format: 'pdf' | 'xlsx' }> = [];
  exportError: unknown = null;
  inspectError: unknown = null;
  exportFailuresRemaining = 0;
  exportGate: Promise<void> | null = null;
  gateStarted: (() => void) | null = null;
  private pdfSeq = 0;
  register(buttonKey: PrintButtonKey, reportId: number | string, paper = 'A4') {
    this.reports.set(String(reportId), {
      reportId: String(reportId),
      fields: [...catalogRequiredFields(buttonKey)],
      paper,
      imageDependencyHash: null,
    });
  }
  async inspectReport(reportId: string): Promise<JimuReportInfo> {
    if (this.inspectError) throw this.inspectError;
    const info = this.reports.get(reportId);
    if (!info) throw new PrintJimuError('JIMU_REPORT_NOT_FOUND', PRINT_TEXT.jimuReportNotFound, 'product', 404);
    return info;
  }
  async exportReport(request: JimuExportRequest): Promise<JimuExportResult> {
    this.calls.push({ reportId: request.reportId, snapshotKey: request.snapshotKey, format: request.format });
    if (this.exportGate) {
      this.gateStarted?.();
      await this.exportGate;
    }
    if (this.exportError) throw this.exportError;
    if (this.exportFailuresRemaining > 0) {
      this.exportFailuresRemaining -= 1;
      throw new PrintJimuError('JIMU_TIMEOUT', PRINT_TEXT.jimuTimeout, 'environment');
    }
    if (request.format === 'pdf') return { bytes: fakePdf(`PDF-${++this.pdfSeq}`), contentType: 'application/pdf' };
    return {
      bytes: await fakeXlsx(),
      contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    };
  }
  async health(_reportId: string): Promise<JimuExportResult> {
    if (!this.healthOk) return { bytes: Buffer.from('<html>error</html>'), contentType: 'text/html' };
    return { bytes: fakePdf('HEALTH'), contentType: 'application/pdf' };
  }
}

async function setup() {
  const { db, name, dispose } = await createTestDatabase();
  await seedDemo(db, 'test-only-password');
  const filesRoot = path.resolve('.local/print-test-files', randomUUID());
  const jimu = new FakeJimu();
  const app = createApp(db, localOrigins, false, undefined, null, { jimu, filesRoot });
  const admin = await loginWeb(app, 'owner', 'test-only-password');
  const send = (
    agent: request.Agent,
    route: string,
    body: object = {},
    method: 'post' | 'put' | 'patch' = 'post',
    key = randomUUID(),
  ) => agent[method](`/api/v1${route}`).set('Origin', origin).set('Idempotency-Key', key).send(body);
  const disposeAll = async () => {
    await dispose();
    await rm(filesRoot, { recursive: true, force: true }).catch(() => undefined);
  };
  return { db, dbName: name, app, jimu, admin, send, filesRoot, dispose: disposeAll };
}

type Setup = Awaited<ReturnType<typeof setup>>;

async function createOperator(c: Setup): Promise<request.Agent> {
  await c.admin
    .post('/api/v1/accounts')
    .set('Origin', origin)
    .send({ username: 'print-op', displayName: '打印员', password: operatorPassword })
    .expect(200);
  return loginWeb(c.app, 'print-op', operatorPassword);
}

async function publishTemplate(
  c: Setup,
  input: {
    name: string;
    buttonKey: PrintButtonKey;
    ownerCode: string | null;
    reportId: number | string;
    outputFormat: 'pdf' | 'xlsx' | 'both';
    paper: string;
  },
) {
  c.jimu.register(input.buttonKey, input.reportId, input.paper);
  const created = await c.send(c.admin, '/print/templates', input);
  assert.equal(created.status, 200, JSON.stringify(created.body));
  const id = created.body.data.id as string;
  const published = await c.send(c.admin, `/print/templates/${id}/publish`, {});
  assert.equal(published.status, 200, JSON.stringify(published.body));
  return { id, version: published.body.data.version as number };
}

async function createInbound(
  c: Setup,
  overrides: { ownerCode?: string; packages?: number; confirm?: boolean; productCode?: string } = {},
) {
  const created = await c.send(c.admin, '/inbound', {
    ownerCode: overrides.ownerCode ?? 'DEMO-SUPPLIER',
    warehouseCode: 'DEMO-WH',
    businessDate: '2026-12-19',
    lines: [
      {
        productCode: overrides.productCode ?? 'ACR-032',
        packages: overrides.packages ?? 2,
        weightGrams: (overrides.packages ?? 2) * 300000,
      },
    ],
  });
  assert.equal(created.status, 200, JSON.stringify(created.body));
  const id = created.body.data.id as string;
  if (overrides.confirm !== false) {
    const confirmed = await c.send(c.admin, `/inbound/${id}/confirm`, {});
    assert.equal(confirmed.status, 200, JSON.stringify(confirmed.body));
  }
  return id;
}

async function createOutboundFact(c: Setup) {
  const created = await c.send(c.admin, '/outbound', {
    customerCode: 'DEMO-CUST-1',
    ownerCode: 'DEMO-SUPPLIER',
    warehouseCode: 'DEMO-WH',
    vehicleNo: 'PRINT-T1',
    businessDate: '2026-12-19',
    lines: [{ productCode: 'ACR-032', plannedPackages: 3, plannedWeightGrams: 900000 }],
  });
  assert.equal(created.status, 200, JSON.stringify(created.body));
  const order = created.body.data as {
    id: string;
    revision: number;
    digest: string;
    lines: Array<{ id: string }>;
  };
  const confirmed = await c.send(c.admin, `/outbound/${order.id}/confirm`, {
    revision: order.revision,
    digest: order.digest,
    businessDate: '2026-12-19',
    lines: [{ lineId: order.lines[0]!.id, actualPackages: 3, actualWeightGrams: 900000 }],
  });
  assert.equal(confirmed.status, 200, JSON.stringify(confirmed.body));
  const trip = await c.db.get(
    `SELECT t.id AS tripId FROM outbound_trips t JOIN outbound_shipments s ON s.trip_id=t.id
     WHERE s.order_id=? ORDER BY t.trip_no DESC LIMIT 1`,
    [order.id],
  );
  return { orderId: order.id, tripId: String(trip?.tripId) };
}

async function addSecondOwner(c: Setup): Promise<void> {
  await c.db.run(
    `INSERT INTO master_owners(code,name,active,created_at,updated_at) VALUES('OWNER-B','第二货主',1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))`,
  );
  const productId = randomUUID();
  await c.db.run(
    `INSERT INTO master_products(code,id,owner_code,name,model,active,created_at,updated_at,source_kind,origin_kind,inventory_eligible)
     VALUES('B-PROD',?, 'OWNER-B','第二货主商品','2D',1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),'app','local',1)`,
    [productId],
  );
  await c.db.run(
    `INSERT INTO inbound_receipts(id,receipt_no,owner_code,warehouse_code,created_by,created_at,status,posting_state,business_date)
     VALUES('INB-B-1','RK-B-0001','OWNER-B','DEMO-WH','owner',UTC_TIMESTAMP(3),'confirmed','confirmed','2026-12-19')`,
  );
  await c.db.run(
    `INSERT INTO inbound_lines(id,receipt_id,owner_code,product_code,product_id,measure_mode,packages,weight_tonnes)
     VALUES('INB-B-1-01','INB-B-1','OWNER-B','B-PROD',?, 'package_tonne',1,'0.3000')`,
    [productId],
  );
}

async function waitJob(agent: request.Agent, jobId: string, timeoutMs = 8000): Promise<PrintJob> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const response = await agent.get(`/api/v1/print/jobs/${jobId}`).expect(200);
    const job = printJobSchema.parse(response.body.data);
    if (['succeeded', 'partial', 'failed', 'cancelled'].includes(job.status)) return job;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  throw new Error('打印任务等待超时');
}

async function snapshotOf(c: Setup, jobId: string) {
  const item = await c.db.get('SELECT id,snapshot_key FROM print_job_items WHERE job_id=? ORDER BY item_no LIMIT 1', [jobId]);
  assert.ok(item);
  const data = await readSnapshot(c.db, String(item.snapshot_key), {
    jobId,
    itemId: String(item.id),
  });
  return {
    itemId: String(item.id),
    snapshotKey: String(item.snapshot_key),
    data: data as Record<string, Array<Record<string, unknown>>>,
  };
}

async function stockFingerprint(db: Database) {
  return {
    stock: await db.all(
      'SELECT warehouse_code,owner_code,product_code,packages,weight_tonnes FROM stock_aggregate ORDER BY warehouse_code,owner_code,product_code',
    ),
    journal: await db.get('SELECT COUNT(*) AS rows_,COALESCE(SUM(packages_delta),0) AS packages FROM stock_journal'),
    inbound: await db.get("SELECT COUNT(*) AS rows_,COALESCE(SUM(correction_revision),0) AS revision FROM inbound_receipts"),
    outbound: await db.get('SELECT COUNT(*) AS rows_,COALESCE(SUM(revision),0) AS revision FROM outbound_orders'),
  };
}

test('B9 设置、四类连接检查、模板检查/发布/指纹与权限', async () => {
  const c = await setup();
  try {
    const defaults = await c.admin.get('/api/v1/print/settings').expect(200);
    assert.equal(defaults.body.data.timeoutSeconds, 30);
    assert.equal(defaults.body.data.defaultCopies, 1);
    assert.equal(defaults.body.data.workbenchUrl, null);
    assert.deepEqual(defaults.body.data.credentials, {
      exportBaseUrlConfigured: true,
      apiTokenConfigured: true,
      readerConfigured: true,
    });
    assert.equal(defaults.body.data.lastCheck, null);

    // 不接受 Token/内网地址/只读账号等字段（strict object）。
    const rejected = await c.send(c.admin, '/print/settings', { jimuToken: 'secret-token' }, 'put');
    assert.equal(rejected.status, 422, JSON.stringify(rejected.body));
    const nonHttps = await c.send(c.admin, '/print/settings', { workbenchUrl: 'http://reports.internal/jmreport' }, 'put');
    assert.equal(nonHttps.status, 422);
    assert.equal(nonHttps.body.code, 'PRINT_WORKBENCH_URL_INVALID');
    const withQuery = await c.send(
      c.admin,
      '/print/settings',
      { workbenchUrl: 'https://reports.internal/jmreport?token=x' },
      'put',
    );
    assert.equal(withQuery.status, 422);
    const updated = await c.send(
      c.admin,
      '/print/settings',
      { workbenchUrl: 'https://reports.internal/jmreport', timeoutSeconds: 25, defaultCopies: 2, fallbackEnabled: false },
      'put',
    );
    assert.equal(updated.status, 200, JSON.stringify(updated.body));
    assert.equal(updated.body.data.workbenchUrl, 'https://reports.internal/jmreport');
    assert.equal(updated.body.data.defaultCopies, 2);
    assert.equal(updated.body.data.credentials.apiTokenConfigured, true);
    const settingsJson = JSON.stringify(updated.body.data);
    assert.ok(!/JIMU_|jimuToken|secret-token|readDsn/i.test(settingsJson));
    const settingsAudit = await c.db.get(
      "SELECT after_json FROM operation_log WHERE action='print.settings.update' ORDER BY id DESC LIMIT 1",
    );
    assert.ok(settingsAudit);
    assert.ok(!String(settingsAudit.after_json).includes('secret-token'));

    const testOk = await c.send(c.admin, '/print/settings/test', {});
    assert.equal(testOk.status, 200, JSON.stringify(testOk.body));
    const checks = testOk.body.data.checks as Array<{ category: string; status: string; message: string }>;
    assert.deepEqual(
      checks.map((item) => item.category),
      ['jimu', 'reader', 'workbench', 'catalog'],
    );
    assert.ok(checks.every((item) => item.status === 'ok'), JSON.stringify(checks));
    assert.ok(checks.some((item) => item.message.includes('已填写报表数据连接信息。还需由维护人员确认报表能否读取指定数据。')));
    // 连接检查不创建正式打印任务。
    assert.equal(Number((await c.db.get('SELECT COUNT(*) AS n FROM print_jobs'))?.n), 0);

    c.jimu.healthOk = false;
    const testFailed = await c.send(c.admin, '/print/settings/test', {});
    const failedChecks = testFailed.body.data.checks as Array<{ category: string; status: string }>;
    assert.equal(failedChecks.find((item) => item.category === 'jimu')?.status, 'failed');
    assert.equal(failedChecks.find((item) => item.category === 'workbench')?.status, 'ok');
    c.jimu.healthOk = true;

    // 模板检查：缺少中文字段 -> passed=false；来源/错误 ID -> 未找到目标报表。
    const reportId = 1001;
    c.jimu.reports.set(String(reportId), {
      reportId: String(reportId),
      fields: ['入库单号', '文件类型'],
      paper: 'A4',
      imageDependencyHash: null,
    });
    const validateFailed = await c.send(c.admin, '/print/templates/validate', {
      buttonKey: 'inbound.detail.print',
      ownerCode: null,
      reportId,
      outputFormat: 'pdf',
      paper: 'A4',
    });
    assert.equal(validateFailed.status, 200);
    assert.equal(validateFailed.body.data.passed, false);
    const fieldCheck = validateFailed.body.data.checks.find((item: { key: string }) => item.key === 'fields');
    assert.equal(fieldCheck.passed, false);
    assert.ok(fieldCheck.message.includes('缺少打印所需数据项'));
    assert.equal(validateFailed.body.data.checks.find((item: { key: string }) => item.key === 'report').passed, true);

    c.jimu.reports.delete(String(reportId));
    const validateMissing = await c.send(c.admin, '/print/templates/validate', {
      buttonKey: 'inbound.detail.print',
      ownerCode: null,
      reportId,
      outputFormat: 'pdf',
      paper: 'A4',
    });
    assert.equal(validateMissing.body.data.passed, false);
    assert.equal(validateMissing.body.data.checks.find((item: { key: string }) => item.key === 'report').passed, false);

    // 报表入口只接受 XLSX；单据入口只接受 PDF。
    c.jimu.register('reports.details.template-export', 2001);
    const badFormat = await c.send(c.admin, '/print/templates/validate', {
      buttonKey: 'reports.details.template-export',
      ownerCode: null,
      reportId: 2001,
      outputFormat: 'pdf',
      paper: 'A4',
    });
    assert.equal(badFormat.body.data.passed, false);
    assert.equal(badFormat.body.data.checks.find((item: { key: string }) => item.key === 'format').passed, false);

    // 保存模板默认停用，不能直接启用；检查通过后发布产生版本与指纹。
    const createInput = {
      name: '合成入库单 A4',
      buttonKey: 'inbound.detail.print',
      ownerCode: null,
      reportId: 1001,
      outputFormat: 'pdf',
      paper: 'A4',
    };
    c.jimu.register('inbound.detail.print', 1001);
    const created = await c.send(c.admin, '/print/templates', createInput);
    assert.equal(created.status, 200, JSON.stringify(created.body));
    assert.equal(created.body.data.enabled, false);
    assert.equal(created.body.data.published, false);
    const templateId = created.body.data.id as string;
    const enableEarly = await c.send(c.admin, `/print/templates/${templateId}`, { enabled: true }, 'put');
    assert.equal(enableEarly.status, 422);
    assert.equal(enableEarly.body.code, 'PRINT_TEMPLATE_NOT_PUBLISHED');

    const published = await c.send(c.admin, `/print/templates/${templateId}/publish`, {});
    assert.equal(published.status, 200, JSON.stringify(published.body));
    assert.equal(published.body.data.version, 1);
    assert.equal(published.body.data.template.enabled, true);
    assert.equal(published.body.data.template.publishedVersion, 1);
    assert.match(published.body.data.fingerprint, /^[a-f0-9]{64}$/);

    // 已发布模板不可原地修改；可停用/再启用；重复发布拒绝。
    const republish = await c.send(c.admin, `/print/templates/${templateId}/publish`, {});
    assert.equal(republish.status, 409);
    assert.equal(republish.body.code, 'PRINT_TEMPLATE_PUBLISHED_READONLY');
    const changeBinding = await c.send(c.admin, `/print/templates/${templateId}`, { reportId: 1002 }, 'put');
    assert.equal(changeBinding.status, 409);
    assert.equal(changeBinding.body.code, 'PRINT_TEMPLATE_PUBLISHED_READONLY');
    const disabled = await c.send(
      c.admin,
      `/print/templates/${templateId}`,
      { name: '合成入库单 A4（改名）', enabled: false },
      'put',
    );
    assert.equal(disabled.status, 200);
    assert.equal(disabled.body.data.enabled, false);
    assert.equal(disabled.body.data.name, '合成入库单 A4（改名）');
    const businessList = await c.admin.get('/api/v1/print/templates').query({ buttonKey: 'inbound.detail.print' }).expect(200);
    assert.equal(businessList.body.data.items.length, 0);
    const manageList = await c.admin.get('/api/v1/print/templates').query({ scope: 'manage' }).expect(200);
    assert.equal(manageList.body.data.items.length, 1);

    const buttons = await c.admin.get('/api/v1/print/buttons').expect(200);
    assert.equal(buttons.body.data.items.length, 14);
    assert.equal(
      buttons.body.data.items.some((item: { key: string }) => item.key === 'billing.statement.print'),
      true,
    );
    const catalog = await c.admin.get('/api/v1/print/catalog').expect(200);
    assert.equal(catalog.body.data.contractVersion, 'b9-1');
    assert.ok(catalog.body.data.groups.some((group: { name: string }) => group.name === '报表模板导出'));
    const catalogJson = JSON.stringify(catalog.body.data);
    assert.ok(!/snapshot_key|WMS_PRINT_|货主编码/.test(catalogJson));

    // 操作员：不可读写设置/模板/别名配置；manage 视图拒绝。
    const operator = await createOperator(c);
    const opSettings = await operator.get('/api/v1/print/settings');
    assert.equal(opSettings.status, 403);
    const opTemplate = await c.send(operator, '/print/templates', createInput);
    assert.equal(opTemplate.status, 403);
    const opManage = await operator.get('/api/v1/print/templates').query({ scope: 'manage' });
    assert.equal(opManage.status, 403);
    const opButtons = await operator.get('/api/v1/print/buttons').expect(200);
    assert.equal(opButtons.body.data.items.length, 14);

    console.log('PRINT_B9 settings_checks=ok template_publish=ok permission=ok');
  } finally {
    await c.dispose();
  }
});

test('B9 入库单据打印：同步/幂等/补打/重试/校验/审计且不写库存', async () => {
  const c = await setup();
  try {
    await addSecondOwner(c);
    const inboundA = await createInbound(c);
    const inboundB = await createInbound(c);
    const pendingInbound = await createInbound(c, { confirm: false });
    const p1 = await createInbound(c);
    const p2 = await createInbound(c);
    const template = await publishTemplate(c, {
      name: '入库单通用',
      buttonKey: 'inbound.detail.print',
      ownerCode: null,
      reportId: 1101,
      outputFormat: 'pdf',
      paper: 'A4',
    });
    const before = await stockFingerprint(c.db);

    // 同步 1 张：文件 + 响应头任务编号；先落任务/子项/快照/审计。
    const key = randomUUID();
    const payload = {
      jobType: 'document_print',
      buttonKey: 'inbound.detail.print',
      templateId: template.id,
      documentIds: [inboundA],
      format: 'pdf',
    };
    const response = await c.admin
      .post('/api/v1/print/jobs')
      .set('Origin', origin)
      .set('Idempotency-Key', key)
      .send(payload);
    assert.equal(response.status, 200, JSON.stringify(response.body));
    assert.match(response.headers['content-type'] ?? '', /application\/pdf/);
    assert.ok(response.headers['x-print-job-id']);
    assert.match(response.headers['x-print-job-no'] ?? '', /^PR-\d{14}-[A-F0-9]{6}$/);
    assert.equal(Buffer.from(response.body).subarray(0, 5).toString('latin1'), '%PDF-');
    const jobId = String(response.headers['x-print-job-id']);
    const job = await waitJob(c.admin, jobId);
    assert.equal(job.status, 'succeeded');
    assert.equal(job.totalItems, 1);
    assert.equal(job.succeededItems, 1);
    assert.equal(job.file.state, 'ready');
    assert.ok(job.file.expiresAt);
    const jobJson = JSON.stringify(job);
    assert.ok(!jobJson.includes('snapshot_key'));
    assert.ok(!/snapshotKey/.test(jobJson));
    const snapshot = await snapshotOf(c, jobId);
    assert.equal(snapshot.data.WMS_PRINT_INBOUND_HEADER![0]!['入库单号'], (await c.db.get('SELECT receipt_no FROM inbound_receipts WHERE id=?', [inboundA]))?.receipt_no);
    assert.equal(snapshot.data.WMS_PRINT_INBOUND_LINES!.length, 1);
    assert.equal(snapshot.data.WMS_PRINT_INBOUND_LINES![0]!['实收包数'], 2);
    assert.equal(snapshot.data.WMS_PRINT_PUBLIC![0]!['补打次数'], 0);
    assert.equal(Boolean(await c.db.get("SELECT id FROM operation_log WHERE action='print.job.create' AND target_id=?", [jobId])), true);
    assert.equal(Boolean(await c.db.get("SELECT id FROM operation_log WHERE action='print.job.finish' AND target_id=?", [jobId])), true);
    assert.equal(Number((await c.db.get('SELECT COUNT(*) AS n FROM print_job_attempts WHERE job_id=?', [jobId]))?.n), 1);

    // 幂等重放：同键同正文返回同一任务文件，不新建任务/尝试；不同正文 409。
    const replay = await c.admin
      .post('/api/v1/print/jobs')
      .set('Origin', origin)
      .set('Idempotency-Key', key)
      .send(payload);
    assert.equal(replay.status, 200, JSON.stringify(replay.body));
    assert.equal(String(replay.headers['x-print-job-id']), jobId);
    assert.equal(Number((await c.db.get('SELECT COUNT(*) AS n FROM print_jobs'))?.n), 1);
    assert.equal(Number((await c.db.get('SELECT COUNT(*) AS n FROM print_job_attempts WHERE job_id=?', [jobId]))?.n), 1);
    const conflict = await c.admin
      .post('/api/v1/print/jobs')
      .set('Origin', origin)
      .set('Idempotency-Key', key)
      .send({ ...payload, documentIds: [inboundB] });
    assert.equal(conflict.status, 409);

    // 缺幂等键 -> 422；未确认单 -> 422；详情入口多选 -> 422；跨货主 -> 422。
    const noKey = await c.admin
      .post('/api/v1/print/jobs')
      .set('Origin', origin)
      .send(payload);
    assert.equal(noKey.status, 422);
    const pending = await c.send(c.admin, '/print/jobs', { ...payload, documentIds: [pendingInbound] });
    assert.equal(pending.status, 422);
    assert.equal(pending.body.code, 'PRINT_DOCUMENT_NOT_PRINTABLE');
    const detailMulti = await c.send(c.admin, '/print/jobs', { ...payload, documentIds: [inboundA, inboundB] });
    assert.equal(detailMulti.status, 422);
    assert.equal(detailMulti.body.code, 'PRINT_DETAIL_SINGLE');
    const listTemplate = await publishTemplate(c, {
      name: '入库列表通用',
      buttonKey: 'inbound.list.print',
      ownerCode: null,
      reportId: 1102,
      outputFormat: 'pdf',
      paper: 'A4',
    });
    const cross = await c.send(c.admin, '/print/jobs', {
      jobType: 'document_print',
      buttonKey: 'inbound.list.print',
      templateId: listTemplate.id,
      documentIds: [inboundA, 'INB-B-1'],
      format: 'pdf',
    });
    assert.equal(cross.status, 422);
    assert.equal(cross.body.code, 'PRINT_MIXED_OWNER');

    // 模板目标内容变化（指纹不符）停止新任务。
    const info = c.jimu.reports.get('1101')!;
    c.jimu.reports.set('1101', { ...info, fields: [...(info.fields ?? []), '新增字段'] });
    const changed = await c.send(c.admin, '/print/jobs', { ...payload, documentIds: [inboundB] });
    assert.equal(changed.status, 409);
    assert.equal(changed.body.code, 'PRINT_TEMPLATE_FINGERPRINT');
    c.jimu.reports.set('1101', info);

    // 补打：新建关联任务，必填原因，复用原快照/模板版本；原任务不变。
    const otherNoNote = await c.send(c.admin, `/print/jobs/${jobId}/reprints`, { reason: 'other' });
    assert.equal(otherNoNote.status, 422);
    const reprintKey = randomUUID();
    const reprint = await c.admin
      .post(`/api/v1/print/jobs/${jobId}/reprints`)
      .set('Origin', origin)
      .set('Idempotency-Key', reprintKey)
      .send({ reason: 'lost' });
    assert.equal(reprint.status, 200, JSON.stringify(reprint.body));
    assert.ok(reprint.headers['x-print-job-id']);
    const reprintId = String(reprint.headers['x-print-job-id']);
    const reprintJob = await waitJob(c.admin, reprintId);
    assert.equal(reprintJob.status, 'succeeded');
    assert.equal(reprintJob.parentJobId, jobId);
    assert.equal(reprintJob.reprintNo, 1);
    assert.equal(reprintJob.reprintReason, 'lost');
    assert.equal(reprintJob.reprintReasonLabel, '丢失');
    const reprintSnapshot = await snapshotOf(c, reprintId);
    assert.equal(reprintSnapshot.data.WMS_PRINT_PUBLIC![0]!['补打次数'], 1);
    assert.equal(reprintSnapshot.data.WMS_PRINT_PUBLIC![0]!['补打标记'], '是');
    assert.ok(String(reprintSnapshot.data.WMS_PRINT_PUBLIC![0]!['水印文案']).includes('补打'));
    assert.equal(
      String(reprintSnapshot.data.WMS_PRINT_INBOUND_HEADER![0]!['入库单号']),
      String(snapshot.data.WMS_PRINT_INBOUND_HEADER![0]!['入库单号']),
    );
    const originalAfter = await c.admin.get(`/api/v1/print/jobs/${jobId}`).expect(200);
    assert.equal(originalAfter.body.data.reprintNo, null);
    assert.equal(originalAfter.body.data.status, 'succeeded');
    const reprintReplay = await c.admin
      .post(`/api/v1/print/jobs/${jobId}/reprints`)
      .set('Origin', origin)
      .set('Idempotency-Key', reprintKey)
      .send({ reason: 'lost' });
    assert.equal(String(reprintReplay.headers['x-print-job-id']), reprintId);
    assert.equal(Number((await c.db.get('SELECT COUNT(*) AS n FROM print_jobs'))?.n), 2);

    // 部分失败后仅重试失败项：复用原任务/原快照/原模板版本，成功项不重复调用积木。
    c.jimu.exportFailuresRemaining = 1;
    const partialResponse = await c.send(c.admin, '/print/jobs', {
      jobType: 'document_print',
      buttonKey: 'inbound.detail.print',
      templateId: template.id,
      documentIds: [p1],
      format: 'pdf',
    });
    // detail 入口单张：1 张失败 -> 无文件 502；再用列表入口 2 张验证部分成功。
    assert.equal(partialResponse.status, 502, JSON.stringify(partialResponse.body));
    assert.equal(partialResponse.body.code, 'PRINT_JOB_FAILED');
    const failedJobId = String(partialResponse.body.data?.jobId ?? '');
    assert.ok(failedJobId);
    const failedJob = await waitJob(c.admin, failedJobId);
    assert.equal(failedJob.status, 'failed');
    assert.equal(failedJob.failedItems, 1);

    c.jimu.exportFailuresRemaining = 1;
    const listKey = randomUUID();
    const partialList = await c.admin
      .post('/api/v1/print/jobs')
      .set('Origin', origin)
      .set('Idempotency-Key', listKey)
      .send({
        jobType: 'document_print',
        buttonKey: 'inbound.list.print',
        templateId: listTemplate.id,
        documentIds: [p1, p2],
        format: 'pdf',
      });
    assert.equal(partialList.status, 200, JSON.stringify(partialList.body));
    const partialJobId = String(partialList.headers['x-print-job-id']);
    const partialJob = await waitJob(c.admin, partialJobId);
    assert.equal(partialJob.status, 'partial');
    assert.equal(partialJob.succeededItems, 1);
    assert.equal(partialJob.failedItems, 1);
    assert.equal(partialJob.file.state, 'ready');
    const partialItemsBefore = await c.db.all(
      'SELECT id,snapshot_key,status,attempt_count FROM print_job_items WHERE job_id=? ORDER BY item_no',
      [partialJobId],
    );
    const retryKey = randomUUID();
    const callsBeforeRetry = c.jimu.calls.length;
    const retryResponse = await c.admin
      .post(`/api/v1/print/jobs/${partialJobId}/retry`)
      .set('Origin', origin)
      .set('Idempotency-Key', retryKey)
      .send({});
    assert.equal(retryResponse.status, 202, JSON.stringify(retryResponse.body));
    const retried = await waitJob(c.admin, partialJobId);
    assert.equal(retried.status, 'succeeded');
    assert.equal(retried.succeededItems, 2);
    assert.equal(retried.failedItems, 0);
    const partialItemsAfter = await c.db.all(
      'SELECT id,snapshot_key,status,attempt_count FROM print_job_items WHERE job_id=? ORDER BY item_no',
      [partialJobId],
    );
    assert.deepEqual(
      partialItemsAfter.map((row) => [row.id, row.snapshot_key]),
      partialItemsBefore.map((row) => [row.id, row.snapshot_key]),
    );
    const successItemBefore = partialItemsBefore.find((row) => row.status === 'succeeded')!;
    const successItemAfter = partialItemsAfter.find((row) => row.id === successItemBefore.id)!;
    assert.equal(successItemAfter.attempt_count, 1);
    const failedItemAfter = partialItemsAfter.find((row) => row.status === 'succeeded' && row.id !== successItemBefore.id)!;
    assert.equal(failedItemAfter.attempt_count, 2);
    // 重试只调用失败的 1 项，成功项不重复调用积木。
    assert.equal(c.jimu.calls.length - callsBeforeRetry, 1);
    const retriedFile = await c.admin.get(`/api/v1/print/jobs/${partialJobId}/file`).expect(200);
    const pdfText = Buffer.from(retriedFile.body).toString('latin1');
    assert.ok(pdfText.includes('PDF-'));
    // 合并文件包含两张页（两个内容流）。
    assert.equal((pdfText.match(/\/Type \/Page\b/g) ?? []).length, 2);

    // 重试不是补打；原补打次数不变；取消已结束任务拒绝。
    assert.equal(retried.reprintNo, null);
    const cancelEnded = await c.send(c.admin, `/print/jobs/${partialJobId}/cancel`, {});
    assert.equal(cancelEnded.status, 409);
    assert.equal(cancelEnded.body.code, 'PRINT_JOB_NOT_CANCELLABLE');

    // 打印不新增库存/流水，不改单据确认字段。
    assert.deepEqual(await stockFingerprint(c.db), before);
    console.log('PRINT_B9 inbound_sync=ok idempotency=ok reprint=ok retry_partial=ok audit=ok stock_unchanged=ok');
  } finally {
    await c.dispose();
  }
});

test('B9 出库趟次送货单与月单重印：明确趟次、版本快照、statement.print、不重算', async () => {
  const c = await setup();
  try {
    const fact = await createOutboundFact(c);
    const tripTemplate = await publishTemplate(c, {
      name: '本次送货单通用',
      buttonKey: 'outbound.trip.delivery-note.print',
      ownerCode: null,
      reportId: 1201,
      outputFormat: 'pdf',
      paper: 'A4',
    });
    const orderTemplate = await publishTemplate(c, {
      name: '出库单通用',
      buttonKey: 'outbound.detail.print',
      ownerCode: null,
      reportId: 1202,
      outputFormat: 'pdf',
      paper: 'A4',
    });
    // 未明确趟次拒绝。
    const missingTrip = await c.send(c.admin, '/print/jobs', {
      jobType: 'document_print',
      buttonKey: 'outbound.trip.delivery-note.print',
      templateId: tripTemplate.id,
      documentIds: [fact.orderId],
      format: 'pdf',
    });
    assert.equal(missingTrip.status, 422);
    assert.equal(missingTrip.body.code, 'PRINT_TRIP_REQUIRED');
    // 错误趟次拒绝。
    const wrongTrip = await c.send(c.admin, '/print/jobs', {
      jobType: 'document_print',
      buttonKey: 'outbound.trip.delivery-note.print',
      templateId: tripTemplate.id,
      documentIds: [fact.orderId],
      tripId: randomUUID(),
      format: 'pdf',
    });
    assert.equal(wrongTrip.status, 422);
    assert.equal(wrongTrip.body.code, 'PRINT_TRIP_MISMATCH');

    const tripJobRes = await c.admin
      .post('/api/v1/print/jobs')
      .set('Origin', origin)
      .set('Idempotency-Key', randomUUID())
      .send({
        jobType: 'document_print',
        buttonKey: 'outbound.trip.delivery-note.print',
        templateId: tripTemplate.id,
        documentIds: [fact.orderId],
        tripId: fact.tripId,
        format: 'pdf',
      });
    assert.equal(tripJobRes.status, 200, JSON.stringify(tripJobRes.body));
    const tripJobId = String(tripJobRes.headers['x-print-job-id']);
    const tripJob = await waitJob(c.admin, tripJobId);
    assert.equal(tripJob.status, 'succeeded');
    const tripSnapshot = await snapshotOf(c, tripJobId);
    const tripHeader = tripSnapshot.data.WMS_PRINT_OUTBOUND_TRIP_HEADER![0]!;
    assert.equal(tripHeader['出库单号'], (await c.db.get('SELECT order_no FROM outbound_orders WHERE id=?', [fact.orderId]))?.order_no);
    assert.equal(tripHeader['趟次序号'], 1);
    assert.equal(tripHeader['本趟柜号'], '—');
    assert.equal(tripHeader['趟次状态'], '已确认');
    assert.equal(tripHeader['本次业务日期'], '2026-12-19', 'R1 SR02 新生成趟单初始有效日=原业务日');
    assert.equal(tripHeader['原业务日期'], undefined, 'R1 SR02 不新增打印合同必填字段');
    const tripLines = tripSnapshot.data.WMS_PRINT_OUTBOUND_TRIP_LINES!;
    assert.equal(tripLines.length, 1);
    assert.equal(tripLines[0]!['实发包数'], 3);
    assert.equal(tripLines[0]!['实发重量（吨）'], 0.9);
    assert.equal(tripSnapshot.data.WMS_PRINT_OUTBOUND_TRIP_TOTALS![0]!['实发包数合计'], 3);
    // 出库单详情打印：计划与已确认实发分列。
    const orderJobRes = await c.admin
      .post('/api/v1/print/jobs')
      .set('Origin', origin)
      .set('Idempotency-Key', randomUUID())
      .send({
        jobType: 'document_print',
        buttonKey: 'outbound.detail.print',
        templateId: orderTemplate.id,
        documentIds: [fact.orderId],
        format: 'pdf',
      });
    assert.equal(orderJobRes.status, 200, JSON.stringify(orderJobRes.body));
    const orderJobId = String(orderJobRes.headers['x-print-job-id']);
    const orderSnapshot = await snapshotOf(c, orderJobId);
    const orderLine = orderSnapshot.data.WMS_PRINT_OUTBOUND_ORDER_LINES![0]!;
    assert.equal(orderLine['计划包数'], 3);
    assert.equal(orderLine['已确认实发包数'], 3);
    assert.equal(orderLine['计划重量（吨）'], 0.9);
    assert.equal(orderLine['已确认实发重量（吨）'], 0.9);
    assert.equal(
      orderSnapshot.data.WMS_PRINT_OUTBOUND_ORDER_HEADER![0]!['业务日期'],
      '2026-12-19',
      'R1 SR02 新生成订单单初始有效日=原业务日',
    );

    // 月单：生成 v1 后改名主数据/加别名；重印仍读版本快照。
    const generated = await c.send(c.admin, '/statements/generate', {
      period: '2026-12',
      ownerCode: 'DEMO-SUPPLIER',
      mode: 'original',
    });
    assert.equal(generated.status, 200, JSON.stringify(generated.body));
    const statement = statementGenerateResponseSchema.parse(generated.body.data);
    const statementId = statement.items[0]!.statementId!;
    assert.ok(statementId);
    const statementTemplate = await publishTemplate(c, {
      name: '货主月单通用',
      buttonKey: 'statements.detail.reprint',
      ownerCode: null,
      reportId: 1301,
      outputFormat: 'pdf',
      paper: 'A4',
    });
    const statementDetailBefore = (await c.admin.get(`/api/v1/statements/${statementId}`).expect(200)).body.data;
    await c.db.run("UPDATE master_owners SET name='改名后货主' WHERE code='DEMO-SUPPLIER'");
    await c.db.run("UPDATE master_warehouses SET name='改名后仓库' WHERE code='DEMO-WH'");
    await c.db.run(
      `INSERT INTO print_aliases(owner_code,object_type,object_code,alias,enabled,updated_by,updated_at)
       VALUES('DEMO-SUPPLIER','warehouse','DEMO-WH','别名仓库',1,'owner',UTC_TIMESTAMP(3))`,
    );
    const beforeStatementJob = await stockFingerprint(c.db);
    const statementJobRes = await c.admin
      .post('/api/v1/print/jobs')
      .set('Origin', origin)
      .set('Idempotency-Key', randomUUID())
      .send({
        jobType: 'statement_reprint',
        buttonKey: 'statements.detail.reprint',
        templateId: statementTemplate.id,
        statementId,
        statementVersion: 1,
        format: 'pdf',
        reason: '客户要求重印原版',
      });
    assert.equal(statementJobRes.status, 202, JSON.stringify(statementJobRes.body));
    const accepted = statementJobRes.body.data as PrintJobAccepted;
    assert.equal(accepted.async, true);
    const statementJob = await waitJob(c.admin, accepted.jobId);
    assert.equal(statementJob.status, 'succeeded');
    assert.equal(statementJob.format, 'pdf');
    assert.equal(statementJob.ownerNames.includes('合成货主'), true);
    const statementSnapshot = await snapshotOf(c, accepted.jobId);
    const statementHeader = statementSnapshot.data.WMS_PRINT_STATEMENT_HEADER![0]!;
    assert.equal(statementHeader['月单号'], statementDetailBefore.statementNo);
    assert.equal(statementHeader['货主名称'], statementDetailBefore.ownerName);
    assert.equal(statementHeader['版本号'], 1);
    assert.equal(statementHeader['版本状态'], '原版');
    const statementLines = statementSnapshot.data.WMS_PRINT_STATEMENT_LINES!;
    assert.equal(statementLines.length, statementDetailBefore.lines.length);
    // 不联当前主数据：仍为版本快照名称，不是改名后的主数据/当前别名。
    assert.equal(statementLines[0]!['仓库显示名称'], statementDetailBefore.lines[0]!.warehouseName);
    assert.notEqual(statementLines[0]!['仓库显示名称'], '别名仓库');
    assert.ok(!JSON.stringify(statementSnapshot.data).includes('改名后仓库'));
    // 保留 statement.print 审计且带原因；不重算、不写库存/单据。
    const printAudit = await c.db.get(
      "SELECT after_json FROM operation_log WHERE action='statement.print' AND target_id=? ORDER BY id DESC LIMIT 1",
      [statementId],
    );
    assert.ok(printAudit);
    assert.ok(String(printAudit.after_json).includes('客户要求重印原版'));
    assert.deepEqual(await stockFingerprint(c.db), beforeStatementJob);
    // 指定版本不一致拒绝。
    const wrongVersion = await c.send(c.admin, '/print/jobs', {
      jobType: 'statement_reprint',
      buttonKey: 'statements.detail.reprint',
      templateId: statementTemplate.id,
      statementId,
      statementVersion: 2,
      format: 'pdf',
      reason: '版本不一致',
    });
    assert.equal(wrongVersion.status, 422);
    assert.equal(wrongVersion.body.code, 'PRINT_STATEMENT_VERSION');

    // R1 SR02/F10：趟级改期后新生成打印取有效业务日；既有打印任务快照保持不变（历史证据不覆盖）。
    const tripCorrection = await c.send(
      c.admin,
      `/outbound/${fact.orderId}/trips/${fact.tripId}/date-corrections`,
      { businessDate: '2026-12-05', reason: 'R1 SR02 打印有效日改期' },
    );
    assert.equal(tripCorrection.status, 200, JSON.stringify(tripCorrection.body));
    const newTripJobRes = await c.admin
      .post('/api/v1/print/jobs')
      .set('Origin', origin)
      .set('Idempotency-Key', randomUUID())
      .send({
        jobType: 'document_print',
        buttonKey: 'outbound.trip.delivery-note.print',
        templateId: tripTemplate.id,
        documentIds: [fact.orderId],
        tripId: fact.tripId,
        format: 'pdf',
      });
    assert.equal(newTripJobRes.status, 200, JSON.stringify(newTripJobRes.body));
    const newTripJobId = String(newTripJobRes.headers['x-print-job-id']);
    const newTripJob = await waitJob(c.admin, newTripJobId);
    assert.equal(newTripJob.status, 'succeeded');
    const newTripSnapshot = await snapshotOf(c, newTripJobId);
    assert.equal(
      newTripSnapshot.data.WMS_PRINT_OUTBOUND_TRIP_HEADER![0]!['本次业务日期'],
      '2026-12-05',
      'R1 SR02 新生成趟单“本次业务日期”取趟有效日（不是原值 12-19）',
    );
    assert.equal(
      newTripSnapshot.data.WMS_PRINT_OUTBOUND_TRIP_HEADER![0]!['原业务日期'],
      undefined,
      '不新增打印数据合同必填字段/不升版本',
    );
    // 既有趟单任务快照不随之后的更正重算/覆盖。
    const oldTripSnapshotAgain = await snapshotOf(c, tripJobId);
    assert.deepEqual(oldTripSnapshotAgain.data, tripSnapshot.data, '既有趟单任务快照逐字段不变');
    assert.equal(oldTripSnapshotAgain.data.WMS_PRINT_OUTBOUND_TRIP_HEADER![0]!['本次业务日期'], '2026-12-19');
    // 订单单新生成打印取最新已确认趟统一有效日；既有订单单任务快照保持原内容。
    const newOrderJobRes = await c.admin
      .post('/api/v1/print/jobs')
      .set('Origin', origin)
      .set('Idempotency-Key', randomUUID())
      .send({
        jobType: 'document_print',
        buttonKey: 'outbound.detail.print',
        templateId: orderTemplate.id,
        documentIds: [fact.orderId],
        format: 'pdf',
      });
    assert.equal(newOrderJobRes.status, 200, JSON.stringify(newOrderJobRes.body));
    const newOrderJobId = String(newOrderJobRes.headers['x-print-job-id']);
    const newOrderJob = await waitJob(c.admin, newOrderJobId);
    assert.equal(newOrderJob.status, 'succeeded');
    const newOrderSnapshot = await snapshotOf(c, newOrderJobId);
    assert.equal(
      newOrderSnapshot.data.WMS_PRINT_OUTBOUND_ORDER_HEADER![0]!['业务日期'],
      '2026-12-05',
      'R1 SR02 新生成订单单“业务日期”取订单级有效日（最新已确认趟统一有效日）',
    );
    const oldOrderSnapshotAgain = await snapshotOf(c, orderJobId);
    assert.deepEqual(oldOrderSnapshotAgain.data, orderSnapshot.data, '既有订单单任务快照逐字段不变');
    assert.equal(oldOrderSnapshotAgain.data.WMS_PRINT_OUTBOUND_ORDER_HEADER![0]!['业务日期'], '2026-12-19');

    // R1 F09：生成更正版 v2 后，再次请求原版仍返回 v1；B9 月单重印按 statementId+statementVersion 读取对应版本快照。
    const v2Res = await c.send(c.admin, '/statements/generate', {
      period: '2026-12',
      ownerCode: 'DEMO-SUPPLIER',
      mode: 'correction',
      reason: 'R1 F09 打印重印版本来源回归',
      expectedLatestVersion: 1,
    });
    assert.equal(v2Res.status, 200, JSON.stringify(v2Res.body));
    const v2StatementId = statementGenerateResponseSchema.parse(v2Res.body.data).items[0]!.statementId!;
    assert.notEqual(v2StatementId, statementId);
    const originalAgain = await c.send(c.admin, '/statements/generate', {
      period: '2026-12',
      ownerCode: 'DEMO-SUPPLIER',
      mode: 'original',
    });
    assert.equal(originalAgain.status, 200, JSON.stringify(originalAgain.body));
    const originalOutcome = statementGenerateResponseSchema.parse(originalAgain.body.data).items[0]!;
    assert.equal(originalOutcome.result, 'unchanged');
    assert.equal(originalOutcome.version, 1, '已有 v2 时再次原版请求仍返回 v1');
    assert.equal(originalOutcome.statementId, statementId, '原版请求返回 v1 statementId，不返回 v2');
    const reprintV1Res = await c.admin
      .post('/api/v1/print/jobs')
      .set('Origin', origin)
      .set('Idempotency-Key', randomUUID())
      .send({
        jobType: 'statement_reprint',
        buttonKey: 'statements.detail.reprint',
        templateId: statementTemplate.id,
        statementId,
        statementVersion: 1,
        format: 'pdf',
        reason: 'R1 F09 重印原版 v1',
      });
    assert.equal(reprintV1Res.status, 202, JSON.stringify(reprintV1Res.body));
    const reprintV1Job = await waitJob(c.admin, (reprintV1Res.body.data as PrintJobAccepted).jobId);
    assert.equal(reprintV1Job.status, 'succeeded');
    const reprintV1Snapshot = await snapshotOf(c, (reprintV1Res.body.data as PrintJobAccepted).jobId);
    const reprintV1Header = reprintV1Snapshot.data.WMS_PRINT_STATEMENT_HEADER![0]!;
    assert.equal(reprintV1Header['版本号'], 1, 'v2 存在后重印 v1 仍读 version=1 快照');
    assert.equal(reprintV1Header['月单号'], statementDetailBefore.statementNo);
    assert.deepEqual(
      reprintV1Snapshot.data.WMS_PRINT_STATEMENT_LINES,
      statementSnapshot.data.WMS_PRINT_STATEMENT_LINES,
      'v1 重印快照行与首次 v1 重印一致',
    );
    const reprintV2Res = await c.admin
      .post('/api/v1/print/jobs')
      .set('Origin', origin)
      .set('Idempotency-Key', randomUUID())
      .send({
        jobType: 'statement_reprint',
        buttonKey: 'statements.detail.reprint',
        templateId: statementTemplate.id,
        statementId: v2StatementId,
        statementVersion: 2,
        format: 'pdf',
        reason: 'R1 F09 重印更正版 v2',
      });
    assert.equal(reprintV2Res.status, 202, JSON.stringify(reprintV2Res.body));
    const reprintV2Job = await waitJob(c.admin, (reprintV2Res.body.data as PrintJobAccepted).jobId);
    assert.equal(reprintV2Job.status, 'succeeded');
    const reprintV2Snapshot = await snapshotOf(c, (reprintV2Res.body.data as PrintJobAccepted).jobId);
    assert.equal(reprintV2Snapshot.data.WMS_PRINT_STATEMENT_HEADER![0]!['版本号'], 2, 'v2 重印仍读 v2 快照');
    const v1WithV2Version = await c.send(c.admin, '/print/jobs', {
      jobType: 'statement_reprint',
      buttonKey: 'statements.detail.reprint',
      templateId: statementTemplate.id,
      statementId,
      statementVersion: 2,
      format: 'pdf',
      reason: 'R1 F09 v1 id 配 v2 版本应拒绝',
    });
    assert.equal(v1WithV2Version.status, 422);
    assert.equal(v1WithV2Version.body.code, 'PRINT_STATEMENT_VERSION');

    console.log('PRINT_B9 trip_delivery=ok outbound_order=ok statement_reprint=ok version_snapshot=ok');
    console.log('R1_B9_EFFECTIVE trip_print=2026-12-05 order_print=2026-12-05 old_snapshots_kept original=v1 reprint_v1/v2=ok');
  } finally {
    await c.dispose();
  }
});

test('B9 报表模板导出：六报表入口/范围/字段权限/跨货主多值/单份 XLSX/视图变化', async () => {
  const c = await setup();
  try {
    // 明细报表默认 posted 口径按流水入账日（运行时确认的上海自然日）筛选；夹具单据在运行时确认，
    // 查询区间取运行时上海自然日，不能写死 2026-12-19（否则跨过本地午夜后确认日变为次日会查不到记录）。
    const fromDay = shanghaiToday();
    await addSecondOwner(c);
    await createInbound(c);
    await createOutboundFact(c);
    const reportTemplate = await publishTemplate(c, {
      name: '出入库明细模板',
      buttonKey: 'reports.details.template-export',
      ownerCode: null,
      reportId: 1401,
      outputFormat: 'xlsx',
      paper: 'A4',
    });
    const query = {
      scope: 'inventory',
      fromDay,
      toDay: shanghaiToday(),
      owner: 'DEMO-SUPPLIER,OWNER-B',
    };
    const page = await c.admin.get('/api/v1/web/reports/details').query(query).expect(200);
    const data = reportDetailsSchema.parse(page.body.data);
    assert.ok(data.items.length >= 2, `报表应有记录：${data.items.length}`);
    const selectedRow = data.items[0]!;
    const selectedToken = data.rowTokens[selectedRow.id]!;
    assert.ok(selectedToken);

    // 选中行导出：一个任务、一份 XLSX、异步 202、跨货主多值 scope 快照。
    const selectedKey = randomUUID();
    const created = await c.admin
      .post('/api/v1/print/jobs')
      .set('Origin', origin)
      .set('Idempotency-Key', selectedKey)
      .send({
        jobType: 'report_template_export',
        buttonKey: 'reports.details.template-export',
        templateId: reportTemplate.id,
        format: 'xlsx',
        scope: 'selected',
        query,
        viewToken: data.viewToken,
        selected: [{ id: selectedRow.id, token: selectedToken }],
      });
    assert.equal(created.status, 202, JSON.stringify(created.body));
    const accepted = created.body.data as PrintJobAccepted;
    const job = await waitJob(c.admin, accepted.jobId);
    assert.equal(job.status, 'succeeded');
    assert.equal(job.totalItems, 1);
    assert.equal(job.format, 'xlsx');
    assert.equal(job.file.mediaType, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    assert.deepEqual(job.ownerNames.sort(), ['合成货主', '第二货主'].sort());
    const ownerScope = await c.db.get('SELECT owner_scope_snapshot FROM print_jobs WHERE id=?', [accepted.jobId]);
    const ownerScopeValue = ownerScope?.owner_scope_snapshot;
    const parsedScope = typeof ownerScopeValue === 'string' ? JSON.parse(ownerScopeValue) : (ownerScopeValue as Record<string, unknown>);
    assert.deepEqual((parsedScope.ownerCodes as string[]).sort(), ['DEMO-SUPPLIER', 'OWNER-B'].sort());
    assert.equal(parsedScope.mode, 'multi');
    const file = await c.admin
      .get(`/api/v1/print/jobs/${accepted.jobId}/file`)
      .buffer(true)
      .parse(binaryParser as never)
      .expect(200);
    const bytes = file.body as Buffer;
    assert.equal(bytes.subarray(0, 2).toString('latin1'), 'PK');
    // 快照包含中文字段行且仅选中 1 行。
    const snapshot = await snapshotOf(c, accepted.jobId);
    const reportPayload = snapshot.data.WMS_PRINT_REPORT![0] as {
      行数: number;
      数据: Array<Record<string, unknown>>;
      列: Array<{ 名称: string; 类型: string }>;
    };
    assert.equal(reportPayload.行数, 1);
    assert.equal(reportPayload.数据[0]!['原单号'], selectedRow.orderNo);
    assert.ok(reportPayload.列.some((col) => col.名称 === '货主'));
    assert.ok(!JSON.stringify(reportPayload).includes('warehouseCode'));
    assert.ok(!JSON.stringify(reportPayload).includes('productCode'));

    // 视图令牌变化 -> 409；选中令牌错误 -> 409；空范围 -> 422。
    const changedView = await c.send(c.admin, '/print/jobs', {
      jobType: 'report_template_export',
      buttonKey: 'reports.details.template-export',
      templateId: reportTemplate.id,
      format: 'xlsx',
      scope: 'page',
      query,
      viewToken: '0'.repeat(64),
      selected: [],
    });
    assert.equal(changedView.status, 409);
    assert.equal(changedView.body.code, 'PRINT_VIEW_CHANGED');
    const badSelection = await c.send(c.admin, '/print/jobs', {
      jobType: 'report_template_export',
      buttonKey: 'reports.details.template-export',
      templateId: reportTemplate.id,
      format: 'xlsx',
      scope: 'selected',
      query,
      viewToken: data.viewToken,
      selected: [{ id: selectedRow.id, token: '0'.repeat(64) }],
    });
    assert.equal(badSelection.status, 409);
    assert.equal(badSelection.body.code, 'PRINT_REPORT_SELECTION');
    const empty = await c.send(c.admin, '/print/jobs', {
      jobType: 'report_template_export',
      buttonKey: 'reports.details.template-export',
      templateId: reportTemplate.id,
      format: 'xlsx',
      scope: 'all',
      query: { ...query, owner: 'DEMO-SUPPLIER', product: '不存在的商品' },
      viewToken: data.viewToken,
      selected: [],
    });
    assert.ok([409, 422].includes(empty.status), JSON.stringify(empty.body));

    // 六个报表入口均在注册表中；报表入口不接受 PDF 模板。
    const buttons = await c.admin.get('/api/v1/print/buttons').expect(200);
    const reportButtons = buttons.body.data.items.filter((item: { targetType: string }) => item.targetType === 'report');
    assert.equal(reportButtons.length, 6);
    assert.ok(reportButtons.every((item: { formats: string[] }) => item.formats.join() === 'xlsx'));
    console.log('PRINT_B9 report_export=ok selected=ok multi_owner=ok xlsx=FakeZipOk');
  } finally {
    await c.dispose();
  }
});

test('B9 打印别名：唯一键、两段式预览不写/指纹原子提交、应用到打印快照与模板下载', async () => {
  const c = await setup();
  try {
    const inbound = await createInbound(c);
    const template = await publishTemplate(c, {
      name: '入库单通用',
      buttonKey: 'inbound.detail.print',
      ownerCode: null,
      reportId: 1501,
      outputFormat: 'pdf',
      paper: 'A4',
    });
    const save = await c.send(c.admin, '/print/aliases', {
      ownerCode: 'DEMO-SUPPLIER',
      objectType: 'warehouse',
      objectCode: 'DEMO-WH',
      alias: '一号仓',
    });
    assert.equal(save.status, 200, JSON.stringify(save.body));
    assert.equal(save.body.data.alias, '一号仓');
    assert.equal(save.body.data.objectName, '合成仓库');
    assert.equal(save.body.data.objectTypeLabel, '仓库');
    const duplicate = await c.send(c.admin, '/print/aliases', {
      ownerCode: 'DEMO-SUPPLIER',
      objectType: 'warehouse',
      objectCode: 'DEMO-WH',
      alias: '二号仓',
    });
    assert.equal(duplicate.status, 409);
    assert.equal(duplicate.body.code, 'PRINT_ALIAS_DUPLICATE');
    const updated = await c.send(
      c.admin,
      '/print/aliases',
      {
        ownerCode: 'DEMO-SUPPLIER',
        objectType: 'warehouse',
        objectCode: 'DEMO-WH',
        alias: '一号仓（更新）',
        enabled: true,
      },
      'put',
    );
    assert.equal(updated.status, 200);
    const list = await c.admin.get('/api/v1/print/aliases').query({ ownerCode: 'DEMO-SUPPLIER', objectType: 'warehouse' }).expect(200);
    assert.equal(list.body.data.items.length, 1);

    // 预览不写生效别名；问题行给中文原因；无效整版不可提交。
    const aliasesBefore = await c.db.all('SELECT * FROM print_aliases ORDER BY object_code');
    const invalidPreview = await c.send(c.admin, '/print/aliases/import/preview', {
      ownerCode: 'DEMO-SUPPLIER',
      objectType: 'warehouse',
      rows: [
        { objectCode: 'DEMO-WH', alias: '预览不写仓' },
        { objectCode: 'NOT-EXIST', alias: '不存在对象' },
      ],
    });
    assert.equal(invalidPreview.status, 200, JSON.stringify(invalidPreview.body));
    assert.equal(invalidPreview.body.data.valid, false);
    assert.equal(invalidPreview.body.data.rows[1].issues.length, 1);
    assert.deepEqual(await c.db.all('SELECT * FROM print_aliases ORDER BY object_code'), aliasesBefore);
    const invalidCommit = await c.send(c.admin, '/print/aliases/import/commit', {
      previewToken: invalidPreview.body.data.previewToken,
      fingerprint: invalidPreview.body.data.fingerprint,
    });
    assert.equal(invalidCommit.status, 422);
    assert.equal(invalidCommit.body.code, 'PRINT_ALIAS_IMPORT_INVALID');
    assert.deepEqual(await c.db.all('SELECT * FROM print_aliases ORDER BY object_code'), aliasesBefore);

    // 重复键整版不生效。
    const dupPreview = await c.send(c.admin, '/print/aliases/import/preview', {
      ownerCode: 'DEMO-SUPPLIER',
      objectType: 'customer',
      rows: [
        { objectCode: 'DEMO-CUST-1', alias: '客户甲' },
        { objectCode: 'DEMO-CUST-1', alias: '客户乙' },
      ],
    });
    assert.equal(dupPreview.body.data.valid, false);
    assert.ok(dupPreview.body.data.rows[0].issues.some((issue: string) => issue.includes('重复')));

    // 有效预览 -> 指纹一次性提交 -> 整批原子写入 + 审计；二次提交拒绝。
    const explicit = await c.send(c.admin, '/print/aliases/import/preview', {
      ownerCode: 'DEMO-SUPPLIER',
      objectType: 'warehouse',
      rows: [{ objectCode: 'DEMO-WH', alias: '导入仓库叫法' }],
    });
    assert.equal(explicit.body.data.valid, true, JSON.stringify(explicit.body));
    const fingerprint = explicit.body.data.fingerprint as string;
    assert.deepEqual(await c.db.all('SELECT * FROM print_aliases ORDER BY object_code'), aliasesBefore);
    // V-05：预览指纹必填并始终比对；缺省给中文 422，不写入。
    const missingFingerprint = await c.send(c.admin, '/print/aliases/import/commit', {
      previewToken: explicit.body.data.previewToken,
    });
    assert.equal(missingFingerprint.status, 422, JSON.stringify(missingFingerprint.body));
    assert.equal(missingFingerprint.body.code, 'PRINT_ALIAS_FINGERPRINT_REQUIRED');
    assert.ok(missingFingerprint.body.message.includes('预览确认信息'));
    assert.deepEqual(await c.db.all('SELECT * FROM print_aliases ORDER BY object_code'), aliasesBefore);
    const wrongFingerprint = await c.send(c.admin, '/print/aliases/import/commit', {
      previewToken: explicit.body.data.previewToken,
      fingerprint: '0'.repeat(64),
    });
    assert.equal(wrongFingerprint.status, 409);
    const commit = await c.send(c.admin, '/print/aliases/import/commit', {
      previewToken: explicit.body.data.previewToken,
      fingerprint,
    });
    assert.equal(commit.status, 200, JSON.stringify(commit.body));
    assert.equal(commit.body.data.applied, 1);
    assert.equal(commit.body.data.updated, 1);
    const afterAlias = await c.db.get(
      "SELECT alias FROM print_aliases WHERE owner_code='DEMO-SUPPLIER' AND object_type='warehouse' AND object_code='DEMO-WH'",
    );
    assert.equal(afterAlias?.alias, '导入仓库叫法');
    const repeat = await c.send(c.admin, '/print/aliases/import/commit', {
      previewToken: explicit.body.data.previewToken,
      fingerprint,
    });
    assert.equal(repeat.status, 409);
    assert.equal(repeat.body.code, 'PRINT_ALIAS_PREVIEW_EXPIRED');
    assert.equal(
      Boolean(await c.db.get("SELECT id FROM operation_log WHERE action='print.alias.import' ORDER BY id DESC LIMIT 1")),
      true,
    );

    // 新建别名后打印：快照使用别名，并且 display_snapshot 冻结当时别名。
    const jobRes = await c.admin
      .post('/api/v1/print/jobs')
      .set('Origin', origin)
      .set('Idempotency-Key', randomUUID())
      .send({
        jobType: 'document_print',
        buttonKey: 'inbound.detail.print',
        templateId: template.id,
        documentIds: [inbound],
        format: 'pdf',
      });
    assert.equal(jobRes.status, 200, JSON.stringify(jobRes.body));
    const jobId = String(jobRes.headers['x-print-job-id']);
    const snapshot = await snapshotOf(c, jobId);
    assert.equal(snapshot.data.WMS_PRINT_INBOUND_HEADER![0]!['仓库显示名称'], '导入仓库叫法');
    const displayRow = await c.db.get('SELECT display_snapshot FROM print_jobs WHERE id=?', [jobId]);
    const displayValue = displayRow?.display_snapshot;
    const display = (typeof displayValue === 'string' ? JSON.parse(displayValue) : displayValue) as {
      byOwner: Record<string, { warehouse: Record<string, string> }>;
    };
    assert.equal(display.byOwner['DEMO-SUPPLIER']!.warehouse['DEMO-WH'], '导入仓库叫法');

    // 别名导入模板 XLSX 下载。
    const tpl = await c.admin
      .get('/api/v1/print/aliases/template')
      .buffer(true)
      .parse(binaryParser as never)
      .expect(200);
    const tplBytes = tpl.body as Buffer;
    assert.equal(tplBytes.subarray(0, 2).toString('latin1'), 'PK');
    assert.match(tpl.headers['content-disposition'] ?? '', /filename\*=UTF-8''/);

    // 操作员不可写别名。
    const operator = await createOperator(c);
    const opAlias = await c.send(operator, '/print/aliases', {
      ownerCode: 'DEMO-SUPPLIER',
      objectType: 'warehouse',
      objectCode: 'DEMO-WH',
      alias: '无权写入',
    });
    assert.equal(opAlias.status, 403);
    console.log('PRINT_B9 alias_unique=ok preview_no_write=ok commit_atomic=ok snapshot_alias=ok');
  } finally {
    await c.dispose();
  }
});

test('B9 异步取消/部分成功/文件过期/快照越权过期/错误分类与操作员可见性', async () => {
  const c = await setup();
  try {
    const docs = [await createInbound(c), await createInbound(c), await createInbound(c)];
    const template = await publishTemplate(c, {
      name: '入库列表通用',
      buttonKey: 'inbound.list.print',
      ownerCode: null,
      reportId: 1601,
      outputFormat: 'pdf',
      paper: 'A4',
    });
    // ≥3 张异步 202；取消在当前积木请求完成后停止，已生成项保留。
    let release!: () => void;
    let started!: () => void;
    const startedPromise = new Promise<void>((resolve) => {
      started = resolve;
    });
    c.jimu.exportGate = new Promise<void>((resolve) => {
      release = resolve;
    });
    c.jimu.gateStarted = () => started();
    const created = await c.admin
      .post('/api/v1/print/jobs')
      .set('Origin', origin)
      .set('Idempotency-Key', randomUUID())
      .send({
        jobType: 'document_print',
        buttonKey: 'inbound.list.print',
        templateId: template.id,
        documentIds: docs,
        format: 'pdf',
      });
    assert.equal(created.status, 202, JSON.stringify(created.body));
    const jobId = created.body.data.jobId as string;
    await startedPromise;
    const cancel = await c.send(c.admin, `/print/jobs/${jobId}/cancel`, {});
    assert.equal(cancel.status, 200, JSON.stringify(cancel.body));
    assert.ok(['cancel_requested', 'cancelled'].includes(cancel.body.data.status));
    release();
    c.jimu.exportGate = null;
    c.jimu.gateStarted = null;
    const cancelled = await waitJob(c.admin, jobId);
    assert.equal(cancelled.status, 'cancelled');
    assert.equal(cancelled.succeededItems, 1);
    assert.equal(cancelled.cancelledItems, 2);
    assert.equal(cancelled.file.state, 'ready');
    const partialFile = await c.admin.get(`/api/v1/print/jobs/${jobId}/file`).expect(200);
    assert.equal(Buffer.from(partialFile.body).subarray(0, 5).toString('latin1'), '%PDF-');

    // 文件过期：下载返回中文「文件已过期」，任务记录保留；文件状态显示已过期。
    await c.db.run('UPDATE print_jobs SET file_expires_at=? WHERE id=?', ['2020-01-01 00:00:00.000', jobId]);
    await c.db.run('UPDATE print_job_items SET file_expires_at=? WHERE job_id=?', ['2020-01-01 00:00:00.000', jobId]);
    const expired = await c.admin.get(`/api/v1/print/jobs/${jobId}/file`);
    assert.equal(expired.status, 410, JSON.stringify(expired.body));
    assert.equal(expired.body.code, 'PRINT_FILE_EXPIRED');
    assert.ok(String(expired.body.message).includes('文件已过期'));
    const expiredJob = await c.admin.get(`/api/v1/print/jobs/${jobId}`).expect(200);
    assert.equal(expiredJob.body.data.file.state, 'expired');
    assert.equal(expiredJob.body.data.status, 'cancelled');
    assert.ok(await c.db.get('SELECT id FROM print_jobs WHERE id=?', [jobId]));

    // 快照越权/无效/过期：跨任务 403、无效 404、过期 404、清理后删除；不以当前快照替代。
    const itemRow = await c.db.get('SELECT id,snapshot_key FROM print_job_items WHERE job_id=? ORDER BY item_no LIMIT 1', [jobId]);
    const snapshotKey = String(itemRow!.snapshot_key);
    const snapshotItemId = String(itemRow!.id);
    await assert.rejects(
      () => readSnapshot(c.db, snapshotKey, { jobId: '00000000-0000-4000-8000-000000000000', itemId: snapshotItemId }),
      (error: { code?: string; status?: number }) => error.code === 'PRINT_SNAPSHOT_FORBIDDEN' && error.status === 403,
    );
    await assert.rejects(
      () => readSnapshot(c.db, snapshotKey, { jobId, itemId: snapshotItemId, allowedDatasets: ['WMS_PRINT_OTHER'] }),
      (error: { code?: string; status?: number }) => error.code === 'PRINT_SNAPSHOT_FORBIDDEN' && error.status === 403,
    );
    await assert.rejects(
      () => readSnapshot(c.db, 'f'.repeat(32)),
      (error: { code?: string; status?: number }) => error.code === 'PRINT_SNAPSHOT_INVALID' && error.status === 404,
    );
    // B9-0 F-03：只接受 32 位小写十六进制；64 位/大写/非十六进制一律拒绝（调用 Jimu 前白名单失败）。
    for (const badKey of ['f'.repeat(64), 'A'.repeat(32), 'z'.repeat(32), '0'.repeat(31)]) {
      await assert.rejects(
        () => readSnapshot(c.db, badKey),
        (error: { code?: string; status?: number }) => error.code === 'PRINT_SNAPSHOT_INVALID' && error.status === 404,
      );
    }
    // 所属货主校验：快照只对绑定货主可见。
    const scoped = await readSnapshot(c.db, snapshotKey, { jobId, itemId: snapshotItemId, ownerCode: 'DEMO-SUPPLIER' });
    assert.ok(scoped.WMS_PRINT_INBOUND_HEADER);
    await assert.rejects(
      () => readSnapshot(c.db, snapshotKey, { jobId, itemId: snapshotItemId, ownerCode: 'OTHER-OWNER' }),
      (error: { code?: string; status?: number }) => error.code === 'PRINT_SNAPSHOT_FORBIDDEN' && error.status === 403,
    );
    await c.db.run(
      'UPDATE print_job_snapshots SET created_at=?,expires_at=? WHERE snapshot_key=?',
      ['2020-01-01 00:00:00.000', '2020-01-02 00:00:00.000', snapshotKey],
    );
    await assert.rejects(
      () => readSnapshot(c.db, snapshotKey, { jobId, itemId: snapshotItemId }),
      (error: { code?: string; status?: number }) => error.code === 'PRINT_SNAPSHOT_INVALID' && error.status === 404,
    );
    const removed = await cleanupExpiredSnapshots(c.db);
    assert.ok(removed >= 1);
    assert.equal(await c.db.get('SELECT id FROM print_job_snapshots WHERE snapshot_key=? LIMIT 1', [snapshotKey]), undefined);

    // 错误分类：认证失败=security、超时=environment、HTML 错误页/非 PDF=product；响应/错误不含 Token/URL/SQL。
    const singleDoc = docs[0]!;
    const syncPayload = {
      jobType: 'document_print',
      buttonKey: 'inbound.list.print',
      templateId: template.id,
      documentIds: [singleDoc],
      format: 'pdf',
    };
    c.jimu.exportError = new PrintJimuError('JIMU_AUTH_FAILED', PRINT_TEXT.jimuAuthFailed, 'security', 401);
    const authFailed = await c.send(c.admin, '/print/jobs', syncPayload);
    assert.equal(authFailed.status, 502, JSON.stringify(authFailed.body));
    assert.equal(authFailed.body.message, PRINT_TEXT.jimuAuthFailed);
    assert.ok(!/http|token|sql/i.test(authFailed.body.message));
    const authJobId = String(authFailed.body.data.jobId);
    const authAttempt = await c.db.get(
      'SELECT outcome,error_code,error_category FROM print_job_attempts WHERE job_id=? ORDER BY id DESC LIMIT 1',
      [authJobId],
    );
    assert.equal(authAttempt?.error_category, 'security');
    assert.equal(authAttempt?.outcome, 'failed');

    c.jimu.exportError = null;
    c.jimu.exportFailuresRemaining = 1;
    const timeoutFailed = await c.send(c.admin, '/print/jobs', syncPayload);
    assert.equal(timeoutFailed.status, 502, JSON.stringify(timeoutFailed.body));
    assert.equal(timeoutFailed.body.message, PRINT_TEXT.jimuTimeout);
    const timeoutAttempt = await c.db.get(
      'SELECT error_category FROM print_job_attempts WHERE job_id=? ORDER BY id DESC LIMIT 1',
      [String(timeoutFailed.body.data.jobId)],
    );
    assert.equal(timeoutAttempt?.error_category, 'environment');

    // HTML 错误页不得当成功文件。
    c.jimu.exportError = null;
    c.jimu.reports.set('1602', {
      reportId: '1602',
      fields: [...catalogRequiredFields('inbound.list.print')],
      paper: 'A4',
      imageDependencyHash: null,
    });
    const originalExport = c.jimu.exportReport.bind(c.jimu);
    c.jimu.exportReport = async (request) => {
      if (request.reportId === '1602')
        return { bytes: Buffer.from('<html><body>error page from jimu</body></html>'), contentType: 'application/pdf' };
      return originalExport(request);
    };
    const htmlTemplate = await publishTemplate(c, {
      name: '入库列表-HTML错误',
      buttonKey: 'inbound.list.print',
      ownerCode: null,
      reportId: 1602,
      outputFormat: 'pdf',
      paper: 'A4',
    });
    const htmlFailed = await c.send(c.admin, '/print/jobs', { ...syncPayload, templateId: htmlTemplate.id });
    assert.equal(htmlFailed.status, 502, JSON.stringify(htmlFailed.body));
    assert.equal(htmlFailed.body.message, PRINT_TEXT.jimuResponseInvalid);
    const htmlAttempt = await c.db.get(
      'SELECT error_code,error_category FROM print_job_attempts WHERE job_id=? ORDER BY id DESC LIMIT 1',
      [String(htmlFailed.body.data.jobId)],
    );
    assert.equal(htmlAttempt?.error_code, 'PRINT_FILE_SIGNATURE_INVALID');
    assert.equal(htmlAttempt?.error_category, 'product');
    c.jimu.exportReport = originalExport;

    // 操作员可见性：只能看/下载自己任务；admin 可看全部；operator 创建任务可用已启用模板。
    const operator = await createOperator(c);
    c.jimu.exportFailuresRemaining = 0;
    c.jimu.exportError = null;
    const opCreateOk = await c.admin
      .post('/api/v1/print/jobs')
      .set('Origin', origin)
      .set('Idempotency-Key', randomUUID())
      .send(syncPayload);
    assert.equal(opCreateOk.status, 200, JSON.stringify(opCreateOk.body));
    const adminJobId = String(opCreateOk.headers['x-print-job-id']);
    const forbidden = await operator.get(`/api/v1/print/jobs/${adminJobId}`);
    assert.equal(forbidden.status, 403);
    const opJob = await operator
      .post('/api/v1/print/jobs')
      .set('Origin', origin)
      .set('Idempotency-Key', randomUUID())
      .send(syncPayload);
    assert.equal(opJob.status, 200, JSON.stringify(opJob.body));
    const opJobId = String(opJob.headers['x-print-job-id']);
    const opView = await operator.get(`/api/v1/print/jobs/${opJobId}`).expect(200);
    assert.equal(opView.body.data.operator, 'print-op');
    const adminView = await c.admin.get(`/api/v1/print/jobs/${opJobId}`).expect(200);
    assert.equal(adminView.body.data.operator, 'print-op');
    // 列表按角色过滤：operator 只看本人；admin 看全部；按单据聚合视图可用。
    const opList = await operator.get('/api/v1/print/jobs').expect(200);
    assert.ok(opList.body.data.items.every((item: { operator: string }) => item.operator === 'print-op'));
    assert.ok(opList.body.data.total >= 1);
    const adminList = await c.admin.get('/api/v1/print/jobs').expect(200);
    assert.ok(adminList.body.data.total > opList.body.data.total);
    const docView = await c.admin.get('/api/v1/print/jobs').query({ view: 'documents' }).expect(200);
    assert.equal(docView.body.data.view, 'documents');
    assert.ok(docView.body.data.documentItems.length >= 1);
    assert.ok(docView.body.data.documentItems.every((item: { latestJobId: string }) => typeof item.latestJobId === 'string'));
    console.log('PRINT_B9 async_cancel=ok file_expired=ok snapshot_guard=ok error_class=ok operator_visibility=ok');
  } finally {
    await c.dispose();
  }
});

test('B9 Jimu 客户端契约：F-12 exportParams 单层编码、F-04 MIME+签名校验、F-03 snapshot_key 白名单', async () => {
  const snapshotKey = 'a'.repeat(32);
  const query = buildJimuExportQuery('1797661950521691929', snapshotKey, 'pdf');
  assert.ok(!query.includes('%2522'), 'exportParams 只能 URL 编码一次，禁止双重编码');
  const parsedQuery = new URLSearchParams(query);
  assert.equal([...parsedQuery.keys()].join(','), 'exportParams');
  const exportParams = JSON.parse(parsedQuery.get('exportParams')!);
  assert.deepEqual(exportParams, [
    {
      reportId: '1797661950521691929',
      exportType: 'pdf',
      fileName: 'wms-print-1797661950521691929',
      sheetId: '',
      queryParam: { snapshot_key: snapshotKey },
    },
  ]);
  const xlsxParams = JSON.parse(
    new URLSearchParams(buildJimuExportQuery('101', snapshotKey, 'xlsx')).get('exportParams')!,
  );
  assert.equal(xlsxParams[0].exportType, 'excel');
  assert.throws(
    () => buildJimuExportQuery('101', 'f'.repeat(64), 'pdf'),
    (error: { code?: string }) => error.code === 'PRINT_SNAPSHOT_INVALID',
  );
  assert.throws(
    () => buildJimuExportQuery('REPORT-CODE', snapshotKey, 'pdf'),
    (error: { code?: string }) => error.code === 'JIMU_REPORT_INVALID',
  );

  const pdf = fakePdf('MIME');
  // B9-0 E6：真实 PDF MIME 为 application/vnd.ms-pdf；WMS 校验通过后统一输出 application/pdf。
  assert.deepEqual(validateJimuResponse('pdf', pdf, 'application/vnd.ms-pdf'), {
    ok: true,
    mediaType: 'application/pdf',
    code: 'OK',
    message: '',
  });
  assert.equal(validateJimuResponse('pdf', pdf, 'application/pdf;charset=utf-8').ok, true);
  // V-07：真实 Jimu 已返回明确 MIME；空/缺失/纯空白 Content-Type 不再降级通过，按 MIME 校验失败。
  for (const missing of [null, '', '   ']) {
    const noMime = validateJimuResponse('pdf', pdf, missing);
    assert.equal(noMime.ok, false);
    assert.equal(noMime.code, 'PRINT_FILE_MIME_INVALID');
  }
  assert.equal(validateJimuResponse('xlsx', await fakeXlsx(), null).code, 'PRINT_FILE_MIME_INVALID');
  const htmlMime = validateJimuResponse('pdf', pdf, 'text/html');
  assert.equal(htmlMime.ok, false);
  assert.equal(htmlMime.code, 'PRINT_FILE_MIME_INVALID');
  const htmlBytes = Buffer.from('<html><body>请登录积木报表</body></html>');
  const htmlSignature = validateJimuResponse('pdf', htmlBytes, 'application/pdf');
  assert.equal(htmlSignature.ok, false);
  assert.equal(htmlSignature.code, 'PRINT_FILE_SIGNATURE_INVALID');
  const empty = validateJimuResponse('pdf', Buffer.alloc(0), 'application/pdf');
  assert.equal(empty.ok, false);
  const jsonBody = validateJimuResponse('xlsx', Buffer.from('{"success":false,"message":"SQL语法错误"}'), 'application/json');
  assert.equal(jsonBody.ok, false);
  const xlsx = await fakeXlsx();
  assert.equal(validateJimuResponse('xlsx', xlsx, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet;charset=utf-8').ok, true);
  assert.equal(validateJimuResponse('xlsx', xlsx, 'application/pdf').ok, false);
  console.log('PRINT_B9 jimu_export_params=single_encode ok mime_signature=ok snapshot_key=32hex');
});

test('B9 repair V-01/V-02/V-03：UTC TTL 边界、持久业务快照、超 24h 补打、周期清理', async () => {
  const c = await setup();
  try {
    const inbound = await createInbound(c);
    const template = await publishTemplate(c, {
      name: '入库单修复验证',
      buttonKey: 'inbound.detail.print',
      ownerCode: null,
      reportId: 2101,
      outputFormat: 'pdf',
      paper: 'A4',
    });
    const jobRes = await c.admin
      .post('/api/v1/print/jobs')
      .set('Origin', origin)
      .set('Idempotency-Key', randomUUID())
      .send({
        jobType: 'document_print',
        buttonKey: 'inbound.detail.print',
        templateId: template.id,
        documentIds: [inbound],
        format: 'pdf',
      });
    assert.equal(jobRes.status, 200, JSON.stringify(jobRes.body));
    const jobId = String(jobRes.headers['x-print-job-id']);
    const job = await waitJob(c.admin, jobId);
    assert.equal(job.status, 'succeeded');
    const item = await c.db.get('SELECT id,snapshot_key,target_ref_json FROM print_job_items WHERE job_id=?', [jobId]);
    const targetRef = (
      typeof item!.target_ref_json === 'string' ? JSON.parse(item!.target_ref_json) : item!.target_ref_json
    ) as { durableSnapshotKey?: string };
    const tempKey = String(item!.snapshot_key);
    const durableKey = String(targetRef.durableSnapshotKey ?? '');
    assert.match(tempKey, /^[a-f0-9]{32}$/);
    assert.match(durableKey, /^[a-f0-9]{32}$/);
    assert.notEqual(durableKey, tempKey);
    const tempRow = await c.db.get(
      'SELECT created_at,expires_at FROM print_job_snapshots WHERE snapshot_key=? ORDER BY dataset,row_no LIMIT 1',
      [tempKey],
    );
    const durableRow = await c.db.get(
      'SELECT expires_at FROM print_job_snapshots WHERE snapshot_key=? ORDER BY dataset,row_no LIMIT 1',
      [durableKey],
    );
    assert.equal(String(durableRow?.expires_at), '9999-12-31 23:59:59.000');
    const createdMs = utcMillis(tempRow?.created_at);
    const expiresMs = utcMillis(tempRow?.expires_at);
    assert.equal(expiresMs - createdMs, 24 * 3600_000);

    // V-01：在非 UTC（Asia/Shanghai）进程时区下，UTC 墙钟按 UTC 解析；+23:59 通过、+24:00 过期。
    const previousTz = process.env.TZ;
    process.env.TZ = 'Asia/Shanghai';
    try {
      assert.notEqual(Date.parse(String(tempRow?.expires_at)), expiresMs, '本地时区解析应与 UTC 不同，测试才有效');
      const at2359 = await readSnapshot(c.db, tempKey, { jobId, itemId: String(item!.id), now: expiresMs - 60_000 });
      assert.ok(at2359.WMS_PRINT_INBOUND_HEADER);
      await assert.rejects(
        () => readSnapshot(c.db, tempKey, { jobId, itemId: String(item!.id), now: expiresMs }),
        (error: { code?: string; status?: number }) => error.code === 'PRINT_SNAPSHOT_INVALID' && error.status === 404,
      );
      await assert.rejects(
        () => readSnapshot(c.db, tempKey, { jobId, itemId: String(item!.id), now: expiresMs + 60_000 }),
        (error: { code?: string; status?: number }) => error.code === 'PRINT_SNAPSHOT_INVALID' && error.status === 404,
      );
    } finally {
      if (previousTz === undefined) delete process.env.TZ;
      else process.env.TZ = previousTz;
    }

    // 模拟超过 24h：临时快照与文件均过期；统一维护任务清理临时 key/文件但保留持久业务副本。
    await c.db.run('UPDATE print_job_snapshots SET created_at=?,expires_at=? WHERE snapshot_key=?', [
      '2020-01-01 00:00:00.000',
      '2020-01-02 00:00:00.000',
      tempKey,
    ]);
    await c.db.run('UPDATE print_jobs SET file_expires_at=? WHERE id=?', ['2020-01-01 00:00:00.000', jobId]);
    await c.db.run('UPDATE print_job_items SET file_expires_at=? WHERE id=?', [
      '2020-01-01 00:00:00.000',
      String(item!.id),
    ]);
    const ctx = await createPrintContext(c.db, { jimu: c.jimu, filesRoot: c.filesRoot });
    const maintenance = await runPrintMaintenance(ctx, Date.now() + 25 * 3600_000);
    assert.ok(maintenance.snapshotsDeleted >= 1);
    assert.ok(maintenance.jobsExpired >= 1);
    assert.ok(maintenance.itemsExpired >= 1);
    assert.equal(
      await c.db.get('SELECT id FROM print_job_snapshots WHERE snapshot_key=? LIMIT 1', [tempKey]),
      undefined,
    );
    assert.ok(await c.db.get('SELECT id FROM print_job_snapshots WHERE snapshot_key=? LIMIT 1', [durableKey]));
    const expiredJob = await c.admin.get(`/api/v1/print/jobs/${jobId}`).expect(200);
    assert.equal(expiredJob.body.data.file.state, 'expired');
    assert.equal(existsSync(path.join(c.filesRoot, `${jobId}.pdf`)), false);

    // V-03：临时 key 清理/过期后，补打仍从持久业务快照复制，复用原模板发布版本。
    const reprintRes = await c.admin
      .post(`/api/v1/print/jobs/${jobId}/reprints`)
      .set('Origin', origin)
      .set('Idempotency-Key', randomUUID())
      .send({ reason: 'lost' });
    assert.equal(reprintRes.status, 200, JSON.stringify(reprintRes.body));
    const reprintId = String(reprintRes.headers['x-print-job-id']);
    const reprintJob = await waitJob(c.admin, reprintId);
    assert.equal(reprintJob.status, 'succeeded');
    assert.equal(reprintJob.parentJobId, jobId);
    assert.equal(reprintJob.reprintNo, 1);
    assert.match(String(reprintRes.headers['content-type']), /application\/pdf/);
    const reprintSnapshot = await snapshotOf(c, reprintId);
    assert.equal(reprintSnapshot.data.WMS_PRINT_PUBLIC![0]!['补打次数'], 1);
    assert.equal(
      reprintSnapshot.data.WMS_PRINT_INBOUND_HEADER![0]!['入库单号'],
      (await c.db.get('SELECT receipt_no FROM inbound_receipts WHERE id=?', [inbound]))?.receipt_no,
    );
    const reprintItem = await c.db.get('SELECT id,target_ref_json FROM print_job_items WHERE job_id=?', [reprintId]);
    const reprintRef = (
      typeof reprintItem!.target_ref_json === 'string'
        ? JSON.parse(reprintItem!.target_ref_json)
        : reprintItem!.target_ref_json
    ) as { durableSnapshotKey?: string };
    assert.match(String(reprintRef.durableSnapshotKey ?? ''), /^[a-f0-9]{32}$/);
    assert.notEqual(reprintRef.durableSnapshotKey, durableKey);

    // V-02：周期维护任务在无任何打印 API 访问时清理临时快照与文件并置 expired。
    const inbound2 = await createInbound(c);
    const job2Res = await c.admin
      .post('/api/v1/print/jobs')
      .set('Origin', origin)
      .set('Idempotency-Key', randomUUID())
      .send({
        jobType: 'document_print',
        buttonKey: 'inbound.detail.print',
        templateId: template.id,
        documentIds: [inbound2],
        format: 'pdf',
      });
    assert.equal(job2Res.status, 200, JSON.stringify(job2Res.body));
    const job2Id = String(job2Res.headers['x-print-job-id']);
    await waitJob(c.admin, job2Id);
    const item2 = await c.db.get('SELECT id,snapshot_key FROM print_job_items WHERE job_id=?', [job2Id]);
    const tempKey2 = String(item2!.snapshot_key);
    await c.db.run('UPDATE print_job_snapshots SET created_at=?,expires_at=? WHERE snapshot_key=?', [
      '2020-01-01 00:00:00.000',
      '2020-01-02 00:00:00.000',
      tempKey2,
    ]);
    await c.db.run('UPDATE print_jobs SET file_expires_at=? WHERE id=?', ['2020-01-01 00:00:00.000', job2Id]);
    await c.db.run('UPDATE print_job_items SET file_expires_at=? WHERE id=?', [
      '2020-01-01 00:00:00.000',
      String(item2!.id),
    ]);
    const stop = startPrintMaintenance(ctx, 40);
    const deadline = Date.now() + 3000;
    let cleaned = false;
    while (Date.now() < deadline) {
      const remaining = await c.db.get('SELECT id FROM print_job_snapshots WHERE snapshot_key=? LIMIT 1', [tempKey2]);
      const state = await c.db.get('SELECT file_state FROM print_jobs WHERE id=?', [job2Id]);
      if (!remaining && state?.file_state === 'expired') {
        cleaned = true;
        break;
      }
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
    stop();
    assert.equal(cleaned, true, '周期维护应在无访问时清理过期临时快照并置文件 expired');
    assert.equal(existsSync(path.join(c.filesRoot, `${job2Id}.pdf`)), false);

    // V-03 补充：失败任务超过 24h 后重试也从持久业务副本刷新临时 key，不因临时快照过期而 404。
    const inbound3 = await createInbound(c);
    c.jimu.exportFailuresRemaining = 1;
    const failedRes = await c.admin
      .post('/api/v1/print/jobs')
      .set('Origin', origin)
      .set('Idempotency-Key', randomUUID())
      .send({
        jobType: 'document_print',
        buttonKey: 'inbound.detail.print',
        templateId: template.id,
        documentIds: [inbound3],
        format: 'pdf',
      });
    assert.equal(failedRes.status, 502, JSON.stringify(failedRes.body));
    const failedJobId = String(failedRes.body.data?.jobId ?? '');
    const failedJob = await waitJob(c.admin, failedJobId);
    assert.equal(failedJob.status, 'failed');
    const failedItem = await c.db.get('SELECT id,snapshot_key FROM print_job_items WHERE job_id=?', [failedJobId]);
    assert.match(String(failedItem!.snapshot_key), /^[a-f0-9]{32}$/);
    await c.db.run('UPDATE print_job_snapshots SET created_at=?,expires_at=? WHERE snapshot_key=?', [
      '2020-01-01 00:00:00.000',
      '2020-01-02 00:00:00.000',
      String(failedItem!.snapshot_key),
    ]);
    const retryRes = await c.admin
      .post(`/api/v1/print/jobs/${failedJobId}/retry`)
      .set('Origin', origin)
      .set('Idempotency-Key', randomUUID())
      .send({});
    assert.equal(retryRes.status, 202, JSON.stringify(retryRes.body));
    const retriedJob = await waitJob(c.admin, failedJobId);
    assert.equal(retriedJob.status, 'succeeded');
    const retriedItem = await c.db.get('SELECT snapshot_key FROM print_job_items WHERE job_id=?', [failedJobId]);
    assert.notEqual(String(retriedItem!.snapshot_key), String(failedItem!.snapshot_key));
    assert.match(String(retriedItem!.snapshot_key), /^[a-f0-9]{32}$/);
    console.log('PRINT_B9_REPAIR ttl=utc_2359ok_2400expired durable_snapshot=kept reprint_after_24h=ok periodic_cleanup=ok');
  } finally {
    await c.dispose();
  }
});

test('B9 repair V-04/V-06：多货主报表导出按行 owner 应用别名；模板列表未传 ownerCode 仅通用', async () => {
  const c = await setup();
  try {
    // 同 B9 报表模板导出：单据在运行时确认，报表 posted 口径按运行时上海入账日筛选，不能写死历史日期。
    const fromDay = shanghaiToday();
    await addSecondOwner(c);
    await createInbound(c);
    await createInbound(c, { ownerCode: 'OWNER-B', productCode: 'B-PROD' });
    const productA = await c.db.get("SELECT id FROM master_products WHERE code='ACR-032'");
    const productB = await c.db.get("SELECT id FROM master_products WHERE code='B-PROD'");
    for (const alias of [
      { ownerCode: 'DEMO-SUPPLIER', objectType: 'warehouse', objectCode: 'DEMO-WH', alias: '甲仓' },
      { ownerCode: 'OWNER-B', objectType: 'warehouse', objectCode: 'DEMO-WH', alias: '乙仓' },
      {
        ownerCode: 'DEMO-SUPPLIER',
        objectType: 'product',
        objectCode: String(productA!.id),
        alias: '甲商品',
      },
      { ownerCode: 'OWNER-B', objectType: 'product', objectCode: String(productB!.id), alias: '乙商品' },
    ]) {
      const saved = await c.send(c.admin, '/print/aliases', alias);
      assert.equal(saved.status, 200, JSON.stringify(saved.body));
    }
    const reportTemplate = await publishTemplate(c, {
      name: '多货主明细模板',
      buttonKey: 'reports.details.template-export',
      ownerCode: null,
      reportId: 2201,
      outputFormat: 'xlsx',
      paper: 'A4',
    });
    const query = {
      scope: 'inventory',
      fromDay,
      toDay: shanghaiToday(),
      owner: 'DEMO-SUPPLIER,OWNER-B',
    };
    const page = await c.admin.get('/api/v1/web/reports/details').query(query).expect(200);
    const data = reportDetailsSchema.parse(page.body.data);
    assert.ok(data.items.some((row) => row.ownerName === '合成货主'));
    assert.ok(data.items.some((row) => row.ownerName === '第二货主'));
    const jobRes = await c.admin
      .post('/api/v1/print/jobs')
      .set('Origin', origin)
      .set('Idempotency-Key', randomUUID())
      .send({
        jobType: 'report_template_export',
        buttonKey: 'reports.details.template-export',
        templateId: reportTemplate.id,
        format: 'xlsx',
        scope: 'all',
        query,
        viewToken: data.viewToken,
        selected: [],
      });
    assert.equal(jobRes.status, 202, JSON.stringify(jobRes.body));
    const reportJob = await waitJob(c.admin, String(jobRes.body.data.jobId));
    assert.equal(reportJob.status, 'succeeded');
    const snapshot = await snapshotOf(c, reportJob.id);
    const payload = snapshot.data.WMS_PRINT_REPORT![0] as {
      数据: Array<Record<string, unknown>>;
    };
    const rowA = payload.数据.find((row) => row['货主'] === '合成货主');
    const rowB = payload.数据.find((row) => row['货主'] === '第二货主');
    assert.ok(rowA, '报表快照应含第一货主行');
    assert.ok(rowB, '报表快照应含第二货主行');
    assert.equal(rowA!['仓库'], '甲仓');
    assert.equal(rowA!['商品名称'], '甲商品');
    assert.equal(rowB!['仓库'], '乙仓');
    assert.equal(rowB!['商品名称'], '乙商品');
    assert.ok(
      !payload.数据.some((row) => row['仓库'] === '合成仓库' || row['商品名称'] === '第二货主商品'),
      '别名应替换内部名称，跨货主按行 owner 映射',
    );

    // 报表任务临时快照过期后，补打仍使用持久业务副本。
    const rItem = await c.db.get('SELECT id,snapshot_key FROM print_job_items WHERE job_id=?', [reportJob.id]);
    await c.db.run('UPDATE print_job_snapshots SET created_at=?,expires_at=? WHERE snapshot_key=?', [
      '2020-01-01 00:00:00.000',
      '2020-01-02 00:00:00.000',
      String(rItem!.snapshot_key),
    ]);
    const rReprint = await c.admin
      .post(`/api/v1/print/jobs/${reportJob.id}/reprints`)
      .set('Origin', origin)
      .set('Idempotency-Key', randomUUID())
      .send({ reason: 'customer_request' });
    assert.equal(rReprint.status, 202, JSON.stringify(rReprint.body));
    const rJob = await waitJob(c.admin, String(rReprint.body.data.jobId));
    assert.equal(rJob.status, 'succeeded');
    assert.equal(rJob.parentJobId, reportJob.id);
    assert.equal(rJob.reprintReasonLabel, '客户要求');

    // V-06：业务视图未传 ownerCode 仅返回通用模板；传 ownerCode 返回通用+该货主专用；manage 仅 admin。
    const commonTemplate = await publishTemplate(c, {
      name: '入库单通用',
      buttonKey: 'inbound.detail.print',
      ownerCode: null,
      reportId: 2202,
      outputFormat: 'pdf',
      paper: 'A4',
    });
    const ownerBTemplate = await publishTemplate(c, {
      name: '第二货主专用',
      buttonKey: 'inbound.detail.print',
      ownerCode: 'OWNER-B',
      reportId: 2203,
      outputFormat: 'pdf',
      paper: 'A4',
    });
    const adminNoOwner = await c.admin
      .get('/api/v1/print/templates')
      .query({ buttonKey: 'inbound.detail.print' })
      .expect(200);
    assert.equal(adminNoOwner.body.data.items.length, 1);
    assert.equal(adminNoOwner.body.data.items[0].id, commonTemplate.id);
    const adminForB = await c.admin
      .get('/api/v1/print/templates')
      .query({ buttonKey: 'inbound.detail.print', ownerCode: 'OWNER-B' })
      .expect(200);
    assert.equal(adminForB.body.data.items.length, 2);
    assert.ok(adminForB.body.data.items.some((t: { id: string }) => t.id === ownerBTemplate.id));
    const manage = await c.admin.get('/api/v1/print/templates').query({ scope: 'manage' }).expect(200);
    assert.ok(manage.body.data.items.some((t: { id: string }) => t.id === ownerBTemplate.id));
    const operator = await createOperator(c);
    const opNoOwner = await operator
      .get('/api/v1/print/templates')
      .query({ buttonKey: 'inbound.detail.print' })
      .expect(200);
    assert.equal(opNoOwner.body.data.items.length, 1);
    assert.equal(opNoOwner.body.data.items[0].id, commonTemplate.id);
    const opForB = await operator
      .get('/api/v1/print/templates')
      .query({ buttonKey: 'inbound.detail.print', ownerCode: 'OWNER-B' })
      .expect(200);
    assert.equal(opForB.body.data.items.length, 2);
    const opManage = await operator.get('/api/v1/print/templates').query({ scope: 'manage' });
    assert.equal(opManage.status, 403);
    console.log('PRINT_B9_REPAIR report_alias_per_owner=ok multi_owner=ok report_reprint_after_24h=ok template_owner_scope=ok');
  } finally {
    await c.dispose();
  }
});

test('B9 repair V-08：documents 视图按聚合单据分页且 total=单据数；tasks 视图 total=任务数', async () => {
  const c = await setup();
  try {
    const docs = [await createInbound(c), await createInbound(c), await createInbound(c)];
    const template = await publishTemplate(c, {
      name: '入库列表分页模板',
      buttonKey: 'inbound.list.print',
      ownerCode: null,
      reportId: 2301,
      outputFormat: 'pdf',
      paper: 'A4',
    });
    const jobOf = async (documentIds: string[]) => {
      const response = await c.admin
        .post('/api/v1/print/jobs')
        .set('Origin', origin)
        .set('Idempotency-Key', randomUUID())
        .send({
          jobType: 'document_print',
          buttonKey: 'inbound.list.print',
          templateId: template.id,
          documentIds,
          format: 'pdf',
        });
      assert.equal(response.status, 200, JSON.stringify(response.body));
      const jobId = String(response.headers['x-print-job-id']);
      await waitJob(c.admin, jobId);
      return jobId;
    };
    const job1 = await jobOf([docs[0]!, docs[1]!]);
    const job2 = await jobOf([docs[2]!]);
    const job3 = await jobOf([docs[0]!]);
    const list = async (query: Record<string, string | number>) =>
      printJobListSchema.parse((await c.admin.get('/api/v1/print/jobs').query(query).expect(200)).body.data);
    const page1 = await list({ view: 'documents', page: 1, pageSize: 2 });
    assert.equal(page1.total, 3, 'documents total 为聚合后的单据数');
    assert.equal(page1.documentItems.length, 2);
    assert.equal(page1.items.length, 0);
    const page2 = await list({ view: 'documents', page: 2, pageSize: 2 });
    assert.equal(page2.total, 3);
    assert.equal(page2.documentItems.length, 1);
    const labels = [...page1.documentItems, ...page2.documentItems].map((item) => item.targetLabel);
    assert.equal(new Set(labels).size, 3);
    const docNo1 = String((await c.db.get('SELECT receipt_no FROM inbound_receipts WHERE id=?', [docs[0]!]))?.receipt_no);
    const doc1Aggregate = [...page1.documentItems, ...page2.documentItems].find((item) => item.targetLabel === docNo1);
    assert.equal(doc1Aggregate?.latestJobId, job3, '同一单据多条任务时取最新任务');
    assert.ok([job1, job2, job3].includes(String(doc1Aggregate?.latestJobId)));
    const tasks = await list({ view: 'tasks', page: 1, pageSize: 2 });
    assert.equal(tasks.total, 3, 'tasks total 为任务数');
    assert.equal(tasks.items.length, 2);
    assert.equal(tasks.documentItems.length, 0);
    const tasksPage2 = await list({ view: 'tasks', page: 2, pageSize: 2 });
    assert.equal(tasksPage2.total, 3);
    assert.equal(tasksPage2.items.length, 1);
    console.log('PRINT_B9_REPAIR documents_view_paginated=ok total=documents tasks_view_total=jobs');
  } finally {
    await c.dispose();
  }
});

test('B9-5 R-01：真实 Jimu 字段/图片元数据缺失时从设计引用提取指纹，发布与新任务不被阻断', async () => {
  const reportId = '1888888888888888888';
  const design = {
    printConfig: { paper: 'A4' },
    imgList: [
      {
        row: 0,
        col: 0,
        colspan: 13,
        rowspan: 45,
        width: '794px',
        height: '1123px',
        src: 'jimureport/A4_test.png',
        isBackend: true,
      },
    ],
    rows: {
      '9': {
        cells: {
          '0': { text: '#{WMS_PRINT_INBOUND_HEADER.入库单号}' },
          '1': { text: '#{WMS_PRINT_INBOUND_HEADER.货主名称}' },
          '2': { text: '=#{WMS_PRINT_INBOUND_LINES.实收包数}+#{WMS_PRINT_INBOUND_LINES.实收件数}' },
        },
      },
    },
  };
  const info = parseJimuReportMetadata(
    { success: true, result: { id: reportId, jsonStr: JSON.stringify(design) } },
    reportId,
  );
  assert.ok(info);
  assert.deepEqual([...info.fields!].sort(), ['入库单号', '实收包数', '实收件数', '货主名称'].sort());
  assert.equal(info.fieldSource, 'designRefs');
  assert.equal(info.paper, 'A4');
  assert.match(String(info.imageDependencyHash), /^[a-f0-9]{64}$/);
  // 元数据字段仍优先兼容；与设计引用合并去重。
  const metadata = parseJimuReportMetadata(
    { success: true, result: { id: reportId, fields: ['货主名称', '字段甲'], jsonStr: JSON.stringify(design) } },
    reportId,
  );
  assert.ok(metadata?.fields?.includes('字段甲'));
  assert.ok(metadata?.fields?.includes('实收包数'));
  assert.equal(metadata?.fieldSource, 'metadata');
  // 设计无图片依赖 -> 图片指纹 null；无字段元数据/引用 -> fields null，不阻断发布。
  const empty = parseJimuReportMetadata(
    { success: true, result: { id: reportId, jsonStr: JSON.stringify({ rows: {} }) } },
    reportId,
  );
  assert.equal(empty?.fields, null);
  assert.equal(empty?.imageDependencyHash, null);

  const c = await setup();
  try {
    c.jimu.register('inbound.detail.print', 2199, 'A4');
    c.jimu.reports.set('2199', {
      reportId: '2199',
      fields: null,
      paper: 'A4',
      imageDependencyHash: null,
    });
    const validation = await c.send(c.admin, '/print/templates/validate', {
      buttonKey: 'inbound.detail.print',
      ownerCode: null,
      reportId: 2199,
      outputFormat: 'pdf',
      paper: 'A4',
    });
    assert.equal(validation.status, 200, JSON.stringify(validation.body));
    assert.equal(validation.body.data.passed, true, JSON.stringify(validation.body.data));
    const fieldsCheck = validation.body.data.checks.find((check: { key: string }) => check.key === 'fields');
    assert.equal(fieldsCheck.passed, true);
    assert.ok(String(fieldsCheck.message).includes('数据格式版本') && String(fieldsCheck.message).includes('真实导出'));
    const created = await c.send(c.admin, '/print/templates', {
      name: '无字段元数据模板',
      buttonKey: 'inbound.detail.print',
      ownerCode: null,
      reportId: 2199,
      outputFormat: 'pdf',
      paper: 'A4',
    });
    assert.equal(created.status, 200, JSON.stringify(created.body));
    const published = await c.send(c.admin, `/print/templates/${created.body.data.id}/publish`, {});
    assert.equal(published.status, 200, JSON.stringify(published.body));
    const inbound = await createInbound(c);
    const jobRes = await c.admin
      .post('/api/v1/print/jobs')
      .set('Origin', origin)
      .set('Idempotency-Key', randomUUID())
      .send({
        jobType: 'document_print',
        buttonKey: 'inbound.detail.print',
        templateId: created.body.data.id,
        documentIds: [inbound],
        format: 'pdf',
      });
    assert.equal(jobRes.status, 200, JSON.stringify(jobRes.body));
    const job = await waitJob(c.admin, String(jobRes.headers['x-print-job-id']));
    assert.equal(job.status, 'succeeded');
    console.log('PRINT_B9_5 metadata_refs=ok image_ref_hash=ok publish_without_metadata=ok job_without_metadata=ok');
  } finally {
    await c.dispose();
  }
});

test('B9-5 R-03：受限打印快照视图/中文投影与只读账号最小权限（隔离库）', async () => {
  const c = await setup();
  let readerUser = '';
  const admin = openDatabase(adminConfig());
  try {
    const inbound = await createInbound(c);
    const template = await publishTemplate(c, {
      name: '只读视图验证',
      buttonKey: 'inbound.detail.print',
      ownerCode: null,
      reportId: 2401,
      outputFormat: 'pdf',
      paper: 'A4',
    });
    const jobRes = await c.admin
      .post('/api/v1/print/jobs')
      .set('Origin', origin)
      .set('Idempotency-Key', randomUUID())
      .send({
        jobType: 'document_print',
        buttonKey: 'inbound.detail.print',
        templateId: template.id,
        documentIds: [inbound],
        format: 'pdf',
      });
    assert.equal(jobRes.status, 200, JSON.stringify(jobRes.body));
    const jobId = String(jobRes.headers['x-print-job-id']);
    await waitJob(c.admin, jobId);
    const item = await c.db.get('SELECT id,snapshot_key,target_ref_json FROM print_job_items WHERE job_id=?', [jobId]);
    const tempKey = String(item!.snapshot_key);
    const targetRef = (
      typeof item!.target_ref_json === 'string' ? JSON.parse(item!.target_ref_json) : item!.target_ref_json
    ) as { durableSnapshotKey?: string };
    const durableKey = String(targetRef.durableSnapshotKey ?? '');
    assert.match(durableKey, /^[a-f0-9]{32}$/);

    const applied = await applyReadModels(c.db);
    assert.ok(applied >= 30);
    assert.equal(READ_MODEL_VIEWS.length, 16);
    const header = await c.db.get('SELECT * FROM v_print_inbound_header WHERE snapshot_key=?', [tempKey]);
    assert.ok(header, '视图应返回入库单头');
    assert.equal(String(header!.入库单号), String((await c.db.get('SELECT receipt_no FROM inbound_receipts WHERE id=?', [inbound]))?.receipt_no));
    assert.equal(String(header!.货主名称), '合成货主');
    assert.equal(String(header!.仓库显示名称), '合成仓库');
    const lines = await c.db.all('SELECT * FROM v_print_inbound_lines WHERE snapshot_key=? ORDER BY seq', [tempKey]);
    assert.ok(lines.length >= 1);
    assert.ok('实收包数' in lines[0]! && '实收件数' in lines[0]! && '实收重量（吨）' in lines[0]!);
    assert.ok(Number(lines[0]!.实收包数) >= 0);
    const totals = await c.db.get('SELECT * FROM v_print_inbound_totals WHERE snapshot_key=?', [tempKey]);
    assert.ok(totals);
    assert.ok('实收包数合计' in totals! && '实收件数合计' in totals!);
    const publicInfo = await c.db.get('SELECT * FROM v_print_public WHERE snapshot_key=?', [tempKey]);
    assert.ok(publicInfo);
    assert.ok(String(publicInfo!.打印人显示名).length > 0);
    assert.equal(Number(publicInfo!.补打次数), 0);
    // 无效 key / 持久业务副本 key 不可通过只读视图读取；过期临时快照由视图按 UTC 到期过滤。
    assert.equal(
      await c.db.get('SELECT 1 AS n FROM v_print_inbound_header WHERE snapshot_key=?', ['0'.repeat(32)]),
      undefined,
    );
    assert.equal(
      await c.db.get('SELECT 1 AS n FROM v_print_inbound_header WHERE snapshot_key=?', [durableKey]),
      undefined,
    );

    // 只读账号：仅 15 个视图 SELECT；基础表/业务表/用户表全部拒绝。
    readerUser = `b9_ro_${randomUUID().replaceAll('-', '').slice(0, 12)}`;
    const readerPassword = randomUUID().replaceAll('-', '') + 'Aa1!';
    const provisioned = await provisionReadonly({
      database: c.dbName!,
      user: readerUser,
      password: readerPassword,
      host: '127.0.0.1',
      admin: adminConfig(),
    });
    assert.equal(provisioned.verified, true);
    assert.deepEqual(provisioned.deniedChecks.sort(), ['inbound_receipts', 'owner', 'print_job_snapshots'].sort());
    const reader = openDatabase({
      host: '127.0.0.1',
      port: 3307,
      user: readerUser,
      password: readerPassword,
      database: c.dbName!,
    });
    try {
      const allowed = await reader.all('SELECT 入库单号,货主名称 FROM v_print_inbound_header WHERE snapshot_key=?', [
        tempKey,
      ]);
      assert.equal(allowed.length, 1);
      assert.equal(String(allowed[0]!.入库单号), String(header!.入库单号));
      for (const table of ['print_job_snapshots', 'inbound_receipts', 'owner', 'operation_log']) {
        await assert.rejects(
          () => reader.all(`SELECT 1 FROM \`${table}\` LIMIT 1`),
          (error: { code?: string }) => error.code === 'ER_TABLEACCESS_DENIED_ERROR',
        );
      }
      await assert.rejects(
        () => reader.run('DELETE FROM v_print_inbound_header WHERE snapshot_key=?', [tempKey]),
      );
      const visible = await reader.all(
        "SELECT TABLE_NAME AS name FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME NOT LIKE 'v\\_print\\_%'",
      );
      assert.equal(visible.length, 0, '只读账号不应看到任何非打印视图对象');
    } finally {
      await reader.close();
    }
    // 过期后视图返回 0 行（不依赖 Jimu 校验有效期）。
    await c.db.run('UPDATE print_job_snapshots SET created_at=?,expires_at=? WHERE snapshot_key=?', [
      '2020-01-01 00:00:00.000',
      '2020-01-02 00:00:00.000',
      tempKey,
    ]);
    assert.equal(await c.db.get('SELECT 1 AS n FROM v_print_inbound_header WHERE snapshot_key=?', [tempKey]), undefined);
    console.log('PRINT_B9_5 readonly_views=16 projection=chinese least_privilege=ok expired_filter=ok durable_hidden=ok');
  } finally {
    if (readerUser) await admin.run(`DROP USER IF EXISTS '${readerUser}'@'127.0.0.1'`);
    await admin.close();
    await c.dispose();
  }
});
