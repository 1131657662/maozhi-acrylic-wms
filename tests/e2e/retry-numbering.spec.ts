import { masterOption } from './master-search-helpers';
import { e2eDatabase, loginInventory } from './inventory-helpers';
import { test, expect, type Page } from '@playwright/test';
import { cleanupTrackedR1Owned, r1Owned, trackR1Owned } from './r1-test-cleanup';

// R1 R01 新用例的 teardown：响应丢失后服务器实际创建的那张入库单/出库计划只删自有记录。
test.afterEach(async () => {
  await cleanupTrackedR1Owned();
});

/**
 * FL-24：ProFormList 新增/删除行后会重渲染，旧写法在「添加商品」后立刻对第 2 行商品 `fill()`，
 * 输入可能落在即将被替换的节点上（下拉不展开、无候选，30s 超时；t21 隔离 repeat5 4 failed / 1 passed）。
 * 这里显式等「行数就绪 → 该行商品控件可见且可编辑」再点击聚焦、输入，并等候选可见后点选（不引入固定 sleep）。
 */
async function pickProduct(page: Page, index: number, code: string) {
  const products = page.getByLabel('商品', { exact: true });
  await expect(products).toHaveCount(index + 1);
  const field = products.nth(index);
  await expect(field).toBeVisible();
  await expect(field).toBeEnabled();
  await field.click();
  await field.fill(code);
  const option = page.locator('.ant-select-dropdown:visible .ant-select-item-option').filter({ hasText: code });
  await expect(option).toBeVisible({ timeout: 15000 });
  await option.click();
}

async function fillReceipt(page: Page) {
  await page.goto('/inbound/new');
  await page.getByLabel('货主').fill('DEMO-SUPPLIER');
  await masterOption(page, '合成货主').click();
  await page.getByLabel('仓库').fill('DEMO-WH');
  await masterOption(page, '合成仓库', 'DEMO-WH').click();
  await pickProduct(page, 0, 'ACR-032');
  await page.getByLabel('包数', { exact: true }).fill('3');
  await page.getByLabel('本次总重量（吨）').fill('0.4321');
  const add = page.getByRole('button', { name: '添加商品' });
  await add.click();
  await page.getByRole('button', { name: '删除第 2 行' }).click();
  await page.getByRole('button', { name: '确认删除' }).click();
  await expect(page.getByLabel('包数', { exact: true })).toHaveCount(1);
  await expect(page.getByRole('button', { name: '删除第 1 行' })).toBeDisabled();
  await add.click();
  // FL-24 真实触发链：删除第 2 行后，表单会把焦点送回表内（删除后聚焦目标行 = 新的第 1 行，延迟 600ms）。
  // 若在它落定前就开始在新行输入，这次延迟聚焦会抢走焦点并清空商品搜索文本、收起下拉 → 等不到候选。
  // 这里显式等这次「删除后焦点」落定（不是固定 sleep，也不改产品行为）。
  await expect(page.getByLabel('商品', { exact: true }).first()).toBeFocused({ timeout: 5000 });
  await pickProduct(page, 1, 'SRC-ERP-A');
  await page.getByLabel('包数', { exact: true }).nth(1).fill('5');
  await page.getByLabel('本次总重量（吨）').nth(1).fill('1.2345');
}

