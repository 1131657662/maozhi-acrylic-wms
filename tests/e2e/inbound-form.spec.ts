import { randomUUID } from 'node:crypto';
import { expect, type Page } from '@playwright/test';
import { E2E_WEB_ORIGIN } from '../../scripts/e2e-endpoints';
import { test } from './list-test';

const product = (page: Page) => page.locator('.receipt-line').first().getByRole('combobox').first();
const packages = (page: Page) => page.locator('.receipt-line').first().locator('input[role="spinbutton"]').first();
const tonnes = (page: Page) => page.locator('.receipt-line').first().locator('input[role="spinbutton"]').nth(1);
const totals = (page: Page) => page.locator('.receipt-totals');
const footer = (page: Page) => page.locator('.receipt-submit');

async function choose(page: Page, label: string, code: string, option: string, index = 0) {
  await page.getByLabel(label, { exact: true }).nth(index).fill(code);
  await page
    .locator('.ant-select-dropdown:visible .ant-select-item-option')
    .filter({ hasText: option })
    .first()
    .click();
}

async function ownerAndWarehouse(page: Page) {
  await choose(page, '货主', 'DEMO-SUPPLIER', '合成货主');
  await choose(page, '仓库', 'DEMO-WH', 'DEMO-WH');
}

async function fillFirstLine(page: Page, code = 'ACR-032', value = { packages: '2', tonnes: '0.7125' }) {
  await expect(product(page)).toBeEnabled();
  await product(page).fill(code);
  await page.locator('.ant-select-dropdown:visible .ant-select-item-option').filter({ hasText: code }).first().click();
  await packages(page).fill(value.packages);
  await tonnes(page).fill(value.tonnes);
}

/**
 * P15-C：业务日期/单据类型/柜号/随货单号/单据备注与自定义字段收进默认折叠的「补充信息」（P15_SPEC §2.1–2.2）。
 * 填该区字段前必须先展开；已在展开态时不重复点击。
 */
async function openSupplement(page: Page) {
  const header = page.getByRole('button', { name: /^补充信息/ });
  await expect(header).toBeVisible();
  if ((await header.getAttribute('aria-expanded')) !== 'true') await header.click();
  await expect(header).toHaveAttribute('aria-expanded', 'true');
}

async function createProduct(page: Page, ownerCode: string, name: string) {
  const response = await page.request.post('/api/v1/master/products', {
    headers: { Origin: E2E_WEB_ORIGIN },
    data: { ownerCode, name, model: `P8-${randomUUID().slice(0, 4)}` },
  });
  expect(response.ok()).toBe(true);
  return String((await response.json()).data.code);
}

async function createOwner(page: Page, name: string) {
  const response = await page.request.post('/api/v1/master/owners', {
    headers: { Origin: E2E_WEB_ORIGIN },
    data: { name },
  });
  expect(response.ok()).toBe(true);
  return String((await response.json()).data.code);
}

test('入库表单：1440 三列 / 1280 两列、分组、行号、吸底合计与唯一主操作', async ({ page }) => {
  test.setTimeout(120000);
  await page.goto('/inbound/new');
  await expect(page.locator('.receipt-editor h1')).toHaveText('登记入库', { timeout: 30000 });
  // P15-C B 顺序：① 往来方与运输 → ② 商品明细 → ③ 补充信息（折叠）。
  await expect(page.getByRole('heading', { name: '往来方与运输', exact: true })).toBeVisible();
  await expect(page.locator('.receipt-parties label')).toHaveText([
    '货主',
    '仓库',
    '送货人',
    '车号（选填）',
    '柜号（选填）',
  ]);
  await expect(page.getByRole('heading', { name: '商品明细', exact: true })).toBeVisible();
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
    await page.screenshot({ path: `.local/evidence/p8-form/inbound-blank-${width}.png`, animations: 'disabled' });
  }

  await ownerAndWarehouse(page);
  await fillFirstLine(page);
  await page.getByRole('button', { name: '添加商品' }).click();
  await expect(page.locator('.receipt-line')).toHaveCount(2);
  await expect(page.locator('.receipt-line').nth(1).getByRole('rowheader')).toHaveText('2');
  await expect(totals(page)).toContainText('2 行');
  await expect(totals(page)).toContainText('2 包');
  await expect(totals(page)).toContainText('0.7125 吨');
  const primary = footer(page).locator('button.ant-btn-primary');
  await expect(primary).toHaveCount(1);
  await expect(primary).toHaveText('创建待确认入库单');
  await expect(footer(page).getByRole('button', { name: '保存草稿', exact: true })).toBeVisible();
  for (const width of [1440, 1280]) {
    await page.setViewportSize({ width, height: width === 1440 ? 960 : 800 });
    await page.evaluate(() => window.scrollTo(0, 0));
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth), { timeout: 3000 })
      .toBe(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
    await page.screenshot({ path: `.local/evidence/p8-form/inbound-filled-${width}.png`, animations: 'disabled' });
  }
});

