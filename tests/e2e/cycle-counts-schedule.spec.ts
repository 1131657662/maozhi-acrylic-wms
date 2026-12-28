import { randomUUID } from 'node:crypto';
import { expect, type Locator, type Page } from '@playwright/test';
import dayjs from 'dayjs';
import { shanghaiToday } from '@wms/contracts';
import { e2eDatabase, post } from './inventory-helpers';
import { insertStockCell } from '../../scripts/stock-fixture';
import { test } from './list-test';
import { signInAs } from './session';

async function openApp(page: Page) {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: '工作台', exact: true })).toBeVisible({ timeout: 120000 });
}

async function createWarehouse(page: Page, name: string) {
  const response = await post(page, '/master/warehouses', { name });
  expect(response.status()).toBe(200);
  return ((await response.json()).data as { code: string }).code;
}

async function seedProductStock(warehouseCode: string, suffix: string) {
  const productCode = `P63-${suffix}`;
  const db = e2eDatabase();
  try {
    const owner = String((await db.get('SELECT code FROM master_owners WHERE is_default=1'))?.code);
    await db.run(
      `INSERT INTO master_products(code,id,owner_code,name,active,created_at,updated_at,source_kind,source_del_flag,inventory_eligible)
       VALUES(?,?,?,?,1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),'erp-product',0,1)`,
      [productCode, randomUUID(), owner, `循环盘点商品-${suffix}`],
    );
    await insertStockCell(db, {
      warehouseCode,
      ownerCode: owner,
      productCode,
      packages: 6,
      tonnes: 1.8,
      roughArea: 'A区',
    });
  } finally {
    await db.close();
  }
  return productCode;
}

async function seedCounting(page: Page, label: string) {
  const suffix = randomUUID().slice(0, 8).toUpperCase();
  const warehouseName = `${label}仓-${suffix}`;
  const warehouseCode = await createWarehouse(page, warehouseName);
  const productCode = await seedProductStock(warehouseCode, suffix);
  const response = await post(page, '/cycle-counts', {
    warehouseCode,
    inventoryLayer: 'aggregate',
    cycleType: 'monthly',
    scopeKind: 'area',
    scopeArea: 'A区',
  });
  expect(response.status()).toBe(200);
  const count = (await response.json()).data as { id: string; number: string };
  return { warehouseCode, warehouseName, productCode, countId: count.id, number: count.number };
}

async function seedCompleted(warehouseCode: string, suffix: string, nextDueOn: string) {
  const db = e2eDatabase();
  try {
    const businessDate = dayjs(shanghaiToday()).subtract(7, 'day').format('YYYY-MM-DD');
    await db.run(
      `INSERT INTO cycle_counts(id,number,warehouse_code,inventory_layer,cycle_type,scope_kind,scope_area,
         business_date,status,snapshot_at,journal_watermark,snapshot_hash,revision,line_count,next_due_on,
         created_by,created_at,closed_at)
       VALUES(?,?,?,'aggregate','monthly','area','A区',?,'completed',UTC_TIMESTAMP(3),0,?,0,0,?,
         'owner',UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))`,
      [randomUUID(), `P63-${suffix}`, warehouseCode, businessDate, 'a'.repeat(64), nextDueOn],
    );
  } finally {
    await db.close();
  }
}

function listTable(page: Page) {
  return page.locator('.ant-pro-table');
}

/** 等待上一个下拉的关闭过渡结束，避免紧接着操作下一个 Select 时点击被旧浮层吞掉。 */
async function expectSelectClosed(page: Page) {
  await expect(page.locator('.ant-select-dropdown:visible')).toHaveCount(0);
}