async function expectTwoLines(page: Page) {
  const packages = page.getByLabel('包数', { exact: true });
  const tonnes = page.getByLabel('本次总重量（吨）', { exact: true });
  await expect(packages).toHaveCount(2);
  await expect(packages.nth(0)).toHaveValue('3');
  await expect(tonnes.nth(0)).toHaveValue('0.4321');
  await expect(packages.nth(1)).toHaveValue('5');
  await expect(tonnes.nth(1)).toHaveValue('1.2345');
  await expect(page.locator('.receipt-totals')).toHaveCount(1);
  await expect(page.locator('.receipt-submit').getByText('8 包', { exact: true })).toBeVisible();
  await expect(page.locator('.receipt-submit').getByText('1.6666 吨', { exact: true })).toBeVisible();
}
test('B1a 创建入库已成功但响应丢失，同表单重试使用原键和正文', async ({ page }) => {
  await loginInventory(page);
  await fillReceipt(page);
  const attempts: { key: string | undefined; body: string | null }[] = [];
  let createdId = '';
  let releaseResponse!: () => void;
  const heldResponse = new Promise<void>((resolve) => { releaseResponse = resolve; });
  await page.route('**/api/v1/inbound', async (route) => {
    if (route.request().method() !== 'POST') return route.continue();
    attempts.push({ key: route.request().headers()['idempotency-key'], body: route.request().postData() });
    const response = await route.fetch();
    if (attempts.length === 1) {
      expect(response.ok()).toBeTruthy();
      createdId = (await response.json()).data.id;
      await heldResponse;
      return route.abort('connectionreset');
    }
    return route.fulfill({ response });
  });
  const remove = { name: /^删除第 \d+ 行$/ };
  try {
    await Promise.all([
      page.waitForRequest((request) => request.method() === 'POST' && new URL(request.url()).pathname === '/api/v1/inbound'),
      page.getByRole('button', { name: '创建待确认入库单', exact: true }).click(),
    ]);
    await expect.poll(() => createdId).not.toBe('');
    await test.step('首次 POST 已建单、响应未释放：两行合计不变，两个删除按钮均禁用', async () => {
      await expectTwoLines(page);
      await expect(page.getByRole('button', remove)).toHaveCount(2);
      await expect(page.getByRole('button', { ...remove, disabled: true })).toHaveCount(2);
    });
  } finally {
    releaseResponse();
  }
  await expect(page.locator('.ant-alert').filter({ hasText: '网络连接中断' })).toBeVisible();
  await test.step('响应丢失：两行及合计保留，删除与输入恢复可用', async () => {
    await expectTwoLines(page);
    await expect(page.getByRole('button', { ...remove, disabled: false })).toHaveCount(2);
    for (const [index, code] of ['ACR-032', 'SRC-ERP-A'].entries()) {
      const row = page.locator('.receipt-line').nth(index);
      await expect(row.getByText(code, { exact: true })).toBeVisible();
      await expect(row.getByLabel('包数', { exact: true })).toBeEditable();
      await expect(row.getByLabel('本次总重量（吨）', { exact: true })).toBeEditable();
    }
  });
  const retry = page.getByRole('button', { name: /创建待确认入库单$/ });
  await expect(retry).toBeEnabled();
  await expect(retry).not.toHaveClass(/ant-btn-loading/);
  console.log(
    'B1A_RETRY_UI',
    await retry.evaluate((button) => ({ classes: button.className, text: button.textContent })),
  );
  await test.step('原样重试：幂等键和原始正文相同，返回首次建单详情', async () => {
    await retry.click();
    await expect(page).toHaveURL(new RegExp(`/inbound/${createdId}$`));
    expect(attempts).toHaveLength(2);
    expect(attempts[0]?.key).toBeTruthy();
    expect(attempts[0]?.body).toBeTruthy();
    expect(attempts[1]).toEqual(attempts[0]);
  });
});

async function resumeInboundDraft(page: Page) {
  const dialog = page.getByRole('dialog').filter({ hasText: '发现未提交的草稿' });
  await expect(dialog).toBeVisible({ timeout: 15000 });
  await dialog.getByRole('button', { name: /继续上次填写/ }).click();
  await expect(dialog).toHaveCount(0);
}

async function countRows(table: 'inbound_receipts' | 'outbound_orders') {
  const db = e2eDatabase();
  try {
    return Number((await db.get(`SELECT COUNT(*) AS n FROM ${table}`))?.n ?? 0);
  } finally {
    await db.close();
  }
}