test('入库表单：行内错误定位与提交锁', async ({ page }) => {
  test.setTimeout(120000);
  await page.goto('/inbound/new');
  await page.getByRole('button', { name: '创建待确认入库单' }).click();
  await expect(page.getByText('请选择商品', { exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.activeElement?.getAttribute('aria-required'))).toBe('true');

  await ownerAndWarehouse(page);
  await fillFirstLine(page);
  let requests = 0;
  const release = Promise.withResolvers<void>();
  await page.route('**/api/v1/inbound', async (route) => {
    if (route.request().method() !== 'POST') return route.continue();
    requests += 1;
    const response = await route.fetch();
    await release.promise;
    await route.fulfill({ response });
  });
  const submit = page.getByRole('button', { name: '创建待确认入库单' });
  await submit.evaluate((button) => {
    for (let index = 0; index < 5; index += 1) (button as HTMLButtonElement).click();
  });
  await expect(page.getByRole('button', { name: '提交中…' })).toBeDisabled();
  expect(requests).toBe(1);
  release.resolve();
  await expect(page).toHaveURL(/\/inbound\/(?!new)[^/]+$/);
});

test('入库表单：切换货主/商品先确认，取消不丢输入', async ({ page }) => {
  test.setTimeout(120000);
  const suffix = randomUUID().slice(0, 6);
  await createOwner(page, `P8切换货主${suffix}`);
  const secondProduct = `P8切换商品${suffix}`;
  await createProduct(page, 'DEMO-SUPPLIER', secondProduct);
  await page.goto('/inbound/new');
  await ownerAndWarehouse(page);
  await fillFirstLine(page);
  await choose(page, '货主', `P8切换货主${suffix}`, `P8切换货主${suffix}`);
  const modal = page.getByRole('dialog').filter({ hasText: '切换货主？' });
  await expect(modal).toBeVisible();
  await modal.getByRole('button', { name: /^取\s*消$/ }).click();
  await expect(page.getByLabel('货主', { exact: true })).toHaveValue('');
  await expect(page.locator('.ant-form-item').filter({ has: page.getByLabel('货主', { exact: true }) }).first().locator('.ant-select-content')).toContainText('合成货主');
  await expect(page.locator('.receipt-line').first().locator('.ant-select-content').first()).toContainText('ACR-032');
  await expect(packages(page)).toHaveValue('2');
  await expect(tonnes(page)).toHaveValue('0.7125');

  await choose(page, '货主', `P8切换货主${suffix}`, `P8切换货主${suffix}`);
  await page.getByRole('dialog').filter({ hasText: '切换货主？' }).getByRole('button', { name: '切换并清空' }).click();
  await expect(page.locator('.receipt-line').first().locator('.ant-select-placeholder').first()).toHaveText('搜索编码、名称或型号');
  await expect(packages(page)).toHaveValue('2');

  // 商品切换：确认后清空批次/等级/件重，保留数量；取消恢复原商品。
  await choose(page, '货主', 'DEMO-SUPPLIER', '合成货主');
  await fillFirstLine(page);
  await product(page).fill(secondProduct);
  await page.locator('.ant-select-dropdown:visible .ant-select-item-option').filter({ hasText: secondProduct }).first().click();
  const productModal = page.getByRole('dialog').filter({ hasText: '切换商品？' });
  await expect(productModal).toBeVisible();
  await productModal.getByRole('button', { name: /^取\s*消$/ }).click();
  await expect(page.locator('.receipt-line').first().locator('.ant-select-content').first()).toContainText('ACR-032');
  await expect(packages(page)).toHaveValue('2');
  await product(page).fill(secondProduct);
  await page.locator('.ant-select-dropdown:visible .ant-select-item-option').filter({ hasText: secondProduct }).first().click();
  await page.getByRole('dialog').filter({ hasText: '切换商品？' }).getByRole('button', { name: '切换并清空' }).click();
  await expect(page.locator('.receipt-line').first().locator('.ant-select-content').first()).toContainText(secondProduct);
  await expect(packages(page)).toHaveValue('2');
});

test('入库表单：计量模式切换有数量时确认，件重弹窗 720 与取消保留', async ({ page }) => {
  test.setTimeout(120000);
  await page.goto('/inbound/new');
  await ownerAndWarehouse(page);
  await fillFirstLine(page);
  const row = page.locator('.receipt-line').first();
  const group = page.locator('.receipt-line-group').first();
  await group.getByText('按件重', { exact: true }).click();
  const modal = page.getByRole('dialog').filter({ hasText: '切换计量模式？' });
  await expect(modal).toBeVisible();
  await modal.getByRole('button', { name: /^取\s*消$/ }).click();
  await expect(group.locator('.ant-segmented-item-selected')).toContainText('按包/吨');
  await expect(packages(page)).toHaveValue('2');
  await expect(tonnes(page)).toHaveValue('0.7125');

  await group.getByText('按件重', { exact: true }).click();
  await page.getByRole('dialog').filter({ hasText: '切换计量模式？' }).getByRole('button', { name: '切换计量模式' }).click();
  await expect(group.locator('.ant-segmented-item-selected')).toContainText('按件重');
  await expect(packages(page)).toBeDisabled();
  await expect(tonnes(page)).toBeDisabled();

  await group.getByRole('button', { name: '录入件重' }).click();
  const pieceModal = page.locator('.ant-modal:visible');
  await expect(pieceModal).toHaveCount(1);
  await expect(pieceModal).toContainText('录入件重明细');
  // 打开动画期间 boundingBox 是缩放后的尺寸，等稳定到 720 再断言。
  await expect.poll(async () => Math.round((await pieceModal.boundingBox())!.width)).toBe(720);
  await pieceModal.getByLabel('单件重量（kg）').fill('0.3');
  await pieceModal.getByLabel('件数', { exact: true }).fill('2');
  await pieceModal.getByRole('button', { name: /^添\s*加$/ }).click();
  await pieceModal.getByRole('button', { name: /^确\s*定$/ }).click();
  await expect(group).toContainText('2 件 · 合计 0.0006 吨');
  await expect(totals(page)).toContainText('2 包');
  await expect(totals(page)).toContainText('0.0006 吨');

  await group.getByRole('button', { name: '修改件重' }).click();
  const editModal = page.locator('.ant-modal:visible');
  await editModal.getByLabel('单件重量（kg）').fill('0.4');
  await editModal.getByLabel('件数', { exact: true }).fill('1');
  await editModal.getByRole('button', { name: /^添\s*加$/ }).click();
  await editModal.getByRole('button', { name: /^取\s*消$/ }).click();
  await expect(group).toContainText('2 件 · 合计 0.0006 吨');
  await page.screenshot({ path: '.local/evidence/p8-form/inbound-piece-weight-1440.png', animations: 'disabled' });
});

test('入库表单：批次空态新建并自动选中', async ({ page }) => {
  test.setTimeout(120000);
  const batchNo = `P8-B-${randomUUID().slice(0, 6)}`;
  await page.goto('/inbound/new');
  await ownerAndWarehouse(page);
  await fillFirstLine(page);
  const row = page.locator('.receipt-line').first();
  const group = page.locator('.receipt-line-group').first();
  await group.getByLabel('批次', { exact: true }).click();
  const popup = page.locator('.ant-select-dropdown:visible');
  await popup.getByRole('button', { name: '新建批次' }).first().click();
  const drawer = page.getByRole('dialog');
  await expect(drawer.getByText('新增批次', { exact: true })).toBeVisible();
  const batchOwner = drawer.getByLabel('货主', { exact: true });
  await expect(batchOwner).toBeDisabled();
  await expect(
    batchOwner.locator('xpath=ancestor::div[contains(@class,"ant-form-item")][1]').locator('.ant-select-content'),
  ).toContainText('合成货主');
  await expect(drawer.getByLabel('批号', { exact: true })).toBeVisible();
  await drawer.getByLabel('批号', { exact: true }).fill(batchNo);
  await drawer.getByRole('button', { name: /保\s*存/ }).click();
  await expect(drawer).toHaveCount(0);
  await expect(group.locator('.line-batch-select')).toContainText(batchNo);
  await expect(page.getByText('批次已保存', { exact: true })).toBeVisible();
});

test('入库表单：行内新建商品预填并锁定货主、保存后自动选中', async ({ page }) => {
  test.setTimeout(120000);
  const name = `P8行内商品${randomUUID().slice(0, 6)}`;
  await page.goto('/inbound/new');
  await ownerAndWarehouse(page);
  await product(page).click();
  await page.locator('.ant-select-dropdown:visible').getByRole('button', { name: '新建商品档案' }).click();
  const drawer = page.getByRole('dialog');
  const ownerField = drawer.locator('.ant-form-item').filter({ hasText: '货主' }).first();
  await expect(ownerField.locator('.ant-select-content')).toContainText('合成货主');
  await expect(ownerField.getByRole('combobox')).toBeDisabled();
  await drawer.getByLabel('品名', { exact: true }).fill(name);
  await drawer.getByLabel('规格', { exact: true }).fill('P8 规格');
  await drawer.getByRole('button', { name: /保\s*存/ }).click();
  await expect(drawer).toHaveCount(0);
  await expect(page.locator('.receipt-line').first()).toContainText(name);
});

test('入库表单：草稿保存与恢复', async ({ page }) => {
  test.setTimeout(120000);
  await page.goto('/inbound/new');
  await openSupplement(page);
  await page.getByLabel('单据备注（选填）', { exact: true }).fill('P8 草稿备注');
  await page.getByRole('button', { name: '保存草稿', exact: true }).click();
  await expect(page.getByText('草稿已保存', { exact: true })).toBeVisible();
  await page.reload();
  const modal = page.getByRole('dialog').filter({ hasText: '发现未提交的草稿' });
  await expect(modal).toBeVisible();
  await modal.getByRole('button', { name: /继续上次填写/ }).click();
  // P15-C：草稿恢复的已填值必须自动展开补充信息，值不丢。
  await expect(page.getByRole('button', { name: /^补充信息/ })).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByLabel('单据备注（选填）', { exact: true })).toHaveValue('P8 草稿备注');
});

