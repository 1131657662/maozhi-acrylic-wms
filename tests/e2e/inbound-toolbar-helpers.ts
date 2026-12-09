import { expect, type Page } from '@playwright/test';

export async function showInboundTransport(page: Page) {
  const list = page.getByTestId('inbound-list');
  await list.getByRole('img', { name: 'setting', exact: true }).click();
  await expect(list.getByRole('columnheader', { name: '车号', exact: true })).toHaveCount(1);
  for (const label of ['随货单号', '登记人']) {
    await expect(list.getByRole('columnheader', { name: label, exact: true })).toHaveCount(0);
    await page.getByRole('treeitem').filter({ hasText: label }).locator('.ant-tree-checkbox').click();
  }
  await page.getByRole('heading', { name: '入库记录' }).click();
}
