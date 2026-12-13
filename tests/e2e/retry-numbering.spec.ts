import { masterOption } from './master-search-helpers';
import { loginInventory } from './inventory-helpers';
import { test, expect, type Page } from '@playwright/test';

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
