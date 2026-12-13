import { expect, type Page } from '@playwright/test';
import { DOCUMENT_EXTRA_LIMITS, detailSchema } from '@wms/contracts';
import { randomUUID } from 'node:crypto';
import { test } from './list-test';

const memoLabel = '单据备注（选填）';

/**
 * P15_SPEC §2.1/§2.2（DECISION_LOG P15-2/P15-3）：柜号与单据备注收进默认折叠的「补充信息」，
 * 首屏只剩 ① 往来方/运输。断言/填值前先展开；已在展开态（如编辑态回填）时不重复点击。
 */
async function openSupplement(page: Page) {
  const header = page.getByRole('button', { name: /^补充信息/ });
  await expect(header).toBeVisible();
  if ((await header.getAttribute('aria-expanded')) !== 'true') await header.click();
  await expect(header).toHaveAttribute('aria-expanded', 'true');
}

async function checkLabels(page: Page) {
  await openSupplement(page);
  await expect(page.getByLabel(memoLabel, { exact: true })).toHaveAttribute(
    'maxlength',
    String(DOCUMENT_EXTRA_LIMITS.memo),
  );
  for (const label of ['车牌', '柜号', memoLabel]) {
    const marker = page.locator('label').filter({ hasText: new RegExp('^' + label + '$') });
    await expect(marker).toBeVisible();
    const content = await marker.evaluate((el) => getComputedStyle(el, '::before').content);
    if (label === '车牌') expect(content).toContain('*');
    else expect(content).not.toContain('*');
  }
}

async function captureWidths(page: Page, state: string) {
  for (const width of [1440, 1280]) {
    await page.setViewportSize({ width, height: width === 1440 ? 960 : 800 });
    // An open AntD dropdown keeps its previous viewport coordinates for a frame after a resize;
    // wait for the layout to settle so this measures the page, not a stale popup position.
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth), { timeout: 1000 })
      .toBe(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
    await page.screenshot({
      path: `.local/evidence/outbound-editor-consistency/${state}-${width}.png`,
      animations: 'disabled',
    });
  }
}

async function createFromDropdown(page: Page, label: string, name: string, index = 0) {
  const fields = page.getByLabel(label, { exact: true });
  await fields.nth(index).click();
  const footer = page.locator('.ant-select-dropdown:visible .master-select-footer');
  const create = footer.getByRole('button', { name: '新建' + label + '档案', exact: true });
  await expect(create).toBeVisible();
  if (label === '客户') await captureWidths(page, 'new');
  await create.click();
  const drawer = page.getByRole('dialog');
  if (label === '商品') {
    // P2-1：商品按「货主 + 品名 + 规格」建档，界面不再填写内部编码（新商品 code 即 UUID，不展示）。
    // P8-F：从行内新建商品时预填并锁定当前货主。
    await expect(drawer.getByLabel('货主', { exact: true })).toBeDisabled();
    await expect(
      drawer.locator('.ant-form-item').filter({ hasText: '货主' }).first().locator('.ant-select-content'),
    ).toContainText('合成货主');
    await drawer.getByLabel('品名', { exact: true }).fill(name);
    await drawer.getByLabel('规格', { exact: true }).fill('1.5dtex * 38mm');
  } else {
    await drawer.getByLabel('名称', { exact: true }).fill(name);
  }
  const created = page.waitForResponse((r) => r.url().endsWith('/api/v1/master/products') && r.request().method() === 'POST');
  await drawer.getByRole('button', { name: /保\s*存/ }).click();
  await expect(drawer).toHaveCount(0);
  await expect(page.locator('.ant-select-content').filter({ has: fields }).nth(index)).toContainText(name);
  return label === '商品' ? ((await (await created).json()).data.code as string) : undefined;
}

test('下拉建档回填当前字段与第二行商品，保存及编辑保留原输入', async ({ page }) => {
  test.setTimeout(90000);
  const suffix = randomUUID().slice(0, 8);
  const customer = '表单客户' + suffix,
    warehouse = '表单仓库' + suffix;
  const vehicleNo = '苏F80807',
    memo = '双行出库计划';
  await page.goto('/outbound/new');
  // 首屏：补充信息默认折叠，柜号与单据备注不可见（旧断言依赖的「首屏可见」已被 P15 取代）。
  await expect(page.getByRole('button', { name: /^补充信息/ })).toHaveAttribute('aria-expanded', 'false');
  await expect(page.locator('label').filter({ hasText: /^柜号$/ })).toBeHidden();
  await checkLabels(page);
  await expect(page.getByRole('button', { name: '新增基础资料' })).toHaveCount(0);
  // P1-3 (Q21): the plan requires an explicit owner before customer/warehouse.
  await page.getByLabel('货主', { exact: true }).fill('DEMO-SUPPLIER');
  await page.locator('.ant-select-dropdown:visible .ant-select-item-option').filter({ hasText: '合成货主' }).click();
  await page.getByLabel(memoLabel).fill(memo);
  await page.getByLabel('车牌', { exact: true }).fill(vehicleNo);
  const product = page.getByLabel('商品', { exact: true });
  await product.fill('ACR-032');
  await page.locator('.ant-select-dropdown:visible .ant-select-item-option').filter({ hasText: 'ACR-032' }).click();
  await page.getByLabel('计划包数').fill('3');
  await page.getByLabel('计划吨数').fill('0.6000');
  await page.getByRole('button', { name: '添加商品' }).click();
  await page.getByLabel('计划包数').nth(1).fill('2');
  await page.getByLabel('计划吨数').nth(1).fill('0.5000');

  await createFromDropdown(page, '客户', customer);
  await createFromDropdown(page, '仓库', warehouse);
  const productCode = await createFromDropdown(page, '商品', '分行腈纶', 1);
  expect(productCode).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);
  const response = page.waitForResponse((r) => r.url().endsWith('/api/v1/outbound') && r.request().method() === 'POST');
  await page.getByRole('button', { name: '创建出库计划' }).click();
  const saved = detailSchema.parse((await (await response).json()).data);
  expect(saved).toMatchObject({
    customerName: customer,
    warehouseName: warehouse,
    vehicleNo,
    memo,
    lines: [
      { productCode: 'ACR-032', plannedPackages: 3, plannedWeightGrams: 600000 },
      { productCode, plannedPackages: 2, plannedWeightGrams: 500000 },
    ],
  });
  await expect(page).toHaveURL('/outbound/' + saved.id);
  await page.goto('/outbound/' + saved.id + '/edit');
  // 编辑态：已回填的单据备注使补充信息自动展开，值不丢。
  await expect(page.getByRole('button', { name: /^补充信息/ })).toHaveAttribute('aria-expanded', 'true');
  await checkLabels(page);
  await expect(page.getByLabel(memoLabel)).toHaveValue(memo);
  await expect(page.getByRole('combobox', { name: /^(客户|仓库|商品)$/ })).toHaveCount(0);
  await captureWidths(page, 'edit');
});