/** 通过可搜索输入选择选项；不依赖首屏 20 条候选（完整顺序下主数据会累积超过一页）。 */
async function chooseSelectOption(page: Page, trigger: Locator, optionText: string) {
  await expectSelectClosed(page);
  await trigger.click();
  // FL-31 后续：下拉入场是 ant-slide-up-appear，基态 transform: scale(0)，根节点会短暂 0×0；
  // 不能把 `:visible` 当作后续读取 options/active 的锚点（每次解析重算，动画中会匹配为空集）。
  // 排除 rc-trigger 的隐藏类（.ant-select-dropdown-hidden{display:none}）即可稳定锚定当前打开的浮层：
  // 入场动画全程保持匹配，后续键盘 ArrowDown/Enter 本身不依赖浮层坐标或视觉状态。
  const dropdown = page.locator('.ant-select-dropdown:not(.ant-select-dropdown-hidden)');
  const options = dropdown.locator('.ant-select-item-option');
  const option = options.filter({ hasText: optionText }).first();
  await expect(option).toBeVisible();
  // FL-31：鼠标点选项时 Playwright 会先 scrollIntoView，rc-trigger 随即把绝对定位的下拉重锚定，
  // 点击可能落在重锚后的非选项区（下拉仍展开、值未提交）。改用 rc-select 的键盘通路：在同一个
  // select 的 combobox input 上以 ArrowDown 把高亮项移到目标选项，再以 Enter 提交，不依赖浮层坐标。
  // 提交后断言显示值已更新且下拉关闭；调用方的摘要/核对弹窗/请求等业务断言保持不变。
  const select = trigger.locator(
    'xpath=ancestor-or-self::div[contains(concat(" ", normalize-space(@class), " "), " ant-select ")][1]',
  );
  const combobox = select.locator('input[role="combobox"]');
  const active = dropdown.locator('.ant-select-item-option-active');
  const texts = (await options.allInnerTexts()).map((text) => text.trim());
  const targetIndex = texts.indexOf(optionText);
  expect(targetIndex, `下拉中应存在选项「${optionText}」`).toBeGreaterThanOrEqual(0);
  // 打开后 rc-select 会把高亮项定位到当前值（无值时为首项）；先等 active 落到该起始项，再按固定步数移动。
  const selected = dropdown.locator('.ant-select-item-option-selected');
  const selectedText = (await selected.count()) === 1 ? (await selected.first().innerText()).trim() : undefined;
  const startIndex = selectedText === undefined ? 0 : texts.indexOf(selectedText);
  expect(startIndex, '当前选中项应属于本次下拉开项').toBeGreaterThanOrEqual(0);
  await expect(active).toHaveText(texts[startIndex]);
  for (let step = 0; step < (targetIndex - startIndex + texts.length) % texts.length; step += 1) {
    await combobox.press('ArrowDown');
  }
  await expect(active).toHaveText(optionText);
  await combobox.press('Enter');
  await expect(select.locator('.ant-select-content')).toHaveText(optionText);
  await expectSelectClosed(page);
}

async function pickWarehouse(page: Page, label: string, name: string) {
  const input = page.getByLabel(label, { exact: true });
  await expectSelectClosed(page);
  await input.click();
  await input.fill(name);
  const option = page
    .locator('.ant-select-dropdown:visible .ant-select-item-option')
    .filter({ hasText: name })
    .first();
  await expect(option).toBeVisible();
  await option.click();
  await expectSelectClosed(page);
}

async function pickMaster(drawer: ReturnType<Page['locator']>, label: string, name: string) {
  const page = drawer.page();
  await expectSelectClosed(page);
  await drawer.getByLabel(label, { exact: true }).fill(name);
  const option = page
    .locator('.ant-select-dropdown:visible .ant-select-item-option')
    .filter({ hasText: name })
    .first();
  await expect(option).toBeVisible();
  await option.click();
  await expectSelectClosed(page);
}

