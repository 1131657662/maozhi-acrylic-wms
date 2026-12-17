import { masterOption } from './master-search-helpers';
import { showInboundTransport } from './inbound-toolbar-helpers';
import { expect, type Page } from '@playwright/test';
import { detailSchema, inboundReceiptSchema } from '@wms/contracts';
import { test } from './list-test';
import { fillReceipt } from './web-ux-b-helpers';
import { screenRows, downloadAndCompare } from './export-helpers';

/**
 * P15-C：单据类型/柜号/随货单号/单据备注收进默认折叠的「补充信息」（P15_SPEC §2.1–2.2）。
 * 填该区字段前必须先展开；已在展开态时不重复点击。
 */
async function openSupplement(page: Page) {
  const header = page.getByRole('button', { name: /^补充信息/ });
  await expect(header).toBeVisible();
  if ((await header.getAttribute('aria-expanded')) !== 'true') await header.click();
  await expect(header).toHaveAttribute('aria-expanded', 'true');
}

async function collapseSupplement(page: Page) {
  const header = page.getByRole('button', { name: /^补充信息/ });
  if ((await header.getAttribute('aria-expanded')) === 'true') await header.click();
  await expect(header).toHaveAttribute('aria-expanded', 'false');
}

async function selectType(page: Page, label: string) {
  await page.getByLabel('单据类型', { exact: true }).click();
  await page.locator('.ant-select-dropdown:visible .ant-select-item-option').filter({ hasText: label }).click();
}

async function exportFiltered(
  page: Page,
  input: { kind: 'inbound' | 'outbound'; number: string; type: string; label: string },
) {
  const path = input.kind === 'inbound' ? '/inbound' : '/';
  await page.goto(`${path}?keyword=${encodeURIComponent(input.number)}&billType=${input.type}`);
  const list = page.getByTestId(input.kind + '-list');
  await expect(list.locator('tbody tr[data-row-key]')).toHaveCount(1);
  await expect(list.locator('td[data-export-field="billType"]')).toHaveText(input.label);
  if (input.kind === 'inbound') {
    await showInboundTransport(page);
    await expect(list.locator('td[data-export-field="deliveryNo"]')).toHaveText('随货验收-01');
    await expect(list.locator('td[data-export-field="vehicleNo"]')).toHaveText('沪A12345');
    await expect(list.locator('td[data-export-field="createdBy"]')).toHaveText('owner');
  }
  const expected = await screenRows(page, input.kind);
  await list.getByRole('button', { name: '导出', exact: true }).click();
  await page.getByRole('button', { name: '生成 XLSX', exact: true }).click();
  await downloadAndCompare(page, { kind: input.kind, scope: 'b4e-type', expected });
}

test('B4e 入库表单保存类型、柜号和行备注，导出与筛选屏幕一致', async ({ page }) => {
  test.setTimeout(60000);
  await fillReceipt(page);
  await openSupplement(page);
  await expect(
    page.locator('.ant-form-item').filter({ has: page.getByLabel('单据类型', { exact: true }) }),
  ).toContainText('采购入库');
  await selectType(page, '退货入库');
  await page.getByLabel('随货单号（选填）').fill('随货验收-01');
  await page.getByLabel('车号（选填）', { exact: true }).fill('沪A12345');
  await page.getByLabel('柜号（选填）', { exact: true }).fill('B4E-入柜');
  await page.getByLabel('行备注', { exact: true }).fill('B4E-入库行备注');
  // P15-C §2.2：折叠再展开不丢值，折叠态提交仍然发送该区字段。
  await collapseSupplement(page);
  await openSupplement(page);
  await expect(page.getByLabel('随货单号（选填）')).toHaveValue('随货验收-01');
  await expect(page.getByLabel('柜号（选填）', { exact: true })).toHaveValue('B4E-入柜');
  await collapseSupplement(page);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: '.local/evidence/b4e-inbound-form-1440.png', fullPage: true, animations: 'disabled' });
  const pending = page.waitForResponse((r) => r.url().endsWith('/api/v1/inbound') && r.request().method() === 'POST');
  await page.getByRole('button', { name: '创建待确认入库单', exact: true }).click();
  const response = await pending;
  expect(response.status()).toBe(200);
  const receipt = inboundReceiptSchema.parse((await response.json()).data);
  expect(receipt).toMatchObject({ billType: 'return', containerNo: 'B4E-入柜', lines: [{ memo: 'B4E-入库行备注' }] });
  await expect(page).toHaveURL(`/inbound/${receipt.id}`);
  await page.locator('.object-information summary').click();
  await expect(page.getByText('退货入库', { exact: true })).toBeVisible();
  await expect(
    page.getByRole('region', { name: '关键信息' }).getByText('B4E-入柜', { exact: true }),
  ).toBeVisible();
  await expect(page.locator('.object-information').getByText('B4E-入柜', { exact: true })).toBeVisible();
  await expect(page.getByText('B4E-入库行备注', { exact: true })).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({
    path: '.local/evidence/b4e-inbound-detail-1440.png',
    fullPage: true,
    animations: 'disabled',
  });
  await exportFiltered(page, { kind: 'inbound', number: receipt.receiptNo, type: 'return', label: '退货入库' });
});

