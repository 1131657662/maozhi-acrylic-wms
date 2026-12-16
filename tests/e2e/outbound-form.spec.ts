import { randomUUID } from 'node:crypto';
import { expect, type Page } from '@playwright/test';
import { E2E_WEB_ORIGIN } from '../../scripts/e2e-endpoints';
import { test } from './list-test';
import { detailSchema } from '@wms/contracts';
import { e2eDatabase, inventoryCell, post } from './inventory-helpers';

const product = (page: Page) => page.locator('.receipt-line').first().getByRole('combobox').first();
const packages = (page: Page) => page.locator('.receipt-line').first().locator('input[role="spinbutton"]').first();
const tonnes = (page: Page) => page.locator('.receipt-line').first().locator('input[role="spinbutton"]').nth(1);
const totals = (page: Page) => page.locator('.receipt-totals');
const footer = (page: Page) => page.locator('.receipt-submit');

async function choose(page: Page, label: string, code: string, option: string) {
  await page.getByLabel(label, { exact: true }).first().fill(code);
  await page
    .locator('.ant-select-dropdown:visible .ant-select-item-option')
    .filter({ hasText: option })
    .first()
    .click();
}

async function createOwner(page: Page, name: string) {
  const response = await page.request.post('/api/v1/master/owners', {
    headers: { Origin: E2E_WEB_ORIGIN },
    data: { name },
  });
  expect(response.ok()).toBe(true);
  return String((await response.json()).data.code);
}

async function createProduct(page: Page, ownerCode: string, name: string) {
  const response = await page.request.post('/api/v1/master/products', {
    headers: { Origin: E2E_WEB_ORIGIN },
    data: { ownerCode, name, model: `P8-${randomUUID().slice(0, 4)}` },
  });
  expect(response.ok()).toBe(true);
  return String((await response.json()).data.code);
}

async function fillBasics(page: Page) {
  await choose(page, '货主', 'DEMO-SUPPLIER', '合成货主');
  await choose(page, '客户', 'DEMO-CUST-1', 'DEMO-CUST-1');
  await choose(page, '仓库', 'DEMO-WH', 'DEMO-WH');
  await page.getByLabel('车号', { exact: true }).fill('沪A88888');
}

async function fillFirstLine(page: Page, code = 'ACR-032', planned = { packages: '3', tonnes: '0.4321' }) {
  await expect(product(page)).toBeEnabled();
  await product(page).fill(code);
  await page.locator('.ant-select-dropdown:visible .ant-select-item-option').filter({ hasText: code }).first().click();
  await packages(page).fill(planned.packages);
  await tonnes(page).fill(planned.tonnes);
}

/**
 * P15-C：单据类型/单据备注（编辑态还有只读业务日期）收进默认折叠的「补充信息」；
 * P21：柜号移到首屏车号旁，出库只保留收货人（移除 owner 侧重复送货人）。
 * （P15_SPEC §2.1–2.2）；填该区字段前必须先展开，已在展开态时不重复点击。
 */
async function openSupplement(page: Page) {
  const header = page.getByRole('button', { name: /^补充信息/ });
  await expect(header).toBeVisible();
  if ((await header.getAttribute('aria-expanded')) !== 'true') await header.click();
  await expect(header).toHaveAttribute('aria-expanded', 'true');
}