test('循环盘点列表/日程：全部启用仓三态、8 列、tabs/快捷/chips/URL、更多作废', async ({ page }) => {
  test.setTimeout(300000);
  await openApp(page);
  const suffix = randomUUID().slice(0, 8).toUpperCase();
  const today = shanghaiToday();

  const pendingName = `日程未到期仓-${suffix}`;
  const pendingCode = await createWarehouse(page, pendingName);
  const overdueName = `日程已到期仓-${suffix}`;
  const overdueCode = await createWarehouse(page, overdueName);
  const unscheduledName = `日程未安排仓-${suffix}`;
  await createWarehouse(page, unscheduledName);
  for (let index = 0; index < 4; index += 1) await createWarehouse(page, `日程滚动仓-${suffix}-${index}`);
  await seedCompleted(pendingCode, `${suffix}-P`, dayjs(today).add(7, 'day').format('YYYY-MM-DD'));
  await seedCompleted(overdueCode, `${suffix}-O`, dayjs(today).subtract(7, 'day').format('YYYY-MM-DD'));

  const counting = await seedCounting(page, '列表');
  await page.goto(`/cycle-counts?warehouseCode=${counting.warehouseCode}`);
  const schedule = page.getByTestId('cycle-schedule');
  await expect(schedule).toBeVisible();
  await expect(schedule.getByText('循环盘点日程', { exact: true })).toBeVisible();
  await expect(schedule.getByText('只在本页提示，不进入工作台待办')).toBeVisible();
  for (const header of ['仓库', '最近盘点', '周期', '下次到期', '状态', '操作']) {
    await expect(schedule.getByRole('columnheader', { name: header, exact: true })).toBeVisible();
  }
  const pendingRow = schedule.locator('tbody tr').filter({ hasText: pendingName });
  const overdueRow = schedule.locator('tbody tr').filter({ hasText: overdueName });
  const unscheduledRow = schedule.locator('tbody tr').filter({ hasText: unscheduledName });
  await expect(pendingRow.getByTestId('cycle-schedule-status')).toHaveText('未到期');
  await expect(overdueRow.getByTestId('cycle-schedule-status')).toHaveText('已到期');
  await expect(unscheduledRow.getByTestId('cycle-schedule-status')).toHaveText('未安排');
  await expect(unscheduledRow).toContainText('—');
  await expect(page.locator('[data-testid="cycle-due"]')).toHaveCount(0);
  const scheduleBody = schedule.locator('.ant-table-body');
  expect(await scheduleBody.evaluate((element) => element.scrollHeight > element.clientHeight)).toBe(true);

  // 行「新建」预填仓库；抽屉 720px。
  await unscheduledRow.getByTestId('cycle-schedule-create').click();
  const prefilled = page.locator('.ant-drawer').filter({ hasText: '新建循环盘点' });
  await expect(prefilled).toBeVisible();
  const prefilledBox = await prefilled.locator('.ant-drawer-content-wrapper').boundingBox();
  expect(prefilledBox?.width ?? 0).toBeGreaterThanOrEqual(700);
  await expect(prefilled).toContainText(unscheduledName);
  await prefilled.locator('.ant-drawer-close').click();
  await expect(prefilled).toHaveCount(0);

  // 列表 8 列；创建人/时间默认隐藏；范围/进度/差异次行。
  const list = listTable(page);
  for (const header of ['单号', '仓库', '范围', '盘点日期', '实盘进度', '差异', '状态', '操作']) {
    await expect(list.getByRole('columnheader', { name: header, exact: true })).toBeVisible();
  }
  await expect(list.getByRole('columnheader', { name: '创建人', exact: true })).toHaveCount(0);
  await expect(list.getByRole('columnheader', { name: '创建时间', exact: true })).toHaveCount(0);
  const row = list.locator('tbody tr[data-row-key]').filter({ hasText: counting.number });
  await expect(row).toHaveCount(1);
  await expect(row.getByTestId('cycle-number')).toHaveText(counting.number);
  await expect(row.getByTestId('cycle-scope')).toHaveText('按区域：A区');
  await expect(row.getByTestId('cycle-scope-meta')).toHaveText('按包数和吨数盘点 · 月盘');
  await expect(row.getByTestId('cycle-progress')).toContainText('0 / 1 行');
  await expect(row.getByTestId('cycle-locked')).toHaveText('锁定 1 格');
  await expect(row.getByTestId('cycle-delta')).toContainText('0 行');
  await expect(row.getByTestId('cycle-delta-detail')).toHaveText('0 包 · 0.0000 吨');
  await expect(row.getByTestId('cycle-status')).toHaveText('盘点中');
  await expect(row.getByTestId('cycle-continue')).toBeVisible();

  // 行点击/Enter 进详情，行内链接阻止冒泡。
  await row.click({ position: { x: 700, y: 20 } });
  await expect(page).toHaveURL(new RegExp(`/cycle-counts/${counting.countId}`));
  await page.goBack();
  await expect(page).toHaveURL(new RegExp(`warehouseCode=${counting.warehouseCode}`));
  const focusRow = listTable(page).locator('tbody tr[data-row-key]').filter({ hasText: counting.number });
  await focusRow.focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(new RegExp(`/cycle-counts/${counting.countId}`));
  await page.goBack();
  await expect(page).toHaveURL(new RegExp(`warehouseCode=${counting.warehouseCode}`));

  // 1440/1280 无页面横滚，8 列与日程 6 列完整。
  await scheduleBody.evaluate((element) => {
    element.scrollTop = 0;
  });
  for (const width of [1440, 1280]) {
    await page.setViewportSize({ width, height: 960 });
    await page.evaluate(() => window.scrollTo(0, 0));
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await expect(row.getByTestId('cycle-status')).toBeVisible();
    await expect(schedule.getByRole('columnheader', { name: '操作', exact: true })).toBeVisible();
    await page.screenshot({
      path: `.local/evidence/p6-3-cycle-counts-${width}.png`,
      fullPage: true,
      animations: 'disabled',
    });
  }
  await page.setViewportSize({ width: 1440, height: 960 });

  // tabs 写 URL；全部删除 status；保留筛选与 pageSize，页码回 1。
  await page.goto(`/cycle-counts?warehouseCode=${counting.warehouseCode}&page=2&pageSize=100`);
  await page.getByRole('tab', { name: '已完成', exact: true }).click();
  await expect(page).toHaveURL(/status=completed/);
  await expect(page).toHaveURL(/warehouseCode=/);
  await expect(page).toHaveURL(/pageSize=100/);
  await expect(page).toHaveURL(/page=1/);
  await page.getByRole('tab', { name: '盘点中', exact: true }).click();
  await expect(page).toHaveURL(/status=counting/);
  await page.getByRole('tab', { name: '已作废', exact: true }).click();
  await expect(page).toHaveURL(/status=voided/);
  await page.getByRole('tab', { name: '全部', exact: true }).click();
  await expect(page).not.toHaveURL(/status=/);

  // 快捷仓库 + chips 移除。
  await page.goto('/cycle-counts');
  await pickWarehouse(page, '仓库', counting.warehouseName);
  await page.getByRole('button', { name: /查\s*询/ }).click();
  await expect(page).toHaveURL(new RegExp(`warehouseCode=${counting.warehouseCode}`));
  await expect(page.getByTestId('cycle-chips')).toContainText(`仓库：${counting.warehouseName}`);
  await page
    .getByTestId('cycle-chips')
    .locator('.ant-tag')
    .filter({ hasText: '仓库：' })
    .locator('.ant-tag-close-icon')
    .click();
  await expect(page).not.toHaveURL(/warehouseCode=/);

  // 快捷盘点层。
  await chooseSelectOption(page, page.getByLabel('计量方式', { exact: true }), '按包数和吨数盘点');
  await page.getByRole('button', { name: /查\s*询/ }).click();
  await expect(page).toHaveURL(/inventoryLayer=aggregate/);
  await expect(page.getByTestId('cycle-chips')).toContainText('计量方式：按包数和吨数盘点');

  // 高级：单号关键词 + 单端日期；chips/清空。
  await page.getByRole('button', { name: '高级筛选', exact: true }).click();
  const advanced = page.locator('.ant-drawer').filter({ hasText: '高级筛选' });
  await advanced.getByLabel('单号关键词', { exact: true }).fill(counting.number);
  await advanced.getByRole('button', { name: /应\s*用/ }).click();
  await expect(page).toHaveURL(new RegExp(`keyword=${counting.number}`));
  await expect(page.getByTestId('cycle-chips')).toContainText(`单号：${counting.number}`);
  await page.getByRole('button', { name: '高级筛选', exact: true }).click();
  await advanced.getByLabel('起始日期', { exact: true }).fill(today);
  await advanced.getByLabel('起始日期', { exact: true }).press('Enter');
  await advanced.getByRole('button', { name: /应\s*用/ }).click();
  await expect(page).toHaveURL(new RegExp(`dateFrom=${today}`));
  await expect(page.getByTestId('cycle-chips')).toContainText(`日期：${today} 起`);

  // 清空保留 tab/pageSize。
  await page.goto(`/cycle-counts?status=counting&pageSize=100&warehouseCode=${counting.warehouseCode}`);
  await expect(page.getByTestId('cycle-chips')).toContainText('仓库：');
  await page.getByTestId('cycle-chips').getByRole('button', { name: /清\s*空/ }).click();
  await expect(page).toHaveURL(/status=counting/);
  await expect(page).toHaveURL(/pageSize=100/);
  await expect(page).not.toHaveURL(/warehouseCode=/);

  // 非法 URL 回退默认，不显示 chips。
  await page.goto('/cycle-counts?status=bogus&pageSize=999&page=0&inventoryLayer=bogus&cycleType=bogus&dateFrom=nope');
  await expect(page.getByRole('tab', { name: '全部', exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByTestId('cycle-chips')).toHaveCount(0);

  // 更多 → 作废；无行内红字；二次确认；释放锁格不改库存。
  await page.goto(`/cycle-counts?warehouseCode=${counting.warehouseCode}`);
  const activeRow = listTable(page).locator('tbody tr[data-row-key]').filter({ hasText: counting.number });
  await expect(activeRow.getByRole('button', { name: /作\s*废/ })).toHaveCount(0);
  await activeRow.getByTestId('cycle-more').click();
  const voidItem = page.getByRole('menuitem', { name: '作废', exact: true });
  await expect(voidItem).toHaveClass(/ant-dropdown-menu-item-danger/);
  await voidItem.click();
  // OVR-8 A3：作废循环盘点由 Drawer 改为 Dialog（Modal 宽度 500，保留 480–520 断言）。
  const voidDialog = page.getByRole('dialog').filter({ hasText: '作废循环盘点' });
  await expect(page.locator('.ant-drawer:visible')).toHaveCount(0);
  // Dialog 的 zoom 进入动画从 0.2 缩放到 1；等动效真正结束（opacity 1 且 transform 归位）再量测宽度。
  await expect
    .poll(() =>
      voidDialog.evaluate((element) => {
        const style = getComputedStyle(element);
        const settled = style.transform === 'none' || style.transform === 'matrix(1, 0, 0, 1, 0, 0)';
        return style.opacity === '1' && settled;
      }),
    )
    .toBe(true);
  const voidBox = await voidDialog.boundingBox();
  expect(voidBox?.width ?? 0).toBeGreaterThanOrEqual(480);
  expect(voidBox?.width ?? 0).toBeLessThanOrEqual(520);
  await expect(voidDialog.getByTestId('cycle-void-summary')).toContainText(counting.number);
  await expect(voidDialog.getByTestId('cycle-void-summary')).toContainText(counting.warehouseName);
  await expect(voidDialog.getByTestId('cycle-void-description')).toContainText('不可恢复');
  await voidDialog.getByRole('button', { name: '确认作废', exact: true }).click();
  await expect(voidDialog.getByText('请填写作废原因')).toBeVisible();
  const reason = voidDialog.getByLabel('作废原因', { exact: true });
  await reason.fill('列表验收作废');
  await page.route('**/api/v1/cycle-counts/*/void', (route) =>
    route.fulfill({
      status: 409,
      json: {
        code: 'CYCLE_COUNT_STALE',
        message: '循环盘点已变化，请刷新核对；原因保留',
        traceId: 'p6-3-void',
        data: null,
      },
    }),
  );
  const conflicting = page.waitForResponse(
    (response) =>
      response.request().method() === 'POST' && /\/api\/v1\/cycle-counts\/[^/]+\/void$/.test(response.url()),
  );
  await voidDialog.getByRole('button', { name: '确认作废', exact: true }).click();
  expect((await conflicting).status()).toBe(409);
  await expect(voidDialog.locator('.ant-alert-error')).toBeVisible();
  await expect(reason).toHaveValue('列表验收作废');
  await page.unroute('**/api/v1/cycle-counts/*/void');
  const voided = page.waitForResponse(
    (response) =>
      response.request().method() === 'POST' && /\/api\/v1\/cycle-counts\/[^/]+\/void$/.test(response.url()),
  );
  await voidDialog.getByRole('button', { name: '确认作废', exact: true }).click();
  expect((await voided).ok()).toBe(true);
  await expect(voidDialog).toHaveCount(0);
  await expect(activeRow.getByTestId('cycle-status')).toHaveText('已作废');
  await expect(activeRow.getByTestId('cycle-more')).toHaveCount(0);
  await expect(activeRow.getByTestId('cycle-view')).toBeVisible();

  const again = await post(page, `/cycle-counts/${counting.countId}/void`, { expectedRevision: 2, reason: '重复作废' });
  expect(again.status()).toBe(409);
  expect(((await again.json()) as { message: string }).message).toContain('不能再次作废');

  const db = e2eDatabase();
  try {
    expect(
      Number(
        (
          await db.get('SELECT packages FROM stock_aggregate WHERE warehouse_code=? AND product_code=?', [
            counting.warehouseCode,
            counting.productCode,
          ])
        )?.packages,
      ),
    ).toBe(6);
    expect(
      Number(
        (
          await db.get('SELECT COUNT(*) AS n FROM cycle_count_cells WHERE cycle_count_id=? AND released_at IS NULL', [
            counting.countId,
          ])
        )?.n,
      ),
    ).toBe(0);
  } finally {
    await db.close();
  }

  // operator 与 admin 同权：可见新建/继续/更多。
  const second = await seedCounting(page, '操作员');
  const username = `p63-op-${suffix.toLowerCase()}`;
  const account = await post(page, '/accounts', {
    username,
    displayName: `循环盘点仓管-${suffix}`,
    password: 'Operator-pass-1',
  });
  expect(account.status()).toBe(200);
  await signInAs(page, username, 'Operator-pass-1');
  await page.goto(`/cycle-counts?warehouseCode=${second.warehouseCode}`);
  const operatorRow = listTable(page).locator('tbody tr[data-row-key]').filter({ hasText: second.number });
  await expect(operatorRow.getByTestId('cycle-continue')).toBeVisible();
  await expect(operatorRow.getByTestId('cycle-more')).toBeVisible();
  await expect(page.getByTestId('cycle-create')).toBeVisible();

  console.log(
    'P6_3_CYCLE_LIST',
    JSON.stringify({ scheduleStates: ['已到期', '未到期', '未安排'], columns: 8, voided: true, operatorSame: true }),
  );
});

test('循环盘点新建抽屉：720px 四段、范围/层、日期禁未来、冲突名与 409 兜底', async ({ page }) => {
  test.setTimeout(240000);
  await openApp(page);
  const suffix = randomUUID().slice(0, 8).toUpperCase();
  const busy = await seedCounting(page, '冲突');

  await page.goto('/cycle-counts');
  const busyRow = page.getByTestId('cycle-schedule').locator('tbody tr').filter({ hasText: busy.warehouseName });
  await busyRow.getByTestId('cycle-schedule-create').click();
  const drawer = page.locator('.ant-drawer').filter({ hasText: '新建循环盘点' });
  await expect(drawer).toBeVisible();
  const box = await drawer.locator('.ant-drawer-content-wrapper').boundingBox();
  expect(box?.width ?? 0).toBeGreaterThanOrEqual(700);
  for (const section of ['盘点对象', '盘点规则', '范围明细', '盘点日期']) {
    await expect(drawer.getByText(section, { exact: true }).first()).toBeVisible();
  }
  const conflict = drawer.getByTestId('cycle-create-conflict');
  await expect(conflict).toContainText(busy.warehouseName);
  expect(await conflict.textContent()).not.toContain(busy.warehouseCode);
  await expect(drawer.getByRole('button', { name: '新建循环盘点', exact: true })).toBeDisabled();
  await page.screenshot({
    path: '.local/evidence/p6-3-cycle-count-create.png',
    fullPage: true,
    animations: 'disabled',
  });
  await drawer.locator('.ant-drawer-close').click();
  await expect(drawer).toHaveCount(0);

  // 可建仓：范围/层切换、日期禁未来，成功后进详情。
  const freeSuffix = randomUUID().slice(0, 8).toUpperCase();
  const freeName = `可建盘仓-${freeSuffix}`;
  const freeCode = await createWarehouse(page, freeName);
  await seedProductStock(freeCode, freeSuffix);
  await page.getByTestId('cycle-create').click();
  const create = page.locator('.ant-drawer').filter({ hasText: '新建循环盘点' });
  await pickMaster(create, '盘点仓库', freeName);
  const layerSelect = create.getByLabel('计量方式', { exact: true });
  await chooseSelectOption(page, layerSelect, '按件重盘点');
  await expect(create.getByText(/按件重盘点按批号、等级和单件重量分别清点件数/)).toBeVisible();
  await chooseSelectOption(page, layerSelect, '按包数和吨数盘点');
  await expect(create.getByText(/按包数和吨数盘点只抽盘按包数和吨数登记的库存/)).toBeVisible();
  const scopeSelect = create.getByLabel('抽盘范围', { exact: true });
  await chooseSelectOption(page, scopeSelect, '指定商品');
  await expect(create.getByLabel('指定商品', { exact: true })).toBeVisible();
  await chooseSelectOption(page, scopeSelect, '按区域');
  await create.getByLabel('盘点日期', { exact: true }).click();
  const tomorrow = dayjs(shanghaiToday()).add(1, 'day');
  await expect(page.locator('.ant-picker-dropdown:visible')).toBeVisible();
  if (tomorrow.month() !== dayjs(shanghaiToday()).month())
    await page.locator('.ant-picker-dropdown:visible .ant-picker-header-next-btn').click();
  await expect(
    page.locator(`.ant-picker-dropdown:visible .ant-picker-cell[title="${tomorrow.format('YYYY-MM-DD')}"]`),
  ).toHaveClass(/ant-picker-cell-disabled/);
  await page.keyboard.press('Escape');
  await create.getByLabel('区域', { exact: true }).fill('A区');
  await create.getByLabel('区域', { exact: true }).press('Tab');
  let createPosts = 0;
  page.on('request', (request) => {
    if (request.method() === 'POST' && new URL(request.url()).pathname === '/api/v1/cycle-counts')
      createPosts += 1;
  });
  const created = page.waitForResponse(
    (response) =>
      response.request().method() === 'POST' && new URL(response.url()).pathname === '/api/v1/cycle-counts',
  );
  await create.getByRole('button', { name: '新建循环盘点', exact: true }).click();
  const review = page.locator('.ant-modal').filter({ hasText: '核对循环盘点范围' });
  await expect(review).toBeVisible();
  await expect(review).toContainText(freeName);
  await expect(review).toContainText('按区域：A区');
  await expect(review).toContainText('按包数和吨数盘点');
  await expect(review).toContainText('月盘');
  expect(createPosts).toBe(0);
  await review.getByRole('button', { name: '确认新建循环盘点', exact: true }).click();
  const response = await created;
  expect(response.ok()).toBe(true);
  const count = (await response.json()).data as { id: string; number: string };
  await expect(page).toHaveURL(new RegExp(`/cycle-counts/${count.id}`));
  // P6-4 详情页头同时展示面包屑与标题两份单号，取首个可见即可（断言未放宽）。
  await expect(page.getByTestId('pro-page-header').getByText(count.number, { exact: true }).first()).toBeVisible();

  // 冲突检测查询失败不阻断提交，由服务端 409 中文兜底且输入保留。
  await page.route('**/api/v1/cycle-counts?page=1&pageSize=200&status=counting', (route) =>
    route.fulfill({
      status: 500,
      json: { code: 'TEST', message: '冲突检测失败', traceId: 'p6-3-cycle', data: null },
    }),
  );
  await page.goto('/cycle-counts');
  await page.getByTestId('cycle-create').click();
  const fallback = page.locator('.ant-drawer').filter({ hasText: '新建循环盘点' });
  await pickMaster(fallback, '盘点仓库', freeName);
  await fallback.getByLabel('区域', { exact: true }).fill('A区');
  await fallback.getByLabel('区域', { exact: true }).press('Tab');
  const rejected = page.waitForResponse(
    (request) =>
      request.request().method() === 'POST' && new URL(request.url()).pathname === '/api/v1/cycle-counts',
  );
  await fallback.getByRole('button', { name: '新建循环盘点', exact: true }).click();
  const fallbackReview = page.locator('.ant-modal').filter({ hasText: '核对循环盘点范围' });
  await expect(fallbackReview).toBeVisible();
  await fallbackReview.getByRole('button', { name: '确认新建循环盘点', exact: true }).click();
  expect((await rejected).status()).toBe(409);
  await expect(fallback.locator('.ant-alert-error')).toBeVisible();
  await expect(fallback.getByTestId('cycle-create-server-conflict')).toContainText(freeName);
  await expect(fallback.getByLabel('区域', { exact: true })).toHaveValue('A区');
  await page.unroute('**/api/v1/cycle-counts?page=1&pageSize=200&status=counting');

  console.log('P6_3_CYCLE_CREATE', JSON.stringify({ drawer: 720, conflictNamed: true, server409: true }));
});

test('循环盘点列表/日程：空/错/加载分区', async ({ page }) => {
  test.setTimeout(180000);
  await openApp(page);
  const listPattern = '**/api/v1/cycle-counts?**';
  const duePattern = '**/api/v1/cycle-counts/due';

  await page.route(duePattern, (route) =>
    route.fulfill({
      status: 500,
      json: { code: 'TEST', message: '日程验收失败', traceId: 'p6-3-due', data: null },
    }),
  );
  await page.goto('/cycle-counts');
  await expect(page.getByText('循环盘点日程加载失败')).toBeVisible();
  await expect(listTable(page)).toBeVisible();

  await page.unroute(duePattern);
  await page.route(duePattern, (route) =>
    route.fulfill({ json: { code: 'OK', message: 'ok', traceId: 'p6-3-due', data: { items: [] } } }),
  );
  await page.goto('/cycle-counts');
  await expect(page.getByText('暂无启用仓库，请先在基础资料维护启用仓库')).toBeVisible();
  await expect(page.getByRole('button', { name: '去维护仓库' })).toBeVisible();

  // 日程慢：先骨架，后空态；列表独立。
  await page.unroute(duePattern);
  await page.route(duePattern, async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 800));
    await route.fulfill({ json: { code: 'OK', message: 'ok', traceId: 'p6-3-due', data: { items: [] } } });
  });
  await page.goto('/cycle-counts');
  await expect(page.getByTestId('cycle-schedule-loading')).toBeVisible();
  await expect(page.getByText('暂无启用仓库，请先在基础资料维护启用仓库')).toBeVisible({ timeout: 10000 });
  await expect(listTable(page)).toBeVisible();
  await page.unroute(duePattern);

  // 列表慢：先列表骨架，日程已加载。
  await page.route(listPattern, async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 800));
    await route.fulfill({ json: { code: 'OK', message: 'ok', traceId: 'p6-3-list', data: { items: [], total: 0 } } });
  });
  await page.goto('/cycle-counts?page=1');
  await expect(page.getByTestId('page-data-loading')).toBeVisible();
  await expect(page.getByText('暂无循环盘点，点击「新建循环盘点」开始。')).toBeVisible({ timeout: 10000 });
  await expect(page.getByTestId('cycle-schedule').locator('tbody tr.ant-table-row').first()).toBeVisible();
  await page.unroute(listPattern);

  // 列表错误不清日程；错误重试保留条件。
  await page.route(listPattern, (route) =>
    route.fulfill({
      status: 500,
      json: { code: 'TEST', message: '列表验收失败', traceId: 'p6-3-list', data: null },
    }),
  );
  await page.goto('/cycle-counts?keyword=KEEP');
  await expect(page.getByText('循环盘点加载失败')).toBeVisible();
  await expect(page).toHaveURL(/keyword=KEEP/);
  await expect(page.getByTestId('cycle-schedule').locator('tbody tr.ant-table-row').first()).toBeVisible();
  await page.getByRole('button', { name: /重\s*试/ }).click();
  await expect(page).toHaveURL(/keyword=KEEP/);
  await page.unroute(listPattern);

  // 无条件下空态给新建；筛选态空态给清空；已作废空。
  await page.route(listPattern, (route) =>
    route.fulfill({ json: { code: 'OK', message: 'ok', traceId: 'p6-3-list', data: { items: [], total: 0 } } }),
  );
  await page.goto('/cycle-counts');
  await expect(page.getByText('暂无循环盘点，点击「新建循环盘点」开始。')).toBeVisible();
  await expect(page.getByTestId('cycle-create')).toBeVisible();
  await page.goto('/cycle-counts?keyword=NOPE');
  await expect(page.getByText('没有符合条件的循环盘点，可清空筛选后重试。')).toBeVisible();
  await page.getByRole('button', { name: '清空筛选' }).click();
  await expect(page).not.toHaveURL(/keyword=/);
  await page.getByRole('tab', { name: '已作废', exact: true }).click();
  await expect(page.getByText('暂无已作废的循环盘点')).toBeVisible();
  await page.unroute(listPattern);

  console.log('P6_3_CYCLE_STATES', JSON.stringify({ scheduleError: true, listError: true, empty: true, loading: true }));
});
