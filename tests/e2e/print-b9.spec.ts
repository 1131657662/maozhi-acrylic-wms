import { mkdir } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { expect, type Page, type Route } from '@playwright/test';
import ExcelJS from 'exceljs';
import { test } from './list-test';
import { e2eDatabase } from './inventory-helpers';
import { confirmedDocument } from './lifecycle-helpers';
import { seedChartEvidence } from './report-chart-helpers';

const OWNER = 'DEMO-SUPPLIER';
const OWNER_NAME = '合成货主';
const TEMPLATE_ID = '11111111-1111-4111-8111-111111111111';
const REPORT_TEMPLATE_ID = '22222222-2222-4222-8222-222222222222';
const STATEMENT_TEMPLATE_ID = '33333333-3333-4333-8333-333333333333';
const NOW = '2026-12-19T08:00:00.000Z';

interface MockState {
  history: boolean;
  jobs: Record<string, Record<string, unknown>>;
  bodies: { path: string; body: Record<string, unknown>; headers: Record<string, string> }[];
  documentSync: boolean;
}

const buttons = [
  ['inbound.list.print', '入库记录', '打印', 'inbound', 'inbound.print', 50, false],
  ['inbound.detail.print', '入库详情', '打印', 'inbound', 'inbound.print', 1, false],
  ['outbound.list.print', '出库列表', '打印', 'outbound', 'outbound.print', 50, false],
  ['outbound.detail.print', '出库详情', '打印', 'outbound', 'outbound.print', 1, false],
  ['outbound.trip.delivery-note.print', '本次送货单', '打印', 'outbound_trip', 'outbound.trip.print', 1, false],
  ['outbound.task.print', '拣货任务', '打印', 'outbound_task', 'outbound.task.print', 50, false],
  ['reports.details.template-export', '出入库明细', '导出模板', 'report', 'reports.details.template-export', 1, true],
  ['reports.stock-summary.template-export', '收发存汇总', '导出模板', 'report', 'reports.stock-summary.template-export', 1, true],
  ['reports.stock-ledger.template-export', '库存流水', '导出模板', 'report', 'reports.stock-ledger.template-export', 1, true],
  ['reports.aging.template-export', '库存库龄', '导出模板', 'report', 'reports.aging.template-export', 1, true],
  ['reports.turnover.template-export', '周转率', '导出模板', 'report', 'reports.turnover.template-export', 1, true],
  ['reports.count-variance.template-export', '盘点差异', '导出模板', 'report', 'reports.count-variance.template-export', 1, true],
  ['statements.detail.reprint', '货主月单', '重印', 'statement', 'statements.detail.reprint', 1, true],
] as const;

function buttonFixture() {
  return buttons.map(([key, label, actionLabel, targetType, groupKey, maxDocuments, alwaysAsync]) => ({
    key,
    label,
    actionLabel,
    purpose: `${label} · ${actionLabel}`,
    targetType,
    groupKey,
    formats: targetType === 'report' ? ['xlsx'] : ['pdf'],
    maxDocuments,
    reportKind: key.startsWith('reports.') ? key.replace('.template-export', '').replace('reports.', 'report-') : null,
    alwaysAsync,
    available: true,
    templateCount: 1,
  }));
}

function templateFixture(overrides: Record<string, unknown> = {}) {
  return {
    id: TEMPLATE_ID,
    name: '入库单（A4）',
    buttonKey: 'inbound.detail.print',
    buttonLabel: '入库详情',
    purpose: '入库详情 · 打印',
    ownerCode: OWNER,
    ownerName: OWNER_NAME,
    ownerScope: 'owner',
    reportId: '1234567890123456789',
    outputFormat: 'pdf',
    paper: 'A4 纵向',
    enabled: true,
    published: true,
    publishedVersion: 1,
    publishedAt: NOW,
    capabilities: { showOwnerName: true, showConsigneeName: false },
    updatedAt: NOW,
    ...overrides,
  };
}

function reportTemplateFixture() {
  return templateFixture({
    id: REPORT_TEMPLATE_ID,
    name: '出入库明细模板',
    buttonKey: 'reports.details.template-export',
    buttonLabel: '出入库明细',
    purpose: '出入库明细 · 导出模板',
    ownerCode: null,
    ownerName: null,
    ownerScope: 'common',
    outputFormat: 'xlsx',
  });
}

function statementTemplateFixture() {
  return templateFixture({
    id: STATEMENT_TEMPLATE_ID,
    name: '月单模板（A4）',
    buttonKey: 'statements.detail.reprint',
    buttonLabel: '货主月单',
    purpose: '货主月单 · 重印',
  });
}

function fileFixture(state: 'ready' | 'expired' | 'none' = 'ready', name = '打印文件.pdf') {
  return {
    state,
    name: state === 'none' ? null : name,
    bytes: state === 'none' ? 0 : 1024,
    expiresAt: null,
    mediaType: state === 'none' ? null : name.endsWith('.xlsx') ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' : 'application/pdf',
  };
}

function itemFixture(overrides: Record<string, unknown> = {}) {
  return {
    id: randomUUID(),
    itemNo: 1,
    itemType: 'inbound',
    targetLabel: 'RK-E2E-001',
    status: 'succeeded',
    statusLabel: '已生成',
    errorMessage: null,
    file: fileFixture(),
    attemptCount: 1,
    ...overrides,
  };
}

