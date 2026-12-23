import { randomUUID } from 'node:crypto';
import { expect, type Locator, type Page } from '@playwright/test';
import { periodFirstDay, periodOf, shanghaiToday, shiftPeriod } from '@wms/contracts';
import type { Database } from '../../apps/api/src/db/mysql';
import { e2eDatabase, post, screenshotWidths } from './inventory-helpers';
import { test } from './list-test';

/**
 * P3-0d / P5-2 会计期间页签验收。关账/重开与写守卫接口的契约细节由 API 测试覆盖；
 * 这里验证 Web 入口、待入账/余量待提分类、拦截原因、二次确认、版本保留与双宽布局。
 * 目标月份取当前月往前 16–20 个月：在列表窗口内，又不与其它 spec 的夹具月份重叠。
 */
const monthsBack = (offset: number) => shiftPeriod(periodOf(shanghaiToday()), -offset);

async function openTab(page: Page) {
  await page.goto('/maintenance');
  await page.getByRole('tab', { name: '会计期间', exact: true }).click();
  await expect(page.getByTestId('period-table')).toBeVisible();
}

const rowOf = (page: Page, period: string) =>
  page.locator(`[data-testid="period-row"][data-period="${period}"]`);
// antd 对两字中文按钮自动插入空格（「关 账」「重 开」）；按实际可访问名做空白归一化定位。
const closeButton = (scope: Page | ReturnType<Page['getByTestId']>) =>
  scope.getByRole('button', { name: /^关\s*账$/ });
const reopenButton = (scope: Page | ReturnType<Page['getByTestId']>) =>
  scope.getByRole('button', { name: /^重\s*开$/ });

/** F-PROD-02：1440×960 与 1280×800 均不得整页横滚（表内横滚保留）。 */
async function expectNoPageOverflow(page: Page, label = '') {
  const measured: { width: number; scrollWidth: number; innerWidth: number }[] = [];
  for (const [width, height] of [
    [1440, 960],
    [1280, 800],
  ] as const) {
    await page.setViewportSize({ width, height });
    const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
    measured.push({ width, scrollWidth, innerWidth: width });
    expect(scrollWidth).toBeLessThanOrEqual(width);
  }
  await page.setViewportSize({ width: 1440, height: 960 });
  console.log(`PERIOD_NO_OVERFLOW ${label} ${JSON.stringify(measured)}`);
}

/** G-1：确认弹窗双宽无横向溢出、footer 在视口内、正文在 body 内滚动、表格在自身容器内横滚。 */
async function expectModalFits(
  page: Page,
  dialog: Locator,
  options: { bodyScroll?: boolean; tableScroll?: boolean; shot?: string } = {},
) {
  for (const [width, height] of [
    [1440, 960],
    [1280, 800],
  ] as const) {
    await page.setViewportSize({ width, height });
    if (options.shot) {
      await page.screenshot({ path: `.local/evidence/p22/t3/${options.shot}-${width}.png`, animations: 'disabled' });
    }
    const metrics = await dialog.evaluate((element) => {
      const wrap = element.closest('.ant-modal-wrap') as HTMLElement | null;
      const body = element.querySelector('.ant-modal-body') as HTMLElement | null;
      const footer = element.querySelector('.ant-modal-footer');
      const footerRect = footer?.getBoundingClientRect();
      const tables = Array.from(element.querySelectorAll('.ant-table-content')) as HTMLElement[];
      return {
        wrap: wrap ? { scrollWidth: wrap.scrollWidth, clientWidth: wrap.clientWidth } : null,
        doc: { scrollWidth: document.documentElement.scrollWidth, innerWidth },
        body: body
          ? {
              scrollWidth: body.scrollWidth,
              clientWidth: body.clientWidth,
              scrollHeight: body.scrollHeight,
              clientHeight: body.clientHeight,
              overflowX: getComputedStyle(body).overflowX,
              overflowY: getComputedStyle(body).overflowY,
            }
          : null,
        footer: footerRect ? { top: footerRect.top, bottom: footerRect.bottom } : null,
        tables: tables.map((table) => ({
          scrollWidth: table.scrollWidth,
          clientWidth: table.clientWidth,
          overflowX: getComputedStyle(table).overflowX,
          scrollbarColor: getComputedStyle(table).scrollbarColor,
          scrollbarWidth: getComputedStyle(table).scrollbarWidth,
          hbar: table.offsetHeight - table.clientHeight,
          webkitWidth: getComputedStyle(table, '::-webkit-scrollbar').width,
          thumb: getComputedStyle(table, '::-webkit-scrollbar-thumb').backgroundColor,
          track: getComputedStyle(table, '::-webkit-scrollbar-track').backgroundColor,
        })),
      };
    });
    expect(metrics.wrap).toBeTruthy();
    expect(metrics.wrap!.scrollWidth).toBeLessThanOrEqual(metrics.wrap!.clientWidth);
    expect(metrics.doc.scrollWidth).toBeLessThanOrEqual(metrics.doc.innerWidth);
    expect(metrics.footer).toBeTruthy();
    expect(metrics.footer!.top).toBeGreaterThanOrEqual(0);
    expect(metrics.footer!.bottom).toBeLessThanOrEqual(height);
    expect(metrics.body).toBeTruthy();
    expect(metrics.body!.scrollWidth).toBeLessThanOrEqual(metrics.body!.clientWidth);
    expect(metrics.body!.overflowX).toBe('hidden');
    expect(metrics.body!.overflowY).toBe('auto');
    if (options.bodyScroll) expect(metrics.body!.scrollHeight).toBeGreaterThan(metrics.body!.clientHeight);
    if (options.tableScroll) {
      expect(metrics.tables.length).toBeGreaterThan(0);
      expect(metrics.tables.some((table) => table.scrollWidth > table.clientWidth)).toBeTruthy();
      for (const table of metrics.tables) {
        expect(table.overflowX).toBe('auto');
        // 关账弹窗内 .ant-table-content 同样不被 antd 继承 scrollbar-color 覆盖：运行时 6px/token、轨道透明。
        expect(table.scrollbarColor).toBe('auto');
        expect(table.scrollbarWidth).toBe('auto');
        expect(table.webkitWidth).toBe('6px');
        expect(table.thumb).toBe('rgb(216, 224, 229)');
        expect(table.track).toBe('rgba(0, 0, 0, 0)');
        // headless 为 overlay（占位 0）；Windows 非 overlay（headed Chrome）实测占位必须为 6px。
        if (table.hbar > 0) expect(table.hbar).toBe(6);
      }
    }
    console.log(`G1_MODAL_FIT ${width}x${height} ${JSON.stringify(metrics)}`);
  }
  await page.setViewportSize({ width: 1440, height: 960 });
}

