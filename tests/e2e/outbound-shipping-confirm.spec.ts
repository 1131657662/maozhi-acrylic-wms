import { expect, type Page } from '@playwright/test';
import { test } from './list-test';
import { inputShipment, markNotShipped, shipmentOrder, shipmentRecords } from './shipment-ui-helpers';

const dialog = (page: Page) => page.getByRole('dialog');
const confirmButton = (page: Page) => dialog(page).getByRole('button', { name: '确认发货', exact: true });

async function openReview(page: Page) {
  await page.getByRole('button', { name: '确认本次发货', exact: true }).click();
  await expect(dialog(page)).toBeVisible();
}

/**
 * P8-D 发货确认弹窗：840px 逐行表格、四个合计、差异与溢发原因对齐、
 * 只列本次实发与本趟未装行；成功后回阅读态并把焦点放到本次发货记录。
 */
test('P8-D 发货确认 840 逐行表格、差异溢发与成功回读', async ({ page }) => {
  const order = await shipmentOrder(page, true);
  await page.goto(`/outbound/${order.id}`);
  await page.getByRole('button', { name: '开始本次发货', exact: true }).click();
  await page.getByRole('spinbutton', { name: '本次实发包数 1', exact: true }).fill('101');
  await page.getByRole('spinbutton', { name: '本次实发吨数 1', exact: true }).fill('30.3');
  await page.getByRole('textbox', { name: '溢发原因 1' }).fill('客户追加');
  await markNotShipped(page, 2, '上游取消本趟');
  await page.getByRole('button', { name: '确认本次发货', exact: true }).click();
  await expect(dialog(page)).toBeVisible();
  // 840px 弹窗与标题单号。
  await expect.poll(async () => Math.round((await dialog(page).boundingBox())!.width)).toBe(840);
  await expect(dialog(page)).toContainText(`确认本次发货 · ${order.orderNo}`);
  await expect(dialog(page).getByTestId('confirm-subtitle')).toContainText(order.customerName!);
  // 四个合计。
  const totals = dialog(page).getByTestId('confirm-totals');
  for (const label of ['计划合计', '已发合计', '待发合计', '本次实发']) await expect(totals).toContainText(label);
  await expect(totals).toContainText('101 包 / 30.3000 吨');
  // 逐行表格：行/商品型号/待发/本次实发/差异/溢发原因，只列本次实发与本趟未装行。
  const table = dialog(page).getByTestId('confirm-lines');
  await expect(table.getByRole('columnheader')).toHaveText([
    '行',
    '商品 / 型号',
    '待发',
    '本次实发',
    '差异',
    '溢发原因',
  ]);
  const rows = table.locator('tbody tr[data-row-key]');
  await expect(rows).toHaveCount(2);
  await expect(rows.first().locator('td').first()).toHaveText('1');
  await expect(rows.first()).toContainText('+1 包');
  await expect(rows.first()).toContainText('+0.3000 吨');
  await expect(rows.first()).toContainText('溢发原因：客户追加');
  await expect(rows.nth(1)).toContainText('本趟未装');
  await expect(rows.nth(1)).toContainText('上游取消本趟');
  // 不可遮罩关闭。
  await page.mouse.click(4, 4);
  await expect(dialog(page)).toBeVisible();
  for (const width of [1440, 1280]) {
    await page.setViewportSize({ width, height: 960 });
    await page.screenshot({
      path: `.local/evidence/inbound-outbound-redesign/outbound-shipment-confirm-${width}.png`,
      animations: 'disabled',
    });
  }
  await expect(dialog(page).getByTestId('confirm-total-line')).toHaveText(
    '本次：1 行实发，1 行本趟未装，共 101 包 / 30.3000 吨',
  );
  await confirmButton(page).click();
  await expect(dialog(page)).toHaveCount(0);
  // 成功回读态：刷新发货记录，焦点回到本次记录区。
  const records = page.getByTestId('shipment-records');
  await expect(records).toContainText('第 1 次发货');
  await expect
    .poll(async () =>
      page.evaluate(() => Boolean(document.activeElement?.closest('[data-testid="shipment-records-anchor"]'))),
    )
    .toBe(true);
  const saved = await shipmentRecords(page, order.id);
  expect(saved.items).toHaveLength(1);
  expect(saved.items[0]!.lines.map((line) => line.lineDisposition)).toEqual(['shipped', 'not_shipped']);
});

/**
 * P8-D 提交锁：确认发货在响应未回前只允许一次提交（同键重试不重复写）。
 */
test('P8-D 发货确认提交锁只发一次请求', async ({ page }) => {
  const order = await shipmentOrder(page);
  await page.goto(`/outbound/${order.id}`);
  await inputShipment(page, 10, '3');
  let posts = 0;
  await page.route(`**/api/v1/outbound/${order.id}/shipments`, async (route) => {
    if (route.request().method() !== 'POST') return route.continue();
    posts += 1;
    await new Promise((resolve) => setTimeout(resolve, 1200));
    await route.continue();
  });
  await openReview(page);
  await confirmButton(page).click();
  await confirmButton(page)
    .click({ force: true, timeout: 2000 })
    .catch(() => undefined);
  await expect(dialog(page)).toHaveCount(0, { timeout: 15000 });
  expect(posts).toBe(1);
});

/**
 * P8-D 失败保留输入与同键重试：库存不足 409 留在弹窗，返回核对后输入不丢，重试沿用同一幂等键。
 */
test('P8-D 发货确认 409 保留输入与同键重试', async ({ page }) => {
  const order = await shipmentOrder(page);
  await page.goto(`/outbound/${order.id}`);
  await inputShipment(page, 201, '30');
  await page.getByRole('textbox', { name: '溢发原因 1' }).fill('追加装车');
  const keys: string[] = [];
  page.on('request', (request) => {
    if (request.method() === 'POST' && request.url().endsWith('/shipments'))
      keys.push(request.headers()['idempotency-key'] ?? '');
  });
  await openReview(page);
  const first = page.waitForResponse((r) => r.request().method() === 'POST' && r.url().endsWith('/shipments'));
  await confirmButton(page).click();
  expect((await first).status()).toBe(409);
  // R1/F25·F26：库存不足统一业务文案（t13/error-presentation），不再用旧短句。
  await expect(dialog(page)).toContainText(/库存的包数或实重不足/);
  await expect(dialog(page)).toContainText('追加装车');
  await dialog(page).getByRole('button', { name: '返回核对' }).click();
  await expect(page.getByRole('spinbutton', { name: '本次实发包数 1' })).toHaveValue('201');
  expect(keys).toHaveLength(1);
  await page.getByRole('button', { name: '确认本次发货', exact: true }).click();
  await expect(dialog(page)).toBeVisible();
  const second = page.waitForResponse((r) => r.request().method() === 'POST' && r.url().endsWith('/shipments'));
  await confirmButton(page).click();
  expect((await second).status()).toBe(409);
  expect(keys).toHaveLength(2);
  expect(keys[1]).toBe(keys[0]);
  expect((await shipmentRecords(page, order.id)).items).toHaveLength(0);
});