function jobFixture(overrides: Record<string, unknown> = {}) {
  return {
    id: randomUUID(),
    jobNo: `PR-20261219120000-${Math.random().toString(36).slice(2, 8).toUpperCase()}`,
    jobType: 'document_print',
    jobTypeLabel: '单据打印',
    buttonKey: 'inbound.detail.print',
    buttonLabel: '入库详情',
    status: 'succeeded',
    statusLabel: '已完成',
    format: 'pdf',
    templateId: TEMPLATE_ID,
    templateName: '入库单（A4）',
    templateVersion: 1,
    options: { showOwnerName: true, showConsigneeName: false, copies: 1 },
    ownerNames: [OWNER_NAME],
    parentJobId: null,
    reprintNo: null,
    reprintReason: null,
    reprintReasonLabel: null,
    reprintNote: null,
    operator: 'owner',
    operatorName: 'owner',
    createdAt: NOW,
    finishedAt: NOW,
    errorMessage: null,
    file: fileFixture(),
    totalItems: 1,
    succeededItems: 1,
    failedItems: 0,
    cancelledItems: 0,
    items: [itemFixture()],
    ...overrides,
  };
}

function documentAggregateFixture(receiptNo: string, job: Record<string, unknown>) {
  return {
    targetType: 'inbound',
    targetLabel: receiptNo,
    latestJobId: job.id,
    latestJobNo: job.jobNo,
    jobType: 'document_print',
    jobTypeLabel: '单据打印',
    buttonLabel: '入库详情',
    templateName: '入库单（A4）',
    ownerNames: [OWNER_NAME],
    format: 'pdf',
    status: 'succeeded',
    statusLabel: '已完成',
    reprintNo: null,
    reprintReasonLabel: null,
    createdAt: NOW,
    operatorName: 'owner',
    file: fileFixture(),
  };
}

const settingsFixture = {
  workbenchUrl: 'https://jimu.example.test',
  timeoutSeconds: 30,
  defaultCopies: 1,
  fallbackEnabled: false,
  credentials: { exportBaseUrlConfigured: true, apiTokenConfigured: true, readerConfigured: false },
  lastCheck: {
    checkedAt: NOW,
    checks: [
      { category: 'jimu', label: '系统 → 打印报表服务', status: 'ok', message: '服务端连接正常（合成）', checkedAt: NOW },
      { category: 'reader', label: '打印报表服务 → 报表数据读取账号', status: 'ok', message: '只读账号已配置（合成）', checkedAt: NOW },
      {
        category: 'workbench',
        label: '管理员浏览器 → 打印报表工作台',
        status: 'ok',
        message: '工作台地址已配置（合成）',
        checkedAt: NOW,
      },
      { category: 'catalog', label: '中文数据目录', status: 'ok', message: '中文数据目录可用（合成）', checkedAt: NOW },
    ],
  },
  updatedAt: NOW,
  updatedBy: 'owner',
};

const catalogFixture = {
  contractVersion: 'b9-1',
  groups: [
    {
      name: '入库',
      datasets: [
        {
          name: '入库单头',
          description: '一张已确认入库单一行',
          fields: [
            { name: '入库单号', type: '文本', unit: null, precision: null, description: '入库单编号', example: 'RK-合成-0001' },
            { name: '入库柜号', type: '文本', unit: null, precision: null, description: '入库单柜号', example: 'MSKU0000001' },
          ],
        },
      ],
    },
    {
      name: '公共信息',
      datasets: [
        {
          name: '打印信息',
          description: '每次任务生成并冻结',
          fields: [
            { name: '打印时间', type: '日期时间', unit: null, precision: null, description: '本次打印时间', example: '2026-12-19 14:30' },
            { name: '水印文案', type: '文本', unit: null, precision: null, description: '按单据状态与补打生成', example: '补打 · 第 1 次' },
          ],
        },
      ],
    },
  ],
};

const aliasFixture = {
  ownerCode: OWNER,
  ownerName: OWNER_NAME,
  objectType: 'warehouse',
  objectTypeLabel: '仓库',
  objectCode: 'DEMO-WH',
  objectName: '合成仓库',
  alias: '一号仓',
  enabled: true,
  updatedAt: NOW,
};

function envelope(data: unknown, status = 200) {
  return { json: { code: status === 200 ? 'OK' : 'ERROR', message: status === 200 ? '成功' : '操作未完成', data, traceId: 'e2e' }, status };
}