test('入库表单：回填超过 3 个月二次确认，取消不提交', async ({ page }) => {
  test.setTimeout(120000);
  await page.goto('/inbound/new');
  await ownerAndWarehouse(page);
  await fillFirstLine(page);
  await openSupplement(page);
  await page.getByLabel('业务日期', { exact: true }).fill('2026-06-01');
  await page.getByLabel('业务日期', { exact: true }).press('Enter');
  let posted = 0;
  page.on('request', (request) => {
    if (request.method() === 'POST' && request.url().endsWith('/api/v1/inbound')) posted += 1;
  });
  await page.getByRole('button', { name: '创建待确认入库单' }).click();
  const modal = page.getByRole('dialog').filter({ hasText: '确认回填超过 3 个月的业务日期？' });
  await expect(modal).toBeVisible();
  await modal.getByRole('button', { name: '返回核对' }).click();
  await expect(page).toHaveURL('/inbound/new');
  expect(posted).toBe(0);
});

test('入库表单：最多 50 行', async ({ page }) => {
  test.setTimeout(240000);
  await page.goto('/inbound/new');
  const add = page.getByRole('button', { name: '添加商品' });
  for (let index = 1; index < 50; index += 1) await add.click();
  await expect(page.locator('.receipt-line')).toHaveCount(50, { timeout: 30000 });
  await expect(add).toHaveCount(0);
  const last = page.locator('.receipt-line').last();
  await expect(last.getByRole('rowheader')).toHaveText('50');
  await expect(last.getByRole('button', { name: '复制第 50 行' })).toBeDisabled();
});
