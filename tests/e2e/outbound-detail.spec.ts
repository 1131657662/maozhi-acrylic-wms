import { E2E_WEB_ORIGIN } from '../../scripts/e2e-endpoints';
import { expect } from '@playwright/test';
import { test } from './list-test';
import { inputShipment, markNotShipped, sendShipment, shipmentOrder, shipmentRecords } from './shipment-ui-helpers';

const bar = (page: import('@playwright/test').Page) => page.locator('.object-confirm');
const start = (page: import('@playwright/test').Page) =>
  page.getByRole('button', { name: '开始本次发货', exact: true });
const more = (page: import('@playwright/test').Page) =>
  page.getByTestId('document-bottom-actions').getByRole('button', { name: '更多', exact: true });

/**
 * P8-D / P15 出库详情：唯一吸底「开始本次发货」；短关/更正/撤销收进「更多」且不与主操作并排；
 * P15 B 顺序把「本次动作」卡放到商品明细之前（DOM 顺序即键盘顺序）；录入态吸底变「确认本次发货」；
 * 1280/1440 单栏零横滚。
 */
test('P8-D 出库详情唯一吸底开始发货、危险动作进更多、双宽单栏', async ({ page }) => {
  const order = await shipmentOrder(page, true);
  await page.goto(`/outbound/${order.id}`);
  await inputShipment(page, 10, '3');
  await markNotShipped(page, 2, '本趟未装');
  await sendShipment(page);
  await expect(page.getByTestId('status-tag')).toHaveText('部分发货');
  for (const [width, height] of [
    [1440, 900],
    [1280, 800],
  ] as const) {
    await page.setViewportSize({ width, height });
    await page.evaluate(() => window.scrollTo(0, 0));
    await expect(bar(page)).toBeInViewport({ ratio: 1 });
    await expect(bar(page)).toContainText('待发 100 包 · 30.0000 吨');
    await expect(start(page)).toBeInViewport({ ratio: 1 });
    await expect(page.locator('.object-confirm button.ant-btn-primary:visible')).toHaveCount(1);
    // 危险动作不与主操作并排：吸底栏只有开始本次发货；短关/更正默认收起。
    await expect(page.getByRole('button', { name: /短\s*关/ })).toHaveCount(0);
    await expect(page.getByRole('button', { name: '数量更正', exact: true })).toHaveCount(0);
    await expect(page.getByRole('button', { name: '完成发货', exact: true })).toHaveCount(0);
    await expect(more(page)).toBeVisible();
    // 单栏：操作卡与明细同宽同左，页面不横滚；P15 B 顺序要求「本次动作」卡整体在明细之前。
    const geometry = await page.evaluate(() => {
      const rect = (selector: string) => document.querySelector(selector)!.getBoundingClientRect();
      const main = rect('.object-main'),
        dispatch = rect('[data-testid="dispatch-card"]');
      return {
        aligned: Math.abs(main.left - dispatch.left) <= 1,
        width: Math.abs(main.width - dispatch.width) <= 1,
        actionFirst: dispatch.bottom <= main.top + 1,
        overflow: document.documentElement.scrollWidth - innerWidth,
        bar: document.querySelectorAll('.object-confirm').length,
      };
    });
    expect(geometry).toEqual({ aligned: true, width: true, actionFirst: true, overflow: 0, bar: 1 });
    await page.screenshot({
      path: `.local/evidence/inbound-outbound-redesign/outbound-detail-${width}.png`,
      animations: 'disabled',
    });
  }
  // 更多里保留原有二次确认入口，且不占据吸底主操作位。
  await more(page).click();
  const popup = page.locator('.ant-popover:visible');
  await expect(popup).toContainText('更多操作');
  await expect(popup.getByRole('button', { name: /短\s*关/ })).toBeVisible();
  await expect(popup.getByRole('button', { name: /核对撤销误确认|核对并作废/ })).toBeVisible();
  await expect(page.locator('.object-confirm').getByRole('button', { name: '更多', exact: true })).toHaveCount(0);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.getByTestId('dispatch-card').scrollIntoViewIfNeeded();
  await page.screenshot({
    path: '.local/evidence/inbound-outbound-redesign/outbound-detail-more-1440.png',
    animations: 'disabled',
  });
  // 录入态：吸底变确认本次发货，保留计划/已发/待发/本次实发/差异列。
  await start(page).click();
  await expect(popup).toHaveCount(0);
  const entry = page.getByTestId('actual-lines');
  await expect(entry.getByRole('columnheader')).toHaveText([
    '商品',
    '计划包数 / 吨数',
    '已发包数 / 吨数',
    '待发包数 / 吨数',
    '本趟状态',
    '本次实发',
    '差异',
  ]);
  await expect(page.getByRole('button', { name: '确认本次发货', exact: true })).toBeInViewport();
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.screenshot({
    path: '.local/evidence/inbound-outbound-redesign/outbound-detail-entry-1280.png',
    animations: 'disabled',
  });
  await page.getByRole('button', { name: '取消录入', exact: true }).click();
  await expect(start(page)).toBeVisible();
});

/**
 * P8-D 完成发货仅在待发为零时出现：待发不为零时不再渲染禁用占位。
 */
