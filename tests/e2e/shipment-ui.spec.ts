import { E2E_WEB_ORIGIN } from '../../scripts/e2e-endpoints';
import { expect } from '@playwright/test';
import { test } from './list-test';
import { post, screenshotWidths } from './inventory-helpers';
import {
  shipmentOrder,
  inputShipment,
  markNotShipped,
  setLineDisposition,
  sendShipment,
  shipmentRecords,
  shipmentDialogScreenshots,
  openDetailMore,
} from './shipment-ui-helpers';

test('B5c-3 三次人工发货后短关，保留记录和未发证据', async ({ page }) => {
  const order = await shipmentOrder(page);
  await page.goto(`/outbound/${order.id}`);
  // P8-D：完成发货只在待发为零时出现，未发完时吸底只有开始本次发货。
  await expect(page.getByRole('button', { name: '完成发货', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: '开始本次发货', exact: true })).toBeVisible();
  for (const amount of [40, 30, 20]) {
    await inputShipment(page, amount, String(amount * 0.3));
    if (amount === 40) {
      await screenshotWidths(page, 'b5c-3-visual-entry');
      await expect(page.getByTestId('actual-lines')).toContainText(/−60 包\s*−18\.0000 吨（欠发）/);
      for (const width of [1440, 1280]) {
        await page.setViewportSize({ width, height: 960 });
        await page
          .getByTestId('actual-lines')
          .locator('.ant-table-content')
          .evaluate((element) => {
            element.scrollLeft = element.scrollWidth;
          });
        await page.screenshot({
          path: `.local/evidence/b5c-3-visual-entry-difference-${width}.png`,
          fullPage: true,
          animations: 'disabled',
        });
      }
    }
    await sendShipment(page);
    await expect(page.getByText('部分发货', { exact: true }).first()).toBeVisible();
    await expect(page.locator('button.ant-btn-primary:visible')).toHaveCount(1);
  }
  // P8-D：短关收进「更多」，仍需二次确认。
  await openDetailMore(page);
  await page.getByRole('button', { name: /短\s*关/, exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: '确认短关', exact: true }).click();
  await expect(dialog.getByText('请填写短关原因', { exact: true })).toBeVisible();
  await dialog.getByLabel('短关原因', { exact: true }).fill('客户取消剩余数量');
  await expect(dialog.getByText('请填写短关原因', { exact: true })).toHaveCount(0);
  await shipmentDialogScreenshots(page, 'b5c-3-short-close');
  await dialog.getByRole('button', { name: '确认短关', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  const records = await shipmentRecords(page, order.id);
  expect(records.items.map((item) => item.packages)).toEqual([40, 30, 20]);
  expect([records.effectivePackages, records.remainingPackages, records.shortClosure?.packages]).toEqual([90, 0, 10]);
  await expect(page.locator('.object-header p')).toHaveText('短关时未发 10 包 · 3.0000 吨');
  await expect(page.getByLabel('出库状态：已短关')).toBeVisible();
  await expect(page.getByRole('button', { name: '开始本次发货', exact: true })).toHaveCount(0);
});

test('B5c-3 四态实发：空白不补零、未装行保留本趟记录、溢发原因复核', async ({ page }) => {
  const order = await shipmentOrder(page, true);
  await page.goto(`/outbound/${order.id}`);
  await page.getByRole('button', { name: '开始本次发货', exact: true }).click();
  await expect(page.getByRole('button', { name: '确认本次发货', exact: true })).toBeDisabled();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.getByRole('spinbutton', { name: '本次实发包数 1', exact: true }).fill('101');
  await page.getByRole('spinbutton', { name: '本次实发吨数 1', exact: true }).fill('30.3');
  await markNotShipped(page, 2, '上游取消本趟');
  await expect(page.getByTestId('actual-lines')).toContainText(/\+1 包\s*\+0\.3000 吨（溢发）/);
  await page.getByRole('button', { name: '确认本次发货', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByText('溢发原因必填', { exact: true })).toBeVisible();
  expect((await shipmentRecords(page, order.id)).items).toHaveLength(0);
  await page.getByRole('textbox', { name: '溢发原因 1' }).fill('客户追加');
  await page.getByRole('button', { name: '确认本次发货', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('本次：1 行实发，1 行本趟未装，共 101 包 / 30.3000 吨');
  await expect(dialog).toContainText('+1 包 / +0.3000 吨（溢发）');
  await expect(dialog).toContainText('溢发原因：客户追加');
  await expect(dialog).toContainText('本趟未装');
  await expect(dialog).toContainText('上游取消本趟');
  await shipmentDialogScreenshots(page, 'b5c-3-visual-confirm');
  await dialog.getByRole('button', { name: '确认发货', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  const records = await shipmentRecords(page, order.id);
  expect(records.items).toHaveLength(1);
  expect(records.items[0]!.lines.map((line) => line.packages)).toEqual([101, 0]);
  expect(records.items[0]!.lines.map((line) => line.lineDisposition)).toEqual(['shipped', 'not_shipped']);
  expect(records.items[0]!.lines[1]!.notShippedReason).toBe('上游取消本趟');
  expect(records.remainingPackages).toBe(10);
  await page.getByTestId('shipment-records').locator('button.ant-table-row-expand-icon').first().click();
  await expect(page.getByTestId('shipment-records')).toContainText('本趟未装');
});

test('B5c-3 改计划归零后显式完成，不新增发货记录', async ({ page }) => {
  const order = await shipmentOrder(page);
  await page.goto(`/outbound/${order.id}`);
  await inputShipment(page, 40, '12');
  await sendShipment(page);
  const records = await shipmentRecords(page, order.id);
  const response = await page.request.patch(`/api/v1/outbound/${order.id}/plan`, {
    headers: { Origin: E2E_WEB_ORIGIN, 'Idempotency-Key': crypto.randomUUID() },
    data: {
      revision: records.revision,
      digest: records.digest,
      plan: {
        lines: [{ id: order.lines[0]!.id, plannedPackages: 40, plannedWeightGrams: 12000000 }],
      },
    },
  });
  expect(response.status()).toBe(200);
  await page.reload();
  await expect(page.getByRole('button', { name: '完成发货', exact: true })).toBeEnabled();
  await page.getByRole('button', { name: '完成发货', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: '完成发货', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByText('已出库', { exact: true }).first()).toBeVisible();
  expect((await shipmentRecords(page, order.id)).items).toHaveLength(1);
});

test('B5c-3 连续两次发满自动结单', async ({ page }) => {
  const order = await shipmentOrder(page);
  await page.goto(`/outbound/${order.id}`);
  for (const amount of [40, 60]) {
    await inputShipment(page, amount, String(amount * 0.3));
    await sendShipment(page);
  }
  await expect(page.getByText('已出库', { exact: true }).first()).toBeVisible();
  await expect(page.getByRole('button', { name: '开始本次发货', exact: true })).toHaveCount(0);
  const records = await shipmentRecords(page, order.id);
  expect([records.effectivePackages, records.remainingPackages, records.remainingWeightGrams]).toEqual([100, 0, 0]);
  const blocked = await post(page, `/outbound/${order.id}/shipments`, {
    revision: records.revision,
    digest: records.digest,
    lines: [{ lineId: order.lines[0]!.id, actualPackages: 1, actualWeightGrams: 300000 }],
  });
  expect(blocked.status()).toBe(409);
});

test('P5-0 A1/A2 空白不补零：只填包数或只填吨数均 422，表单保留可补齐', async ({ page }) => {
  test.setTimeout(90000);
  const order = await shipmentOrder(page);
  await page.goto(`/outbound/${order.id}`);
  await page.getByRole('button', { name: '开始本次发货', exact: true }).click();
  const confirm = page.getByRole('button', { name: '确认本次发货', exact: true });
  const packages = page.getByRole('spinbutton', { name: '本次实发包数 1', exact: true });
  const tonnes = page.getByRole('spinbutton', { name: '本次实发吨数 1', exact: true });

  await packages.fill('1');
  await expect(page.getByTestId('shipment-review-bar')).toContainText('共 数量待补');
  await expect(page.getByTestId('shipment-review-bar')).not.toContainText('0.0000');
  await confirm.click();
  let dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('数量待补');
  // P8-D：弹窗顶部新增单据合计（计划/已发/待发），「空白不补零」只约束本次合计行。
  await expect(dialog.getByTestId('confirm-total-line')).not.toContainText('0.0000');
  await expect(dialog).not.toContainText('确认后将扣减库存');
  await expect(dialog).toContainText('补齐后才会扣减库存');
  await screenshotWidths(page, 'p5-0-blank-summary');
  let response = page.waitForResponse((r) => r.request().method() === 'POST' && r.url().endsWith('/shipments'));
  await dialog.getByRole('button', { name: '确认发货', exact: true }).click();
  expect((await response).status()).toBe(422);
  // R1/F25·F26：ACTUAL_QUANTITY_INCOMPLETE 统一呈现为“实发数量需要核对”+明确补全指引（空白不是 0）。
  await expect(dialog).toContainText('实发数量需要核对');
  await expect(dialog).toContainText('实发包数与重量需要同时填写（空白不是 0），本次操作未执行。请补全后再提交。');
  await expect(dialog).toContainText('第 1 行');
  expect((await shipmentRecords(page, order.id)).items).toHaveLength(0);
  await dialog.getByRole('button', { name: '返回核对' }).click();
  await expect(packages).toHaveValue('1');
  await expect(tonnes).toHaveValue('');

  await packages.fill('');
  await tonnes.fill('0.3');
  await expect(page.getByTestId('shipment-review-bar')).toContainText('共 数量待补');
  await expect(page.getByTestId('shipment-review-bar')).not.toContainText('0.0000');
  await confirm.click();
  dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('数量待补');
  await expect(dialog.getByTestId('confirm-total-line')).not.toContainText('0.0000');
  response = page.waitForResponse((r) => r.request().method() === 'POST' && r.url().endsWith('/shipments'));
  await dialog.getByRole('button', { name: '确认发货', exact: true }).click();
  expect((await response).status()).toBe(422);
  await expect(dialog).toContainText('实发数量需要核对');
  await expect(dialog).toContainText('实发包数与重量需要同时填写（空白不是 0），本次操作未执行。请补全后再提交。');
  expect((await shipmentRecords(page, order.id)).items).toHaveLength(0);
  await dialog.getByRole('button', { name: '返回核对' }).click();

  await packages.fill('1');
  await confirm.click();
  await page.getByRole('dialog').getByRole('button', { name: '确认发货', exact: true }).click();
  await expect(page.getByText('部分发货', { exact: true }).first()).toBeVisible();
  const records = await shipmentRecords(page, order.id);
  expect(records.items[0]!.lines[0]!.lineDisposition).toBe('shipped');
  expect([records.items[0]!.lines[0]!.packages, records.items[0]!.lines[0]!.weightGrams]).toEqual([1, 300000]);
});

test('P5-0 A3/A4 待补重量不能整车确认，未装行保留 0/0 记录且只扣实发行', async ({ page }) => {
  test.setTimeout(120000);
  const order = await shipmentOrder(page, true);
  await page.goto(`/outbound/${order.id}`);
  await page.getByRole('button', { name: '开始本次发货', exact: true }).click();
  await page.getByRole('spinbutton', { name: '本次实发包数 1', exact: true }).fill('10');
  await page.getByRole('spinbutton', { name: '本次实发吨数 1', exact: true }).fill('3');
  await setLineDisposition(page, 2, '待补重量');
  await expect(page.getByTestId('shipment-review-bar')).toContainText('还有 1 行待补重量、尚无记录或数量未补齐');
  for (const width of [1440, 1280]) {
    await page.setViewportSize({ width, height: 960 });
    const row = page.getByTestId('actual-lines').locator('tbody tr[data-row-key]').nth(1);
    const stateCell = row.locator('td').nth(4);
    const selected = stateCell.getByText('待补重量', { exact: true }).filter({ visible: true });
    await expect(selected).toBeVisible();
    const [cellBox, selectedBox] = await Promise.all([stateCell.boundingBox(), selected.boundingBox()]);
    expect(selectedBox!.width).toBeLessThanOrEqual(cellBox!.width);
    const hint = stateCell.getByText(/已装但数量未补齐/);
    const hintBox = await hint.boundingBox();
    expect(hintBox!.x).toBeGreaterThanOrEqual(cellBox!.x - 1);
    expect(hintBox!.x + hintBox!.width).toBeLessThanOrEqual(cellBox!.x + cellBox!.width + 1);
    expect(hintBox!.width).toBeLessThanOrEqual(cellBox!.width);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({
      path: `.local/evidence/p5-0-four-state-pending-${width}.png`,
      fullPage: true,
      animations: 'disabled',
    });
  }
  await page.getByRole('button', { name: '确认本次发货', exact: true }).click();
  let dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('还有 1 行待补重量、尚无记录或数量未补齐');
  const blocked = page.waitForResponse((r) => r.request().method() === 'POST' && r.url().endsWith('/shipments'));
  await dialog.getByRole('button', { name: '确认发货', exact: true }).click();
  expect((await blocked).status()).toBe(422);
  await expect(dialog).toContainText('第 2 行');
  await expect(dialog).toContainText('待补重量');
  expect((await shipmentRecords(page, order.id)).items).toHaveLength(0);
  await dialog.getByRole('button', { name: '返回核对' }).click();
  await expect(page.getByRole('spinbutton', { name: '本次实发包数 1', exact: true })).toHaveValue('10');

  await setLineDisposition(page, 2, '实发');
  await page.getByRole('spinbutton', { name: '本次实发包数 2', exact: true }).fill('1');
  await page.getByRole('spinbutton', { name: '本次实发吨数 2', exact: true }).fill('0.3');
  await page.getByRole('button', { name: '确认本次发货', exact: true }).click();
  dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: '确认发货', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByText('部分发货', { exact: true }).first()).toBeVisible();
  const records = await shipmentRecords(page, order.id);
  expect(records.items[0]!.lines.map((line) => line.lineDisposition)).toEqual(['shipped', 'shipped']);
  expect(records.items[0]!.lines.map((line) => line.packages)).toEqual([10, 1]);

  await page.getByRole('button', { name: '开始本次发货', exact: true }).click();
  await markNotShipped(page, 1, '本车已发完');
  await markNotShipped(page, 2, '本车已发完');
  await expect(page.getByText('本次没有实发行，不能整车确认；全部未装请使用短关。', { exact: true })).toBeVisible();
});
