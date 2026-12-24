import { expect, type Locator, type Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { detailSchema } from '@wms/contracts';
import { test } from './list-test';
import { e2eDatabase, inventoryCell, post } from './inventory-helpers';
import { addV1Fixture } from '../../apps/api/tests/catalog-fixture';

/**
 * O3b 后段（OVR-8 后段）：
 * - A7 显示方案设置 880 Modal→Drawer：Drawer（非 Modal）、多段配置/实时预览/权限入口、应用即时生效、干净 Esc 回焦；
 *   脏关闭：Esc/X 先确认「有未保存的修改」；继续编辑保留改动；放弃才关且重开回到原值；显式入口不被拦。
 * - A20 清空已选：锚定 Popconfirm「清空已选？」；Esc/取消不写且保留已选并回焦；确认「清空已选」才清、零库存/后端写入。
 * - A21 清点工作台撤回最近计数：锚定 Popconfirm「撤销这条清点记录」；Esc/取消不写并回焦；确认「确认撤销」走原 DELETE（带幂等键）且计数回退、抽屉仍在。
 */

const displayDrawer = (page: Page) => page.locator('.ant-drawer:visible').filter({ has: page.getByTestId('stock-display-settings') });

async function modalSettled(dialog: Locator) {
  await expect
    .poll(async () =>
      dialog.evaluate((element) => {
        const style = getComputedStyle(element);
        const settledTransform = style.transform === 'none' || style.transform === 'matrix(1, 0, 0, 1, 0, 0)';
        return style.opacity === '1' && settledTransform;
      }),
    )
    .toBe(true);
}

async function drawerSettled(page: Page) {
  await expect
    .poll(async () =>
      displayDrawer(page)
        .locator('.ant-drawer-content-wrapper')
        .evaluate((element) => {
          const style = getComputedStyle(element);
          return style.transform === 'none' || style.transform === 'matrix(1, 0, 0, 1, 0, 0)';
        }),
    )
    .toBe(true);
}

test('O3b A7 显示方案设置：Drawer 880（无 Modal）保留多段配置/实时预览/权限入口/滚动；应用即时生效；干净 Esc 回焦', async ({
  page,
}) => {
  test.setTimeout(180000);
  await page.goto('/stock/query?pageSize=20');
  await expect(page.getByTestId('stock-list')).toBeVisible({ timeout: 90000 });
  const trigger = page.getByTestId('stock-display-open');
  await trigger.click();
  const settings = page.getByTestId('stock-display-settings');
  await expect(settings).toBeVisible();
  const drawer = displayDrawer(page);
  await expect(drawer).toHaveCount(1);
  await drawerSettled(page);
  await expect(drawer).toContainText('显示列与分行设置');
  // 不再以 Modal 渲染。
  await expect(page.locator('.ant-modal-container').filter({ has: settings })).toHaveCount(0);
  // 880 宽 Drawer。
  const box = await drawer.locator('.ant-drawer-content-wrapper').boundingBox();
  expect(Math.round(box?.width ?? 0)).toBe(880);
  // 多段配置与权限入口可见。
  for (const label of ['按货主显示方案（服务端）', '库存与并排核对', '客户库存图', '实时预览', '显示项', '一行代表什么']) {
    await expect(drawer).toContainText(label);
  }
  await expect(drawer.getByTestId('stock-display-preview-row').first()).toBeVisible({ timeout: 30000 });
  await expect(page.getByTestId('stock-display-save-common')).toBeVisible();
  await expect(page.getByTestId('stock-display-apply-temp')).toBeVisible();
  await expect(page.getByTestId('stock-display-save-common')).toBeInViewport();
  await page.screenshot({
    path: '.local/evidence/overlay-rectification/o3b-a7-display-drawer-1440.png',
    animations: 'disabled',
  });
  // 1280×800：宽度仍为 880，Drawer 主体可滚动、footer 关键入口可见。
  await page.setViewportSize({ width: 1280, height: 800 });
  await drawerSettled(page);
  const narrowBox = await drawer.locator('.ant-drawer-content-wrapper').boundingBox();
  expect(Math.round(narrowBox?.width ?? 0)).toBe(880);
  const bodyMetrics = await drawer.locator('.ant-drawer-body').evaluate((el) => ({
    scrollHeight: el.scrollHeight,
    clientHeight: el.clientHeight,
  }));
  expect(bodyMetrics.scrollHeight).toBeGreaterThan(bodyMetrics.clientHeight);
  await expect(page.getByTestId('stock-display-apply-temp')).toBeInViewport();
  await page.screenshot({
    path: '.local/evidence/overlay-rectification/o3b-a7-display-drawer-1280.png',
    animations: 'disabled',
  });
  await page.setViewportSize({ width: 1440, height: 960 });

  // 显式「应用」：切换显示项后立即生效并关闭，不弹未保存确认。
  const column = settings.getByRole('checkbox', { name: '最近变动' });
  const before = await column.isChecked();
  await settings.getByText('最近变动', { exact: true }).click();
  await expect(column).toBeChecked({ checked: !before });
  await page.getByTestId('stock-display-apply-temp').click();
  await expect(settings).toBeHidden();
  await expect(page.getByRole('dialog').filter({ hasText: '有未保存的修改' })).toHaveCount(0);
  const expectedShown = !before;
  await expect
    .poll(() => (new URL(page.url()).searchParams.get('show') ?? '').includes('lastMovement'))
    .toBe(expectedShown);
  if (expectedShown) await expect(page.getByRole('columnheader', { name: '最近变动', exact: true })).toBeVisible();

  // 无修改再次打开：Esc 直接关闭且焦点回到触发按钮，不出现未保存确认。
  await trigger.click();
  await expect(settings).toBeVisible();
  await drawerSettled(page);
  await page.keyboard.press('Escape');
  await expect(settings).toBeHidden();
  await expect(page.getByRole('dialog').filter({ hasText: '有未保存的修改' })).toHaveCount(0);
  await expect(trigger).toBeFocused();
});

test('O3b A7 显示方案 Drawer 脏关闭：Esc/X 先确认，继续编辑保留改动，放弃才关且重开还原，不再走 Modal', async ({
  page,
}) => {
  test.setTimeout(180000);
  await page.goto('/stock/query?pageSize=20');
  await expect(page.getByTestId('stock-list')).toBeVisible({ timeout: 90000 });
  const trigger = page.getByTestId('stock-display-open');
  await trigger.click();
  const settings = page.getByTestId('stock-display-settings');
  await expect(settings).toBeVisible();
  const drawer = displayDrawer(page);
  await drawerSettled(page);
  const column = settings.getByRole('checkbox', { name: '最近变动' });
  const before = await column.isChecked();
  await settings.getByText('最近变动', { exact: true }).click();
  await expect(column).toBeChecked({ checked: !before });

  // Esc 触发脏确认（hook Modal）。
  await page.keyboard.press('Escape');
  const confirm = page.getByRole('dialog').filter({ hasText: '有未保存的修改' });
  await expect(confirm).toBeVisible();
  await expect(confirm).toContainText('本次显示方案调整与预览设置都不会保留');
  await expect(confirm).toContainText('继续编辑可留在本窗口');
  await expect(page.locator('.ant-modal-container').filter({ has: settings })).toHaveCount(0);
  await modalSettled(confirm);
  await page.screenshot({
    path: '.local/evidence/overlay-rectification/o3b-a7-dirty-confirm-1440.png',
    animations: 'disabled',
  });
  // 继续编辑：Drawer 与已改选择保留。
  await confirm.getByRole('button', { name: '继续编辑', exact: true }).click();
  await expect(confirm).toBeHidden();
  await expect(settings).toBeVisible();
  await expect(column).toBeChecked({ checked: !before });

  // 再次 X 关闭 → 仍先确认；放弃修改后才真正关闭。
  await drawer.locator('.ant-drawer-close').click();
  await expect(confirm).toBeVisible();
  await confirm.getByRole('button', { name: '放弃修改', exact: true }).click();
  await expect(confirm).toBeHidden();
  await expect(settings).toBeHidden();
  await expect(page.getByTestId('stock-display-settings')).toHaveCount(0);

  // 重开：被放弃的改动不保留，回到原值。
  await trigger.click();
  await expect(settings).toBeVisible();
  await drawerSettled(page);
  await expect(settings.getByRole('checkbox', { name: '最近变动' })).toBeChecked({ checked: before });
  // 无修改 Esc 可直接关（无确认），焦点回到触发按钮。
  await page.keyboard.press('Escape');
  await expect(settings).toBeHidden();
  await expect(page.getByRole('dialog').filter({ hasText: '有未保存的修改' })).toHaveCount(0);
  await expect(trigger).toBeFocused();
});

test('O3b A20 清空已选：锚定 Popconfirm；Esc/取消不写且保留已选并回焦；确认才清空且零后端写入', async ({ page }) => {
  test.setTimeout(180000);
  const writes: string[] = [];
  page.on('request', (request) => {
    if (!['GET', 'HEAD', 'OPTIONS'].includes(request.method()) && request.url().includes('/api/v1/'))
      writes.push(`${request.method()} ${new URL(request.url()).pathname}`);
  });
  await page.goto('/stock/query?pageSize=20');
  await expect(page.getByTestId('stock-list')).toBeVisible({ timeout: 90000 });
  const rows = page.getByTestId('stock-list').locator('tbody tr[data-row-key]');
  await expect(rows.first()).toBeVisible({ timeout: 60000 });
  await rows.first().locator('input[type="checkbox"]').click();
  const bar = page.getByTestId('stock-selection-bar');
  await expect(bar).toContainText('已选择 1 条');
  const clear = page.getByTestId('stock-selection-clear');
  await expect(clear).toHaveAttribute('aria-label', '清空选择');
  const pop = () => page.locator('.ant-popconfirm:visible').filter({ hasText: '清空已选？' });

  await clear.click();
  await expect(pop()).toBeVisible();
  await expect(pop()).toContainText('将移除全部已选行，不影响库存与筛选条件。');
  await expect(pop().getByRole('button', { name: '清空已选', exact: true })).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.screenshot({
    path: '.local/evidence/overlay-rectification/o3b-a20-clear-popconfirm-1440.png',
    animations: 'disabled',
  });

  // Esc 取消：不写、不移除已选，焦点回到触发按钮。
  await page.keyboard.press('Escape');
  await expect(pop()).toBeHidden();
  await expect(bar).toContainText('已选择 1 条');
  await expect(clear).toBeFocused();
  expect(writes).toEqual([]);

  // 点「取消」：不写、不移除已选，焦点回到触发按钮。
  await clear.click();
  await expect(pop()).toBeVisible();
  await pop().getByRole('button', { name: /^取\s*消$/ }).click();
  await expect(pop()).toBeHidden();
  await expect(bar).toContainText('已选择 1 条');
  await expect(clear).toBeFocused();
  expect(writes).toEqual([]);

  // 确认「清空已选」：已选清空、固定栏占位仍在，且不产生任何后端写请求。
  await clear.click();
  await expect(pop()).toBeVisible();
  await pop().getByRole('button', { name: '清空已选', exact: true }).click();
  await expect(pop()).toBeHidden();
  await expect(page.getByTestId('stock-selection-bar')).toHaveCount(0);
  await expect(page.getByTestId('stock-selection-bar-wrap')).toHaveAttribute('data-selection-count', '0');
  expect(writes).toEqual([]);
});

test('O3b A21 清点工作台撤回最近计数：锚定 Popconfirm；Esc/取消不写并回焦；确认撤销走原 DELETE（带幂等键）并回退计数', async ({
  page,
}) => {
  test.setTimeout(180000);
  const db = e2eDatabase();
  try {
    const cell = await inventoryCell(db);
    const created = await post(page, '/outbound', {
      warehouseCode: cell.warehouseCode,
      customerCode: 'DEMO-CUST-1',
      vehicleNo: 'O3b 清点撤回',
      lines: [{ productCode: cell.productCode, plannedPackages: 4, plannedWeightGrams: 1200000 }],
    });
    expect(created.status()).toBe(200);
    const order = detailSchema.parse((await created.json()).data);
    const barcode = `O3B-${randomUUID().slice(0, 8)}`;
    await addV1Fixture(db, { barcode, product: cell.productCode, tonnes: '0.3000' });
    const revokes: string[] = [];
    page.on('request', (r) => {
      if (r.method() === 'DELETE' && r.url().includes('/scan-records/')) revokes.push(r.url());
    });
    const recorded = async () =>
      (await (await page.request.get(`/api/v1/outbound/${order.id}/scan-summary`)).json()).data.recorded.packages as number;

    await page.goto(`/outbound/${order.id}`);
    await page.getByRole('button', { name: '清点工作台', exact: true }).click();
    const drawer = page.getByRole('dialog', { name: /清点工作台/ });
    await drawer.getByLabel('条码或片段', { exact: true }).fill(barcode);
    await drawer.getByLabel('条码或片段', { exact: true }).press('Enter');
    await expect(drawer.getByRole('table').getByText(barcode, { exact: true }).first()).toBeVisible({ timeout: 30000 });
    await expect.poll(recorded).toBe(1);
    const undo = drawer.getByRole('button', { name: '撤销上一条' });
    await expect(undo).toBeEnabled();
    const pop = () => page.locator('.ant-popconfirm:visible').filter({ hasText: '撤销这条清点记录' });

    await undo.click();
    await expect(pop()).toBeVisible();
    await expect(pop()).toContainText(barcode);
    await expect(pop()).toContainText('撤销后不再计入进度、预填与导出，原记录仍保留。');
    await expect(pop().getByRole('button', { name: '确认撤销', exact: true })).toBeVisible();
    await expect(page.getByRole('dialog', { name: '撤销这条清点记录' })).toHaveCount(0);
    await page.screenshot({
      path: '.local/evidence/overlay-rectification/o3b-a21-undo-popconfirm-1440.png',
      animations: 'disabled',
    });

    // Esc：只关 Popconfirm，不写、不回退计数、回焦触发按钮。
    await page.keyboard.press('Escape');
    await expect(pop()).toBeHidden();
    await expect(undo).toBeFocused();
    await expect(drawer.getByLabel('条码或片段', { exact: true })).toBeVisible();
    expect(revokes).toHaveLength(0);
    await expect.poll(recorded).toBe(1);

    // 取消：不写、不回退计数、回焦。
    await undo.click();
    await expect(pop()).toBeVisible();
    await pop().getByRole('button', { name: /^取\s*消$/ }).click();
    await expect(pop()).toBeHidden();
    await expect(undo).toBeFocused();
    expect(revokes).toHaveLength(0);
    await expect.poll(recorded).toBe(1);

    // 确认撤销：仅一次 DELETE（沿用原命令幂等键），计数回退，工作台抽屉保持打开。
    await undo.click();
    await expect(pop()).toBeVisible();
    const deleted = page.waitForResponse((r) => r.request().method() === 'DELETE' && r.url().includes('/scan-records/'));
    await pop().getByRole('button', { name: '确认撤销', exact: true }).click();
    const response = await deleted;
    expect(response.ok()).toBe(true);
    expect(response.request().headers()['idempotency-key']).toBeTruthy();
    await expect(pop()).toBeHidden();
    await expect.poll(recorded).toBe(0);
    expect(revokes).toHaveLength(1);
    await expect(drawer.getByRole('table').getByText(barcode, { exact: true })).toHaveCount(0);
    await expect(drawer.getByRole('button', { name: '撤销上一条' })).toBeDisabled();
  } finally {
    await db.close();
  }
});