async function installPrintMocks(page: Page, state: MockState) {
  await page.route('**/api/v1/print/**', async (route: Route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname.replace('/api/v1', '');
    const method = request.method();
    const body = method === 'POST' || method === 'PUT' ? (request.postDataJSON?.() as Record<string, unknown> | null) : null;
    const record = () =>
      state.bodies.push({ path, body: body ?? {}, headers: request.headers() as Record<string, string> });
    const jobIdMatch = /^\/print\/jobs\/([^/]+)(?:\/(file|retry|cancel|reprints))?$/.exec(path);
    try {
      if (method === 'GET' && path === '/print/buttons') return route.fulfill(envelope({ items: buttonFixture() }));
      if (method === 'GET' && path === '/print/settings') return route.fulfill(envelope(settingsFixture));
      if (method === 'POST' && path === '/print/settings/test') {
        return route.fulfill(envelope({ checkedAt: NOW, checks: settingsFixture.lastCheck.checks }));
      }
      if (method === 'GET' && path === '/print/catalog') return route.fulfill(envelope(catalogFixture));
      if (method === 'GET' && path === '/print/templates') {
        const buttonKey = url.searchParams.get('buttonKey');
        const items =
          buttonKey === 'reports.details.template-export'
            ? [reportTemplateFixture()]
            : buttonKey === 'statements.detail.reprint'
              ? [statementTemplateFixture()]
              : [templateFixture({ buttonKey: buttonKey ?? 'inbound.detail.print' })];
        return route.fulfill(envelope({ items }));
      }
      if (method === 'POST' && path === '/print/templates/validate') {
        return route.fulfill(
          envelope({
            passed: true,
            checks: [
              { key: 'report', label: '目标报表', passed: true, message: '目标报表存在（合成）' },
              { key: 'fields', label: '数据集字段', passed: true, message: '所需中文项齐全（合成）' },
              { key: 'format', label: '输出格式', passed: true, message: '格式与入口匹配（合成）' },
              { key: 'paper', label: '纸张', passed: true, message: '纸张可用（合成）' },
            ],
            fingerprint: 'a'.repeat(64),
            dataContract: 'b9-1',
            imageDependencyHash: null,
          }),
        );
      }
      if (method === 'POST' && path === '/print/templates') {
        record();
        const created = templateFixture({
          ...(body ?? {}),
          id: randomUUID(),
          enabled: false,
          published: false,
          publishedVersion: null,
          publishedAt: null,
        });
        return route.fulfill(envelope(created));
      }
      if (method === 'POST' && /^\/print\/templates\/[^/]+\/publish$/.test(path)) {
        record();
        return route.fulfill(
          envelope({ template: templateFixture({ published: true, enabled: true, publishedVersion: 1 }), version: 1, fingerprint: 'a'.repeat(64) }),
        );
      }
      if (method === 'GET' && path === '/print/aliases') return route.fulfill(envelope({ items: [aliasFixture] }));
      if ((method === 'POST' || method === 'PUT') && path === '/print/aliases') {
        record();
        return route.fulfill(envelope({ ...aliasFixture, ...(body ?? {}) }));
      }
      if (method === 'POST' && path === '/print/aliases/import/preview') {
        record();
        const rows = ((body?.rows as { objectCode?: string; objectName?: string; alias: string; enabled?: boolean }[]) ?? []).map(
          (row, index) => ({
            rowNo: index + 2,
            objectCode: row.objectCode ?? null,
            objectName: row.objectName ?? null,
            alias: row.alias,
            enabled: row.enabled ?? true,
            action: 'create',
            issues: [],
          }),
        );
        return route.fulfill(
          envelope({
            previewToken: 'd'.repeat(64),
            fingerprint: 'c'.repeat(64),
            valid: true,
            expiresAt: '2026-12-19T09:00:00.000Z',
            rows,
            issues: [],
          }),
        );
      }
      if (method === 'POST' && path === '/print/aliases/import/commit') {
        record();
        return route.fulfill(envelope({ applied: 1, created: 1, updated: 0, unchanged: 0 }));
      }
      if (method === 'GET' && path === '/print/jobs') {
        const view = url.searchParams.get('view') ?? 'tasks';
        const keyword = url.searchParams.get('keyword') ?? '';
        if (view === 'documents') {
          const documentItems =
            state.history && keyword
              ? Object.values(state.jobs)
                  .filter((job) => job.jobType === 'document_print')
                  .map((job) => documentAggregateFixture(String(job.items && (job.items as { targetLabel?: string }[])[0]?.targetLabel), job))
              : [documentAggregateFixture('RK-E2E-001', jobFixture())];
          return route.fulfill(envelope({ view, total: documentItems.length, page: 1, pageSize: 50, items: [], documentItems }));
        }
        const items = Object.values(state.jobs).map((job) => {
          const { items: _detailItems, ...summary } = job;
          return summary;
        });
        return route.fulfill(envelope({ view, total: items.length, page: 1, pageSize: 20, items, documentItems: [] }));
      }
      if (method === 'POST' && path === '/print/jobs') {
        record();
        const jobType = String(body?.jobType ?? '');
        const jobId = randomUUID();
        if (jobType === 'document_print' && state.documentSync) {
          return route.fulfill({
            status: 200,
            headers: {
              'Content-Type': 'application/pdf',
              'Content-Disposition': "attachment; filename*=UTF-8''inbound.pdf",
              'X-Print-Job-Id': jobId,
              'X-Print-Job-No': 'PR-20261219120000-SYNC01',
            },
            body: '%PDF-1.4\n%%EOF\n',
          });
        }
        if (jobType === 'report_template_export') {
          const job = jobFixture({
            id: jobId,
            jobType: 'report_template_export',
            jobTypeLabel: '报表模板导出',
            buttonKey: 'reports.details.template-export',
            buttonLabel: '出入库明细',
            status: 'partial',
            statusLabel: '部分失败',
            format: 'xlsx',
            templateId: REPORT_TEMPLATE_ID,
            templateName: '出入库明细模板',
            file: fileFixture('ready', '出入库明细模板.xlsx'),
            totalItems: 1,
            succeededItems: 0,
            failedItems: 1,
            items: [
              itemFixture({
                itemType: 'report',
                targetLabel: '出入库明细 导出模板',
                status: 'failed',
                statusLabel: '失败',
                errorMessage: '积木报表超时（合成）',
                file: fileFixture('none'),
              }),
            ],
            errorMessage: '部分对象未生成',
          });
          state.jobs[jobId] = job;
          return route.fulfill(envelope({ jobId, jobNo: job.jobNo, status: 'waiting', statusLabel: '等待中', async: true }, 202));
        }
        if (jobType === 'statement_reprint') {
          const job = jobFixture({
            id: jobId,
            jobType: 'statement_reprint',
            jobTypeLabel: '月单重印',
            buttonKey: 'statements.detail.reprint',
            buttonLabel: '货主月单',
            status: 'running',
            statusLabel: '生成中',
            templateId: STATEMENT_TEMPLATE_ID,
            templateName: '月单模板（A4）',
            file: fileFixture('none'),
            succeededItems: 0,
            items: [itemFixture({ itemType: 'statement', targetLabel: 'DZ-202611-0001 V1', status: 'running', statusLabel: '生成中', file: fileFixture('none') })],
          });
          state.jobs[jobId] = job;
          return route.fulfill(envelope({ jobId, jobNo: job.jobNo, status: 'waiting', statusLabel: '等待中', async: true }, 202));
        }
        const job = jobFixture({ id: jobId });
        state.jobs[jobId] = job;
        return route.fulfill(envelope({ jobId, jobNo: job.jobNo, status: 'waiting', statusLabel: '等待中', async: true }, 202));
      }
      if (jobIdMatch) {
        const [, id, action] = jobIdMatch;
        if (method === 'GET' && action === 'file') {
          return route.fulfill({
            status: 200,
            headers: {
              'Content-Type': 'application/pdf',
              'Content-Disposition': "attachment; filename*=UTF-8''file.pdf",
            },
            body: '%PDF-1.4\n%%EOF\n',
          });
        }
        if (method === 'GET' && !action) {
          const job = state.jobs[id!] ?? jobFixture({ id: id! });
          return route.fulfill(envelope(job));
        }
        if (method === 'POST' && action === 'retry') {
          record();
          return route.fulfill(envelope({ jobId: id, jobNo: 'PR-20261219120000-RETRY1', status: 'waiting', statusLabel: '等待中', async: true }, 202));
        }
        if (method === 'POST' && action === 'cancel') {
          record();
          const current = state.jobs[id!] ?? jobFixture({ id: id! });
          const cancelled = { ...current, status: 'cancelled', statusLabel: '已取消', totalItems: 1, succeededItems: 0, failedItems: 0, cancelledItems: 1 };
          state.jobs[id!] = cancelled;
          return route.fulfill(envelope(cancelled));
        }
        if (method === 'POST' && action === 'reprints') {
          record();
          if (state.documentSync) {
            return route.fulfill({
              status: 200,
              headers: {
                'Content-Type': 'application/pdf',
                'Content-Disposition': "attachment; filename*=UTF-8''reprint.pdf",
                'X-Print-Job-Id': randomUUID(),
                'X-Print-Job-No': 'PR-20261219120000-RPRT01',
              },
              body: '%PDF-1.4\n%%EOF\n',
            });
          }
          return route.fulfill(envelope({ jobId: randomUUID(), jobNo: 'PR-20261219120000-RPRT01', status: 'waiting', statusLabel: '等待中', async: true }, 202));
        }
      }
      return route.continue();
    } catch (error) {
      return route.fulfill(envelope({}, 500));
    }
  });
}

