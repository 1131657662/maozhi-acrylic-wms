import { expect, type Locator, type Page } from '@playwright/test';
import { test } from './list-test';
import { e2eDatabase, inventoryCell, post, receipt } from './inventory-helpers';
import { masterOption } from './master-search-helpers';
import { countCell, takeFor } from './stocktake-helpers';

/**
 * O3 核心（OVR-5/6/8）：真实浏览器验证
 * - A5 确认入库 Popconfirm→Dialog；Esc/取消零写入、焦点回退、确认入账一次；
 * - A1 盘点开始确认 Drawer→Dialog：无 Drawer、Esc/取消不建单、焦点回退、确认只 POST 一次；
 * - A2 作废盘点 Drawer→Dialog：Esc/关闭回退触发按钮、不提交；
 * - A18 统计方式只读 Tooltip hover/focus 可见（非 Popover）；
 * - P0-6 显示方案设置在脏态 Esc 先确认；继续编辑保留选择，放弃后才关闭；
 * - P0-6 循环盘点高级筛选为纯筛选：关掉不弹确认；
 * - P0-5 循环盘点新建选「继续编辑」后抽屉仍打开且选择保留，放弃才关闭，零建单；
 * - P0-3 件重「清空」先 Popconfirm：取消保留件重，确认后才清空。
 */

async function choose(page: Page, label: string, code: string, option: string) {
  await page.getByLabel(label, { exact: true }).fill(code);
  await page
    .locator('.ant-select-dropdown:visible .ant-select-item-option')
    .filter({ hasText: option })
    .first()
    .click();
}

/** 证据截图前等 Modal 进入动效真正结束（role=dialog 即 antd `.ant-modal` 动画节点：opacity 1 且 scale(1)）。 */
async function modalSettled(dialog: Locator) {
  await expect
    .poll(
      async () =>
        dialog.evaluate((element) => {
          const style = getComputedStyle(element);
          const settledTransform = style.transform === 'none' || style.transform === 'matrix(1, 0, 0, 1, 0, 0)';
          return style.opacity === '1' && settledTransform;
        }),
      { timeout: 5000 },
    )
    .toBe(true);
}

test('O3 A5 确认入库：Dialog 取消/Esc 不写入并回焦，确认后入账一次', async ({ page }) => {
  test.setTimeout(120000);
  const db = e2eDatabase();
  try {
    const cell = await inventoryCell(db);
    const doc = await receipt(page, cell);
    let confirms = 0;
    page.on('request', (r) => {
      if (r.method() === 'POST' && r.url().endsWith(`/inbound/${doc.id}/confirm`)) confirms += 1;
    });
    await page.goto(`/inbound/${doc.id}`);
    const trigger = page.getByRole('button', { name: '核对并确认入库', exact: true });
    await expect(trigger).toBeVisible({ timeout: 90000 });
    await trigger.click();
    const dialog = page.getByRole('dialog').filter({ hasText: '确认本单实物及总重量已核对？' });
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText(
      '确认后增加库存并保存审计记录；仅误确认可核对依赖后撤销，更正与退货另行处理。',
    );
    await expect(page.locator('.ant-popconfirm:visible')).toHaveCount(0);
    await modalSettled(dialog);
    await page.screenshot({
      path: '.local/evidence/overlay-rectification/o3-a5-inbound-confirm-dialog-1440.png',
      animations: 'disabled',
    });
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.screenshot({
      path: '.local/evidence/overlay-rectification/o3-a5-inbound-confirm-dialog-1280.png',
      animations: 'disabled',
    });
    await page.setViewportSize({ width: 1440, height: 960 });

    // Esc：关闭且不写；焦点回到触发按钮。
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(trigger).toBeFocused();
    expect(confirms).toBe(0);

    // 取消（返回核对）：关闭且不写。
    await trigger.click();
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: '返回核对', exact: true }).click();
    await expect(dialog).toBeHidden();
    expect(confirms).toBe(0);
    await expect(page.getByLabel('入账状态：待确认入账', { exact: true })).toBeVisible();

    // 确认入账：只发一次写请求，状态转为已确认。
    await trigger.click();
    const confirmed = page.waitForResponse(
      (r) => r.url().endsWith(`/inbound/${doc.id}/confirm`) && r.request().method() === 'POST',
    );
    await dialog.getByRole('button', { name: '确认入账', exact: true }).click();
    expect((await confirmed).status()).toBe(200);
    await expect(page.getByLabel('入账状态：已确认入账', { exact: true })).toBeVisible();
    expect(confirms).toBe(1);
  } finally {
    await db.close();
  }
});

