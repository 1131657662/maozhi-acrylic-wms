import { randomUUID } from 'node:crypto';
import { expect, type Locator, type Page } from '@playwright/test';
import { E2E_WEB_ORIGIN } from '../../scripts/e2e-endpoints';
import { e2eDatabase } from './inventory-helpers';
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
  await expect(page.getByRole('heading', { name: '货主与运输信息', exact: true })).toBeVisible();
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

/** 行内新建抽屉：填写后点取消并确认“放弃修改”，离开时把草稿保存在本机（不提交商品/批次）。 */
async function leaveDrawerKeepingDraft(page: Page, drawer: Locator) {
  await drawer.getByRole('button', { name: /^取\s*消$/ }).click();
  const leave = page.getByRole('dialog').filter({ hasText: '有未保存的修改' });
  await expect(leave).toBeVisible();
  await leave.getByRole('button', { name: '放弃修改', exact: true }).click();
  await expect(drawer).toHaveCount(0);
}

/** 行内新建抽屉内按字段中文标签定位（选择器的可访问名带必填星号，不用 getByLabel 精确匹配）。 */
function formItemOf(drawer: Locator, label: string) {
  return drawer.locator('.ant-form-item').filter({ hasText: label }).first();
}

async function openInlineProductDrawer(page: Page) {
  await expect(page.locator('.ant-select-dropdown:visible')).toHaveCount(0);
  await product(page).click();
  await page.locator('.ant-select-dropdown:visible').getByRole('button', { name: '新建商品档案' }).click();
  const drawer = page.getByRole('dialog').filter({ hasText: '新增商品' });
  await expect(drawer).toBeVisible();
  return drawer;
}

test('R03 行内新建商品草稿按锁定货主隔离：乙货主不出现甲草稿；恢复强制锁定值、提交不改锁定货主', async ({ page }) => {
  test.setTimeout(180000);
  const suffix = randomUUID().slice(0, 6);
  const ownerAName = `R03甲货主${suffix}`;
  const ownerBName = `R03乙货主${suffix}`;
  const ownerA = await createOwner(page, ownerAName);
  const ownerB = await createOwner(page, ownerBName);
  const draftName = `R03甲草稿商品${suffix}`;
  const normalBName = `R03乙正常商品${suffix}`;
  await page.goto('/inbound/new');
  await choose(page, '货主', ownerAName, ownerAName);
  // 甲货主单据行内新建商品：填写后离开（只保存本机草稿，不提交商品）。
  let drawer = await openInlineProductDrawer(page);
  await expect(formItemOf(drawer, '货主').locator('.ant-select-content')).toContainText(ownerAName);
  await expect(formItemOf(drawer, '货主').getByRole('combobox')).toBeDisabled();
  await drawer.getByLabel('品名', { exact: true }).fill(draftName);
  await drawer.getByLabel('规格', { exact: true }).fill('R03规格');
  await leaveDrawerKeepingDraft(page, drawer);
  // 甲货主草稿槽 = 场景 + 锁定货主。
  const draftKeyA = await page.evaluate((owner) => {
    const slot = encodeURIComponent(`new:document:${owner}`);
    return Object.keys(localStorage).find((key) => key.includes(':master-products:') && key.split(':').pop() === slot) ?? null;
  }, ownerA);
  expect(draftKeyA).toBeTruthy();
  // 模拟旧草稿被改成错误货主（乙）：恢复时必须被当前锁定货主覆盖，提交时再校验。
  await page.evaluate(
    ([key, wrongOwner]) => {
      const record = JSON.parse(localStorage.getItem(key)!);
      const values = JSON.parse(record.values);
      values.ownerCode = wrongOwner;
      record.values = JSON.stringify(values);
      localStorage.setItem(key, JSON.stringify(record));
    },
    [draftKeyA!, ownerB],
  );

  // 切到乙货主：其行内新建不使用甲的槽，不出现甲草稿恢复，也不残留甲填写的品名。
  await choose(page, '货主', ownerBName, ownerBName);
  drawer = await openInlineProductDrawer(page);
  await expect(formItemOf(drawer, '货主').locator('.ant-select-content')).toContainText(ownerBName);
  await expect(formItemOf(drawer, '货主').getByRole('combobox')).toBeDisabled();
  await expect(drawer.getByLabel('品名', { exact: true })).toHaveValue('');
  await expect(page.getByRole('dialog').filter({ hasText: '发现未提交的草稿' })).toHaveCount(0);
  await drawer.getByLabel('品名', { exact: true }).fill(normalBName);
  await drawer.getByLabel('规格', { exact: true }).fill('R03规格');
  await drawer.getByRole('button', { name: /^保\s*存$/ }).click();
  await expect(drawer).toHaveCount(0);
  await expect(page.locator('.receipt-line').first()).toContainText(normalBName);

  // 切回甲货主：出现甲自己的草稿；恢复后被篡改的乙货主被当前锁定货主覆盖，保存仍归甲。
  await choose(page, '货主', ownerAName, ownerAName);
  const switchOwner = page.getByRole('dialog').filter({ hasText: '切换货主？' });
  await expect(switchOwner).toBeVisible();
  await switchOwner.getByRole('button', { name: '切换并清空', exact: true }).click();
  await expect(switchOwner).toHaveCount(0);
  drawer = await openInlineProductDrawer(page);
  const restore = page.getByRole('dialog').filter({ hasText: '发现未提交的草稿' });
  await expect(restore).toBeVisible({ timeout: 15000 });
  await restore.getByRole('button', { name: /^恢\s*复$/ }).click();
  await expect(restore).toHaveCount(0);
  await expect(drawer.getByLabel('品名', { exact: true })).toHaveValue(draftName);
  await expect(formItemOf(drawer, '货主').locator('.ant-select-content')).toContainText(ownerAName);
  await expect(formItemOf(drawer, '货主').locator('.ant-select-content')).not.toContainText(ownerBName);
  await drawer.getByRole('button', { name: /^保\s*存$/ }).click();
  await expect(drawer).toHaveCount(0);
  await expect(page.locator('.receipt-line').first()).toContainText(draftName);

  const db = e2eDatabase();
  try {
    const savedB = await db.get('SELECT owner_code FROM master_products WHERE name=?', [normalBName]);
    expect(String(savedB?.owner_code)).toBe(ownerB);
    const savedA = await db.get('SELECT owner_code FROM master_products WHERE name=?', [draftName]);
    expect(String(savedA?.owner_code)).toBe(ownerA);
    const wrong = await db.get('SELECT COUNT(*) AS n FROM master_products WHERE name=? AND owner_code=?', [draftName, ownerB]);
    expect(Number(wrong?.n ?? 0)).toBe(0);
  } finally {
    await db.close();
  }
});

