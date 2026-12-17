import { expect, type Page } from '@playwright/test';
import { inboundReceiptSchema } from '@wms/contracts';
import { e2eDatabase, inventoryCell, post } from './inventory-helpers';
import { test } from './list-test';

const facts = (page: Page) => page.getByRole('region', { name: '关键信息' });
const bar = (page: Page) => page.locator('.object-confirm');
const submit = (page: Page) => page.getByRole('button', { name: '核对并确认入库', exact: true });

async function twoLineReceipt(page: Page) {
  const db = e2eDatabase();
  try {
    const first = await inventoryCell(db),
      second = await inventoryCell(db);
    const response = await post(page, '/inbound', {
      supplierCode: 'DEMO-SUPPLIER',
      warehouseCode: first.warehouseCode,
      vehicleNo: '沪A12345',
      lines: [
        { productCode: first.productCode, packages: 2, weightGrams: 212300 },
        { productCode: second.productCode, packages: 4, weightGrams: 601100 },
      ],
    });
    expect(response.status()).toBe(200);
    return inboundReceiptSchema.parse((await response.json()).data);
  } finally {
    await db.close();
  }
}

/**
 * P8-D 入库详情：唯一吸底「核对并确认入库」、确认区只解释影响、摘要带一行七项（P21 加柜号）、
 * 无空「单据操作」卡、1280/1440 单栏且页面零横滚。
 */
test('P8-D 入库详情唯一吸底确认、摘要带七项与双宽单栏', async ({ page }) => {
  const doc = await twoLineReceipt(page);
  const writes: string[] = [];
  page.on('request', (request) => {
    if (request.method() === 'POST') writes.push(new URL(request.url()).pathname);
  });
  for (const [width, height] of [
    [1440, 900],
    [1280, 800],
  ] as const) {
    await page.setViewportSize({ width, height });
    await page.goto(`/inbound/${doc.id}`);
    // 唯一吸底主操作：页面只有一个 primary，且始终在视口内。
    await expect(bar(page)).toBeInViewport({ ratio: 1 });
    await expect(page.locator('button.ant-btn-primary:visible')).toHaveCount(1);
    await expect(submit(page)).toHaveCount(1);
    await expect(submit(page)).toHaveText('核对并确认入库');
    // 确认区只解释影响，不再出现第二个确认按钮。
    const region = page.getByRole('region', { name: '入库核对区' });
    await expect(region.getByRole('button')).toHaveCount(1);
    await expect(region.getByLabel('单据核对合计')).toHaveText(`仓库 ${doc.warehouseName} · 确认后增加 6 包、0.8134 吨`);
    // 摘要带：货主/仓库/业务日期/车号/柜号/行数/包吨 七项同一行（空柜号显示「—」）。
    const labels = await facts(page).locator('dt').allTextContents();
    expect(labels).toEqual(['货主', '仓库', '业务日期', '车号', '柜号', '明细行数', '包 / 吨']);
    await expect(
      facts(page)
        .locator('dl > div')
        .filter({ has: page.locator('dt', { hasText: /^柜号$/ }) })
        .locator('dd'),
    ).toHaveText('—');
    const rowTops = await facts(page)
      .locator('dl > div')
      .evaluateAll((items) => items.map((item) => Math.round(item.getBoundingClientRect().top)));
    // 摘要带七项同一行（窄屏由单元格内省略/换行承担，不额外增高）。
    expect(new Set(rowTops).size).toBe(1);
    // 「单据操作」卡有可用动作时不留空白、不重复主操作：只有危险作废，无禁用按钮。
    const actions = page.getByTestId('document-bottom-actions');
    await expect(actions).toBeVisible();
    await expect(actions.getByRole('button', { name: '核对并作废' })).toBeVisible();
    await expect(actions.locator('button:disabled')).toHaveCount(0);
    await expect(actions.getByRole('button', { name: '核对并确认入库' })).toHaveCount(0);
    // 单栏：摘要/明细/操作卡同宽同左，纵向堆叠，页面不横滚。
    const geometry = await page.evaluate(() => {
      const rect = (selector: string) => document.querySelector(selector)!.getBoundingClientRect();
      const main = rect('.object-main'),
        summary = rect('.object-facts'),
        actionsBox = rect('[data-testid="document-bottom-actions"]');
      return {
        aligned: Math.abs(main.left - summary.left) <= 1 && Math.abs(main.left - actionsBox.left) <= 1,
        width: Math.abs(main.width - summary.width) <= 1 && Math.abs(main.width - actionsBox.width) <= 1,
        stacked: main.top >= summary.bottom && actionsBox.top >= main.bottom,
        overflow: document.documentElement.scrollWidth - innerWidth,
      };
    });
    expect(geometry).toEqual({ aligned: true, width: true, stacked: true, overflow: 0 });
    await page.screenshot({
      path: `.local/evidence/inbound-outbound-redesign/inbound-detail-${width}.png`,
      animations: 'disabled',
    });
  }
  // 确认仍是唯一库存写入点：点确认前零写入，确认后刷新状态与审计。
  await submit(page).click();
  expect(writes).toEqual([]);
  await page.getByRole('button', { name: '确认入账', exact: true }).click();
  await expect(page.getByLabel('入账状态：已确认入账', { exact: true })).toBeVisible();
  await expect(page.getByTestId('object-audit-timeline')).toContainText('确认入库');
  await expect(submit(page)).toHaveCount(0);
  expect(writes).toEqual([`/api/v1/inbound/${doc.id}/confirm`]);
});
