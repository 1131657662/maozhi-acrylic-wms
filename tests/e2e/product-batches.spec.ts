import { randomUUID } from 'node:crypto';
import { expect, type Locator, type Page } from '@playwright/test';
import { test } from './list-test';
import { post } from './inventory-helpers';

interface Product {
  id: string;
  name: string;
  model: string;
}

async function createProduct(page: Page, name: string): Promise<Product> {
  const response = await post(page, '/master/products', {
    ownerCode: 'DEMO-SUPPLIER',
    name,
    model: '1.5dtex * 38mm',
  });
  expect(response.status()).toBe(200);
  return (await response.json()).data as Product;
}

async function createBatchByApi(page: Page, product: Product, batchNo: string) {
  const response = await post(page, '/master/batches', {
    ownerCode: 'DEMO-SUPPLIER',
    productId: product.id,
    batchNo,
  });
  expect(response.status()).toBe(200);
  return (await response.json()).data as { id: string };
}

/** MasterSelect（货主/商品）用输入关键字 + 点第一条候选项。 */
async function pickMaster(page: Page, drawer: Locator, label: string, keyword: string, option: string) {
  await drawer.getByLabel(label, { exact: true }).fill(keyword);
  await page
    .locator('.ant-select-dropdown:visible .ant-select-item-option')
    .filter({ hasText: option })
    .first()
    .click();
}

async function openCreateBatch(page: Page, product: Product, batchNo: string): Promise<Locator> {
  await page.getByRole('button', { name: '新增批次', exact: true }).click();
  // P11：批次列表在商品行的 720px 抽屉里，新建批次的编辑器是第二层弹窗（按标题区分）。
  const drawer = page.getByRole('dialog', { name: '新增批次', exact: true });
  // P23 B 方案：商品行内新建沿用当前商品上下文（货主/商品预填并锁定），不再手选。
  await expect(drawer.getByLabel('货主', { exact: true })).toBeDisabled();
  await expect(drawer.getByLabel('商品', { exact: true })).toBeDisabled();
  await expect(drawer).toContainText(product.name);
  await drawer.getByLabel('批号', { exact: true }).fill(batchNo);
  return drawer;
}

const BATCH_ROW = (page: Page, text: string) => page.getByRole('row').filter({ hasText: text });

