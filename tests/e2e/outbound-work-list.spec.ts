import { expect, type Page } from '@playwright/test';
import { test } from './list-test';
import {
  activeBarcodes,
  addWorkItem,
  inventoryFingerprint,
  itemInput,
  readWorkList,
  startWorkSession,
  stockedWorkOrder,
  workListShot,
  workOrder,
} from './work-list-helpers';
import { inputShipment, sendShipment } from './shipment-ui-helpers';
import { e2eDatabase } from './inventory-helpers';

const PANEL = '[data-testid="outbound-work-list"]';

/** P5-1 同货主同包跨单唯一：本文件的临时作业项/条码事实不得污染后续 spec。 */
async function clearActiveClaims() {
  const db = e2eDatabase();
  try {
    await db.run(
      "UPDATE outbound_work_items SET status='revoked',ended_at=UTC_TIMESTAMP(3),revoke_reason='e2e cleanup' WHERE status='active'",
    );
    await db.run(
      "UPDATE outbound_pending_items SET status='revoked',revoked_at=UTC_TIMESTAMP(3),revoke_reason='e2e cleanup' WHERE status IN ('pending','assigned')",
    );
    await db.run('UPDATE scan_facts SET revoked_at=COALESCE(revoked_at,UTC_TIMESTAMP(3)) WHERE revoked_at IS NULL');
  } finally {
    await db.close();
  }
}

test.beforeAll(clearActiveClaims);
test.afterEach(clearActiveClaims);

test('P4-1 作业清单：手输条码与无条码件重加入，整单保存后重开核对，库存始终不扣', async ({ page }) => {
  const order = await workOrder(page);
  const before = await inventoryFingerprint();
  await page.goto('/outbound/' + order.id);
  await expect(page.locator(PANEL)).toBeVisible();
  await expect(page.locator(PANEL)).toContainText('这里只登记本趟装车情况。请在网页核对实发数量并确认发货，确认后才扣库存。');
  await expect(page.getByTestId('work-list-summary')).toContainText('本次有效：0 项');
  await addBarcode(page, 'DEMO-032-11', true);
  await addWeight(page, '305.5', 1);
  await expect(page.getByTestId('work-list-staging')).toContainText('暂存：新增 2、撤回 0、换包 0');
  await save(page);
  await expect(page.getByTestId('work-list-summary')).toContainText('本次有效：2 项 · 2 件 · 0.6080 吨');
  await reload(page);
  await expect(page.getByTestId('work-list-summary')).toContainText('本次有效：2 项 · 2 件 · 0.6080 吨');
  const list = await readWorkList(page, order.id);
  expect(list.summary).toMatchObject({ itemCount: 2, packages: 2, weightGrams: 608_000 });
  expect(activeBarcodes(list)).toEqual(['DEMO-032-11', '无条码 305500']);
  expect(await inventoryFingerprint()).toEqual(before);
  await workListShot(page, 'entry');
});

