import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { expect, type Page } from '@playwright/test';
import {
  ACCOUNT_TEXT,
  backdateThreshold,
  detailSchema,
  periodFirstDay,
  periodOf,
  shanghaiToday,
  shiftPeriod,
  statementDetailSchema,
  tripDateCorrectionHistorySchema,
  tripListSchema,
  type Detail,
} from '@wms/contracts';
import { E2E_WEB_ORIGIN } from '../../scripts/e2e-endpoints';
import { insertStockCell } from '../../scripts/stock-fixture';
import { e2eDatabase, screenshotWidths } from './inventory-helpers';
import { p51Get, p51Send, p51Stock } from './p5-1-helpers';
import { signInAs } from './session';
import { test } from './list-test';

const WAREHOUSE = 'DEMO-WH';
const OWNER = 'DEMO-SUPPLIER';
const OWNER_NAME = '合成货主';
const CUSTOMER = 'DEMO-CUST-1';

const periodBack = (offset: number) => shiftPeriod(periodOf(shanghaiToday()), -offset);
const dayOf = (period: string, day = 15) => `${period}-${String(day).padStart(2, '0')}`;

async function product(name: string, ownerCode = OWNER): Promise<string> {
  const db = e2eDatabase();
  try {
    const code = `P52-${randomUUID().slice(0, 8)}`;
    await db.run(
      `INSERT INTO master_products(code,name,active,source_kind,created_at,updated_at,origin_kind,inventory_eligible,owner_code)
       VALUES(?,?,1,'erp-product',UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),'legacy',1,?)`,
      [code, name, ownerCode],
    );
    await insertStockCell(db, { warehouseCode: WAREHOUSE, ownerCode, productCode: code, packages: 200, tonnes: '60.0000' });
    return code;
  } finally {
    await db.close();
  }
}

async function createOrder(
  page: Page,
  input: {
    ownerCode?: string;
    businessDate: string;
    vehicleNo: string;
    lines: Array<{ productCode: string; plannedPackages: number; plannedWeightGrams: number }>;
  },
): Promise<Detail> {
  const response = await p51Send(page, 'POST', '/outbound', {
    warehouseCode: WAREHOUSE,
    customerCode: CUSTOMER,
    ownerCode: input.ownerCode ?? OWNER,
    vehicleNo: input.vehicleNo,
    businessDate: input.businessDate,
    ...(input.businessDate < backdateThreshold(shanghaiToday()) ? { backdateConfirmed: true } : {}),
    lines: input.lines,
  });
  expect(response.status(), await response.text()).toBe(200);
  return detailSchema.parse((await response.json()).data);
}

async function startTrip(page: Page, orderId: string): Promise<void> {
  const detail = detailSchema.parse((await (await p51Get(page, `/outbound/${orderId}`)).json()).data);
  const response = await p51Send(page, 'POST', `/outbound/${orderId}/trips`, {
    revision: detail.revision,
    digest: detail.digest,
  });
  expect(response.status(), await response.text()).toBe(200);
}

async function confirmTrip(
  page: Page,
  orderId: string,
  businessDate: string,
  lines: Array<Record<string, unknown>>,
): Promise<void> {
  const detail = detailSchema.parse((await (await p51Get(page, `/outbound/${orderId}`)).json()).data);
  const response = await p51Send(page, 'POST', `/outbound/${orderId}/shipments`, {
    revision: detail.revision,
    digest: detail.digest,
    businessDate,
    ...(businessDate < backdateThreshold(shanghaiToday()) ? { backdateConfirmed: true } : {}),
    lines,
  });
  expect(response.status(), await response.text()).toBe(200);
}

async function twoTripOrder(page: Page, period: string, vehicleNo: string) {
  const first = await product('P5-2 对账商品甲');
  const second = await product('P5-2 对账商品乙');
  const order = await createOrder(page, {
    businessDate: dayOf(period),
    vehicleNo,
    lines: [
      { productCode: first, plannedPackages: 20, plannedWeightGrams: 6_000_000 },
      { productCode: second, plannedPackages: 10, plannedWeightGrams: 3_000_000 },
    ],
  });
  await startTrip(page, order.id);
  await confirmTrip(page, order.id, dayOf(period), [
    { lineId: order.lines[0]!.id, lineDisposition: 'shipped', actualPackages: 10, actualWeightGrams: 3_000_000 },
    { lineId: order.lines[1]!.id, lineDisposition: 'not_shipped' },
  ]);
  await startTrip(page, order.id);
  await confirmTrip(page, order.id, dayOf(period), [
    { lineId: order.lines[0]!.id, lineDisposition: 'shipped', actualPackages: 10, actualWeightGrams: 3_000_000 },
    { lineId: order.lines[1]!.id, lineDisposition: 'shipped', actualPackages: 10, actualWeightGrams: 3_000_000 },
  ]);
  return { order, products: [first, second] };
}