async function openSupplement(page: Page) {
  const header = page.getByRole('button', { name: /^补充信息/ });
  await expect(header).toBeVisible();
  if ((await header.getAttribute('aria-expanded')) !== 'true') await header.click();
  await expect(header).toHaveAttribute('aria-expanded', 'true');
}

async function fillPlan(page: Page) {
  await page.goto('/outbound/new');
  for (const [field, code] of [
    ['货主', 'DEMO-SUPPLIER'],
    ['客户', 'DEMO-CUST-1'],
    ['仓库', 'DEMO-WH'],
    ['商品', 'ACR-032'],
  ] as const) {
    await page.getByLabel(field, { exact: true }).fill(code);
    await page
      .locator('.ant-select-dropdown:visible .ant-select-item-option')
      .filter({ hasText: field === '货主' ? '合成货主' : code })
      .first()
      .click();
  }
  await page.getByLabel('车号', { exact: true }).fill('苏F80807');
  await page.getByLabel('计划包数', { exact: true }).fill('3');
  await page.getByLabel('计划吨数', { exact: true }).fill('0.4321');
}

test('R01 入库建单成功但响应丢失：刷新恢复后原样重提沿用原键原正文，只生成一张待确认单', async ({ page }) => {
  test.setTimeout(120000);
  trackR1Owned();
  await loginInventory(page);
  await fillReceipt(page);
  const attempts: { key: string | undefined; body: string | null }[] = [];
  let createdId = '';
  let firstStatus = 0;
  await page.route('**/api/v1/inbound', async (route) => {
    if (route.request().method() !== 'POST') return route.continue();
    attempts.push({ key: route.request().headers()['idempotency-key'], body: route.request().postData() });
    if (attempts.length === 1) {
      // 服务器已成功建单；连接在响应到达页面前中断（模拟“已成功、响应丢失”）。
      const response = await route.fetch();
      firstStatus = response.status();
      createdId = (await response.json()).data.id;
      r1Owned()?.receipt(createdId);
      return route.abort('connectionreset');
    }
    return route.continue();
  });
  const before = await countRows('inbound_receipts');
  await page.getByRole('button', { name: '创建待确认入库单', exact: true }).click();
  await expect(page.locator('.ant-alert').filter({ hasText: '网络连接中断' })).toBeVisible();
  expect(firstStatus).toBe(200);
  expect(createdId).not.toBe('');
  // 失败后表单仍在并保留草稿（2 秒防抖/失焦自动保存；此处显式点保存草稿确认已落本机）。
  const saveDraft = page.getByRole('button', { name: '保存草稿', exact: true });
  await expect(saveDraft).toBeEnabled();
  await saveDraft.click();
  await expect(page.getByText('草稿已保存', { exact: true })).toBeVisible();
  await page.reload();
  await resumeInboundDraft(page);
  await expect(page.getByLabel('包数', { exact: true }).first()).toHaveValue('3');
  await page.getByRole('button', { name: '创建待确认入库单', exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/inbound/${createdId}$`));
  expect(attempts).toHaveLength(2);
  expect(attempts[0]?.key).toBeTruthy();
  expect(attempts[1]?.key).toBe(attempts[0]?.key);
  expect(attempts[1]?.body).toBe(attempts[0]?.body);
  // 只生成一张待确认入库单：第二次由服务端按原键重放并返回首次单据。
  expect((await countRows('inbound_receipts')) - before).toBe(1);
});

test('R01 出库计划建单成功但响应丢失：刷新恢复后原样重提沿用原键原正文，只生成一张待确认单', async ({ page }) => {
  test.setTimeout(120000);
  trackR1Owned();
  await loginInventory(page);
  await fillPlan(page);
  const attempts: { key: string | undefined; body: string | null }[] = [];
  let createdId = '';
  let firstStatus = 0;
  await page.route('**/api/v1/outbound', async (route) => {
    if (route.request().method() !== 'POST') return route.continue();
    attempts.push({ key: route.request().headers()['idempotency-key'], body: route.request().postData() });
    if (attempts.length === 1) {
      const response = await route.fetch();
      firstStatus = response.status();
      createdId = (await response.json()).data.id;
      r1Owned()?.order(createdId);
      return route.abort('connectionreset');
    }
    return route.continue();
  });
  const before = await countRows('outbound_orders');
  await page.getByRole('button', { name: '创建出库计划', exact: true }).click();
  await expect(page.locator('.ant-alert').filter({ hasText: '网络连接中断' })).toBeVisible();
  expect(firstStatus).toBe(200);
  expect(createdId).not.toBe('');
  const saveDraft = page.getByRole('button', { name: '保存草稿', exact: true });
  await expect(saveDraft).toBeEnabled();
  await saveDraft.click();
  await expect(page.getByText('草稿已保存', { exact: true })).toBeVisible();
  await page.reload();
  const dialog = page.getByRole('dialog').filter({ hasText: '发现未提交的草稿' });
  await expect(dialog).toBeVisible({ timeout: 15000 });
  await dialog.getByRole('button', { name: /继续上次填写/ }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByLabel('车号', { exact: true })).toHaveValue('苏F80807');
  await page.getByRole('button', { name: '创建出库计划', exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/outbound/${createdId}$`));
  expect(attempts).toHaveLength(2);
  expect(attempts[0]?.key).toBeTruthy();
  expect(attempts[1]?.key).toBe(attempts[0]?.key);
  expect(attempts[1]?.body).toBe(attempts[0]?.body);
  expect((await countRows('outbound_orders')) - before).toBe(1);
});