test('P4-1 作业清单：PDA 登记 A/C，Web 换 A 为 B；痕迹可查、重开为 B/C、A 晚到不复活', async ({ page }) => {
  const order = await workOrder(page);
  const session = await startWorkSession(page, order.id);
  const first = await itemInput(page, order.id, { barcode: 'DEMO-032-21' });
  expect((await addWorkItem(page, order.id, session.id, first)).status).toBe(200);
  const second = await itemInput(page, order.id, { barcode: 'DEMO-032-12' });
  expect((await addWorkItem(page, order.id, session.id, second)).status).toBe(200);
  const seeded = await readWorkList(page, order.id);
  const replaced = seeded.items.find((item) => item.barcode === 'DEMO-032-21')!;
  await page.goto('/outbound/' + order.id);
  await expect(page.getByTestId('work-list-items')).toContainText('条码 DEMO-032-21');
  await page.getByRole('button', { name: '换包 条码 DEMO-032-21' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('原项：条码 DEMO-032-21');
  await dialog.getByRole('searchbox', { name: '包装条码' }).fill('DEMO-032-22');
  await dialog.getByRole('button', { name: '从目录找包' }).click();
  await expect(dialog).toContainText('参考重量 320.0 千克');
  await dialog.getByRole('button', { name: '确认换包' }).click();
  await expect(page.getByTestId('work-list-staging')).toContainText('暂存：新增 0、撤回 0、换包 1');
  await save(page);
  await expect(page.getByTestId('work-list-summary')).toContainText('本次有效：2 项 · 2 件 · 0.6175 吨');
  const history = page.getByTestId('work-list-history');
  await history.getByText('变更痕迹（1）').click();
  await expect(history).toContainText('条码 DEMO-032-21');
  await expect(history).toContainText('已被替换');
  await expect(history).toContainText('已换为 条码 DEMO-032-22');
  await page.reload();
  await expect(page.getByTestId('work-list-summary')).toContainText('本次有效：2 项');
  const afterReload = await readWorkList(page, order.id);
  expect(activeBarcodes(afterReload)).toEqual(['DEMO-032-12', 'DEMO-032-22']);
  expect(afterReload.items.find((item) => item.id === replaced.id)!.status).toBe('replaced');
  const late = await addWorkItem(
    page,
    order.id,
    session.id,
    await itemInput(page, order.id, { barcode: 'DEMO-032-21', clientKey: replaced.clientKey ?? undefined }),
  );
  expect(late.status).toBe(200);
  expect(late.result!.outcome).toBe('not_active');
  const afterLate = await readWorkList(page, order.id);
  expect(activeBarcodes(afterLate)).toEqual(['DEMO-032-12', 'DEMO-032-22']);
  expect(afterLate.items.filter((item) => item.barcode === 'DEMO-032-21')).toHaveLength(1);
  await workListShot(page, 'replace');
});

test('P4-1 作业清单：无条码 305.5 换 306.0，撤回任意项并保留操作人时间痕迹', async ({ page }) => {
  const order = await workOrder(page);
  await page.goto('/outbound/' + order.id);
  await addWeight(page, '305.5', 1);
  await addBarcode(page, 'DEMO-032-31');
  await save(page);
  await page.getByRole('button', { name: '移除 条码 DEMO-032-31' }).click();
  await page.getByRole('button', { name: '确认移除' }).click();
  await expect(page.getByTestId('work-list-staging')).toContainText('暂存：新增 0、撤回 1、换包 0');
  await save(page);
  await expect(page.getByTestId('work-list-summary')).toContainText('本次有效：1 项 · 1 件 · 0.3055 吨');
  await page.getByRole('button', { name: '换包 无条码 305.5 千克 × 1 件' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('spinbutton', { name: '具体单件净重（千克）' }).fill('306.0');
  await dialog.getByRole('button', { name: '确认换包' }).click();
  await save(page);
  await expect(page.getByTestId('work-list-summary')).toContainText('本次有效：1 项 · 1 件 · 0.3060 吨');
  const history = page.getByTestId('work-list-history');
  await history.getByText('变更痕迹（2）').click();
  await expect(history).toContainText('已撤回');
  await expect(history).toContainText('已被替换');
  await expect(history).toContainText('已换为 无条码 306.0 千克 × 1 件');
  await expect(history).toContainText('owner');
  const list = await readWorkList(page, order.id);
  expect(activeBarcodes(list)).toEqual(['无条码 306000']);
  expect(list.items.filter((item) => item.status === 'revoked')).toHaveLength(1);
  expect(list.items.filter((item) => item.status === 'replaced')).toHaveLength(1);
  await history.scrollIntoViewIfNeeded();
  await page.screenshot({ path: '.local/evidence/work-list/traces-history.png', animations: 'disabled' });
  await workListShot(page, 'traces');
});

test('P4-1 作业清单：其他端先修改导致整单保存 409，暂存保留并可刷新核对', async ({ page }) => {
  const order = await workOrder(page);
  const session = await startWorkSession(page, order.id);
  const first = await itemInput(page, order.id, { barcode: 'DEMO-032-31' });
  expect((await addWorkItem(page, order.id, session.id, first)).status).toBe(200);
  await page.goto('/outbound/' + order.id);
  await expect(page.getByTestId('work-list-items')).toContainText('条码 DEMO-032-31');
  const second = await itemInput(page, order.id, { barcode: 'DEMO-032-32' });
  expect((await addWorkItem(page, order.id, session.id, second)).status).toBe(200);
  await page.getByRole('button', { name: '移除 条码 DEMO-032-31' }).click();
  await page.getByRole('button', { name: '确认移除' }).click();
  const response = page.waitForResponse((r) => r.request().method() === 'POST' && r.url().includes('/save'));
  await page.getByRole('button', { name: '保存作业' }).click();
  expect((await response).status()).toBe(409);
  await expect(page.locator(PANEL)).toContainText('作业清单已被其他端修改，请刷新核对后再保存');
  await expect(page.getByTestId('work-list-staging')).toContainText('暂存：新增 0、撤回 1、换包 0');
  // R1/F25：页内错误条与全局通知同源同句（两处均保留）；此处限定到作业清单面板内的提示，避免 strict mode 选中通知节点。
  await page.locator(PANEL).getByText('作业清单已被其他端修改，请刷新核对后再保存').scrollIntoViewIfNeeded();
  for (const width of [1440, 1280]) {
    await page.setViewportSize({ width, height: 960 });
    await page.screenshot({ path: `.local/evidence/work-list/conflict-${width}.png`, animations: 'disabled' });
  }
  const refreshed = page.waitForResponse((r) => r.request().method() === 'GET' && r.url().includes('/work-list'));
  await page.getByRole('button', { name: '刷新到最新清单' }).click();
  await refreshed;
  await expect(page.getByTestId('work-list-staging')).toContainText('暂存：无变更');
  await expect(page.locator(PANEL)).not.toContainText('作业清单已被其他端修改');
  await expect(page.getByTestId('work-list-items')).toContainText('条码 DEMO-032-32');
  const list = await readWorkList(page, order.id);
  expect(list.summary.itemCount).toBe(2);
  expect(list.session!.version).toBe(2);
  await workListShot(page, 'conflict-cleared');
});

test('P4-1 作业清单：发货后只读，保留有效项但不再提供加入/移除/保存入口', async ({ page }) => {
  const { order, barcode } = await stockedWorkOrder(page);
  await page.goto('/outbound/' + order.id);
  // P24 §12.2：按包/吨行不接受按件重桶选择；本用例用目录已映射包装条码加入 1 项。
  await addBarcode(page, barcode);
  await save(page);
  await inputShipment(page, 1, '0.3055');
  await sendShipment(page);
  await expect(page.getByTestId('status-tag')).toHaveText('部分发货');
  const panel = page.locator(PANEL);
  // P5-1：首趟确认后单据进入部分发货，下一趟仍可在本单继续作业。
  await expect(panel).not.toContainText('作业清单只读');
  await inputShipment(page, 9, '2.6945');
  await sendShipment(page);
  await expect(page.getByTestId('status-tag')).toHaveText('已出库');
  await expect(panel).toContainText('作业清单只读');
  await expect(panel.getByRole('button', { name: /加入本次作业|移除|换包|保存作业/ })).toHaveCount(0);
  await expect(page.getByTestId('work-list-summary')).toContainText('本次有效：1 项');
  const list = await readWorkList(page, order.id);
  expect(list.summary.itemCount).toBe(1);
  await panel.scrollIntoViewIfNeeded();
  await page.screenshot({ path: '.local/evidence/work-list/readonly.png', animations: 'disabled' });
});

async function addBarcode(page: Page, barcode: string, shot = false) {  await page.getByRole('button', { name: '加入本次作业 第 1 行' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('searchbox', { name: '包装条码' }).fill(barcode);
  await dialog.getByRole('button', { name: '从目录找包' }).click();
  await expect(dialog).toContainText('目录已找到该包');
  if (shot) await page.screenshot({ path: '.local/evidence/work-list/dialog-barcode.png', animations: 'disabled' });
  await dialog.getByRole('button', { name: '加入清单' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
}

async function addWeight(page: Page, kilograms: string, count: number) {
  await page.getByRole('button', { name: '加入本次作业 第 1 行' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('radio', { name: '无条码，填写单件重量和件数' }).check();
  await dialog.getByRole('spinbutton', { name: '具体单件净重（千克）' }).fill(kilograms);
  await dialog.getByRole('spinbutton', { name: '件数' }).fill(String(count));
  await dialog.getByRole('button', { name: '加入清单' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
}

async function save(page: Page) {
  const response = page.waitForResponse((r) => r.request().method() === 'POST' && r.url().includes('/save'));
  await page.getByRole('button', { name: '保存作业' }).click();
  expect((await response).status()).toBe(200);
  await expect(page.getByText('作业清单已保存').first()).toBeVisible();
}

async function reload(page: Page) {
  const response = page.waitForResponse((r) => r.request().method() === 'GET' && r.url().includes('/work-list'));
  await page.getByRole('button', { name: '重开核对' }).click();
  await response;
}