async function oneTripOrder(page: Page, period: string, vehicleNo: string, packages = 10) {
  const code = await product(`P5-2 单趟 ${vehicleNo}`);
  const order = await createOrder(page, {
    businessDate: dayOf(period),
    vehicleNo,
    lines: [{ productCode: code, plannedPackages: packages, plannedWeightGrams: packages * 300_000 }],
  });
  await startTrip(page, order.id);
  await confirmTrip(page, order.id, dayOf(period), [
    {
      lineId: order.lines[0]!.id,
      lineDisposition: 'shipped',
      actualPackages: packages,
      actualWeightGrams: packages * 300_000,
    },
  ]);
  return { order, productCode: code };
}

async function generateByApi(page: Page, period: string, ownerCode = OWNER, mode: 'original' | 'correction' = 'original', reason?: string) {
  const response = await p51Send(page, 'POST', '/statements/generate', {
    period,
    ownerCode,
    mode,
    ...(reason ? { reason } : {}),
  });
  expect(response.status(), await response.text()).toBe(200);
  return (await response.json()).data.items[0] as { statementId: string; statementNo: string; version: number };
}

test('P5-2 路由/侧栏 IA：只新增货主对账单一个入口，详情隐藏，计数与规格一致', async ({ page }) => {
  test.setTimeout(90_000);
  const routes = readFileSync('apps/web/config/routes.ts', 'utf8');
  // P12 后 40 path / 15 hideInMenu / 23 侧栏 / 报表 7 项（新增 /system/accounts）。
  expect(routes.match(/\bpath:/g) ?? []).toHaveLength(40);
  expect(routes.match(/hideInMenu: true/g) ?? []).toHaveLength(15);

  await page.goto('/inbound');
  const side = page.locator('aside.ant-layout-sider');
  await expect(side).toBeVisible({ timeout: 60_000 });
  // P12-6：默认只展开当前组；打开报表分析后验证 7 个报表入口（总计 23 项由 routes 断言覆盖）。
  await expect(side.locator('.ant-menu a:visible')).toHaveCount(2);
  const reports = side.getByText('报表分析', { exact: true });
  await expect(reports).toBeVisible();
  await reports.click();
  await expect(side.locator('.ant-menu a:visible')).toHaveCount(9);
  const statementLink = side.getByRole('link', { name: '货主对账单', exact: true });
  await expect(statementLink).toBeVisible();
  for (const name of ['出入库明细', '收发存汇总', '库存库龄', '周转率', '盘点差异', '货主对账单'])
    await expect(side.getByRole('link', { name, exact: true })).toBeVisible();
  await statementLink.click();
  await expect(page).toHaveURL('/statements');
  await expect(page.getByTestId('statement-page-title')).toContainText('货主对账单');
  await expect(page.locator('.ant-tabs')).toHaveCount(0);
  await expect(page.getByText('报表中心', { exact: true })).toHaveCount(0);
  await expect(side.getByRole('link', { name: '对账单详情', exact: true })).toHaveCount(0);
  await screenshotWidths(page, 'p5-2-statements-empty');
});