interface StockSeed {
  name: string;
  packages: number;
  tonnes: string;
  effectiveDate: string;
}

/** 写入可判定的库存流水（一次性测试库），让关账记录有确定的包吨。 */
async function seedStock(seed: StockSeed): Promise<void> {
  const db: Database = e2eDatabase();
  try {
    const owner = String((await db.get('SELECT code FROM master_owners WHERE is_default=1'))?.code);
    const code = `PERIOD-${randomUUID().slice(0, 8)}`;
    await db.run(
      `INSERT INTO master_products(code,name,active,created_at,updated_at,source_kind,origin_kind,inventory_eligible,owner_code)
      VALUES(?,?,1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),'erp-product','legacy',1,?)`,
      [code, seed.name, owner],
    );
    await db.run(
      `INSERT INTO stock_journal(warehouse_code,owner_code,product_code,packages_delta,tonnes_delta,created_at,source_business_type,effective_date,effective_date_source)
      VALUES('DEMO-WH',?,?,?,?,UTC_TIMESTAMP(3),'period_fixture',?,'business_date')`,
      [owner, code, seed.packages, seed.tonnes, seed.effectiveDate],
    );
  } finally {
    await db.close();
  }
}

test('会计期间页签：待入账/余量待提两列、空详情，1440/1280 无整页横滚', async ({ page }) => {
  await openTab(page);
  const current = periodOf(shanghaiToday());
  const currentRow = rowOf(page, current);
  await expect(currentRow.getByTestId('period-current')).toHaveText('本月');
  await expect(currentRow.getByTestId('period-status')).toContainText('开启');
  // P22：月份列表与详情并排，关账/重开在所选期间详情头部；当前月默认选中。
  const detail = page.getByTestId('period-detail');
  await expect(detail).toContainText(`${current} 期间详情`);
  await expect(closeButton(detail)).toBeVisible();
  await expect(reopenButton(detail)).toHaveCount(0);

  // 目标月份避开其它 spec 的夹具月份，待入账/余量数量才是确定的 0。
  const period = monthsBack(16);
  const row = rowOf(page, period);
  await expect(row.getByTestId('period-unposted')).toHaveText('0');
  await expect(row.getByTestId('period-carryover')).toHaveText('0');
  await row.click();
  await expect(detail).toContainText(`${period} 期间详情`);
  await expect(detail).toContainText('开启');
  await expect(detail).toContainText('未关账');
  await expect(detail.getByTestId('period-pending-unposted-total')).toHaveText('共 0 条');
  await expect(detail.getByTestId('period-pending-inbound-total')).toHaveText('共 0 条');
  await expect(detail.getByTestId('period-pending-outbound-total')).toHaveText('共 0 条');
  await expect(detail.getByTestId('period-pending-pending-items-total')).toHaveText('共 0 条');
  await expect(detail.getByTestId('period-pending-open-sessions-total')).toHaveText('共 0 条');
  await expect(detail.getByTestId('period-pending-carryover-total')).toHaveText('0 单 · 0 包 / 0.0000 吨');
  await expect(detail.getByTestId('period-records')).toContainText('该月还没有关账记录');
  expect(new URL(page.url()).pathname).toBe('/maintenance');
  await expectNoPageOverflow(page);
  await screenshotWidths(page, 'p5-2-period-classification');
});