test('出库计划：1440 三列 / 1280 两列、分组、行号、吸底合计与唯一主操作', async ({ page }) => {
  test.setTimeout(120000);
  await page.goto('/outbound/new');
  await expect(page.locator('.receipt-editor h1')).toHaveText('新建出库计划', { timeout: 30000 });
  // P15-C B 顺序：① 往来方与运输 → ② 计划明细 → ③ 补充信息（折叠）。
  await expect(page.getByRole('heading', { name: '往来方与运输', exact: true })).toBeVisible();
  await expect(page.locator('.receipt-parties label')).toHaveText([
    '货主',
    '客户',
    '仓库',
    '收货人',
    '车号',
    '柜号（选填）',
  ]);
  await expect(page.getByRole('heading', { name: '计划明细', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: /^补充信息/ })).toHaveAttribute('aria-expanded', 'false');
  await expect(page.locator('.receipt-line').first().getByRole('rowheader')).toHaveText('1');
  const columns = (target: Page) =>
    target
      .locator('.receipt-parties .receipt-fields')
      .first()
      .evaluate((element) => getComputedStyle(element).gridTemplateColumns.split(' ').length);
  for (const [width, expected] of [[1440, 3], [1280, 2]] as const) {
    await page.setViewportSize({ width, height: width === 1440 ? 960 : 800 });
    expect(await columns(page)).toBe(expected);
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth), { timeout: 3000 })
      .toBe(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
    await page.screenshot({ path: `.local/evidence/p8-form/outbound-blank-${width}.png`, animations: 'disabled' });
  }

  await fillBasics(page);
  // P21 D2：出库只保留客户侧收货人，owner 侧重复的送货人输入不再出现。
  await expect(page.locator('.receipt-parties label').filter({ hasText: /^送货人$/ })).toHaveCount(0);
  await expect(page.locator('.receipt-parties label').filter({ hasText: /^收货人$/ })).toBeVisible();
  await fillFirstLine(page);
  await page.getByRole('button', { name: '复制行' }).click();
  await expect(page.locator('.receipt-line')).toHaveCount(2);
  await expect(page.locator('.receipt-line').nth(1).getByRole('rowheader')).toHaveText('2');
  await packages(page).fill('5');
  await tonnes(page).fill('1.2345');
  await expect(totals(page)).toContainText('计划合计（不扣库）');
  await expect(totals(page)).toContainText('2 行');
  await expect(totals(page)).toContainText('8 包');
  await expect(totals(page)).toContainText('1.6666 吨');
  const primary = footer(page).locator('button.ant-btn-primary');
  await expect(primary).toHaveCount(1);
  await expect(primary).toContainText('创建出库计划');
  await expect(footer(page).getByRole('button', { name: '保存草稿', exact: true })).toBeVisible();
  for (const width of [1440, 1280]) {
    await page.setViewportSize({ width, height: width === 1440 ? 960 : 800 });
    await page.evaluate(() => window.scrollTo(0, 0));
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth), { timeout: 3000 })
      .toBe(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
    await page.screenshot({ path: `.local/evidence/p8-form/outbound-filled-${width}.png`, animations: 'disabled' });
  }
});

test('出库计划：行内错误定位、车号提示与提交锁', async ({ page }) => {
  test.setTimeout(120000);
  await page.goto('/outbound/new');
  await page.getByRole('button', { name: '创建出库计划' }).click();
  await expect(page.locator('.ant-form-item-explain-error').first()).toBeVisible();
  expect(await page.evaluate(() => document.activeElement?.getAttribute('aria-required'))).toBe('true');

  await fillBasics(page);
  await expect(page.getByText('将新建车号', { exact: true })).toBeVisible();
  await fillFirstLine(page);
  let requests = 0;
  const release = Promise.withResolvers<void>();
  await page.route('**/api/v1/outbound', async (route) => {
    if (route.request().method() !== 'POST') return route.continue();
    requests += 1;
    const response = await route.fetch();
    await release.promise;
    await route.fulfill({ response });
  });
  const submit = page.getByRole('button', { name: '创建出库计划' });
  await submit.evaluate((button) => {
    for (let index = 0; index < 5; index += 1) (button as HTMLButtonElement).click();
  });
  await expect(submit).toBeDisabled();
  expect(requests).toBe(1);
  release.resolve();
  await expect(page).toHaveURL(/\/outbound\/(?!new)[^/]+$/);
});