async function noPageOverflow(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
}

async function aliasWorkbookBuffer(): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('打印别名导入');
  sheet.addRow(['对象标识', '对象名称', '对外叫法', '是否启用']);
  sheet.addRow(['DEMO-WH', '合成仓库', '一号仓', '是']);
  return Buffer.from(await workbook.xlsx.writeBuffer());
}

test.describe('B9 打印 Web', () => {
  test.beforeAll(async () => {
    await seedChartEvidence();
    await mkdir('.local/evidence/b9-visual', { recursive: true });
  });

  test('打印配置页：路由/三页签/连接状态与设置/数据说明/模板检查/别名两段导入/记录两视图，1440 与 1280 无整页横滚', async ({
    page,
  }) => {
    test.setTimeout(240_000);
    const state: MockState = { history: false, jobs: {}, bodies: [], documentSync: true };
    const seededJob = jobFixture();
    state.jobs[String(seededJob.id)] = seededJob;
    await installPrintMocks(page, state);
    await page.goto('/print-config');
    await expect(page.getByRole('heading', { name: '打印配置', exact: true })).toBeVisible({ timeout: 120_000 });
    const breadcrumbs = page.getByRole('navigation', { name: '面包屑' });
    await expect(breadcrumbs).toContainText('资料与配置');
    await expect(breadcrumbs).toContainText('打印配置');
    await expect(page.locator('aside.ant-layout-sider a[href="/print-config"]')).toBeVisible();
    await expect(page.getByRole('tab', { name: '模板', exact: true })).toBeVisible();
    await expect(page.getByRole('tab', { name: '打印别名', exact: true })).toBeVisible();
    await expect(page.getByRole('tab', { name: '打印记录', exact: true })).toBeVisible();
    await expect(page.getByTestId('print-connection-bar')).toBeVisible();
  await expect(page.getByTestId('print-connection-bar')).toContainText('打印服务地址：已配置');
  await expect(page.getByTestId('print-connection-bar')).toContainText('报表数据读取账号：未配置');
  await expect(page.getByText('打印服务访问凭据：已配置')).toBeVisible();
    await expect(page.getByTestId('print-templates-table')).toContainText('入库单（A4）');
    await expect(page.getByTestId('print-templates-table')).toContainText('货主专用');

    // 连接设置抽屉：只维护工作台 HTTPS 地址、超时、默认份数；部署侧凭据只显示配置状态。
    await page.getByRole('button', { name: '连接设置', exact: true }).click();
    const settingsDrawer = page.getByTestId('print-settings-drawer');
    await expect(settingsDrawer).toBeVisible();
    await expect(settingsDrawer.getByLabel('工作台地址')).toHaveValue('https://jimu.example.test');
    await expect(settingsDrawer.getByLabel('超时（秒）')).toBeVisible();
    await expect(settingsDrawer.getByLabel('默认份数')).toBeVisible();
    await expect(settingsDrawer.getByText('系统维护配置状态')).toBeVisible();
  await expect(settingsDrawer.getByText('打印服务地址：已配置')).toBeVisible();
  await expect(settingsDrawer.getByText('报表数据读取账号：未配置')).toBeVisible();
    await expect(settingsDrawer.locator('input[type="password"]')).toHaveCount(0);
    await page.screenshot({ path: '.local/evidence/b9-visual/print-settings-1440.png', animations: 'disabled' });
    await settingsDrawer.getByRole('button', { name: /^关\s*闭$/ }).last().click();
    await expect(settingsDrawer).toBeHidden();

    // 数据与字段说明：按业务词搜索。
    await page.getByTestId('print-catalog-open').click();
    const catalog = page.getByTestId('print-catalog-drawer');
    await expect(catalog).toBeVisible();
    await page.screenshot({ path: '.local/evidence/b9-visual/print-data-fields-1440.png', animations: 'disabled' });
    await catalog.getByLabel('搜索数据项').fill('柜号');
    await expect(catalog).toContainText('入库柜号');
    await expect(catalog).not.toContainText('入库单号');
    await catalog.getByLabel('搜索数据项').fill('吨');
    await expect(catalog).toContainText('没有符合条件的数据项');
    await catalog.getByLabel('搜索数据项').fill('');
    await catalog.locator('.ant-drawer-close').click();
    await expect(catalog).toBeHidden();

    // 模板抽屉：检查并预览通过（不发布、不生成任务）。
    await page.getByTestId('print-template-add').click();
    const templateDrawer = page.getByTestId('print-template-drawer');
    await expect(templateDrawer).toBeVisible();
    await templateDrawer.getByLabel('打印按钮名称').fill('入库单（A4）');
    await templateDrawer.getByLabel('用途与入口').click();
    await page.locator('.ant-select-item-option').filter({ hasText: '入库记录 · 打印' }).click();
  await templateDrawer.getByLabel('报表编号').fill('1234567890123456789');
    await templateDrawer.getByRole('button', { name: '检查并预览' }).click();
    await expect(templateDrawer.getByTestId('print-template-checks')).toContainText('检查通过');
    await page.screenshot({ path: '.local/evidence/b9-visual/print-template-checks-1440.png', animations: 'disabled' });
    // 启用开关 + 保存并启用：先新建（停用），再发布冻结版本并启用（不原地改已发布模板）。
    await templateDrawer.getByRole('switch', { name: '启用' }).click();
    await templateDrawer.getByRole('button', { name: '保存并启用' }).click();
    // OVR-4（P0-4）：抽屉内「保存并启用」与列表页一致，先发布确认；未确认前不保存、不发布。
    const publishConfirm = page.locator('.ant-popconfirm:visible');
    await expect(publishConfirm).toContainText('确认发布？');
    await expect.poll(() => state.bodies.filter((entry) => entry.path === '/print/templates').length).toBe(0);
    await publishConfirm.getByRole('button', { name: /^发\s*布$/ }).click();
    await expect.poll(() => state.bodies.filter((entry) => entry.path === '/print/templates').length).toBe(1);
    await expect
      .poll(() => state.bodies.filter((entry) => /^\/print\/templates\/[^/]+\/publish$/.test(entry.path)).length)
      .toBe(1);
    await expect(templateDrawer).toBeHidden();

    // 打印别名：未选货主时不显示别名表；选择货主后显示；两段式导入预览与指纹提交。
    await page.getByRole('tab', { name: '打印别名', exact: true }).click();
    await expect(page.getByTestId('print-alias-owner-required')).toBeVisible();
    await page.getByLabel('货主', { exact: true }).click();
    await page.locator('.ant-select-item-option').filter({ hasText: OWNER_NAME }).click();
    await expect(page.getByTestId('print-alias-table')).toContainText('合成仓库');
    await expect(page.getByTestId('print-alias-table')).toContainText('一号仓');
    await expect(page.getByTestId('print-alias-table')).not.toContainText('DEMO-WH');
    await page.getByRole('button', { name: '导入 Excel', exact: true }).click();
    const importDrawer = page.getByTestId('print-alias-import-drawer');
    await expect(importDrawer).toBeVisible();
    await importDrawer.getByTestId('print-alias-file-input').setInputFiles({
      name: 'aliases.xlsx',
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      buffer: await aliasWorkbookBuffer(),
    });
    await expect(importDrawer).toContainText('共 1 行');
    await importDrawer.getByRole('button', { name: '开始预览' }).click();
    await expect(importDrawer.getByTestId('print-alias-import-preview')).toContainText('合成仓库');
    await expect(importDrawer).toContainText('预览通过，可以确认导入');
    await page.screenshot({ path: '.local/evidence/b9-visual/print-alias-import-1440.png', animations: 'disabled' });
    await importDrawer.getByRole('button', { name: '确认导入' }).click();
    const commit = state.bodies.find((entry) => entry.path === '/print/aliases/import/commit');
    expect(commit?.body.previewToken).toBe('d'.repeat(64));
    expect(commit?.body.fingerprint).toBe('c'.repeat(64));
    await expect(importDrawer).toBeHidden();
    const previewCall = state.bodies.find((entry) => entry.path === '/print/aliases/import/preview');
    expect((previewCall?.body.rows as unknown[]).length).toBe(1);

    // 打印记录：两视图、下载/重试/补打/按最新更正生成可辨。
    await page.getByRole('tab', { name: '打印记录', exact: true }).click();
    await expect(page.getByTestId('print-records-tasks')).toBeVisible();
    await expect(page.getByTestId('print-records-tasks')).toContainText('已完成');
    await page.getByText('按单据聚合', { exact: true }).click();
    await expect(page.getByTestId('print-records-documents')).toBeVisible();
    await expect(page.getByTestId('print-records-documents')).toContainText('打印');
    await page.getByText('按任务', { exact: true }).click();

    for (const [width, height] of [
      [1440, 960],
      [1280, 800],
    ] as const) {
      await page.setViewportSize({ width, height });
      await page.getByRole('tab', { name: '打印记录', exact: true }).click();
      await expect(page.getByTestId('print-records-tasks')).toBeVisible();
      await noPageOverflow(page);
      await page.screenshot({
        path: `.local/evidence/b9-visual/print-config-records-${width}.png`,
        fullPage: true,
        animations: 'disabled',
      });
      await page.getByRole('tab', { name: '模板', exact: true }).click();
      await expect(page.getByTestId('print-templates-table')).toBeVisible();
      await noPageOverflow(page);
      await page.screenshot({
        path: `.local/evidence/b9-visual/print-config-templates-${width}.png`,
        fullPage: true,
        animations: 'disabled',
      });
    }
  });

  test('入库详情 360px 面板：hover/focus/click 打开、指针移入不关、Esc/外部/再点击关闭、选项折叠重置、点模板即执行、补打原因未选不提交', async ({
    page,
  }) => {
    test.setTimeout(240_000);
    const state: MockState = { history: false, jobs: {}, bodies: [], documentSync: true };
    await installPrintMocks(page, state);
    // 等 Umi dev 首次编译完成，再走接口造数，避免代理尚未就绪时把 HTML 当成 JSON。
    await page.goto('/inbound');
    await expect(page.getByRole('heading', { name: '入库记录', exact: true })).toBeVisible({ timeout: 120_000 });
    const db = e2eDatabase();
    let doc: { id: string };
    try {
      doc = await confirmedDocument(page, db, 'inbound');
    } finally {
      await db.close();
    }
    const receiptResponse = await page.request.get(`/api/v1/inbound/${doc.id}`);
    const receipt = (await receiptResponse.json()).data as { receiptNo: string };
    await page.setViewportSize({ width: 1440, height: 960 });
    await page.goto(`/inbound/${doc.id}`);
    const trigger = page.getByTestId('inbound-detail-print');
    await expect(trigger).toBeVisible();
    await expect(trigger).toHaveAttribute('aria-disabled', 'false');
    const panel = page.getByTestId('print-panel');

    // OVR-4（P0-1/P0-9）：面板含 Select/Input，仅点击/键盘打开；hover/focus 不再自动弹出。
    await trigger.hover();
    await expect(panel).toBeHidden();
    await trigger.focus();
    await expect(panel).toBeHidden();
    await trigger.click();
    await expect(panel).toBeVisible();
    // 指针移入面板不关闭；移动指针离开仍不关闭。
    await panel.hover();
    await expect(panel).toBeVisible();
    await page.mouse.move(700, 160);
    await expect(panel).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(panel).toBeHidden();
    await expect(trigger).toBeFocused();

    // click 打开与再次点击关闭。
    await trigger.click();
    await expect(panel).toBeVisible();
    await trigger.click();
    await expect(panel).toBeHidden();

    // 外部点击关闭。
    await trigger.click();
    await expect(panel).toBeVisible();
    await page.getByRole('heading', { name: receipt.receiptNo }).click();
    await expect(panel).toBeHidden();

    // 选项默认折叠；展开后默认勾选、份数 1；点模板即执行（入库只带货主名称）。
    await trigger.focus();
    await expect(panel).toBeHidden();
    await trigger.click();
    await expect(panel).toBeVisible();
    await expect(panel.getByTestId('print-options').getByText('显示选项')).toBeVisible();
    await expect(panel.getByRole('checkbox')).toHaveCount(0);
    await panel.getByRole('button', { name: /显示选项/ }).click();
    await expect(panel.getByRole('checkbox', { name: '显示货主名称' })).toBeChecked();
    await expect(panel.getByRole('checkbox', { name: '显示收货方名称' })).toHaveCount(0);
    await expect(panel.getByLabel('份数')).toHaveValue('1');
    await panel.getByLabel('份数').fill('2');
    const templateRow = panel.locator('.wms-print-template-row').first();
    await expect(templateRow).toBeVisible();
    const box = await templateRow.boundingBox();
    expect(Math.round(box!.height)).toBe(48);
    const downloadPromise = page.waitForEvent('download');
    await templateRow.click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toBe('inbound.pdf');
    await expect(panel).toBeHidden();
    const created = state.bodies.find((entry) => entry.path === '/print/jobs');
    expect(created?.body.jobType).toBe('document_print');
    expect(created?.body.buttonKey).toBe('inbound.detail.print');
    expect(created?.body.documentIds).toEqual([doc.id]);
    expect(created?.body.options).toEqual({ showOwnerName: true, showConsigneeName: false, copies: 2 });
    expect(created?.headers['idempotency-key']).toMatch(/^[0-9a-f-]{36}$/i);

    // 再次打开：选项回到折叠与默认值（不记忆上次选择）。
    await trigger.click();
    await expect(panel).toBeVisible();
    await expect(panel.getByRole('checkbox')).toHaveCount(0);
    await panel.getByRole('button', { name: /显示选项/ }).click();
    await expect(panel.getByLabel('份数')).toHaveValue('1');

    // 补打：已生成过文件后进入补打态；原因未选不关闭不提交；选择后新建关联任务。
    await page.keyboard.press('Escape');
    state.history = true;
    state.jobs = {};
    const historyJob = jobFixture({
      id: randomUUID(),
      buttonKey: 'inbound.detail.print',
      items: [itemFixture({ targetLabel: receipt.receiptNo })],
    });
    state.jobs[historyJob.id as string] = historyJob;
    await trigger.click();
    await expect(panel.getByTestId('print-reprint')).toBeVisible();
    const before = state.bodies.filter((entry) => entry.path.endsWith('/reprints')).length;
    await panel.getByTestId('print-reprint-template').click();
    await expect(panel.getByText('请选择补打原因').first()).toBeVisible();
    await expect(panel).toBeVisible();
    expect(state.bodies.filter((entry) => entry.path.endsWith('/reprints')).length).toBe(before);
    await panel.getByLabel('补打原因').click();
    await page.locator('.ant-select-item-option').filter({ hasText: '客户要求' }).click();
    const reprintDownload = page.waitForEvent('download');
    await panel.getByTestId('print-reprint-template').click();
    const reprintFile = await reprintDownload;
    expect(reprintFile.suggestedFilename()).toBe('reprint.pdf');
    await expect(panel).toBeHidden();
    const reprintCall = state.bodies.find((entry) => entry.path === `/print/jobs/${historyJob.id}/reprints`);
    expect(reprintCall?.body).toEqual({ reason: 'customer_request' });
    expect(reprintCall?.headers['idempotency-key']).toMatch(/^[0-9a-f-]{36}$/i);

    for (const [width, height] of [
      [1440, 960],
      [1280, 800],
    ] as const) {
      await page.setViewportSize({ width, height });
      await trigger.click();
      await expect(panel).toBeVisible();
      // Popover 的进入动画从 0.8 缩放到 1；等宽度稳定为 360 再量测与截图。
      await expect.poll(async () => Math.round((await panel.boundingBox())?.width ?? 0)).toBe(360);
      await page.screenshot({
        path: `.local/evidence/b9-visual/print-panel-${width}.png`,
        animations: 'disabled',
      });
      await page.keyboard.press('Escape');
    }
  });

  test('报表导出模板：独立于导出明细数据，异步进度窗展示部分失败并可重试', async ({ page }) => {
    test.setTimeout(180_000);
    const state: MockState = { history: false, jobs: {}, bodies: [], documentSync: true };
    await installPrintMocks(page, state);
    const pending = page.waitForResponse(
      (response) => new URL(response.url()).pathname.endsWith('/web/reports/details') && response.status() === 200,
      { timeout: 120_000 },
    );
    await page.goto('/reports/details?source=erp-product&fromDay=2026-01-01&toDay=2026-03-31&product=RPT-P&direction=asc&pageSize=20');
    expect((await pending).status()).toBe(200);
    await expect(page.getByRole('button', { name: '导出', exact: true })).toHaveCount(1);
    const exportTemplate = page.getByTestId('report-template-export');
    await expect(exportTemplate).toBeVisible();
    await expect(exportTemplate).toHaveAccessibleName('导出模板');
    await expect(exportTemplate).not.toHaveAttribute('aria-disabled', 'true');
    await exportTemplate.click();
    const panel = page.getByTestId('report-export-panel');
    await expect(panel).toBeVisible();
    await expect(panel).toContainText('导出模板 · 出入库明细');
    await expect(panel).toContainText('全部筛选结果');
    await page.screenshot({ path: '.local/evidence/b9-visual/report-export-template-1440.png', animations: 'disabled' });
    await panel.locator('.wms-print-template-row').first().click();
    const progress = page.getByTestId('print-job-progress');
    await expect(progress).toBeVisible();
    await expect(page.locator('.ant-modal-title')).toContainText('打印部分完成');
    await expect(progress).toContainText('部分失败');
    await expect(progress).toContainText('部分对象未生成');
    const created = state.bodies.find((entry) => entry.path === '/print/jobs');
    expect(created?.body.jobType).toBe('report_template_export');
    expect(created?.body.buttonKey).toBe('reports.details.template-export');
    expect(created?.body.format).toBe('xlsx');
    expect(created?.body.scope).toBe('all');
    expect(typeof created?.body.viewToken).toBe('string');
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('button', { name: '重试失败项' }).click();
    await expect
      .poll(() => state.bodies.filter((entry) => entry.path.endsWith('/retry')).length)
      .toBe(1);
    await dialog.getByRole('button', { name: /^关\s*闭$/ }).last().click();
    await expect(progress).toBeHidden();
    await noPageOverflow(page);
  });

  test('月单模板重印：原因未选不提交；提交 statement_reprint 后异步进度可取消', async ({ page }) => {
    test.setTimeout(180_000);
    const state: MockState = { history: false, jobs: {}, bodies: [], documentSync: false };
    await installPrintMocks(page, state);
    const statementId = '44444444-4444-4444-8444-444444444444';
    const documentId = '55555555-5555-4555-8555-555555555555';
    const statement = {
      documentId,
      statementId,
      statementNo: 'DZ-SYN-202611-0001',
      period: '2026-11',
      ownerCode: OWNER,
      ownerName: OWNER_NAME,
      version: 1,
      status: 'original',
      versionCount: 1,
      generatedAt: NOW,
      generatedBy: 'owner',
      generatedByName: 'owner',
      lineCount: 0,
      totals: { inbound: { packages: 0, weightGrams: 0 }, outbound: { packages: 0, weightGrams: 0 } },
      unattributedCount: 0,
      supersedesVersion: null,
      reason: null,
      reference: {
        opening: { date: '2026-11-01', packages: null, weightGrams: null, unavailableReason: '无期初参考' },
        closing: { date: '2026-11-30', packages: null, weightGrams: null, unavailableReason: '无期末参考' },
      },
      warnings: { unattributed: { count: 0, items: [] } },
      lines: [],
      changes: [],
      versionChain: [
        { id: statementId, version: 1, status: 'original', generatedAt: NOW, generatedBy: 'owner', generatedByName: 'owner', reason: null },
      ],
    };
    await page.route(`**/api/v1/statements/${statementId}`, async (route) => {
      if (route.request().method() === 'GET') return route.fulfill(envelope(statement));
      return route.continue();
    });
    await page.goto(`/statements/${statementId}`);
    await expect(page.getByTestId('statement-page-title')).toContainText('DZ-SYN-202611-0001', { timeout: 120_000 });
    const trigger = page.getByTestId('statement-reprint');
    await expect(trigger).toBeVisible();
    await expect(trigger).toHaveAccessibleName('模板重印');
    await expect(trigger).toHaveAttribute('aria-disabled', 'false');
    await trigger.click();
    const panel = page.getByTestId('print-panel');
    await expect(panel).toBeVisible();
    await expect(panel.getByTestId('print-statement-reason')).toBeVisible();
    await page.screenshot({ path: '.local/evidence/b9-visual/statement-reprint-panel-1440.png', animations: 'disabled' });
    const templateRow = panel.locator('.wms-print-template-row').first();
    await templateRow.click();
    await expect(panel.getByText('请选择重印原因').first()).toBeVisible();
    await expect(panel).toBeVisible();
    expect(state.bodies.filter((entry) => entry.path === '/print/jobs').length).toBe(0);
    await panel.getByLabel('重印原因').click();
    await page.locator('.ant-select-item-option').filter({ hasText: '客户要求' }).click();
    await templateRow.click();
    await expect(panel).toBeHidden();
    const progress = page.getByTestId('print-job-progress');
    await expect(progress).toBeVisible();
    const created = state.bodies.find((entry) => entry.path === '/print/jobs');
    expect(created?.body.jobType).toBe('statement_reprint');
    expect(created?.body.buttonKey).toBe('statements.detail.reprint');
    expect(created?.body.statementId).toBe(statementId);
    expect(created?.body.statementVersion).toBe(1);
    expect(created?.body.reason).toBe('客户要求');
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('button', { name: '取消后续任务' })).toBeVisible();
    await dialog.getByRole('button', { name: '取消后续任务' }).click();
    await page.locator('.ant-popconfirm').getByRole('button', { name: '取消后续任务' }).click();
    await expect.poll(() => state.bodies.filter((entry) => entry.path.endsWith('/cancel')).length).toBe(1);
    await expect(page.locator('.ant-modal-title')).toContainText('打印已取消');
    await expect(progress).toContainText('已取消');
    await dialog.getByRole('button', { name: /^关\s*闭$/ }).last().click();
  });
});