test('O3 A1 盘点开始确认：Dialog 无 Drawer；Esc/取消不建单，确认只 POST 一次', async ({ page }) => {
  test.setTimeout(120000);
  const db = e2eDatabase();
  try {
    const cell = await countCell(db);
    await page.goto('/stocktakes/new');
    await page.getByLabel('盘点仓库', { exact: true }).click();
    await page.getByLabel('盘点仓库', { exact: true }).fill(cell.warehouseCode);
    await masterOption(page, cell.name, cell.warehouseCode).click();
    const trigger = page.getByRole('button', { name: '核对并开始盘点', exact: true });
    await trigger.click();
    const dialog = page.getByRole('dialog').filter({ hasText: '确认盘点范围' });
    await expect(dialog).toBeVisible();
    await expect(page.locator('.ant-drawer:visible')).toHaveCount(0);
    await expect(dialog).toContainText(cell.name);
    await expect(dialog).toContainText('保存开始时库存');
    await modalSettled(dialog);
    await page.screenshot({
      path: '.local/evidence/overlay-rectification/o3-a1-stocktake-start-dialog-1440.png',
      animations: 'disabled',
    });

    // Esc 取消：不建单，表单保留，焦点回触发按钮。
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(page).toHaveURL('/stocktakes/new');
    await expect(page.getByTestId('stocktake-create-check')).toContainText(cell.name);
    await expect(trigger).toBeFocused();

    // 取消按钮：不建单。
    await trigger.click();
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: /^取\s*消$/ }).click();
    await expect(dialog).toBeHidden();
    await expect(page).toHaveURL('/stocktakes/new');

    let createPosts = 0;
    page.on('request', (request) => {
      if (request.method() === 'POST' && new URL(request.url()).pathname === '/api/v1/stocktakes') createPosts += 1;
    });
    await trigger.click();
    await expect(dialog).toBeVisible();
    const creation = page.waitForResponse(
      (r) => r.url().endsWith('/stocktakes') && r.request().method() === 'POST',
    );
    await dialog.getByRole('button', { name: '开始盘点', exact: true }).click();
    const created = await creation;
    expect(created.status()).toBe(200);
    await expect(page.getByText('未录', { exact: true }).first()).toBeVisible();
    expect(createPosts).toBe(1);
  } finally {
    await db.close();
  }
});

test('O3 A2 作废盘点：Dialog 无 Drawer，Esc/关闭回焦触发按钮且不提交', async ({ page }) => {
  test.setTimeout(90000);
  const db = e2eDatabase();
  try {
    const cell = await countCell(db);
    const take = await takeFor(page, cell.warehouseCode);
    await page.goto(`/stocktakes/${take.id}`);
    const trigger = page.getByRole('button', { name: '作废盘点', exact: true });
    await expect(trigger).toBeVisible({ timeout: 60000 });
    await trigger.click();
    const dialog = page.getByRole('dialog').filter({ hasText: '作废盘点并释放暂停' });
    await expect(dialog).toBeVisible();
    await expect(page.locator('.ant-drawer:visible')).toHaveCount(0);
    await expect(dialog).toContainText('作废盘点并释放暂停');
    await modalSettled(dialog);
    await page.screenshot({
      path: '.local/evidence/overlay-rectification/o3-a2-stocktake-void-dialog-1440.png',
      animations: 'disabled',
    });

    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(trigger).toBeFocused();
    // 未作废：接口仍返回 counting。
    const still = await page.request.get(`/api/v1/stocktakes/${take.id}`);
    expect(still.status()).toBe(200);
    expect((await still.json()).data.status).toBe('counting');

    await trigger.click();
    await expect(dialog).toBeVisible();
    await dialog.locator('.ant-modal-close').click();
    await expect(dialog).toBeHidden();
    await expect(trigger).toBeFocused();

    const cleaned = await post(page, `/stocktakes/${take.id}/void`, {
      expectedRevision: take.revision,
      reason: 'O3 E2E 清理进行中盘点',
    });
    expect(cleaned.status()).toBe(200);
  } finally {
    await db.close();
  }
});

