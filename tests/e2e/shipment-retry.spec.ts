import { expect } from '@playwright/test';
import { test } from './list-test';
import { e2eDatabase } from './inventory-helpers';
import { inputShipment, shipmentOrder, shipmentRecords } from './shipment-ui-helpers';

test('B5c-3 发货响应丢失，返回核对再提交保留原键和正文且只扣一次库存', async ({ page }) => {
  const order = await shipmentOrder(page);
  await page.goto(`/outbound/${order.id}`);
  await inputShipment(page, 101, '30');
  await page.getByRole('textbox', { name: '溢发原因 1' }).fill('本车追加');
  const attempts: { key: string | undefined; body: string | null }[] = [];
  await page.route(`**/api/v1/outbound/${order.id}/shipments`, async (route) => {
    if (route.request().method() !== 'POST') return route.continue();
    attempts.push({ key: route.request().headers()['idempotency-key'], body: route.request().postData() });
    const response = await route.fetch();
    expect(response.status()).toBe(200);
    if (attempts.length === 1) return route.abort('connectionreset');
    return route.fulfill({ response });
  });

  await page.getByRole('button', { name: '确认本次发货', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('本车追加');
  await dialog.getByRole('button', { name: '确认发货', exact: true }).click();
  // R1/F25：发货确认写请求连接中断=结果暂时无法确认（不称未保存、不承诺不会重复）；保留原键与正文核对后再提交。
  await expect(dialog.getByText('操作结果暂时无法确认', { exact: true })).toBeVisible();
  await expect(dialog.getByText(/网络连接中断，未收到明确的处理结果/)).toBeVisible();
  await expect(page.getByTestId('status-tag')).toHaveText('已出库', { timeout: 10000 });
  await dialog.getByRole('button', { name: '返回核对', exact: true }).click();
  await page.getByRole('button', { name: '确认本次发货', exact: true }).click();
  await expect(dialog).toContainText('本车追加');
  const retry = dialog.getByRole('button', { name: '确认发货', exact: true });
  await expect(retry).toBeEnabled();
  await expect(retry).not.toHaveClass(/ant-btn-loading/);
  await retry.evaluate((button) => {
    (button as HTMLButtonElement).click();
    (button as HTMLButtonElement).click();
  });
  await expect(dialog).toHaveCount(0);

  expect(attempts).toHaveLength(2);
  expect(attempts[0]!.key).toBeTruthy();
  expect(attempts[1]).toEqual(attempts[0]);
  const records = await shipmentRecords(page, order.id);
  expect(records.items).toHaveLength(1);
  expect(records.effectivePackages).toBe(101);
  const db = e2eDatabase();
  try {
    const stock = await db.get('SELECT packages,weight_tonnes FROM stock_aggregate WHERE product_code=?', [
      order.lines[0]!.productCode,
    ]);
    expect([Number(stock!.packages), Number(stock!.weight_tonnes)]).toEqual([99, 30]);
  } finally {
    await db.close();
  }
});
