import { expect } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import ExcelJS from 'exceljs';
import { detailSchema } from '@wms/contracts';
import { test } from './list-test';
import { e2eDatabase, inventoryCell, post, screenshotWidths } from './inventory-helpers';
import { addV1Fixture } from '../../apps/api/tests/catalog-fixture';

test('B4g/P24 清点三通道、未映射拒绝、目录归属、撤销与导出一致，带入可改且确认后只读', async ({ page }) => {
  test.setTimeout(120000);
  const db = e2eDatabase();
  try {
    const cell = await inventoryCell(db);
    const created = await post(page, '/outbound', {
      warehouseCode: cell.warehouseCode,
      customerCode: 'DEMO-CUST-1',
      vehicleNo: '清点验收',
      lines: [{ productCode: cell.productCode, plannedPackages: 4, plannedWeightGrams: 1200000 }],
    });
    expect(created.status()).toBe(200);
    const order = detailSchema.parse((await created.json()).data);
    const prefix = `B4G-${randomUUID().slice(0, 8)}`;
    const barcodes = [1, 2, 3].map((i) => `${prefix}-${i}`);
    for (const barcode of barcodes) await addV1Fixture(db, { barcode, product: cell.productCode, tonnes: '0.3000' });
    const unmapped = `${prefix}-UNMAPPED`;
    await addV1Fixture(db, { barcode: unmapped, product: 'UNMAPPED-SPEC', tonnes: '0.3000' });
    await page.goto(`/outbound/${order.id}`);
    await page.getByRole('button', { name: '清点工作台', exact: true }).click();
    const drawer = page.getByRole('dialog', { name: /清点工作台/ });
    // P24 §10.2/§12.1：未映射条码不得成为有效扫码项（旧“人工归行成功”断言显式改为负向断言）。
    await drawer.getByLabel('条码或片段', { exact: true }).fill(unmapped);
    await drawer.getByLabel('条码或片段', { exact: true }).press('Enter');
    await expect(drawer.getByText(/未映射|不能作为有效扫码项/).first()).toBeVisible();
    await expect(drawer.getByRole('table').getByText(unmapped)).toHaveCount(0);
    await expect
      .poll(
        async () =>
          (await (await page.request.get(`/api/v1/outbound/${order.id}/scan-summary`)).json()).data.recorded.packages,
      )
      .toBe(0);
    // 目录已映射条码：扫码直接成为有效扫码项（归属=目录对应），无需人工归属确认。
    await drawer.getByLabel('条码或片段', { exact: true }).fill(barcodes[0]!);
    await drawer.getByLabel('条码或片段', { exact: true }).press('Enter');
    await expect(drawer.getByRole('table').getByText(barcodes[0]!, { exact: true }).first()).toBeVisible();
    await expect(drawer.getByText('归属人工确认', { exact: true })).toHaveCount(0);
    await drawer.getByLabel('条码或片段', { exact: true }).fill(barcodes[1]!);
    await drawer.getByRole('button', { name: '查找候选' }).click();
    const candidate = drawer.locator('tr[data-row-key]').filter({ has: page.getByText(barcodes[1]!, { exact: true }) });
    await candidate.getByRole('checkbox').check();
    await drawer.getByRole('button', { name: '计入选中' }).click();
    await expect(drawer.getByRole('table').getByText(barcodes[1]!, { exact: true }).first()).toBeVisible();
    await drawer.getByText('批量粘贴', { exact: true }).click();
    await drawer.getByLabel('每行一个条码', { exact: true }).fill(`${barcodes[2]}\n${barcodes[0]}\nX`);
    await drawer.getByRole('button', { name: '检查并加入待录' }).click();
    await expect(drawer.getByText('有效 1 · 重复 1 · 无效 1', { exact: true })).toBeVisible();
    await drawer.getByRole('button', { name: '仅计入有效 1 条' }).click();
    await expect(drawer.getByText('已计入', { exact: true })).toBeVisible();
    await expect(drawer.getByRole('button', { name: '带入实发', exact: true })).toBeEnabled();
    await drawer.getByText('批量粘贴', { exact: true }).first().click();
    await drawer.getByLabel('条码或片段', { exact: true }).fill('');
    await drawer.locator('.ant-drawer-body').evaluate((element) => element.scrollTo(0, 0));
    await screenshotWidths(page, 'b4g-counting');
    await drawer.getByRole('button', { name: '撤销上一条' }).click();
    // O3b/A21：撤回最近一条计数由 modal.confirm 改为锚定 Popconfirm（非 dialog 角色）。
    const confirm = page.locator('.ant-popconfirm:visible').filter({ hasText: '撤销这条清点记录' });
    await expect(confirm).toBeVisible();
    await expect(confirm).toContainText(barcodes[2]!);
    await expect(page.getByRole('dialog', { name: '撤销这条清点记录' })).toHaveCount(0);
    await confirm.getByRole('button', { name: '确认撤销', exact: true }).click();
    await expect(confirm).toBeHidden();
    await expect
      .poll(
        async () =>
          (await (await page.request.get(`/api/v1/outbound/${order.id}/scan-summary`)).json()).data.recorded.packages,
      )
      .toBe(2);
    const downloading = page.waitForEvent('download');
    await drawer.getByRole('button', { name: '导出扫码清单', exact: true }).click();
    const download = await downloading;
    const path = '.local/evidence/b4g-counting-export.xlsx';
    await download.saveAs(path);
    const book = new ExcelJS.Workbook();
    await book.xlsx.readFile(path);
    expect(book.worksheets[0]!.rowCount).toBe(4);
    expect(book.worksheets[0]!.getColumn(1).values).not.toContain(barcodes[2]);
    await drawer.getByRole('button', { name: '带入实发', exact: true }).click();
    await expect(drawer).toHaveCount(0);
    await expect(page.getByRole('spinbutton', { name: '本次实发包数 1' })).toHaveValue('2');
    await page.getByRole('spinbutton', { name: '本次实发包数 1' }).fill('1');
    await page.getByRole('spinbutton', { name: '本次实发吨数 1' }).fill('0.3');
    await page.getByRole('button', { name: '确认本次发货', exact: true }).click();
    await page.getByRole('dialog').getByRole('button', { name: '确认发货', exact: true }).click();
    await expect(page.getByText('部分发货', { exact: true }).first()).toBeVisible();
    await page.getByRole('button', { name: '清点工作台', exact: true }).click();
    await expect(drawer.getByLabel('条码或片段', { exact: true })).toHaveCount(0);
    await expect(drawer.getByRole('button', { name: '撤销上一条' })).toBeDisabled();
    expect(await db.get('SELECT packages,weight_tonnes FROM stock_aggregate WHERE product_code=?', [cell.productCode])).toEqual({
      packages: 5,
      weight_tonnes: '1.5000',
    });
    console.log(
      'B4G/P24_E2E unmapped=rejected scanner/search/paste=1/1/1 attribution=catalog revoke=-1 export=2 prefill=2 actual=1 stock=5/1.5000 confirmed_readonly=true',
    );
  } finally {
    await db.close();
  }
});
