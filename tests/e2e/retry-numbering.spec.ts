import { masterOption } from './master-search-helpers';
import { test, expect, type Page } from '@playwright/test';

async function login(page: Page) {
  await page.goto('/user/login');
  await page.getByLabel('用户名', { exact: true }).fill('owner');
  await page.getByLabel('密码', { exact: true }).fill('e2e-only-password');
  await page.getByRole('button', { name: /登\s*录/ }).click();
  await expect(page).toHaveURL('/');
  await expect(page.getByRole('heading', { name: '工作台', exact: true })).toBeVisible();
}
async function fillReceipt(page: Page) {
  await page.goto('/inbound/new');
  await page.getByLabel('供应商').fill('DEMO-SUPPLIER');
  await masterOption(page, '合成供应商', 'DEMO-SUPPLIER').click();
  await page.getByLabel('仓库').fill('DEMO-WH');
  await masterOption(page, '合成仓库', 'DEMO-WH').click();
  await page.getByLabel('商品', { exact: true }).fill('ACR-032');
  await page.locator('.ant-select-item-option').filter({ hasText: 'ACR-032' }).click();
  await page.getByLabel('包数', { exact: true }).fill('3');
  await page.getByLabel('本次总重量（吨）').fill('0.4321');
  const add = page.getByRole('button', { name: '添加商品' });
  await add.click();
  await page.getByRole('button', { name: '删除第 2 行' }).click();
  await page.getByRole('button', { name: '确认删除' }).click();
  await expect(page.getByLabel('包数', { exact: true })).toHaveCount(1);
  await expect(page.getByRole('button', { name: '删除第 1 行' })).toBeDisabled();
  await add.click();
  await page.getByLabel('商品', { exact: true }).nth(1).fill('SRC-ERP-A');
  await page.locator('.ant-select-dropdown:visible .ant-select-item-option').filter({ hasText: 'SRC-ERP-A' }).click();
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
  await login(page);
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