async function fillPlan(page: Page) {
  await page.goto('/outbound/new');
  await page.getByLabel('货主', { exact: true }).fill('DEMO-SUPPLIER');
  await masterOption(page, '合成货主').click();
  await page.getByLabel('客户', { exact: true }).fill('DEMO-CUST-1');
  await page.locator('.ant-select-dropdown:visible .ant-select-item-option').filter({ hasText: 'DEMO-CUST-1' }).click();
  await page.getByLabel('仓库', { exact: true }).fill('DEMO-WH');
  await masterOption(page, '合成仓库', 'DEMO-WH').click();
  await page.getByLabel('商品', { exact: true }).fill('ACR-032');
  await page.locator('.ant-select-dropdown:visible .ant-select-item-option').filter({ hasText: 'ACR-032' }).click();
  await page.getByLabel('计划包数', { exact: true }).fill('1');
  await page.getByLabel('计划吨数', { exact: true }).fill('0.3025');
  await page.getByLabel('车号', { exact: true }).fill('B4E-出库车');
  await openSupplement(page);
  await page.getByLabel('柜号（选填）', { exact: true }).fill('B4E-出柜');
  await page.getByLabel('合同号', { exact: true }).fill('B4E-合同');
  await page.getByLabel('行备注', { exact: true }).fill('B4E-出库行备注');
}

test('B4e 出库表单与编辑保存扩展信息，保留商品和数量，导出类型一致', async ({ page }) => {
  test.setTimeout(60000);
  await fillPlan(page);
  const creating = page.waitForResponse((r) => r.url().endsWith('/api/v1/outbound') && r.request().method() === 'POST');
  await page.getByRole('button', { name: '创建出库计划', exact: true }).click();
  const response = await creating;
  expect(response.status()).toBe(200);
  const plan = detailSchema.parse((await response.json()).data);
  expect(plan).toMatchObject({
    billType: 'sales',
    containerNo: 'B4E-出柜',
    lines: [{ contractNo: 'B4E-合同', memo: 'B4E-出库行备注' }],
  });
  await expect(page).toHaveURL(`/outbound/${plan.id}`);
  await page.getByRole('link', { name: '编辑计划', exact: true }).click();
  await expect(page.getByLabel('计划包数', { exact: true })).toHaveCount(0);
  await openSupplement(page);
  await selectType(page, '样品出库');
  await page.getByLabel('柜号（选填）', { exact: true }).fill('B4E-新柜号');
  await page.getByLabel('合同号', { exact: true }).fill('B4E-新合同');
  await page.getByLabel('行备注', { exact: true }).fill('B4E-新行备注');
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: '.local/evidence/b4e-outbound-edit-1440.png', fullPage: true, animations: 'disabled' });
  const updating = page.waitForResponse(
    (r) => r.url().endsWith(`/api/v1/outbound/${plan.id}`) && r.request().method() === 'PATCH',
  );
  await page.getByRole('button', { name: '保存修改', exact: true }).click();
  const edited = await updating;
  expect(edited.status()).toBe(200);
  const result = detailSchema.parse((await edited.json()).data);
  expect(result).toMatchObject({
    billType: 'sample',
    containerNo: 'B4E-新柜号',
    lines: [
      {
        id: plan.lines[0]!.id,
        productCode: 'ACR-032',
        plannedPackages: 1,
        plannedWeightGrams: 302500,
        contractNo: 'B4E-新合同',
        memo: 'B4E-新行备注',
      },
    ],
  });
  await expect(page.getByTestId('actual-lines')).toContainText('合同号：B4E-新合同 · 行备注：B4E-新行备注');
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({
    path: '.local/evidence/b4e-outbound-detail-1440.png',
    fullPage: true,
    animations: 'disabled',
  });
  await exportFiltered(page, { kind: 'outbound', number: plan.orderNo, type: 'sample', label: '样品出库' });
});