test('P8-D 完成发货仅待发为零时出现', async ({ page }) => {
  const order = await shipmentOrder(page);
  await page.goto(`/outbound/${order.id}`);
  await expect(page.getByRole('button', { name: '完成发货', exact: true })).toHaveCount(0);
  await expect(page.getByText('还有待发，请继续发货或短关', { exact: true })).toHaveCount(0);
  await inputShipment(page, 40, '12');
  await sendShipment(page);
  const records = await shipmentRecords(page, order.id);
  const response = await page.request.patch(`/api/v1/outbound/${order.id}/plan`, {
    headers: { Origin: E2E_WEB_ORIGIN, 'Idempotency-Key': crypto.randomUUID() },
    data: {
      revision: records.revision,
      digest: records.digest,
      plan: { lines: [{ id: order.lines[0]!.id, plannedPackages: 40, plannedWeightGrams: 12000000 }] },
    },
  });
  expect(response.status()).toBe(200);
  await page.reload();
  await expect(page.getByRole('button', { name: '完成发货', exact: true })).toBeVisible();
  await expect(start(page)).toHaveCount(0);
  await expect(bar(page)).toContainText('待发 0 包 · 0.0000 吨');
  await page.getByRole('button', { name: '完成发货', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: '完成发货', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByTestId('status-tag')).toHaveText('已出库');
});

/**
 * T12 / P8 B1 / P15：首屏顺序 = 摘要 → 本次发货（本次动作）→ 明细 → 发货记录，趟次/历史/行余量折叠下移；
 * 开始下一趟/变更计划/结束行待发/短关/更正/撤销不与吸底主操作并排。
 */
test('P8 B1 / P15 出库详情首屏见待发与本次发货，趟次折叠下移', async ({ page }) => {
  const order = await shipmentOrder(page, true);
  await page.goto(`/outbound/${order.id}`);
  await inputShipment(page, 10, '3');
  await markNotShipped(page, 2, '本趟未装');
  await sendShipment(page);
  await expect(page.getByTestId('status-tag')).toHaveText('部分发货');
  for (const [width, height] of [
    [1440, 900],
    [1280, 800],
  ] as const) {
    await page.setViewportSize({ width, height });
    await page.evaluate(() => window.scrollTo(0, 0));
    // 摘要带 + 待发在首屏。
    await expect(page.getByTestId('shipment-metrics')).toBeInViewport({ ratio: 1 });
    await expect(page.getByTestId('shipment-metrics')).toContainText('待发合计');
    // 本次发货卡不再被趟次/历史挤到首屏以下。
    const card = page.getByTestId('dispatch-card');
    await expect(card).toBeInViewport({ ratio: 0.6 });
    await expect(card.getByRole('heading', { name: '本次发货' })).toBeInViewport();
    await expect(card.getByTestId('dispatch-facts')).toContainText('当前待发');
    // 吸底唯一主操作仍在首屏。
    await expect(page.locator('.object-confirm')).toBeInViewport({ ratio: 1 });
    await expect(page.getByRole('button', { name: '开始本次发货', exact: true })).toBeInViewport({ ratio: 1 });
    // 次要/危险动作不与吸底主操作同排：短关/更正/撤销仍在「更多」，趟次动作已下移到首屏外。
    await expect(page.getByRole('button', { name: /短\s*关/ })).toHaveCount(0);
    await expect(page.getByRole('button', { name: '数量更正', exact: true })).toHaveCount(0);
    await expect(page.locator('.object-confirm').getByRole('button', { name: /开始下一趟|变更计划|结束本行待发/ })).toHaveCount(0);
    await expect(page.getByRole('button', { name: '开始下一趟' })).not.toBeInViewport();
    await expect(page.getByRole('button', { name: '变更计划' })).not.toBeInViewport();
    // DOM 顺序（P15 B 顺序）：本次发货（本次动作）→ 明细 → 发货记录 → 趟次；趟次可折叠。
    const ordering = await page.evaluate(() => {
      const rect = (selector: string) => document.querySelector(selector)!.getBoundingClientRect();
      return {
        cardBeforeMain: rect('[data-testid="dispatch-card"]').bottom <= rect('.object-main').top + 1,
        cardToRecords:
          rect('[data-testid="shipment-records-anchor"]').top > rect('[data-testid="dispatch-card"]').top,
        recordsToTrips:
          rect('[data-testid="trip-section"]').top > rect('[data-testid="shipment-records-anchor"]').top,
      };
    });
    expect(ordering).toEqual({ cardBeforeMain: true, cardToRecords: true, recordsToTrips: true });
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({
      path: `.local/evidence/inbound-outbound-redesign/outbound-detail-${width}.png`,
      animations: 'disabled',
    });
    const fold = page.getByTestId('trips-fold');
    await expect(fold).toHaveAttribute('open', '');
    await fold.locator('summary').click();
    await expect(fold).not.toHaveAttribute('open', '');
    await expect(page.getByTestId('trip-section')).toBeHidden();
    await fold.locator('summary').click();
    await expect(page.getByTestId('trip-section')).toBeVisible();
  }
});