test('只有余量待提时提示不阻断：列出单号与包吨，关账按钮可用且关账成功', async ({ page }) => {
  const period = monthsBack(17);
  const plan = await post(page, '/outbound', {
    customerCode: 'DEMO-CUST-1',
    warehouseCode: 'DEMO-WH',
    vehicleNo: 'P5-2-CARRY-01',
    businessDate: periodFirstDay(period),
    backdateConfirmed: true,
    lines: [{ productCode: 'ACR-032', plannedPackages: 2, plannedWeightGrams: 605000 }],
  });
  expect(plan.status()).toBe(200);
  const orderNo = (await plan.json()).data.orderNo as string;

  await openTab(page);
  const row = rowOf(page, period);
  await expect(row.getByTestId('period-unposted')).toHaveText('0');
  await expect(row.getByTestId('period-carryover')).toHaveText('1');
  const detail = page.getByTestId('period-detail');
  await row.click();
  await expect(detail.getByTestId('period-pending-unposted-total')).toHaveText('共 0 条');
  const carryover = detail.getByTestId('period-pending-carryover');
  await expect(carryover).toContainText(orderNo);
  await expect(carryover).toContainText('计划中');
  await expect(detail.getByTestId('period-pending-carryover-total')).toHaveText('1 单 · 2 包 / 0.6050 吨');

  let closes = 0;
  page.on('request', (request) => {
    if (request.method() === 'POST' && request.url().endsWith(`/accounting-periods/${period}/close`)) closes++;
  });
  await closeButton(detail).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('该月还有 1 单余量待提（2 包 / 0.6050 吨）；只提示，不阻断关账。');
  await expectModalFits(page, dialog, { shot: 'g1-close-carryover' });
  const confirm = dialog.getByRole('button', { name: '确认关账', exact: true });
  await expect(confirm).toBeEnabled();
  const closing = page.waitForResponse((response) => response.url().endsWith(`/accounting-periods/${period}/close`));
  await confirm.click();
  expect((await closing).status()).toBe(200);
  expect(closes).toBe(1);
  await expect(page.getByText(`${period} 已关账，关账版本 v1`, { exact: true })).toBeVisible();
  await expect(row.getByTestId('period-status')).toContainText('已关账');
  await expectNoPageOverflow(page);
});

test('本月已发生待入账时关账被拦截：分项列出待确认入库，确认按钮禁用且不发请求', async ({ page }) => {
  const period = monthsBack(18);
  const receipt = await post(page, '/inbound', {
    warehouseCode: 'DEMO-WH',
    ownerCode: 'DEMO-SUPPLIER',
    businessDate: periodFirstDay(period),
    backdateConfirmed: true,
    lines: [{ productCode: 'ACR-032', packages: 1, weightGrams: 302500 }],
  });
  expect(receipt.status()).toBe(200);
  const receiptNo = (await receipt.json()).data.receiptNo as string;

  await openTab(page);
  const row = rowOf(page, period);
  await expect(row.getByTestId('period-unposted')).toHaveText('1');
  await expect(row.getByTestId('period-carryover')).toHaveText('0');
  const detail = page.getByTestId('period-detail');
  await row.click();
  await expect(detail.getByTestId('period-pending-unposted-total')).toHaveText('共 1 条');
  await expect(detail.getByTestId('period-pending-inbound')).toContainText(receiptNo);
  await expect(detail.getByTestId('period-pending-carryover-total')).toHaveText('0 单 · 0 包 / 0.0000 吨');
  await expectNoPageOverflow(page);

  let closes = 0;
  page.on('request', (request) => {
    if (request.method() === 'POST' && request.url().endsWith(`/accounting-periods/${period}/close`)) closes++;
  });
  await closeButton(detail).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('本月还有作业未入账，暂不能关账。请先处理下方列出的单据和作业。');
  await expect(dialog.getByTestId('period-close-pending-unposted')).toContainText(receiptNo);
  await expect(dialog.getByRole('button', { name: '确认关账', exact: true })).toBeDisabled();
  await expectModalFits(page, dialog, { bodyScroll: true, tableScroll: true, shot: 'g1-close-blocked' });
  expect(closes).toBe(0);

  const state = await page.request.get(`/api/v1/accounting-periods/${period}`);
  expect((await state.json()).data.status).toBe('open');
});