test('R03 行内新建批次草稿按场景+货主+商品隔离：甲/乙草稿互不串，恢复与提交双检锁定值', async ({ page }) => {
  test.setTimeout(240000);
  const suffix = randomUUID().slice(0, 6);
  const ownerAName = `R03批甲货主${suffix}`;
  const ownerBName = `R03批乙货主${suffix}`;
  const ownerA = await createOwner(page, ownerAName);
  const ownerB = await createOwner(page, ownerBName);
  const prodAName = `R03批甲商品${suffix}`;
  const prodBName = `R03批乙商品${suffix}`;
  const prodA = await createProduct(page, ownerA, prodAName);
  const prodB = await createProduct(page, ownerB, prodBName);
  const db = e2eDatabase();
  let prodAId = '';
  let prodBId = '';
  try {
    prodAId = String((await db.get('SELECT id FROM master_products WHERE code=?', [prodA]))?.id ?? '');
    prodBId = String((await db.get('SELECT id FROM master_products WHERE code=?', [prodB]))?.id ?? '');
  } finally {
    await db.close();
  }
  expect(prodAId).not.toBe('');
  expect(prodBId).not.toBe('');
  const batchA = `R03-A-${suffix}`;
  const batchB = `R03-B-${suffix}`;

  async function pickProduct(code: string, name: string) {
    await expect(product(page)).toBeEnabled();
    await product(page).fill(code);
    await page.locator('.ant-select-dropdown:visible .ant-select-item-option').filter({ hasText: name }).first().click();
    await expect(page.locator('.ant-select-dropdown:visible')).toHaveCount(0);
  }
  async function openNewBatchDrawer() {
    await expect(page.locator('.ant-select-dropdown:visible')).toHaveCount(0);
    await page.locator('.receipt-line-group').first().getByLabel('批次', { exact: true }).click();
    await page.locator('.ant-select-dropdown:visible').getByRole('button', { name: '新建批次' }).first().click();
    const drawer = page.getByRole('dialog').filter({ hasText: '新增批次' });
    await expect(drawer).toBeVisible();
    return drawer;
  }
  async function confirmOwnerSwitch() {
    const confirm = page.getByRole('dialog').filter({ hasText: '切换货主？' });
    await expect(confirm).toBeVisible();
    await confirm.getByRole('button', { name: '切换并清空', exact: true }).click();
    await expect(confirm).toHaveCount(0);
  }

  await page.goto('/inbound/new');
  await choose(page, '货主', ownerAName, ownerAName);
  await pickProduct(prodA, prodAName);
  // 甲+甲商品：新建批次填批号后离开（只保存草稿，不提交批次）。
  let drawer = await openNewBatchDrawer();
  await expect(formItemOf(drawer, '货主').locator('.ant-select-content')).toContainText(ownerAName);
  await expect(formItemOf(drawer, '商品').locator('.ant-select-content')).toContainText(prodAName);
  await drawer.getByLabel('批号', { exact: true }).fill(batchA);
  await leaveDrawerKeepingDraft(page, drawer);
  // 草稿槽按场景 + 锁定货主 + 锁定商品隔离。
  const draftKeyA = await page.evaluate(
    ([owner, productId]) => {
      const slot = encodeURIComponent(`new:document:${owner}:${productId}`);
      return Object.keys(localStorage).find((key) => key.includes(':product-batches:') && key.split(':').pop() === slot) ?? null;
    },
    [ownerA, prodAId],
  );
  expect(draftKeyA).toBeTruthy();
  // 模拟草稿内容被篡改为乙/乙：恢复时必须被当前锁定值覆盖，提交时再次校验。
  await page.evaluate(
    ([key, wrongOwner, wrongProduct]) => {
      const record = JSON.parse(localStorage.getItem(key)!);
      const values = JSON.parse(record.values);
      values.ownerCode = wrongOwner;
      values.productId = wrongProduct;
      record.values = JSON.stringify(values);
      localStorage.setItem(key, JSON.stringify(record));
    },
    [draftKeyA!, ownerB, prodBId],
  );

  // 切到乙货主 + 乙商品：不出现甲的草稿；新建乙批次保存后归属乙/乙。
  await choose(page, '货主', ownerBName, ownerBName);
  await confirmOwnerSwitch();
  await pickProduct(prodB, prodBName);
  drawer = await openNewBatchDrawer();
  await expect(page.getByRole('dialog').filter({ hasText: '发现未提交的草稿' })).toHaveCount(0);
  await expect(formItemOf(drawer, '货主').locator('.ant-select-content')).toContainText(ownerBName);
  await expect(formItemOf(drawer, '商品').locator('.ant-select-content')).toContainText(prodBName);
  await expect(drawer.getByLabel('批号', { exact: true })).toHaveValue('');
  await drawer.getByLabel('批号', { exact: true }).fill(batchB);
  await drawer.getByRole('button', { name: /^保\s*存$/ }).click();
  await expect(drawer).toHaveCount(0);
  await expect(page.locator('.receipt-line-group').first().locator('.line-batch-select')).toContainText(batchB);

  // 切回甲货主 + 甲商品：出现甲草稿；恢复后锁定值覆盖被篡改的乙/乙，保存仍归甲/甲。
  await choose(page, '货主', ownerAName, ownerAName);
  await confirmOwnerSwitch();
  await pickProduct(prodA, prodAName);
  drawer = await openNewBatchDrawer();
  const restore = page.getByRole('dialog').filter({ hasText: '发现未提交的草稿' });
  await expect(restore).toBeVisible({ timeout: 15000 });
  await restore.getByRole('button', { name: /^恢\s*复$/ }).click();
  await expect(restore).toHaveCount(0);
  await expect(drawer.getByLabel('批号', { exact: true })).toHaveValue(batchA);
  await expect(formItemOf(drawer, '货主').locator('.ant-select-content')).toContainText(ownerAName);
  await expect(formItemOf(drawer, '商品').locator('.ant-select-content')).toContainText(prodAName);
  await expect(formItemOf(drawer, '商品').locator('.ant-select-content')).not.toContainText(prodBName);
  await drawer.getByRole('button', { name: /^保\s*存$/ }).click();
  await expect(drawer).toHaveCount(0);
  await expect(page.locator('.receipt-line-group').first().locator('.line-batch-select')).toContainText(batchA);

  const check = e2eDatabase();
  try {
    const savedB = await check.get('SELECT owner_code, product_id FROM product_batches WHERE batch_no=?', [batchB]);
    expect(String(savedB?.owner_code)).toBe(ownerB);
    expect(String(savedB?.product_id)).toBe(prodBId);
    const savedA = await check.get('SELECT owner_code, product_id FROM product_batches WHERE batch_no=?', [batchA]);
    expect(String(savedA?.owner_code)).toBe(ownerA);
    expect(String(savedA?.product_id)).toBe(prodAId);
    const wrong = await check.get('SELECT COUNT(*) AS n FROM product_batches WHERE batch_no=? AND (owner_code<>? OR product_id<>?)', [batchA, ownerA, prodAId]);
    expect(Number(wrong?.n ?? 0)).toBe(0);
  } finally {
    await check.close();
  }
});
