import { expect } from '@playwright/test';
import { test } from './list-test';
import { inputShipment, sendShipment, shipmentOrder, shipmentRecords } from './shipment-ui-helpers';
import { e2eDatabase, post } from './inventory-helpers';

test('U07 双宽首屏核对、批次展开与部分发货改计划', async ({ page }) => {
  const order = await shipmentOrder(page, true);
  await page.goto('/outbound/' + order.id);
  await inputShipment(page, 10, '3');
  await page.getByRole('spinbutton', { name: '本次实发包数 2' }).fill('11');
  await page.getByRole('spinbutton', { name: '本次实发吨数 2' }).fill('3');
  await page.getByRole('textbox', { name: '溢发原因 2' }).fill('客户追加一包');
  for (const [width, height] of [
    [1440, 900],
    [1280, 800],
  ] as const) {
    await page.setViewportSize({ width, height });
    await page.evaluate(() => window.scrollTo(0, 0));
    const first = page.getByTestId('actual-lines').locator('tbody tr[data-row-key]').first();
    // P5-1 adds the trips/line-balance sections above the detail table; scroll the row into the viewport.
    await first.scrollIntoViewIfNeeded();
    for (const col of [1, 2, 3, 4]) await expect(first.locator('td').nth(col)).toBeInViewport();
    await expect(page.getByTestId('shipment-review-bar')).toContainText('本次：2 行实发，共 21 包 / 6.0000 吨');
    const button = page.getByRole('button', { name: '确认本次发货', exact: true });
    await expect(button).toBeInViewport({ ratio: 1 });
    expect(
      await button.evaluate((el) => {
        const r = el.getBoundingClientRect();
        return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
      }),
    ).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
    await page.screenshot({ path: `.local/evidence/outbound-detail-c/entry-${width}.png`, animations: 'disabled' });
  }
  const audit = page.waitForResponse((r) => r.url().includes('/objects/outbound/' + order.id) && r.ok());
  await sendShipment(page);
  await audit;
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect(page.getByTestId('status-tag')).toHaveText('部分发货');
  await expect(page.getByTestId('status-tag')).toBeInViewport();
  await expect(page.getByTestId('shipment-metrics')).toBeInViewport({ ratio: 1 });
  const batch = (await shipmentRecords(page, order.id)).items[0]!;
  const records = page.getByTestId('shipment-records');
  await records.locator('button.ant-table-row-expand-icon').first().click();
  const lines = records.locator('.ant-table-expanded-row tbody tr[data-row-key]');
  await expect(lines).toHaveCount(batch.lines.length);
  for (const [i, line] of batch.lines.entries()) {
    const quantity = (n: number, g: number) => n + ' 包 / ' + (g / 1000000).toFixed(4) + ' 吨';
    await expect(lines.nth(i).locator('td')).toHaveText([
      line.productName,
      quantity(line.packages, line.weightGrams),
      quantity(line.effectivePackages, line.effectiveWeightGrams),
      line.overageReason || '—',
    ]);
  }
  await page.getByRole('link', { name: '编辑计划' }).click();
  // P15-C：第 2 行已发 11 包 > 计划 10 包，进入编辑即按有效已发给下限提示，唯一主操作禁用。
  const notice = page.locator('.plan-partial-notice');
  await expect(notice).toContainText('第 2 行计划不得低于有效已发 11 包');
  const save = page.getByRole('button', { name: '保存修改' });
  await expect(save).toBeDisabled();
  await page.getByLabel('计划包数', { exact: true }).first().fill('110');
  await expect(save).toBeDisabled();
  await page.getByLabel('计划包数', { exact: true }).nth(1).fill('11');
  await expect(notice).toContainText('按新计划试算（未提交本单）');
  await expect(save).toBeEnabled();
  await save.click();
  await expect(page.getByTestId('shipment-metrics')).toContainText('121 包');
});

test('U07 库存不足留在确认弹窗且整笔回滚', async ({ page }) => {
  const order = await shipmentOrder(page);
  await page.goto('/outbound/' + order.id);
  await inputShipment(page, 201, '30');
  await page.getByRole('textbox', { name: '溢发原因 1' }).fill('追加装车');
  await page.getByRole('button', { name: '确认本次发货', exact: true }).click();
  const modal = page.getByRole('dialog');
  const result = page.waitForResponse((r) => r.request().method() === 'POST' && r.url().endsWith('/shipments'));
  await modal.getByRole('button', { name: '确认发货', exact: true }).click();
  expect((await result).status()).toBe(409);
  // R1/F25·F26：INSUFFICIENT_STOCK 统一为“库存不足”标题 + 核对可用库存的明确下一步，不直出旧原文。
  await expect(modal).toContainText('库存不足');
  await expect(modal).toContainText('当前库存的包数或实重不足，本次操作未执行。请核对可用库存后调整本次数量。');
  await expect(modal).toContainText('追加装车');
  await modal.getByRole('button', { name: '返回核对' }).click();
  await expect(page.getByRole('spinbutton', { name: '本次实发包数 1' })).toHaveValue('201');
  expect((await shipmentRecords(page, order.id)).items).toHaveLength(0);
  const db = e2eDatabase();
  try {
    const stock = await db.get('SELECT packages,weight_tonnes FROM stock_aggregate WHERE product_code=?', [
      order.lines[0]!.productCode,
    ]);
    expect([Number(stock!.packages), Number(stock!.weight_tonnes)]).toEqual([200, 60]);
  } finally {
    await db.close();
  }
});

test('U07 主读失败保留已知单号、来源返回与重试', async ({ page }) => {
  const order = await shipmentOrder(page);
  const list = '/outbound?keyword=' + encodeURIComponent(order.orderNo);
  await page.goto(list);
  const detail = '**/api/v1/outbound/' + order.id;
  await page.route(detail, (r) => r.fulfill({ status: 503, contentType: 'application/json', body: '{}' }));
  await page.getByRole('link', { name: order.orderNo, exact: true }).click();
  await expect(page.getByRole('heading', { name: order.orderNo })).toBeVisible();
  await expect(page.getByRole('link', { name: /返回出库列表/ })).toHaveAttribute('href', list);
  await expect(page.getByRole('button', { name: '开始本次发货' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^重\s*试$/ })).toBeVisible();
  await page.unroute(detail);
  await page.getByRole('button', { name: /^重\s*试$/ }).click();
  await expect(page.getByTestId('shipment-metrics')).toBeVisible();
});

test('U07 另一会话发满后收起未提交的旧录入', async ({ page }) => {
  const order = await shipmentOrder(page);
  await page.goto('/outbound/' + order.id);
  await inputShipment(page, 1, '0.3');
  const posted = await post(page, '/outbound/' + order.id + '/shipments', {
    revision: order.revision,
    digest: order.digest,
    lines: [{ lineId: order.lines[0]!.id, actualPackages: 100, actualWeightGrams: 30000000 }],
  });
  expect(posted.status()).toBe(200);
  await expect(page.getByTestId('status-tag')).toHaveText('已出库', { timeout: 10000 });
  await expect(page.getByRole('button', { name: '确认本次发货', exact: true })).toHaveCount(0);
  expect((await shipmentRecords(page, order.id)).items).toHaveLength(1);
});
