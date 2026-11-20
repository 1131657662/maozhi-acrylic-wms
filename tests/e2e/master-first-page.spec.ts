import { randomUUID } from 'node:crypto';
import { expect } from '@playwright/test';
import { test } from './list-test';
import { masterPage, mockProduct, searchPopup, searchOptions } from './master-search-helpers';

test('空词首页失败只显示重试，重试成功才显示空结果', async ({ page }) => {
  let calls = 0;
  await page.route('**/api/v1/master/products?**', async route => {
    if (++calls === 1) await route.fulfill({ status: 503, json: { code: 'UNAVAILABLE', message: '服务暂时不可用' } });
    else await masterPage(route, []);
  });
  await page.goto('/inbound/new');
  await page.getByLabel('商品', { exact: true }).click();
  const popup = searchPopup(page);
  await expect(popup).toContainText('加载失败，请重试');
  await expect(popup.getByText('暂无匹配商品')).toHaveCount(0);
  await popup.getByRole('button', { name: '重试', exact: true }).click();
  await expect(popup).toContainText('暂无匹配商品');
  expect(calls).toBe(2);
});

test('输入关键词取消未完成首页，即使另有同类闭合选择器', async ({ page }) => {
  let release!: () => void;
  const held = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/api/v1/master/products?**', async route => {
    const word = new URL(route.request().url()).searchParams.get('q');
    if (!word) await held;
    await masterPage(route, [mockProduct(word ? 'KEYWORD' : 'FIRST')]);
  });
  await page.goto('/inbound/new');
  await page.getByRole('button', { name: '添加商品' }).click();
  const input = page.getByLabel('商品', { exact: true }).first();
  const first = page.waitForRequest(req => new URL(req.url()).searchParams.get('q') === '');
  await input.click();
  const request = await first;
  const aborted = page.waitForEvent('requestfailed', req => req === request);
  try {
    await input.fill('检索');
    await aborted;
    expect(request.failure()?.errorText).toMatch(/ABORT/i);
    await expect(searchOptions(page)).toContainText('KEYWORD');
  } finally { release(); }
});

test('新建或编辑商品只作废商品首页，供应商首页仍命中缓存', async ({ page }) => {
  const code = 'CACHE-' + randomUUID().slice(0, 8);
  const reads = { products: 0, suppliers: 0 };
  page.on('request', request => {
    const { pathname, searchParams } = new URL(request.url());
    const catalog = pathname.split('/').pop();
    if (searchParams.get('q') === '' && searchParams.get('page') === '1' && (catalog === 'products' || catalog === 'suppliers')) reads[catalog]++;
  });
  async function checkPages(productReads: number) {
    for (const label of ['供应商', '商品']) {
      const input = page.getByLabel(label, { exact: true });
      await input.click();
      await expect(searchOptions(page).first()).toBeVisible();
      await input.press('Escape');
    }
    expect(reads).toEqual({ products: productReads, suppliers: 1 });
  }
  await page.goto('/inbound/new');
  await checkPages(1);
  for (const operation of ['新建', '编辑']) {
    await page.locator('a[href="/master-data"]').first().click();
    if (operation === '新建') {
      await page.getByRole('button', { name: '新增基础资料', exact: true }).click();
      await page.getByRole('dialog').getByLabel('编码', { exact: true }).fill(code);
    } else {
      const search = page.getByLabel('搜索基础资料');
      await search.fill(code);
      await search.press('Enter');
      await page.getByRole('row').filter({ hasText: code }).getByRole('button', { name: '编辑' }).click();
    }
    const drawer = page.getByRole('dialog');
    await drawer.getByLabel('名称', { exact: true }).fill(operation + '缓存样本');
    await drawer.getByRole('button', { name: /保\s*存/ }).click();
    await expect(drawer).toHaveCount(0);
    await page.goBack();
    await expect(page).toHaveURL(/\/inbound\/new$/);
    await checkPages(operation === '新建' ? 2 : 3);
  }
});
