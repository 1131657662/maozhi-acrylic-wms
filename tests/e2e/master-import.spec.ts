import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { expect, type Page } from '@playwright/test';
import { E2E_WEB_ORIGIN } from '../../scripts/e2e-endpoints';
import { test } from './list-test';
import { screenshotWidths } from './inventory-helpers';
import { signInAs } from './session';

/** P2-6 商品/批次导入：模板 → 预览（错误行）→ 确认。前端只调 /master/import，不新增路由。 */

const operatorPassword = 'Operator-password-123';
const PRODUCT_MODEL = '1.5dtex * 38mm';

function csv(rows: string[][]): Buffer {
  return Buffer.from(rows.map((row) => row.join(',')).join('\n'), 'utf8');
}

function drawerFor(page: Page, title: string) {
  return page.getByRole('dialog').filter({ hasText: title });
}

async function upload(page: Page, drawer: ReturnType<typeof drawerFor>, name: string, body: Buffer) {
  await drawer.locator('input[type=file]').setInputFiles({ name, mimeType: 'text/csv', buffer: body });
  await expect(drawer.getByText(name, { exact: true })).toBeVisible();
}

test('P2-6 商品导入：模板下载、预览错误行、导出错误行、二次确认落库并刷新列表', async ({ page }) => {
  test.setTimeout(120000);
  const suffix = randomUUID().slice(0, 8);
  const productName = `导入商品E2E-${suffix}`;
  await page.goto('/master-data');
  await page.getByRole('button', { name: '导入商品', exact: true }).click();
  const drawer = drawerFor(page, '商品导入');

  // 模板：xlsx 附件，文件名固定，不需要先选文件。
  const [template] = await Promise.all([
    page.waitForEvent('download'),
    drawer.getByRole('button', { name: /下载模板/ }).click(),
  ]);
  expect(decodeURIComponent(template.suggestedFilename())).toMatch(/商品导入模板\.xlsx$/);

  await upload(
    page,
    drawer,
    'products.csv',
    csv([
      ['货主', '品名', '规格', '外部编码'],
      ['合成货主', productName, PRODUCT_MODEL, ''],
      ['合成货主', productName, PRODUCT_MODEL, ''],
      ['不存在的货主', `错误行-${suffix}`, PRODUCT_MODEL, ''],
    ]),
  );
  await drawer.getByRole('button', { name: '预 览', exact: true }).click();
  await expect(drawer.getByText('共 3 行：可导入 1 行，错误 2 行', { exact: true })).toBeVisible();
  await expect(drawer.getByText(/找不到该货主/)).toBeVisible();
  await expect(drawer.getByText(/与第 2 行重复/)).toBeVisible();
  await expect(drawer.getByText('确认后将新建 1 个商品', { exact: false })).toBeVisible();
  await expect(drawer.getByRole('button', { name: '确认导入', exact: true })).toBeEnabled();
  // 1440/1280：抽屉内容不产生整页横向滚动。
  await screenshotWidths(page, 'master-import-products');

  // 错误行清单由前端生成：行号 / 货主 / 品名 / 规格 / 原因（商品模板无批号列）。
  const [errors] = await Promise.all([
    page.waitForEvent('download'),
    drawer.getByRole('button', { name: '导出错误行', exact: true }).click(),
  ]);
  const csvText = await readFile((await errors.path())!, 'utf8');
  expect(csvText.replace(/^\uFEFF/, '').split('\r\n')[0]).toBe('"行号","货主","品名","规格","原因"');
  expect(csvText).toContain('不存在的货主');
  expect(csvText).toContain('与第 2 行重复');

  // 二次确认后才落库；确认后按钮变为「完成」，列表失效重取。
  await drawer.getByRole('button', { name: '确认导入', exact: true }).click();
  await expect(page.locator('.ant-modal-confirm-title')).toHaveText('确认导入？');
  await expect(page.locator('.ant-modal-confirm-content')).toContainText('确认后将新建 1 个商品');
  await page.locator('.ant-modal-confirm-btns').getByRole('button', { name: '确认导入', exact: true }).click();
  await expect(drawer.getByText('已新增 1 行，错误 2 行', { exact: true })).toBeVisible();
  await expect(drawer.getByText('已新增', { exact: true }).first()).toBeVisible();
  await drawer.getByRole('button', { name: '完 成', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('cell', { name: productName, exact: true })).toBeVisible();
  console.log('P2_6_E2E_PRODUCT_IMPORT ok');
});

test('P2-6 批次导入：自动建商品、文件内复用、错误行与批次列表刷新', async ({ page }) => {
  test.setTimeout(120000);
  const suffix = randomUUID().slice(0, 8);
  const productName = `批次导入E2E-${suffix}`;
  const batchNo = `B-${suffix}`;
  // P11：批次导入入口在商品行的批次抽屉里；先建一个空商品用于打开抽屉。
  const entry = await page.request.post('/api/v1/master/products', {
    headers: { Origin: E2E_WEB_ORIGIN },
    data: { ownerCode: 'DEMO-SUPPLIER', name: `批次入口-${suffix}`, model: PRODUCT_MODEL },
  });
  expect(entry.status()).toBe(200);
  const entryId = (await entry.json()).data.id as string;
  await page.goto(`/master-data?view=batches&productId=${entryId}`);
  await page.getByRole('button', { name: '导入批次', exact: true }).click();
  const drawer = drawerFor(page, '批次导入');

  await upload(
    page,
    drawer,
    'batches.csv',
    csv([
      ['货主', '品名', '规格', '批号', '生产日期'],
      ['合成货主', productName, PRODUCT_MODEL, batchNo, '2026-01-05'],
      ['合成货主', productName, PRODUCT_MODEL, `${batchNo}-B`, ''],
      ['合成货主', productName, PRODUCT_MODEL, batchNo, ''],
    ]),
  );
  await drawer.getByRole('button', { name: '预 览', exact: true }).click();
  await expect(drawer.getByText('共 3 行：可导入 2 行，错误 1 行', { exact: true })).toBeVisible();
  await expect(drawer.getByText('确认后将新建 2 个批次、1 个商品', { exact: false })).toBeVisible();
  await expect(drawer.getByText('将新建商品', { exact: true }).first()).toBeVisible();
  await expect(drawer.getByText('复用现有商品', { exact: true }).first()).toBeVisible();
  await expect(drawer.getByText(/与第 2 行重复：同货主同商品批号/)).toBeVisible();
  await expect(drawer.getByRole('button', { name: '确认导入', exact: true })).toBeEnabled();
  await screenshotWidths(page, 'master-import-batches');

  await drawer.getByRole('button', { name: '确认导入', exact: true }).click();
  await expect(page.locator('.ant-modal-confirm-content')).toContainText('确认后将新建 2 个批次、1 个商品');
  await page.locator('.ant-modal-confirm-btns').getByRole('button', { name: '确认导入', exact: true }).click();
  await expect(drawer.getByText('已新增 2 行，错误 1 行', { exact: true })).toBeVisible();
  await expect(drawer.getByText('新增批次 2 个、商品 1 个。', { exact: true })).toBeVisible();
  await drawer.getByRole('button', { name: '完 成', exact: true }).click();
  // O4 起「导入批次」触发按钮使用 HintTooltip（trigger hover+focus，t31 R1-02）：
  // 关闭导入抽屉后焦点回到触发按钮并自动打开说明 Tooltip；第一次 Esc 先收 Tooltip（下层「批次」Drawer 仍在），
  // 第二次 Esc 才关闭批次抽屉。按真实层级断言并保留最终 dialog=0 与后续批次列表刷新断言。
  await expect(page.getByRole('dialog')).toHaveCount(1);
  const batchDrawer = page.getByRole('dialog').filter({ hasText: '正在核对' });
  await expect(batchDrawer).toBeVisible();
  await expect(page.getByRole('button', { name: '导入批次', exact: true })).toBeFocused();
  const importHint = page
    .getByRole('tooltip')
    .filter({ hasText: '进入新增步骤后沿用本次明确选择的商品和货主；批量导入仍按文件逐行识别。' });
  await expect(importHint).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(importHint).toBeHidden();
  await expect(batchDrawer).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.getByLabel('搜索基础资料').fill(productName);
  await page.getByLabel('搜索基础资料').press('Enter');
  await page
    .getByRole('row')
    .filter({ hasText: productName })
    .getByRole('button', { name: `批次 ${productName}`, exact: true })
    .click();
  await expect(page.getByRole('cell', { name: batchNo, exact: true })).toBeVisible();
  await expect(page.getByRole('cell', { name: `${batchNo}-B`, exact: true })).toBeVisible();
  console.log('P2_6_E2E_BATCH_IMPORT ok');
});

test('P2-6 文件级错误：未知列、缺列、空数据、大文件都按中文提示且不落库', async ({ page }) => {
  test.setTimeout(120000);
  await page.goto('/master-data');
  await page.getByRole('button', { name: '导入商品', exact: true }).click();
  const drawer = drawerFor(page, '商品导入');

  await upload(page, drawer, 'unknown.csv', csv([['货主', '品名', '规格', '等级'], ['合成货主', '甲', PRODUCT_MODEL, '优等品']]));
  await drawer.getByRole('button', { name: '预 览', exact: true }).click();
  await expect(drawer.getByText(/表头含未识别的列/)).toBeVisible();
  await expect(drawer.getByText(/可用列/)).toBeVisible();

  await upload(page, drawer, 'missing.csv', csv([['品名', '规格'], ['甲', PRODUCT_MODEL]]));
  await drawer.getByRole('button', { name: '预 览', exact: true }).click();
  await expect(drawer.getByText(/表头需包含/)).toBeVisible();

  await upload(page, drawer, 'empty.csv', csv([['货主', '品名', '规格']]));
  await drawer.getByRole('button', { name: '预 览', exact: true }).click();
  await expect(drawer.getByText('表格没有可导入的数据行', { exact: true })).toBeVisible();

  const oversized = Buffer.alloc(Math.round(2.5 * 1024 * 1024), 0x61);
  await drawer.locator('input[type=file]').setInputFiles({ name: 'too-big.csv', mimeType: 'text/csv', buffer: oversized });
  await drawer.getByRole('button', { name: '预 览', exact: true }).click();
  await expect(drawer.getByText('表格文件不能超过 2 MB', { exact: true })).toBeVisible();
  await expect(drawer.getByRole('button', { name: '确认导入', exact: true })).toHaveCount(0);
  await drawer.getByRole('button', { name: '关 闭', exact: true }).click();
  console.log('P2_6_E2E_FILE_ERRORS ok');
});

test('P2-6 确认冲突：整笔不落库，提示重新上传并预览，重新预览后可见错误行', async ({ page }) => {
  test.setTimeout(120000);
  const suffix = randomUUID().slice(0, 8);
  const productName = `冲突导入E2E-${suffix}`;
  await page.goto('/master-data');
  await page.getByRole('button', { name: '导入商品', exact: true }).click();
  const drawer = drawerFor(page, '商品导入');
  await upload(page, drawer, 'conflict.csv', csv([['货主', '品名', '规格'], ['合成货主', productName, PRODUCT_MODEL]]));
  await drawer.getByRole('button', { name: '预 览', exact: true }).click();
  await expect(drawer.getByText('共 1 行：可导入 1 行，错误 0 行', { exact: true })).toBeVisible();

  // 预览后他人先建了同一货主 + 品名 + 规格：确认必须整笔拒绝。
  const created = await page.request.post('/api/v1/master/products', {
    headers: { Origin: E2E_WEB_ORIGIN },
    data: { ownerCode: 'DEMO-SUPPLIER', name: productName, model: PRODUCT_MODEL },
  });
  expect(created.status()).toBe(200);

  await drawer.getByRole('button', { name: '确认导入', exact: true }).click();
  await page.locator('.ant-modal-confirm-btns').getByRole('button', { name: '确认导入', exact: true }).click();
  await expect(drawer.getByText(/第 2 行/)).toBeVisible();
  await expect(drawer.getByText('预览已过期或内容已被他人修改，请重新上传并预览。', { exact: true })).toBeVisible();
  await expect(drawer.getByText('确认后将新建 1 个商品', { exact: false })).toBeVisible();

  // 同一文件重新预览即可拿到最新结论：该行已存在，不再可导入。
  await drawer.getByRole('button', { name: '重新预览', exact: true }).click();
  await expect(drawer.getByText('共 1 行：可导入 0 行，错误 1 行', { exact: true })).toBeVisible();
  await expect(drawer.getByText(/已存在相同品名与规格/)).toBeVisible();
  await expect(drawer.getByRole('button', { name: '确认导入', exact: true })).toBeDisabled();
  await drawer.getByRole('button', { name: '关 闭', exact: true }).click();
  console.log('P2_6_E2E_CONFIRM_CONFLICT ok');
});

test('P2-6 权限：仓管员看不到商品与批次导入入口', async ({ page }) => {
  const username = `e2e-import-${randomUUID().slice(0, 8)}`;
  const product = await page.request.post('/api/v1/master/products', {
    headers: { Origin: E2E_WEB_ORIGIN },
    data: { ownerCode: 'DEMO-SUPPLIER', name: `权限批次-${randomUUID().slice(0, 8)}`, model: PRODUCT_MODEL },
  });
  expect(product.status()).toBe(200);
  const productId = (await product.json()).data.id as string;
  const created = await page.request.post('/api/v1/accounts', {
    headers: { Origin: E2E_WEB_ORIGIN },
    data: { username, displayName: '合成仓管员', password: operatorPassword, role: 'operator' },
  });
  expect(created.status()).toBe(200);
  await page.context().clearCookies();
  await signInAs(page, username, operatorPassword);
  await page.goto(`/master-data?view=batches&productId=${productId}`);
  await expect(page.getByRole('button', { name: '导入商品', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: '导入批次', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: '新增批次', exact: true })).toHaveCount(0);
  console.log('P2_6_E2E_IMPORT_PERMISSION ok');
});