test('O3 A18 + P0-6 显示方案设置：统计口径 focus Tooltip；脏关闭先确认、继续编辑保留、放弃才关；高级筛选不确认', async ({
  page,
}) => {
  test.setTimeout(180000);
  await page.goto('/stock/query?pageSize=20');
  await expect(page.getByTestId('stock-list')).toBeVisible({ timeout: 90000 });
  await expect(page.getByTestId('stock-density-summary')).toBeVisible();
  // A18：统计方式由 Popover 改 Tooltip：focus 即显示，内容口径原文，关闭非 Popover。
  await page.getByTestId('stock-summary-scope').focus();
  const tip = page.locator('.ant-tooltip:not(.ant-tooltip-hidden)');
  await expect(tip).toContainText(/按件重登记\s*[0-9.]+\s*吨\s*\/\s*\d+\s*件/);
  await expect(tip).toContainText('两种计量方式的已入账库存合计，1 件按 1 包计。');
  await expect(page.locator('.ant-popover:not(.ant-popover-hidden)').filter({ hasText: '统计方式' })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(tip).toBeHidden();

  // P0-6 L/配置：显示方案设置改动后 Esc 先确认，不静默丢弃。
  await page.getByTestId('stock-display-open').click();
  const settings = page.getByTestId('stock-display-settings');
  await expect(settings).toBeVisible();
  // O3b/A7（OVR-8）：显示方案设置由 Modal 改为 880px Drawer（不再渲染 Modal）。
  const settingsDrawer = page.locator('.ant-drawer:visible').filter({ has: settings });
  await expect(settingsDrawer).toBeVisible();
  await expect(page.locator('.ant-modal-container').filter({ has: settings })).toHaveCount(0);
  const column = settings.getByRole('checkbox', { name: '最近变动' });
  const before = await column.isChecked();
  await settings.getByText('最近变动', { exact: true }).click();
  await expect(column).toBeChecked({ checked: !before });

  await page.keyboard.press('Escape');
  const confirm = page.getByRole('dialog').filter({ hasText: '有未保存的修改' });
  await expect(confirm).toBeVisible();
  await expect(confirm).toContainText('本次显示方案调整与预览设置都不会保留');
  await modalSettled(confirm);
  await page.screenshot({
    path: '.local/evidence/overlay-rectification/o3-stock-display-unsaved-confirm-1440.png',
    animations: 'disabled',
  });
  // 继续编辑：留在设置抽屉，已改选择保留。
  await confirm.getByRole('button', { name: '继续编辑', exact: true }).click();
  await expect(confirm).toBeHidden();
  await expect(settings).toBeVisible();
  await expect(column).toBeChecked({ checked: !before });

  // 再次关闭 → 放弃修改后才真正关闭。
  await settingsDrawer.locator('.ant-drawer-close').click();
  await expect(confirm).toBeVisible();
  await confirm.getByRole('button', { name: '放弃修改', exact: true }).click();
  await expect(confirm).toBeHidden();
  await expect(settings).toBeHidden();
  await expect(page.getByTestId('stock-display-open')).toBeFocused();

  // P0-6 F：循环盘点高级筛选是纯筛选，关闭不弹确认、不存草稿。
  await page.goto('/cycle-counts');
  const advancedOpen = page.getByRole('button', { name: '高级筛选', exact: true });
  await expect(advancedOpen).toBeVisible({ timeout: 90000 });
  await advancedOpen.click();
  const advanced = page.getByRole('dialog').filter({ hasText: '高级筛选' });
  await expect(advanced).toBeVisible();
  await advanced.getByLabel('单号关键词', { exact: true }).fill('O3-未应用筛选');
  await page.keyboard.press('Escape');
  await expect(advanced).toBeHidden();
  await expect(page.getByRole('dialog').filter({ hasText: '有未保存的修改' })).toHaveCount(0);
});

test('O3 P0-5 循环盘点新建：选「继续编辑」抽屉保持打开且选择保留，放弃才关闭，零建单', async ({ page }) => {
  test.setTimeout(120000);
  let createPosts = 0;
  page.on('request', (r) => {
    if (r.method() === 'POST' && new URL(r.url()).pathname === '/api/v1/cycle-counts') createPosts += 1;
  });
  await page.goto('/cycle-counts');
  const createButton = page.getByTestId('cycle-create');
  await expect(createButton).toBeVisible({ timeout: 90000 });
  await createButton.click();
  const drawer = page.locator('.ant-drawer:visible').filter({ hasText: '新建循环盘点' });
  await expect(drawer).toBeVisible();
  // 修改「盘点周期」为周盘，使新建表单变脏。
  await drawer.getByLabel('盘点周期', { exact: true }).click();
  await page.locator('.ant-select-dropdown:visible .ant-select-item-option').filter({ hasText: '周盘' }).first().click();
  await expect(drawer).toContainText('周盘');

  await drawer.locator('.ant-drawer-close').click();
  const confirm = page.getByRole('dialog').filter({ hasText: '有未保存的修改' });
  await expect(confirm).toBeVisible();
  await modalSettled(confirm);
  await page.screenshot({
    path: '.local/evidence/overlay-rectification/o3-cycle-create-continue-confirm-1440.png',
    animations: 'disabled',
  });
  await confirm.getByRole('button', { name: '继续编辑', exact: true }).click();
  await expect(confirm).toBeHidden();
  // 修复点：选「继续编辑」后抽屉必须保持打开且选择仍在（旧实现先 setOpen(false) 导致隐藏）。
  await expect(drawer).toBeVisible();
  await expect(drawer).toContainText('周盘');

  await drawer.locator('.ant-drawer-close').click();
  await expect(confirm).toBeVisible();
  await confirm.getByRole('button', { name: '放弃修改', exact: true }).click();
  await expect(confirm).toBeHidden();
  await expect(page.locator('.ant-drawer:visible').filter({ hasText: '新建循环盘点' })).toHaveCount(0);
  expect(createPosts).toBe(0);
});

test('O3 P0-3 件重清空：Popconfirm 取消保留件重，确认后才清空', async ({ page }) => {
  test.setTimeout(180000);
  await page.goto('/inbound/new');
  await expect(page.locator('.receipt-editor h1')).toHaveText('登记入库', { timeout: 90000 });
  await choose(page, '货主', 'DEMO-SUPPLIER', '合成货主');
  await choose(page, '仓库', 'DEMO-WH', 'DEMO-WH');
  const line = page.locator('.receipt-line').first();
  const product = line.getByRole('combobox').first();
  await expect(product).toBeEnabled();
  await product.fill('ACR-032');
  await page.locator('.ant-select-dropdown:visible .ant-select-item-option').filter({ hasText: 'ACR-032' }).first().click();
  // 先录包/吨金额，使计量模式切换触发确认（切到按件重后将清空原计量输入）。
  const amountInputs = line.locator('input[role="spinbutton"]');
  await expect(amountInputs.first()).toBeEnabled();
  await amountInputs.first().fill('2');
  await amountInputs.nth(1).fill('0.7125');
  const group = page.locator('.receipt-line-group').first();
  // 切换计量模式为按件重。
  await group.getByText('按件重', { exact: true }).click();
  const modeConfirm = page.getByRole('dialog').filter({ hasText: '切换计量模式？' });
  await modeConfirm.getByRole('button', { name: '切换计量模式', exact: true }).click();
  await expect(modeConfirm).toBeHidden();
  await expect(group.locator('.ant-segmented-item-selected')).toContainText('按件重');

  // 录入两件 300kg 件重。
  await group.getByRole('button', { name: '录入件重', exact: true }).click();
  const pieceModal = page.locator('.ant-modal:visible');
  await expect(pieceModal).toContainText('录入件重明细');
  await pieceModal.getByLabel('单件重量（kg）').fill('300');
  await pieceModal.getByLabel('件数', { exact: true }).fill('2');
  await pieceModal.getByRole('button', { name: /^添\s*加$/ }).click();
  await pieceModal.getByRole('button', { name: /^确\s*定$/ }).click();
  await expect(group).toContainText('2 件 · 合计 0.6000 吨');

  // 清空 → 先确认：取消保留原值。
  const clearButton = group.getByRole('button', { name: /^清\s*空$/ });
  await clearButton.click();
  const pop = page.locator('.ant-popconfirm').filter({ hasText: '清空已录入的全部件重？' });
  await expect(pop).toBeVisible();
  await expect(pop).toContainText('清空后需重新逐件录入；取消可保留原值。');
  await page.screenshot({
    path: '.local/evidence/overlay-rectification/o3-piece-weights-clear-confirm-1440.png',
    animations: 'disabled',
  });
  await pop.getByRole('button', { name: /^取\s*消$/ }).click();
  await expect(pop).toBeHidden();
  await expect(group).toContainText('2 件 · 合计 0.6000 吨');

  // 再次清空 → 确认「清空」后才真正清空。
  await clearButton.click();
  await expect(pop).toBeVisible();
  await pop.getByRole('button', { name: /^清\s*空$/ }).click();
  await expect(pop).toBeHidden();
  await expect(group).toContainText('尚未录入件重');
  await expect(group.getByRole('button', { name: '录入件重', exact: true })).toBeVisible();
});