test('出库计划：切换货主/商品先确认，取消不丢输入', async ({ page }) => {
  test.setTimeout(120000);
  const suffix = randomUUID().slice(0, 6);
  await createOwner(page, `P8出库货主${suffix}`);
  const secondProduct = `P8出库商品${suffix}`;
  await createProduct(page, 'DEMO-SUPPLIER', secondProduct);
  await page.goto('/outbound/new');
  await fillBasics(page);
  await fillFirstLine(page);

  await choose(page, '货主', `P8出库货主${suffix}`, `P8出库货主${suffix}`);
  const modal = page.getByRole('dialog').filter({ hasText: '切换货主？' });
  await expect(modal).toBeVisible();
  await modal.getByRole('button', { name: /^取\s*消$/ }).click();
  await expect(
    page.locator('.ant-form-item').filter({ has: page.getByLabel('货主', { exact: true }) }).first().locator('.ant-select-content'),
  ).toContainText('合成货主');
  await expect(page.locator('.receipt-line').first().locator('.ant-select-content').first()).toContainText('ACR-032');
  await expect(packages(page)).toHaveValue('3');
  await expect(page.locator('.ant-form-item').filter({ has: page.getByLabel('客户', { exact: true }) }).first().locator('.ant-select-content')).toContainText('DEMO-CUST-1');

  await choose(page, '货主', `P8出库货主${suffix}`, `P8出库货主${suffix}`);
  await page.getByRole('dialog').filter({ hasText: '切换货主？' }).getByRole('button', { name: '切换并清空' }).click();
  await expect(page.locator('.receipt-line').first().locator('.ant-select-placeholder').first()).toHaveText(
    '输入编码、名称或型号搜索',
  );
  await expect(packages(page)).toHaveValue('3');
  await expect(page.locator('.ant-form-item').filter({ has: page.getByLabel('客户', { exact: true }) }).first().locator('.ant-select-content')).toContainText('DEMO-CUST-1');

  // 换回合成货主后验证商品切换确认。
  await choose(page, '货主', 'DEMO-SUPPLIER', '合成货主');
  await fillFirstLine(page);
  await product(page).fill(secondProduct);
  await page.locator('.ant-select-dropdown:visible .ant-select-item-option').filter({ hasText: secondProduct }).first().click();
  const productModal = page.getByRole('dialog').filter({ hasText: '切换商品？' });
  await expect(productModal).toBeVisible();
  await productModal.getByRole('button', { name: /^取\s*消$/ }).click();
  await expect(page.locator('.receipt-line').first().locator('.ant-select-content').first()).toContainText('ACR-032');
  await expect(packages(page)).toHaveValue('3');
  await product(page).fill(secondProduct);
  await page.locator('.ant-select-dropdown:visible .ant-select-item-option').filter({ hasText: secondProduct }).first().click();
  await page.getByRole('dialog').filter({ hasText: '切换商品？' }).getByRole('button', { name: '切换并清空' }).click();
  await expect(page.locator('.receipt-line').first().locator('.ant-select-content').first()).toContainText(secondProduct);
  await expect(packages(page)).toHaveValue('3');
});

test('出库编辑态：锁客户/仓库/商品，只改运输与备注', async ({ page }) => {
  test.setTimeout(120000);
  const db = e2eDatabase();
  let order!: ReturnType<typeof detailSchema.parse>;
  try {
    const cell = await inventoryCell(db);
    const response = await post(page, '/outbound', {
      warehouseCode: cell.warehouseCode,
      customerCode: 'DEMO-CUST-1',
      vehicleNo: '苏F80807',
      lines: [{ productCode: cell.productCode, plannedPackages: 2, plannedWeightGrams: 600000 }],
    });
    expect(response.status()).toBe(200);
    order = detailSchema.parse((await response.json()).data);
  } finally {
    await db.close();
  }
  await page.goto(`/outbound/${order.id}/edit`);
  await expect(page.getByRole('combobox', { name: /^(客户|仓库|商品)$/ })).toHaveCount(0);
  await openSupplement(page);
  await expect(page.getByLabel('单据备注（选填）', { exact: true })).toBeVisible();
  await expect(page.locator('.receipt-totals')).toContainText('1 行');
  await page.getByLabel('单据备注（选填）', { exact: true }).fill('P8 编辑态备注');
  const saved = page.waitForResponse(
    (response) => response.url().endsWith(`/api/v1/outbound/${order.id}`) && response.request().method() === 'PATCH',
  );
  await page.getByRole('button', { name: '保存修改' }).click();
  expect((await saved).status()).toBe(200);
  await expect(page).toHaveURL(`/outbound/${order.id}`);
  await page.goto(`/outbound/${order.id}/edit`);
  // P15-C：编辑态回填的备注会自动展开补充信息。
  await expect(page.getByRole('button', { name: /^补充信息/ })).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByLabel('单据备注（选填）', { exact: true })).toHaveValue('P8 编辑态备注');
});

test('出库行内新建商品预填并锁定货主', async ({ page }) => {
  test.setTimeout(120000);
  const name = `P8出库行内商品${randomUUID().slice(0, 6)}`;
  await page.goto('/outbound/new');
  await choose(page, '货主', 'DEMO-SUPPLIER', '合成货主');
  await product(page).click();
  await page.locator('.ant-select-dropdown:visible').getByRole('button', { name: '新建商品档案' }).click();
  const drawer = page.getByRole('dialog');
  const ownerField = drawer.locator('.ant-form-item').filter({ hasText: '货主' }).first();
  await expect(ownerField.locator('.ant-select-content')).toContainText('合成货主');
  await expect(ownerField.getByRole('combobox')).toBeDisabled();
  await drawer.getByLabel('品名', { exact: true }).fill(name);
  await drawer.getByLabel('规格', { exact: true }).fill('P8 出库规格');
  await drawer.getByRole('button', { name: /保\s*存/ }).click();
  await expect(drawer).toHaveCount(0);
  await expect(page.locator('.receipt-line').first()).toContainText(name);
});