test('关账生成版本与记录，重开需原因与勾选确认，再关账保留历史版本', async ({ page }) => {
  const period = monthsBack(19);
  await seedStock({ name: '关账验收商品', packages: 2, tonnes: '0.6050', effectiveDate: periodFirstDay(period) });

  await openTab(page);
  const row = rowOf(page, period);
  await expect(row.getByTestId('period-unposted')).toHaveText('0');
  await expect(row.getByTestId('period-carryover')).toHaveText('0');
  await expect(row.getByTestId('period-version')).toHaveText('—');
  const detail = page.getByTestId('period-detail');
  await row.click();
  await closeButton(detail).click();

  let dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('本次关账将生成关账版本 v1。');
  await expectModalFits(page, dialog, { shot: 'g1-close-confirm' });
  const closing = page.waitForResponse((response) => response.url().endsWith(`/accounting-periods/${period}/close`));
  await dialog.getByRole('button', { name: '确认关账', exact: true }).click();
  expect((await closing).status()).toBe(200);
  await expect(page.getByText(`${period} 已关账，关账版本 v1`, { exact: true })).toBeVisible();
  await expect(row.getByTestId('period-status')).toContainText('已关账');
  await expect(row.getByTestId('period-version')).toHaveText('v1');
  await expect(detail.getByTestId('period-records')).toContainText('合成仓库 2 包 / 0.6050 吨');
  await expect(detail.getByTestId('period-records')).toContainText('v1');

  await reopenButton(detail).click();
  dialog = page.getByRole('dialog');
  const confirmReopen = dialog.getByRole('button', { name: '确认重开', exact: true });
  await expect(confirmReopen).toBeDisabled();
  await expectModalFits(page, dialog, { shot: 'g1-reopen' });
  await dialog.getByLabel('重开原因').fill('补录上月入库单');
  await expect(confirmReopen).toBeDisabled();
  await dialog.getByRole('checkbox').check();
  await expect(confirmReopen).toBeEnabled();
  const reopening = page.waitForResponse((response) => response.url().endsWith(`/accounting-periods/${period}/reopen`));
  await confirmReopen.click();
  expect((await reopening).status()).toBe(200);
  await expect(page.getByText(`${period} 已重开`, { exact: true })).toBeVisible();
  await expect(row.getByTestId('period-status')).toContainText('开启');
  await expect(detail).toContainText('补录上月入库单');

  await expect(closeButton(detail)).toBeVisible();
  await closeButton(detail).click();
  dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('本次关账将生成关账版本 v2。');
  const reclosing = page.waitForResponse((response) => response.url().endsWith(`/accounting-periods/${period}/close`));
  await dialog.getByRole('button', { name: '确认关账', exact: true }).click();
  expect((await reclosing).status()).toBe(200);
  await expect(page.getByText(`${period} 已关账，关账版本 v2`, { exact: true })).toBeVisible();
  const records = detail.getByTestId('period-records');
  await expect(records).toContainText('v2');
  await expect(records).toContainText('v1');
  await expect(records.locator('tbody tr.ant-table-row')).toHaveCount(2);
  await expectNoPageOverflow(page);
});

test('关账冲突返回中文原因，弹窗保留以便重试', async ({ page }) => {
  const period = monthsBack(20);
  await openTab(page);
  await page.route(`**/api/v1/accounting-periods/${period}/close`, (route) =>
    route.fulfill({
      status: 409,
      json: {
        code: 'ACCOUNTING_PERIOD_ALREADY_CLOSED',
        message: '该期间已关账，未重复生成快照',
        data: { period },
        traceId: 'period-conflict',
      },
    }),
  );
  const row = rowOf(page, period);
  await row.click();
  await closeButton(page.getByTestId('period-detail')).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: '确认关账', exact: true }).click();
  await expect(dialog.getByText('该期间已关账，无需重复关账', { exact: true })).toBeVisible();
  await expect(dialog.getByRole('button', { name: /取\s*消/ })).toBeEnabled();
  await page.unroute(`**/api/v1/accounting-periods/${period}/close`);
  await dialog.getByRole('button', { name: /取\s*消/ }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(row.getByTestId('period-status')).toContainText('开启');
  await expectNoPageOverflow(page);
});
