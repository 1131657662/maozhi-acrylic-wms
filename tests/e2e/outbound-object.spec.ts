import { expect } from '@playwright/test';
import { listTime } from '@wms/contracts';
import { test } from './list-test';
import { post } from './inventory-helpers';
import { shipmentOrder, inputShipment, markNotShipped, sendShipment, shipmentRecords } from './shipment-ui-helpers';

test('三行部分发货对象页双宽、批次证据和吸底导航零写入', async ({ page }) => {
  const source = await shipmentOrder(page),
    line = { productCode: source.lines[0]!.productCode, plannedPackages: 10, plannedWeightGrams: 3000000 };
  const created = await post(page, '/outbound', {
    warehouseCode: source.warehouseCode,
    customerCode: source.customerCode,
    vehicleNo: source.vehicleNo,
    lines: [line, line, line],
  });
  expect(created.status()).toBe(200);
  const id = (await created.json()).data.id;
  await page.goto('/outbound/' + id);
  await inputShipment(page, 2, '0.6000');
  await markNotShipped(page, 2, '本趟未装');
  await markNotShipped(page, 3, '本趟未装');
  await sendShipment(page);
  const expected = (await shipmentRecords(page, id)).items[0]!;
  const writes: string[] = [];
  page.on('request', (r) => {
    if (r.method() !== 'GET' && r.url().includes('/api/')) writes.push(r.method());
  });
  for (const [w, h] of [
    [1440, 900],
    [1280, 800],
  ] as const) {
    await page.setViewportSize({ width: w, height: h });
    await page.evaluate(() => window.scrollTo(0, 0));
    await expect(page.getByLabel('出库状态：部分已发')).toBeInViewport();
    await expect(page.getByTestId('object-audit-timeline').locator('time').first()).toHaveCSS('width', '160px');
    await expect(page.locator('.object-header p')).toHaveText('待发 28 包 · 8.4000 吨');
    await expect(page.locator('.object-confirm')).toContainText('待发 28 包 · 8.4000 吨');
    await expect(page.getByRole('button', { name: '开始本次发货', exact: true })).toBeInViewport({ ratio: 1 });
    await expect(page.locator('tfoot').first()).toContainText('计划合计（不扣库）30 包 / 9.0000 吨');
    const geometry = await page.evaluate(() => {
      const rect = (selector: string) => document.querySelector(selector)!.getBoundingClientRect();
      // P5-1：页头下新增趟次与余量区，纵向基准改为该区底部，仍约束单内表格与操作区高度。
      const section = document.querySelector('[data-testid="trip-section"]')?.getBoundingClientRect();
      const base = section?.bottom ?? 0;
      return {
        foot: rect('.object-main tfoot').bottom - base,
        actions: rect('[data-testid="document-bottom-actions"]').bottom - base,
        fold: rect('.receipt-lookups').height,
        overflow: document.documentElement.scrollWidth - innerWidth,
      };
    });
    console.log('OUTBOUND_OBJECT', w, JSON.stringify(geometry));
    await page.screenshot({
      path: '.local/evidence/outbound-detail-object/partial-' + w + '.png',
      animations: 'disabled',
    });
    expect(geometry.foot).toBeLessThanOrEqual(480);
    expect(geometry.actions).toBeLessThanOrEqual(690);
    expect(geometry.fold).toBeLessThanOrEqual(78);
    expect(geometry.overflow).toBe(0);
  }
  const records = page.getByTestId('shipment-records');
  await records.locator('button.ant-table-row-expand-icon').first().click();
  const evidence = records.locator('.ant-table-expanded-row');
  for (const value of [
    expected.operator,
    expected.vehicleNo,
    listTime(expected.shippedAt),
    '第 ' + expected.seq + ' 次发货',
    expected.lines[0]!.productName,
  ])
    await expect(evidence).toContainText(value);
  await page.getByRole('button', { name: '开始本次发货', exact: true }).click();
  await expect(page.getByRole('spinbutton', { name: '本次实发包数 1', exact: true })).toBeVisible();
  expect(writes).toEqual([]);
});

test('批次读取失败保留主单、预检、快照与审计，行内重试恢复实发入口', async ({ page }) => {
  const order = await shipmentOrder(page);
  let fail = true;
  await page.route('**/api/v1/outbound/' + order.id + '/shipments', (route) =>
    fail ? route.fulfill({ status: 503, json: { code: 'UNAVAILABLE', message: '批次读取失败' } }) : route.continue(),
  );
  await page.goto('/outbound/' + order.id);
  await expect(page.getByRole('heading', { name: order.orderNo })).toBeVisible();
  await expect(page.getByRole('region', { name: '关键信息' })).toContainText(order.customerName!);
  await expect(page.locator('.object-information summary')).toBeVisible();
  await expect(page.getByTestId('object-audit-timeline')).toContainText('owner');
  await expect(page.getByTestId('document-bottom-actions')).toBeVisible();
  await expect(page.locator('.object-confirm')).toHaveCount(0);
  const retry = page.locator('.object-main').getByRole('button', { name: '重试', exact: true });
  await expect(retry).toBeVisible();
  const recovered = page.waitForResponse(
    (response) => response.url().endsWith('/outbound/' + order.id + '/shipments') && response.ok(),
  );
  fail = false;
  await retry.click();
  await recovered;
  await expect(page.getByRole('button', { name: '开始本次发货', exact: true })).toBeVisible();
});
