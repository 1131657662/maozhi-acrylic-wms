import { expect, type Page } from '@playwright/test';
import { detailSchema, shipmentListSchema, type Detail } from '@wms/contracts';
import { e2eDatabase, inventoryCell, post } from './inventory-helpers';

export async function shipmentOrder(page: Page, multi = false): Promise<Detail> {
  const db = e2eDatabase();
  try {
    const cell = await inventoryCell(db);
    await db.run("UPDATE stock_aggregate SET packages=200,weight_tonnes='60.0000' WHERE product_code=?", [
      cell.productCode,
    ]);
    const line = { productCode: cell.productCode, plannedPackages: 100, plannedWeightGrams: 30000000 };
    const response = await post(page, '/outbound', {
      warehouseCode: cell.warehouseCode,
      customerCode: 'DEMO-CUST-1',
      vehicleNo: '苏F80807',
      lines: multi ? [line, { ...line, plannedPackages: 10, plannedWeightGrams: 3000000 }] : [line],
    });
    expect(response.status()).toBe(200);
    return detailSchema.parse((await response.json()).data);
  } finally {
    await db.close();
  }
}
export async function inputShipment(page: Page, packages: number, tonnes: string): Promise<void> {
  await page.getByRole('button', { name: /^(开始本次发货|本次发货|继续发货)$/ }).click();
  await page.getByRole('spinbutton', { name: '本次实发包数 1', exact: true }).fill(String(packages));
  await page.getByRole('spinbutton', { name: '本次实发吨数 1', exact: true }).fill(tonnes);
}

/** P8-D：短关/数量更正/撤销收进详情「更多」，先展开再点具体动作。 */
export async function openDetailMore(page: Page): Promise<void> {
  await page.getByTestId('document-bottom-actions').getByRole('button', { name: '更多', exact: true }).click();
  await expect(page.locator('.ant-popover:visible')).toBeVisible();
}
/** P5-0 四态：选择某行本趟状态（实发 / 本趟未装 / 待补重量）。 */
export async function setLineDisposition(
  page: Page,
  lineNo: number,
  label: '实发' | '本趟未装' | '待补重量',
): Promise<void> {
  // 等上一行/上一次的下拉完全收起，避免在旧下拉里找到同名选项。
  await expect(page.locator('.ant-select-dropdown:visible')).toHaveCount(0);
  await page.getByLabel(`本趟状态 ${lineNo}`).click();
  await page
    .locator('.ant-select-dropdown:visible')
    .last()
    .locator('.ant-select-item-option')
    .filter({ hasText: label })
    .first()
    .click();
}
export async function markNotShipped(page: Page, lineNo: number, reason?: string): Promise<void> {
  await setLineDisposition(page, lineNo, '本趟未装');
  if (reason) await page.getByLabel(`未装原因 ${lineNo}`).fill(reason);
}
export async function sendShipment(page: Page): Promise<void> {
  await page.getByRole('button', { name: '确认本次发货', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: '确认发货', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
}
export async function shipmentRecords(page: Page, id: string) {
  const response = await page.request.get(`/api/v1/outbound/${id}/shipments`);
  expect(response.status()).toBe(200);
  return shipmentListSchema.parse((await response.json()).data);
}

export async function shipmentDialogScreenshots(page: Page, name: string): Promise<void> {
  for (const width of [1440, 1280]) {
    await page.setViewportSize({ width, height: 960 });
    await page.screenshot({ path: `.local/evidence/${name}-${width}.png`, animations: 'disabled' });
  }
}
