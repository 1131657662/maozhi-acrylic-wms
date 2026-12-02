import { randomUUID } from 'node:crypto';
import { expect, type Page } from '@playwright/test';
import { detailSchema, type Detail } from '@wms/contracts';
import { test } from './list-test';
import { post } from './inventory-helpers';

interface Product {
  id: string;
  name: string;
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

async function createBatch(page: Page, productId: string, batchNo: string) {
  const response = await post(page, '/master/batches', {
    ownerCode: 'DEMO-SUPPLIER',
    productId,
    batchNo,
  });
  expect(response.status()).toBe(200);
  return (await response.json()).data as { id: string; batchNo: string };
}

async function pickMaster(page: Page, label: string, keyword: string, option: string) {
  await page.getByLabel(label, { exact: true }).fill(keyword);
  await page
    .locator('.ant-select-dropdown:visible .ant-select-item-option')
    .filter({ hasText: option })
    .first()
    .click();
}

async function openApp(page: Page) {
  // 先打开一次工作台，等 Umi dev server 编译完成并挂上 /api 代理再走接口，避免首个请求被 SPA 回退成 HTML。
  await page.goto('/');
  await expect(page.getByRole('heading', { name: '工作台', exact: true })).toBeVisible({ timeout: 120000 });
}

async function expectNoPageOverflow(page: Page) {
  for (const [width, height] of [
    [1440, 960],
    [1280, 800],
  ] as const) {
    await page.setViewportSize({ width, height });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
}

async function createPlan(page: Page, productId: string): Promise<Detail> {
  const response = await post(page, '/outbound', {
    warehouseCode: 'DEMO-WH',
    customerCode: 'DEMO-CUST-1',
    vehicleNo: '苏F80807',
    lines: [{ productCode: productId, plannedPackages: 5, plannedWeightGrams: 1_000_000 }],
  });
  expect(response.status()).toBe(200);
  return detailSchema.parse((await response.json()).data);
}

test('入库按件重：批次按货主+商品过滤、等级建议/手选、件重自动统计并回显', async ({ page }) => {
  test.setTimeout(180000);
  await openApp(page);
  const suffix = randomUUID().slice(0, 8);
  const product = await createProduct(page, `行批次-${suffix}`);
  const otherProduct = await createProduct(page, `行批次他品-${suffix}`);
  const batch = await createBatch(page, product.id, `B-${suffix}`);
  const secondBatch = await createBatch(page, product.id, `B2-${suffix}`);
  const otherBatch = await createBatch(page, otherProduct.id, `O-${suffix}`);

  await page.goto('/inbound/new');
  await pickMaster(page, '货主', 'DEMO-SUPPLIER', '合成货主');
  await pickMaster(page, '仓库', 'DEMO-WH', 'DEMO-WH');
  const group = page.locator('.receipt-line-group').first();
  await pickMaster(page, '商品', product.name, product.name);

  // 批次候选只来自本行商品（同货主另一商品的批次不出现），货主+商品未就绪前不可选。
  const batchSelect = group.getByLabel('批次', { exact: true });
  const grade = group.getByLabel('等级', { exact: true });
  // 等级依附批次：未选批次时等级禁用，选择批次后才可填。
  await expect(grade).toBeDisabled();
  await expect(batchSelect).toBeEnabled();
  await batchSelect.click();
  const popup = page.locator('.ant-select-dropdown:visible');
  await expect(popup.locator('.ant-select-item-option').filter({ hasText: batch.batchNo })).toHaveCount(1);
  await expect(popup.getByText(otherBatch.batchNo, { exact: false })).toHaveCount(0);
  await popup.locator('.ant-select-item-option').filter({ hasText: batch.batchNo }).click();
  await expect(grade).toBeEnabled();

  // 等级候选只是建议（常量），可自由输入；切换批次会清空旧等级。
  await grade.fill('优');
  await popup.locator('.ant-select-item-option').filter({ hasText: '优等品' }).click();
  await expect(grade).toHaveValue('优等品');
  await batchSelect.click();
  await page
    .locator('.ant-select-dropdown:visible .ant-select-item-option')
    .filter({ hasText: secondBatch.batchNo })
    .click();
  await expect(grade).toHaveValue('');
  await expect(grade).toBeEnabled();
  await batchSelect.click();
  await page
    .locator('.ant-select-dropdown:visible .ant-select-item-option')
    .filter({ hasText: batch.batchNo })
    .click();
  await grade.fill('优');
  await page.locator('.ant-select-dropdown:visible .ant-select-item-option').filter({ hasText: '优等品' }).click();
  await expect(grade).toHaveValue('优等品');

  // 计量模式切到按件重：件数与总重量自动统计。
  await group.getByText('按件重', { exact: true }).click();
  await group.getByRole('button', { name: '录入件重' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText('录入件重明细', { exact: true })).toBeVisible();
  await dialog.getByLabel('单件重量（kg）').fill('305.5');
  await dialog.getByLabel('件数', { exact: true }).fill('2');
  await dialog.getByRole('button', { name: /^添\s*加$/ }).click();
  await dialog.getByLabel('单件重量（kg）').fill('306');
  await dialog.getByLabel('件数', { exact: true }).fill('1');
  await dialog.getByRole('button', { name: /^添\s*加$/ }).click();
  await expect(dialog.getByText('305.5 kg × 2 件', { exact: true })).toBeVisible();
  await expect(dialog.getByText('306 kg × 1 件', { exact: true })).toBeVisible();
  await expect(dialog.getByText('合计：3 件 · 0.9170 吨', { exact: true })).toBeVisible();
  await dialog.getByRole('button', { name: /^确\s*定$/ }).click();
  await expect(dialog).toHaveCount(0);
  await expect(group.getByText('3 件 · 合计 0.9170 吨', { exact: false })).toBeVisible();
  await expect(group.getByLabel('件数（自动）', { exact: true })).toHaveValue('3');
  await expect(group.getByLabel('本次总重量（吨）', { exact: true })).toHaveValue('0.9170');
  await expectNoPageOverflow(page);

  const saved = page.waitForResponse(
    (response) => response.request().method() === 'POST' && new URL(response.url()).pathname === '/api/v1/inbound',
  );
  await page.getByRole('button', { name: '创建待确认入库单' }).click();
  const response = await saved;
  expect(response.ok()).toBe(true);
  const body = response.request().postDataJSON();
  expect(body.lines).toEqual([
    expect.objectContaining({
      productCode: product.id,
      packages: 3,
      weightGrams: 917000,
      measureMode: 'piece_weight',
      batchId: batch.id,
      grade: '优等品',
      pieceWeightsGrams: [305500, 305500, 306000],
    }),
  ]);
  const receipt = (await response.json()).data as { id: string };
  await expect(page).toHaveURL('/inbound/' + receipt.id);

  // 详情回显：批次批号、等级、计量与逐件重量摘要。
  await expect(page.getByText(`批次 ${batch.batchNo} · 等级 优等品 · 按件重`, { exact: true }).first()).toBeVisible();
  await expect(page.getByText('件重明细 305.5×2、306×1 kg（3 件）', { exact: true }).first()).toBeVisible();
  await expectNoPageOverflow(page);

  // 模板复制保留批次/等级/计量与件重明细（新单仍由服务端重新校验批次归属与启用）。
  await page.getByRole('link', { name: '以此单为模板新建' }).click();
  await expect(page).toHaveURL(/\/inbound\/new\?from=/);
  const copied = page.locator('.receipt-line-group').first();
  await expect(copied.locator('.line-batch-select')).toContainText(batch.batchNo);
  await expect(copied.getByLabel('等级', { exact: true })).toHaveValue('优等品');
  await expect(copied.getByText('3 件 · 合计 0.9170 吨', { exact: false })).toBeVisible();
  // 复制行同样保留批次/等级：复制第 1 行后第二行等级仍有值。
  await copied.getByRole('button', { name: '复制第 1 行' }).click();
  await expect(page.locator('.receipt-line-group')).toHaveCount(2);
  const copiedSecond = page.locator('.receipt-line-group').nth(1);
  await expect(copiedSecond.locator('.line-batch-select')).toContainText(batch.batchNo);
  await expect(copiedSecond.getByLabel('等级', { exact: true })).toHaveValue('优等品');
  // 模板复制后提交：payload 保留原等级（两行均非空），不被 hydrate 误清空。
  const copiedSaved = page.waitForResponse(
    (response) => response.request().method() === 'POST' && new URL(response.url()).pathname === '/api/v1/inbound',
  );
  await page.getByRole('button', { name: '创建待确认入库单' }).click();
  const copiedResponse = await copiedSaved;
  expect(copiedResponse.ok()).toBe(true);
  const copiedBody = copiedResponse.request().postDataJSON();
  expect(copiedBody.lines).toHaveLength(2);
  for (const line of copiedBody.lines) {
    expect(line).toEqual(expect.objectContaining({ batchId: batch.id, grade: '优等品', measureMode: 'piece_weight' }));
  }
  await expectNoPageOverflow(page);
  console.log(
    'P3_3A_INBOUND_UI',
    JSON.stringify({ batchNo: batch.batchNo, grade: '优等品', measureMode: 'piece_weight', widths: [1440, 1280] }),
  );
});

test('新建出库计划：行批次/等级/按件重随建单提交', async ({ page }) => {
  test.setTimeout(120000);
  await openApp(page);
  const suffix = randomUUID().slice(0, 8);
  const product = await createProduct(page, `出库新单批次-${suffix}`);
  const batch = await createBatch(page, product.id, `N-${suffix}`);

  await page.goto('/outbound/new');
  await pickMaster(page, '货主', 'DEMO-SUPPLIER', '合成货主');
  await pickMaster(page, '客户', 'DEMO-CUST-1', 'DEMO-CUST-1');
  await pickMaster(page, '仓库', 'DEMO-WH', 'DEMO-WH');
  await page.getByLabel('车牌', { exact: true }).fill('苏F80807');
  await pickMaster(page, '商品', product.name, product.name);
  await page.getByLabel('计划包数', { exact: true }).fill('2');
  await page.getByLabel('计划吨数', { exact: true }).fill('0.5');

  const group = page.locator('.receipt-line-group').first();
  const batchSelect = group.getByLabel('批次', { exact: true });
  // 等级依附批次：未选批次时等级禁用。
  await expect(group.getByLabel('等级', { exact: true })).toBeDisabled();
  await expect(batchSelect).toBeEnabled();
  await batchSelect.click();
  await page
    .locator('.ant-select-dropdown:visible .ant-select-item-option')
    .filter({ hasText: batch.batchNo })
    .click();
  await group.getByLabel('等级', { exact: true }).fill('协议品');
  await group.getByLabel('等级', { exact: true }).press('Tab');
  await group.getByText('按件重', { exact: true }).click();
  await expectNoPageOverflow(page);

  const saved = page.waitForResponse(
    (response) => response.request().method() === 'POST' && new URL(response.url()).pathname === '/api/v1/outbound',
  );
  await page.getByRole('button', { name: '创建出库计划' }).click();
  const response = await saved;
  expect(response.ok()).toBe(true);
  expect(response.request().postDataJSON().lines).toEqual([
    expect.objectContaining({
      productCode: product.id,
      measureMode: 'piece_weight',
      batchId: batch.id,
      grade: '协议品',
      plannedPackages: 2,
      plannedWeightGrams: 500000,
    }),
  ]);
  const order = detailSchema.parse((await response.json()).data);
  await expect(page).toHaveURL('/outbound/' + order.id);
  await expect(page.getByText(`批次 ${batch.batchNo} · 等级 协议品 · 按件重`, { exact: true }).first()).toBeVisible();
});

test('出库计划行编辑：切换批次/等级/计量模式后保存并在详情显示', async ({ page }) => {
  test.setTimeout(180000);
  await openApp(page);
  const suffix = randomUUID().slice(0, 8);
  const product = await createProduct(page, `出库行批次-${suffix}`);
  const batch = await createBatch(page, product.id, `C-${suffix}`);
  const secondBatch = await createBatch(page, product.id, `C2-${suffix}`);
  const order = await createPlan(page, product.id);

  await page.goto(`/outbound/${order.id}/edit`);
  const group = page.locator('.receipt-line-group').first();
  const batchSelect = group.getByLabel('批次', { exact: true });
  // 新建计划初始无批次：等级禁用；选择批次后才可填。
  await expect(group.getByLabel('等级', { exact: true })).toBeDisabled();
  await expect(batchSelect).toBeEnabled();
  await batchSelect.click();
  await page
    .locator('.ant-select-dropdown:visible .ant-select-item-option')
    .filter({ hasText: batch.batchNo })
    .click();
  await group.getByLabel('等级', { exact: true }).fill('合格品');
  await group.getByLabel('等级', { exact: true }).press('Tab');
  await group.getByText('按件重', { exact: true }).click();
  await expectNoPageOverflow(page);

  const patched = page.waitForResponse(
    (response) =>
      response.request().method() === 'PATCH' && new URL(response.url()).pathname === `/api/v1/outbound/${order.id}`,
  );
  await page.getByRole('button', { name: '保存修改' }).click();
  const updated = await patched;
  expect(updated.ok()).toBe(true);
  expect(updated.request().postDataJSON().plan.lines).toEqual([
    expect.objectContaining({
      id: order.lines[0]!.id,
      batchId: batch.id,
      grade: '合格品',
      measureMode: 'piece_weight',
    }),
  ]);
  await expect(page).toHaveURL(`/outbound/${order.id}`);
  await expect(page.getByText(`批次 ${batch.batchNo} · 等级 合格品 · 按件重`, { exact: true }).first()).toBeVisible();
  await expectNoPageOverflow(page);

  // 既有等级行：编辑页 hydrate 回显 batch+grade；切换批次 → 等级清空 → 保存必须写入 grade=null。
  await page.goto(`/outbound/${order.id}/edit`);
  const switchedGroup = page.locator('.receipt-line-group').first();
  const switchedBatch = switchedGroup.getByLabel('批次', { exact: true });
  const switchedGrade = switchedGroup.getByLabel('等级', { exact: true });
  await expect(switchedGroup.locator('.line-batch-select')).toContainText(batch.batchNo);
  await expect(switchedGrade).toHaveValue('合格品');
  await switchedBatch.click();
  await page
    .locator('.ant-select-dropdown:visible .ant-select-item-option')
    .filter({ hasText: secondBatch.batchNo })
    .click();
  await expect(switchedGrade).toHaveValue('');
  const switchedSaved = page.waitForResponse(
    (response) =>
      response.request().method() === 'PATCH' && new URL(response.url()).pathname === `/api/v1/outbound/${order.id}`,
  );
  await page.getByRole('button', { name: '保存修改' }).click();
  const switchedResponse = await switchedSaved;
  expect(switchedResponse.ok()).toBe(true);
  const switchedLine = switchedResponse.request().postDataJSON().plan.lines[0];
  expect(switchedLine).toEqual(
    expect.objectContaining({ id: order.lines[0]!.id, batchId: secondBatch.id, grade: null }),
  );
  expect('grade' in switchedLine).toBe(true);
  await expect(page).toHaveURL(`/outbound/${order.id}`);
  await expect(page.getByText(`批次 ${secondBatch.batchNo} · 按件重`, { exact: true }).first()).toBeVisible();
  await expect(page.getByText(`等级 合格品`, { exact: true })).toHaveCount(0);
  await expectNoPageOverflow(page);
  console.log(
    'P3_3A_OUTBOUND_UI',
    JSON.stringify({ batchNo: batch.batchNo, grade: '合格品', switchedGrade: null, widths: [1440, 1280] }),
  );
});