test('P2-2 商品行批次抽屉：view=batches 深链、建档、重复批号提示、编辑与停用', async ({ page }) => {
  test.setTimeout(120000);
  const suffix = randomUUID().slice(0, 8);
  const product = await createProduct(page, `批次E2E-${suffix}`);
  const batchNo = `B-${suffix}`;
  await page.goto(`/master-data?view=batches&productId=${product.id}`);
  // 旧深链：打开该商品的批次抽屉，且该商品下暂无批次（等级列不读单据行，P2 只作占位）。
  await expect(page.getByRole('dialog').filter({ hasText: '批次' })).toBeVisible();
  await expect(page.getByText('该商品暂无批次', { exact: true })).toBeVisible();

  // 建档：货主 + 商品 + 批号必填，保存后回到列表。
  const drawer = await openCreateBatch(page, product, batchNo);
  await drawer.getByRole('button', { name: /保\s*存/ }).click();
  await expect(drawer).toHaveCount(0);
  await expect(page.getByRole('cell', { name: batchNo, exact: true })).toBeVisible();

  // 重复批号：422 中文提示，不新建；抽屉保留未保存内容。
  const duplicate = await openCreateBatch(page, product, batchNo);
  await duplicate.getByRole('button', { name: /保\s*存/ }).click();
  await expect(page.getByText('该货主该商品下已存在相同批号').first()).toBeVisible();
  await page.reload();

  // 编辑：改批号成功，列表显示新值（货主与商品在抽屉里只读）。
  const renamed = `${batchNo}-A`;
  await BATCH_ROW(page, batchNo).getByRole('button', { name: `编辑 ${batchNo}`, exact: true }).click();
  const editor = page.getByRole('dialog', { name: `${batchNo} · 编辑`, exact: true });
  await expect(editor.getByLabel('货主', { exact: true })).toBeDisabled();
  await expect(editor.getByLabel('商品', { exact: true })).toBeDisabled();
  await editor.getByLabel('批号', { exact: true }).fill(renamed);
  await editor.getByRole('button', { name: /保\s*存/ }).click();
  await expect(editor).toHaveCount(0);
  await expect(page.getByRole('cell', { name: renamed, exact: true })).toBeVisible();

  // 停用：二次确认后状态显示「停用」、行操作变「启用」，启用筛选看不到，历史仍可查。
  const patched = page.waitForResponse(
    (response) => response.url().includes('/master/batches/') && response.request().method() === 'PATCH',
  );
  await BATCH_ROW(page, renamed).getByRole('button', { name: `停用 ${renamed}`, exact: true }).click();
  const confirm = page.locator('.ant-popconfirm');
  await expect(confirm).toBeVisible();
  await expect(confirm).toContainText('确认停用该批次？');
  await confirm.getByRole('button', { name: /确\s*认/ }).click();
  expect((await patched).ok()).toBeTruthy();
  // 写入成功后行操作变为「启用」；等 loading 结束再断言，避免把按钮的加载态当成未更新。
  await expect(BATCH_ROW(page, renamed).getByRole('button', { name: /启用/ })).toBeVisible({ timeout: 15000 });
  await expect(BATCH_ROW(page, renamed)).toContainText('停用');
  // P23-10：商品表也有“状态”筛选；批次筛选须限定在批次抽屉内（抽屉打开时列表仍在 DOM）。
  const batchDrawer = page.getByRole('dialog').filter({ hasText: '批次' });
  await batchDrawer.getByLabel('状态', { exact: true }).click();
  await page.locator('.ant-select-dropdown:visible .ant-select-item-option').filter({ hasText: '启用' }).click();
  await expect(page.getByRole('cell', { name: renamed, exact: true })).toHaveCount(0);
  await batchDrawer.getByLabel('状态', { exact: true }).click();
  await page.locator('.ant-select-dropdown:visible .ant-select-item-option').filter({ hasText: '全部状态' }).click();
  await expect(page.getByRole('cell', { name: renamed, exact: true })).toBeVisible();
  // 关闭态下拉的收起动画会短暂离开布局；等它结束再量宽度，避免把动画帧当成页面溢出。
  await page.waitForFunction(
    () => !document.querySelector('.ant-select-dropdown:not(.ant-select-dropdown-hidden)'),
  );
  // 等保存成功的全局提示消失，截图只保留稳定版式。
  await expect(page.locator('.ant-message-notice')).toHaveCount(0, { timeout: 8000 });

  for (const [width, height] of [
    [1440, 960],
    [1280, 800],
  ] as const) {
    await page.setViewportSize({ width, height });
    await expect(page.getByRole('button', { name: '新增批次', exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
    await page.screenshot({ path: `.local/evidence/p2-2/batches-${width}.png`, fullPage: true, animations: 'disabled' });
  }
  console.log('P2_2_UI_BATCHES', JSON.stringify({ batchNo: renamed, product: product.name, widths: [1440, 1280] }));
});

test('P2-2 商品行「批次」入口带 productId 过滤，刷新与关闭保持', async ({ page }) => {
  test.setTimeout(120000);
  const suffix = randomUUID().slice(0, 8);
  const productA = await createProduct(page, `批次入口甲-${suffix}`);
  const productB = await createProduct(page, `批次入口乙-${suffix}`);
  const batchA = `A-${suffix}`,
    batchB = `B-${suffix}`;
  await createBatchByApi(page, productA, batchA);
  await createBatchByApi(page, productB, batchB);

  await page.goto('/master-data');
  await page.getByLabel('搜索基础资料').fill(productA.name);
  await page.getByLabel('搜索基础资料').press('Enter');
  const row = page.getByRole('row').filter({ hasText: productA.name });
  await row.getByRole('button', { name: `批次 ${productA.name}`, exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`productId=${productA.id}`));
  // 新链接只写 productId；批次抽屉只显示该商品的批次。
  await expect(page).not.toHaveURL(/view=batches/);
  await expect(page.getByRole('dialog')).toContainText(productA.name);
  await expect(page.getByRole('cell', { name: batchA, exact: true })).toBeVisible();
  await expect(page.getByRole('cell', { name: batchB, exact: true })).toHaveCount(0);

  // 刷新保持该商品抽屉。
  await page.reload();
  await expect(page.getByRole('dialog')).toContainText(productA.name);
  await expect(page.getByRole('cell', { name: batchA, exact: true })).toBeVisible();
  await expect(page.getByRole('cell', { name: batchB, exact: true })).toHaveCount(0);

  // 关闭抽屉回到商品列表；另一个商品仍只显示自己的批次。
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page).not.toHaveURL(/productId=/);
  await page.goto(`/master-data?view=batches&productId=${productB.id}`);
  await expect(page.getByRole('cell', { name: batchB, exact: true })).toBeVisible();
  await expect(page.getByRole('cell', { name: batchA, exact: true })).toHaveCount(0);
  console.log('P2_2_UI_PRODUCT_FILTER', JSON.stringify({ batchA, batchB, productId: productA.id }));
});
