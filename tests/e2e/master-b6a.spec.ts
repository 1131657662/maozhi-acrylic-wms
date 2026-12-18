import { E2E_WEB_ORIGIN } from '../../scripts/e2e-endpoints';
import { expect, type Page } from '@playwright/test';
import { test } from './list-test';
import { randomUUID } from 'node:crypto';

async function choose(page: Page, label: string, code: string, optionText = code) {
  await page.getByLabel(label, { exact: true }).fill(code);
  await page.locator('.ant-select-item-option').filter({ hasText: optionText }).click();
}
test('B6a 新建商品立即回填入出库，改名后开始时库存保留；1440/1280资料抽屉', async ({ page }) => {
  test.setTimeout(90000);
  const suffix = randomUUID().slice(0, 6);
  const name = `界面新建腈纶-${suffix}`;
  const renamed = `界面改名腈纶-${suffix}`;
  await page.goto('/inbound/new');
  await choose(page, '货主', 'DEMO-SUPPLIER', '合成货主');
  await choose(page, '仓库', 'DEMO-WH');
  // P3-3a：明细行新增批次/等级 combobox，ProFormList 外层 .ant-form-item 会命中多个控件；
  // 改为按「商品」所在的行内单元格定位，作用域唯一（旧写法 1/1 稳定失败，证据见 .local/evidence/p3-3a/）。
  const productCell = page.locator('.receipt-line').first().locator('[role="cell"]').first();
  await productCell.getByRole('combobox').click();
  await page.locator('.ant-select-dropdown:visible').getByRole('button', { name: '新建商品档案', exact: true }).click();
  const drawer = page.getByRole('dialog');
  // P2-1：商品身份 = 货主 + 品名 + 规格；抽屉不预选默认货主，也不再填写内部编码。
  // P8-F：从行内新建商品时预填并锁定当前货主。
  await expect(drawer.getByLabel('货主', { exact: true })).toBeDisabled();
  await expect(
    drawer.locator('.ant-form-item').filter({ hasText: '货主' }).first().locator('.ant-select-content'),
  ).toContainText('合成货主');
  await drawer.getByLabel('品名', { exact: true }).fill(name);
  await drawer.getByLabel('规格', { exact: true }).fill('冻结型号甲');
  await expect(drawer.getByLabel('编码', { exact: true })).toHaveCount(0);
  await drawer.getByRole('button', { name: /保\s*存/ }).click();
  await expect(drawer).toHaveCount(0);
  await expect(productCell).toContainText(name);
  await page.getByLabel('包数', { exact: true }).fill('2');
  await page.getByLabel('本次总重量（吨）').fill('0.5');
  const receiptResponse = page.waitForResponse((r) => r.url().endsWith('/inbound') && r.request().method() === 'POST');
  await page.getByRole('button', { name: '创建待确认入库单' }).click();
  const receipt = await (await receiptResponse).json();
  expect(receipt.code).toBe('OK');
  await expect(page.getByText('冻结型号甲', { exact: true })).toBeVisible();
  await page.goto('/outbound/new');
  await page.getByLabel('货主', { exact: true }).fill('DEMO-SUPPLIER');
  await page.locator('.ant-select-dropdown:visible .ant-select-item-option').filter({ hasText: '合成货主' }).first().click();
  await page.getByLabel('商品', { exact: true }).fill(name);
  await page.locator('.ant-select-dropdown:visible .ant-select-item-option').filter({ hasText: name }).first().click();
  await expect(
    page.locator('.ant-select-content').filter({ has: page.getByLabel('商品', { exact: true }) }),
  ).toBeVisible();
  await page.goto('/master-data');
  await page.getByLabel('搜索基础资料').fill(name);
  await page.getByLabel('搜索基础资料').press('Enter');
  // 商品列表按 SKU 展示（货主/品名/规格/外部编码…），不展示内部编码。
  await expect(page.getByRole('cell').filter({ hasText: name })).toBeVisible();
  for (const width of [1440, 1280]) {
    await page.setViewportSize({ width, height: 960 });
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({
      animations: 'disabled',
      path: `.local/evidence/b6a/master-list-${width}.png`,
      fullPage: true,
    });
  }
  await page.getByRole('button', { name: `编辑 ${name}`, exact: true }).click();
  for (const width of [1440, 1280]) {
    await page.setViewportSize({ width, height: 960 });
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({
      animations: 'disabled',
      path: `.local/evidence/b6a/master-editor-${width}.png`,
      fullPage: true,
    });
  }
  await page.getByRole('dialog').getByLabel('品名', { exact: true }).fill(renamed);
  await page
    .getByRole('dialog')
    .getByRole('button', { name: /保\s*存/ })
    .click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  // 改名后原关键词不再命中，按新名重新检索（编码是内部 UUID，不能再用作搜索词）。
  await page.getByLabel('搜索基础资料').fill(renamed);
  await page.getByLabel('搜索基础资料').press('Enter');
  await expect(page.getByRole('cell').filter({ hasText: renamed })).toBeVisible();
  await page.goto(`/inbound/${receipt.data.id}`);
  const snapshotCell = page.getByRole('cell').filter({ hasText: name });
  await expect(snapshotCell).toBeVisible();
  await expect(snapshotCell).toHaveText(name);
  await expect(snapshotCell).not.toContainText(renamed);
  console.log(
    'B6A_UI_PRODUCT',
    JSON.stringify({ name, inbound: receipt.data.receiptNo, outboundSelectable: true, oldNamePreserved: true }),
  );
});