test('P5-2 月单列表/详情/版本链/原版重印：出库多趟合计、停用前历史名称与按生成时内容重印', async ({ page }) => {
  test.setTimeout(120_000);
  const period = periodBack(1);
  const { order } = await twoTripOrder(page, period, 'P52-01');

  await page.goto(`/statements?period=${period}`);
  await page.getByRole('button', { name: '生成月单', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('货主', { exact: true }).click();
  await page.locator('.ant-select-dropdown:visible .ant-select-item-option').filter({ hasText: OWNER_NAME }).first().click();
  const generated = page.waitForResponse(
    (response) => response.url().endsWith('/statements/generate') && response.request().method() === 'POST',
  );
  await dialog.getByRole('button', { name: '生成月单', exact: true }).click();
  const response = await generated;
  expect(response.status()).toBe(200);
  const outcome = (await response.json()).data.items[0] as { statementId: string; statementNo: string };
  await page.waitForURL(`/statements/${outcome.statementId}`);

  await page.goto(`/statements?period=${period}`);
  const row = page.getByRole('row').filter({ hasText: outcome.statementNo });
  await expect(row).toContainText(OWNER_NAME);
  await expect(row).toContainText('原版');
  await expect(row.getByTestId('statement-version')).toHaveText('第 1 版');
  await expect(row.getByTestId('statement-outbound-total')).toHaveText('30 包 / 9.0000 吨');
  await screenshotWidths(page, 'p5-2-statements-list');

  await row.getByRole('link', { name: outcome.statementNo, exact: true }).click();
  await page.waitForURL(`/statements/${outcome.statementId}`);
  await expect(page.getByTestId('statement-header')).toContainText(OWNER_NAME);
  await expect(page.getByTestId('statement-header')).toContainText(period);
  await expect(page.getByTestId('statement-summary')).toContainText('30 包 / 9.0000 吨');
  await expect(page.getByTestId('statement-version-chain')).toContainText('第 1 版');
  await expect(page.getByTestId('statement-lines').locator('tbody tr.ant-table-row')).toHaveCount(3);
  await expect(page.getByTestId('statement-lines')).toContainText('P52-01');
  await expect(page.getByTestId('statement-lines')).toContainText('第 1 趟');
  await expect(page.getByTestId('statement-lines')).toContainText('第 2 趟');
  await expect(page.getByTestId('statement-changes')).toHaveCount(0);
  await screenshotWidths(page, 'p5-2-statements-detail');

  const printed = page.waitForResponse(
    (response) => response.url().endsWith(`/statements/${outcome.statementId}/print`) && response.request().method() === 'POST',
  );
  await page.getByRole('button', { name: /^重\s*印$/ }).click();
  expect((await printed).status()).toBe(200);
  const print = page.getByTestId('statement-print');
  await expect(print).toContainText(outcome.statementNo);
  await expect(print).toContainText(OWNER_NAME);
  await expect(print).toContainText('30 包 / 9.0000 吨');
  await screenshotWidths(page, 'p5-2-statements-print');
  await page.setViewportSize({ width: 1440, height: 960 });
  await page.emulateMedia({ media: 'print' });
  await expect(print.getByRole('columnheader', { name: '包数' }).first()).toBeVisible();
  await expect(print.getByRole('columnheader', { name: '吨数' }).first()).toBeVisible();
  await expect(print).toContainText('9.0000');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
  await page.screenshot({
    path: '.local/evidence/p5-2-statements-print-media-1440.png',
    fullPage: true,
    animations: 'disabled',
  });
  await page.emulateMedia({ media: 'screen' });
  await page.getByRole('dialog').getByRole('button', { name: /^关\s*闭$/ }).last().click();

  // 改货主名后，v1 重印仍按生成时名称展示。
  const db = e2eDatabase();
  try {
    await db.run("UPDATE master_owners SET name='对账改名后货主' WHERE code=?", [OWNER]);
    await page.reload();
    await expect(page.getByTestId('statement-header')).toContainText(OWNER_NAME);
    const reprint = page.getByRole('button', { name: /重\s*印/ });
    await expect(reprint).toBeEnabled();
    await reprint.click();
    await expect(page.getByTestId('statement-print')).toContainText(OWNER_NAME);
    await page.getByRole('dialog').getByRole('button', { name: /^关\s*闭$/ }).last().click();
  } finally {
    await db.run("UPDATE master_owners SET name=? WHERE code=?", [OWNER_NAME, OWNER]);
    await db.close();
  }
});

test('P5-2 趟级更正 + 更正版：只动该趟，v1 保持原样，v2 附差异并可从版本链回看', async ({ page }) => {
  test.setTimeout(120_000);
  const period = periodBack(2);
  const day = dayOf(period, 15);
  const { order, products } = await twoTripOrder(page, period, 'P52-02');
  const beforeStock = await p51Stock(page, products);
  const original = await generateByApi(page, period);
  const today = shanghaiToday();

  await page.goto(`/outbound/${order.id}`);
  const history = page.getByTestId('trip-history');
  const secondTrip = history.locator('tbody tr[data-row-key]').filter({ hasText: '第 2 趟' });
  await secondTrip.getByRole('button', { name: '更正本趟业务日期', exact: true }).click();
  const drawer = page.getByRole('dialog');
  await expect(drawer).toContainText(day);
  await drawer.getByLabel('新业务日期', { exact: true }).click();
  await page.locator('.ant-picker-dropdown:visible').getByText('今天', { exact: true }).click();
  await drawer.getByLabel('更正原因', { exact: true }).fill('客户要求改到本月提走');
  await screenshotWidths(page, 'p5-2-trip-date-drawer');
  const corrected = page.waitForResponse(
    (response) => response.url().includes(`/outbound/${order.id}/trips/`) && response.url().endsWith('/date-corrections') && response.request().method() === 'POST',
  );
  await drawer.getByRole('button', { name: '提交更正', exact: true }).click();
  expect((await corrected).status()).toBe(200);
  await expect(drawer).toHaveCount(0);
  expect(await p51Stock(page, products)).toEqual(beforeStock);

  const trips = tripListSchema.parse((await (await p51Get(page, `/outbound/${order.id}/trips`)).json()).data);
  const first = trips.items.find((trip) => trip.tripNo === 1)!;
  const second = trips.items.find((trip) => trip.tripNo === 2)!;
  const firstHistory = tripDateCorrectionHistorySchema.parse(
    (await (await p51Get(page, `/outbound/${order.id}/trips/${first.id}/date-corrections`)).json()).data,
  );
  const secondHistory = tripDateCorrectionHistorySchema.parse(
    (await (await p51Get(page, `/outbound/${order.id}/trips/${second.id}/date-corrections`)).json()).data,
  );
  expect(firstHistory.effectiveBusinessDate).toBe(day);
  expect(firstHistory.records).toHaveLength(0);
  expect(secondHistory.effectiveBusinessDate).toBe(today);
  expect(secondHistory.records).toHaveLength(1);

  await page.goto(`/statements/${original.statementId}`);
  await page.getByRole('button', { name: '生成更正版', exact: true }).click();
  const correction = page.getByRole('dialog');
  await correction.getByLabel('更正原因', { exact: true }).fill('第 2 趟改到本月，重出 11 月月单');
  const generated = page.waitForResponse(
    (response) => response.url().endsWith('/statements/generate') && response.request().method() === 'POST',
  );
  await correction.getByRole('button', { name: '生成更正版', exact: true }).click();
  const generatedResponse = await generated;
  expect(generatedResponse.status()).toBe(200);
  const currentId = (await generatedResponse.json()).data.items[0].statementId as string;
  await page.waitForURL(`/statements/${currentId}`);
  expect(currentId).not.toBe(original.statementId);
  await expect(page.getByTestId('statement-header')).toContainText('更正版');
  await expect(page.getByTestId('statement-header')).toContainText('第 2 版');
  await expect(page.getByTestId('statement-lines').locator('tbody tr.ant-table-row')).toHaveCount(1);
  await expect(page.getByTestId('statement-changes')).toContainText('删除');
  await expect(page.getByTestId('statement-changes')).toContainText('-10 包 / -3.0000 吨');
  await page.getByRole('button', { name: /第 1 版/ }).click();
  await page.waitForURL(`/statements/${original.statementId}`);
  await expect(page.getByTestId('statement-lines').locator('tbody tr.ant-table-row')).toHaveCount(3);
  await expect(page.getByTestId('statement-lines')).toContainText(day);
  await page.getByRole('button', { name: /^重\s*印$/ }).click();
  const print = page.getByTestId('statement-print');
  await expect(print).toContainText(day);
  await expect(print.getByText(today, { exact: true })).toHaveCount(0);
});

test('P5-2 权限：operator 只读，页面无生成/更正入口，写请求返回中文 403', async ({ page }) => {
  const period = periodBack(1);
  const statement = await generateByApi(page, period);
  const username = `p52-op-${randomUUID().slice(0, 8)}`;
  const password = 'Operator-password-123';
  const created = await page.request.post('/api/v1/accounts', {
    headers: { Origin: E2E_WEB_ORIGIN },
    data: { username, displayName: '对账单只读仓管员', password, role: 'operator' },
  });
  expect(created.status()).toBe(200);
  await page.context().clearCookies();
  await signInAs(page, username, password);

  await page.goto(`/statements?period=${period}`);
  await expect(page.getByRole('button', { name: '生成月单', exact: true })).toHaveCount(0);
  await page.goto('/statements?period=2020-01');
  await expect(page.getByText('暂无货主对账单。月单由管理员生成后在此查看。', { exact: true })).toBeVisible();
  await page.goto(`/statements/${statement.statementId}`);
  await expect(page.getByTestId('statement-header')).toContainText(OWNER_NAME);
  await expect(page.getByRole('button', { name: '生成更正版', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^重\s*印$/ })).toBeEnabled();

  const generate = await page.request.post('/api/v1/statements/generate', {
    headers: { Origin: E2E_WEB_ORIGIN, 'Idempotency-Key': randomUUID() },
    data: { period, ownerCode: OWNER, mode: 'original' },
  });
  expect(generate.status()).toBe(403);
  expect((await generate.json()).message).toBe(ACCOUNT_TEXT.roleDenied);
});

test('P5-2 多趟整单 422、单趟隔离与已关账 409：其他趟/库存不变，关账月仍可重印月单', async ({ page }) => {
  test.setTimeout(120_000);
  // FL-17/FL-18：periodBack(3) 被 business-date.spec 的 pending inbound RK-20260905-001 占用；
  // periodBack(14) 无其他 spec 使用，且比 period-close 的 monthsBack(16..20) 目标月份更晚，
  // 避免 P5-2 已确认流水计入 period-close 目标月末快照。
  const period = periodBack(14);
  const day = dayOf(period, 15);
  const { order, products } = await twoTripOrder(page, period, 'P52-03');
  const beforeStock = await p51Stock(page, products);
  const statement = await generateByApi(page, period);

  const documentLevel = await p51Send(page, 'POST', `/outbound/${order.id}/date-corrections`, {
    afterDate: dayOf(period, 16),
    reason: '整单更正验收',
    expectedRevision: 0,
  });
  expect(documentLevel.status()).toBe(422);
  const rejected = await documentLevel.json();
  expect(rejected.code).toBe('TRIP_LEVEL_DATE_CORRECTION_REQUIRED');
  expect(rejected.message).toContain('请按趟更正');
  const db = e2eDatabase();
  try {
    const count = await db.get('SELECT COUNT(*) AS total FROM outbound_trip_date_corrections WHERE order_id=?', [order.id]);
    expect(Number(count?.total)).toBe(0);
    const document = await db.get('SELECT COUNT(*) AS total FROM document_date_corrections WHERE document_id=?', [order.id]);
    expect(Number(document?.total)).toBe(0);
  } finally {
    await db.close();
  }

  await page.goto(`/outbound/${order.id}`);
  await expect(page.getByTestId('multi-trip-date-hint')).toContainText('按趟更正');
  await expect(page.getByTestId('date-correction-panel').getByRole('button', { name: '更多', exact: true })).toHaveCount(0);

  const history = page.getByTestId('trip-history');
  const firstTrip = history.locator('tbody tr[data-row-key]').filter({ hasText: '第 1 趟' });
  await firstTrip.getByRole('button', { name: '更正本趟业务日期', exact: true }).click();
  const drawer = page.getByRole('dialog');
  await drawer.getByLabel('新业务日期', { exact: true }).fill(dayOf(period, 20));
  await drawer.getByLabel('新业务日期', { exact: true }).press('Enter');
  await drawer.getByLabel('更正原因', { exact: true }).fill('只更正第 1 趟');
  const backdate = drawer.getByRole('checkbox', { name: /我确认回填/ });
  if (await backdate.count()) await backdate.check();
  const corrected = page.waitForResponse((response) => response.url().endsWith('/date-corrections') && response.request().method() === 'POST');
  await drawer.getByRole('button', { name: '提交更正', exact: true }).click();
  expect((await corrected).status()).toBe(200);
  await expect(drawer).toHaveCount(0);
  expect(await p51Stock(page, products)).toEqual(beforeStock);
  const trips = tripListSchema.parse((await (await p51Get(page, `/outbound/${order.id}/trips`)).json()).data);
  const first = trips.items.find((trip) => trip.tripNo === 1)!;
  const second = trips.items.find((trip) => trip.tripNo === 2)!;
  const firstHistory = tripDateCorrectionHistorySchema.parse(
    (await (await p51Get(page, `/outbound/${order.id}/trips/${first.id}/date-corrections`)).json()).data,
  );
  const secondHistory = tripDateCorrectionHistorySchema.parse(
    (await (await p51Get(page, `/outbound/${order.id}/trips/${second.id}/date-corrections`)).json()).data,
  );
  expect(firstHistory.effectiveBusinessDate).toBe(dayOf(period, 20));
  expect(secondHistory.effectiveBusinessDate).toBe(day);

  const closed = await p51Send(page, 'POST', `/accounting-periods/${period}/close`, {});
  expect(closed.status(), await closed.text()).toBe(200);
  await page.goto(`/outbound/${order.id}`);
  const closedRow = page
    .getByTestId('trip-history')
    .locator('tbody tr[data-row-key]')
    .filter({ hasText: '第 2 趟' });
  await closedRow.getByRole('button', { name: '更正本趟业务日期', exact: true }).click();
  const closedDrawer = page.getByRole('dialog');
  await closedDrawer.getByLabel('新业务日期', { exact: true }).fill(dayOf(period, 21));
  await closedDrawer.getByLabel('新业务日期', { exact: true }).press('Enter');
  await closedDrawer.getByLabel('更正原因', { exact: true }).fill('关账后更正应被拦截');
  const closedBackdate = closedDrawer.getByRole('checkbox', { name: /我确认回填/ });
  if (await closedBackdate.count()) await closedBackdate.check();
  const blocked = page.waitForResponse((response) => response.url().endsWith('/date-corrections') && response.request().method() === 'POST');
  await closedDrawer.getByRole('button', { name: '提交更正', exact: true }).click();
  expect((await blocked).status()).toBe(409);
  await expect(closedDrawer.getByTestId('trip-date-error')).toContainText('已关账');
  await closedDrawer.getByRole('button', { name: /^取\s*消$/ }).click();

  const detail = statementDetailSchema.parse(
    (await (await p51Get(page, `/statements/${statement.statementId}`)).json()).data,
  );
  expect(detail.statementNo).toBe(statement.statementNo);
  const reprint = await p51Send(page, 'POST', `/statements/${statement.statementId}/print`, {});
  expect(reprint.status()).toBe(200);
  await p51Send(page, 'POST', `/accounting-periods/${period}/reopen`, { reason: '验收收尾重开', confirm: true });
});

test('P5-2 停用货主：显式筛选仍可查历史并重印，新生成/更正返回中文 422', async ({ page }) => {
  test.setTimeout(120_000);
  const period = periodBack(4);
  const name = `停用货主验收-${randomUUID().slice(0, 6)}`;
  const created = await page.request.post('/api/v1/master/owners', {
    headers: { Origin: E2E_WEB_ORIGIN },
    data: { name },
  });
  expect(created.status()).toBe(200);
  const owner = (await created.json()).data as { code: string; name: string };
  const statement = await generateByApi(page, period, owner.code);
  const deactivated = await page.request.patch(`/api/v1/master/owners/${owner.code}`, {
    headers: { Origin: E2E_WEB_ORIGIN },
    data: { active: false },
  });
  expect(deactivated.status()).toBe(200);
  try {
    await page.goto(`/statements?period=${period}`);
    await page.getByLabel('货主', { exact: true }).click();
    const dropdown = page.locator('.ant-select-dropdown:visible').first();
    // 全量套件累计 owner 可能超过目录首屏；用选择器自带搜索定位本次夹具，避免虚拟列表未渲染底部项。
    await page.getByLabel('货主', { exact: true }).fill(name);
    await expect(dropdown.locator('.ant-select-item-option').filter({ hasText: name })).toHaveCount(0);
    await dropdown.getByRole('checkbox', { name: '显示停用货主' }).check();
    const option = dropdown.locator('.ant-select-item-option').filter({ hasText: name });
    await expect(option).toBeVisible();
    await option.click();
    await page.getByRole('button', { name: /^查\s*询$/ }).click();
    const row = page.getByRole('row').filter({ hasText: statement.statementNo });
    await expect(row).toContainText(name);
    await row.getByRole('link', { name: statement.statementNo, exact: true }).click();
    await expect(page.getByTestId('statement-header')).toContainText(name);
    await expect(page.getByRole('button', { name: '生成更正版', exact: true })).toBeDisabled();
    const printed = page.waitForResponse((response) => response.url().endsWith('/print') && response.request().method() === 'POST');
    await page.getByRole('button', { name: /^重\s*印$/ }).click();
    expect((await printed).status()).toBe(200);
    await expect(page.getByTestId('statement-print')).toContainText(name);
    await page.getByRole('dialog').getByRole('button', { name: /^关\s*闭$/ }).last().click();

    const denied = await p51Send(page, 'POST', '/statements/generate', {
      period,
      ownerCode: owner.code,
      mode: 'correction',
      reason: '停用后更正应被拒绝',
    });
    expect(denied.status()).toBe(422);
    expect((await denied.json()).message).toContain('货主已停用');
  } finally {
    await page.request.patch(`/api/v1/master/owners/${owner.code}`, {
      headers: { Origin: E2E_WEB_ORIGIN },
      data: { active: true },
    });
  }
});