test('R01 响应丢失后刷新改了备注再提交：仍用原键，服务端拒绝冲突且不新增第二张、输入保留', async ({ page }) => {
  test.setTimeout(120000);
  trackR1Owned();
  await loginInventory(page);
  await fillReceipt(page);
  const attempts: { key: string | undefined; body: string | null }[] = [];
  let createdId = '';
  await page.route('**/api/v1/inbound', async (route) => {
    if (route.request().method() !== 'POST') return route.continue();
    attempts.push({ key: route.request().headers()['idempotency-key'], body: route.request().postData() });
    if (attempts.length === 1) {
      const response = await route.fetch();
      createdId = (await response.json()).data.id;
      r1Owned()?.receipt(createdId);
      return route.abort('connectionreset');
    }
    return route.continue();
  });
  const before = await countRows('inbound_receipts');
  await page.getByRole('button', { name: '创建待确认入库单', exact: true }).click();
  await expect(page.locator('.ant-alert').filter({ hasText: '网络连接中断' })).toBeVisible();
  const saveDraft = page.getByRole('button', { name: '保存草稿', exact: true });
  await expect(saveDraft).toBeEnabled();
  await saveDraft.click();
  await expect(page.getByText('草稿已保存', { exact: true })).toBeVisible();
  await page.reload();
  await resumeInboundDraft(page);
  await openSupplement(page);
  await page.getByLabel('单据备注（选填）', { exact: true }).fill('刷新后补充的备注');
  const conflict = page.waitForResponse(
    (response) => response.url().endsWith('/api/v1/inbound') && response.request().method() === 'POST' && response.status() === 409,
  );
  await page.getByRole('button', { name: '创建待确认入库单', exact: true }).click();
  expect((await conflict).status()).toBe(409);
  expect(attempts).toHaveLength(2);
  expect(attempts[1]?.key).toBe(attempts[0]?.key);
  expect(attempts[1]?.body).not.toBe(attempts[0]?.body);
  expect(attempts[1]?.body).toContain('刷新后补充的备注');
  // 不新增第二张待确认单；页面停留原表单并保留用户输入。
  expect((await countRows('inbound_receipts')) - before).toBe(1);
  expect(createdId).not.toBe('');
  await expect(page).toHaveURL('/inbound/new');
  await expect(page.getByLabel('单据备注（选填）', { exact: true })).toHaveValue('刷新后补充的备注');
});