test('B6a 收货档案默认切换停用，出库表单正确带出', async ({ page }) => {
  test.setTimeout(90000);
  const created = await page.request.post('/api/v1/master/customers', {
    headers: { Origin: E2E_WEB_ORIGIN },
    data: { name: '收货档案验收客户' },
  });
  expect(created.status()).toBe(200);
  const code = (await created.json()).data.code as string;
  await page.goto('/outbound/new');
  await choose(page, '客户', code);
  await page.getByRole('button', { name: '管理档案' }).click();
  for (const name of ['甲', '乙', '丙']) {
    await page.getByRole('button', { name: '新增档案', exact: true }).click();
    const editor = page.getByRole('dialog').last();
    await editor.getByLabel('联系人', { exact: true }).fill(name);
    await editor.getByLabel('电话', { exact: true }).fill('13800000000');
    await editor.getByLabel('地址', { exact: true }).fill(`${name}地址`);
    await editor.getByRole('button', { name: /保\s*存/ }).click();
    await expect(page.getByRole('dialog')).toHaveCount(1);
  }
  const dialog = page.getByRole('dialog');
  for (const name of ['甲', '乙']) {
    await dialog.getByRole('radio', { name: `设为默认 ${name}`, exact: true }).click();
    await expect(dialog.getByRole('radio', { name: `设为默认 ${name}`, exact: true })).toBeChecked();
  }
  for (const width of [1440, 1280]) {
    await page.setViewportSize({ width, height: 960 });
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({
      animations: 'disabled',
      path: `.local/evidence/b6a/contacts-${width}.png`,
      fullPage: true,
    });
  }
  await dialog.getByRole('button', { name: /完\s*成/ }).click();
  await expect(page.getByText('乙地址', { exact: false })).toBeVisible();
  await page.getByRole('button', { name: '管理档案' }).click();
  await dialog
    .getByRole('row')
    .filter({ has: page.getByRole('cell', { name: '乙', exact: true }) })
    .getByRole('button', { name: '停用' })
    .click();
  await page.getByRole('button', { name: /确\s*认/ }).click();
  await expect(dialog.getByRole('radio', { name: '设为默认 乙', exact: true })).toBeDisabled();
  await dialog.getByRole('radio', { name: '设为默认 丙', exact: true }).click();
  await dialog.getByRole('button', { name: /完\s*成/ }).click();
  await expect(page.getByText('丙地址', { exact: false })).toBeVisible();
  console.log('B6A_UI_CONTACTS', JSON.stringify({ contacts: 3, default: '甲→乙', disabled: '乙', formDefault: '丙' }));
});
