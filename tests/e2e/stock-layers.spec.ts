import { randomUUID } from 'node:crypto';
import { expect, type Page } from '@playwright/test';
import { tonnes } from '@wms/contracts';
import { test } from './list-test';
import { confirmReceipt, post, screenshotWidths } from './inventory-helpers';

interface Product {
  id: string;
  name: string;
}

async function openApp(page: Page) {
  // 先打开工作台，等 Umi dev server 编译完成并挂上 /api 代理再走接口，避免首个请求被 SPA 回退成 HTML。
  await page.goto('/');
  await expect(page.getByRole('heading', { name: '工作台', exact: true })).toBeVisible({ timeout: 120000 });
}

async function createProduct(page: Page, name: string): Promise<Product> {
  const response = await post(page, '/master/products', {
    ownerCode: 'DEMO-SUPPLIER',
    name,
    model: '1.5dtex * 38mm',
  });
  expect(response.status()).toBe(200);
  return (await response.json()).data as Product;
}

async function createBatch(page: Page, productId: string, batchNo: string) {
  const response = await post(page, '/master/batches', { ownerCode: 'DEMO-SUPPLIER', productId, batchNo });
  expect(response.status()).toBe(200);
  return (await response.json()).data as { id: string; batchNo: string };
}

async function createWarehouse(page: Page, name: string) {
  const response = await post(page, '/master/warehouses', { name });
  expect(response.status()).toBe(200);
  return (await response.json()).data as { code: string; name: string };
}

async function confirmInbound(
  page: Page,
  input: { warehouseCode: string; productCode: string; lines: Record<string, unknown>[] },
) {
  const created = await post(page, '/inbound', {
    warehouseCode: input.warehouseCode,
    supplierCode: 'DEMO-SUPPLIER',
    lines: input.lines,
  });
  expect(created.status()).toBe(200);
  const receiptId = (await created.json()).data.id as string;
  const confirmed = page.waitForResponse(
    (response) =>
      response.request().method() === 'POST' &&
      new URL(response.url()).pathname === `/api/v1/inbound/${receiptId}/confirm`,
  );
  await confirmReceipt(page, receiptId);
  expect((await confirmed).ok()).toBe(true);
}

function stockRow(page: Page, productName: string) {
  return page.getByTestId('stock-list').locator('tbody tr[data-row-key]').filter({ hasText: productName });
}

test('库存页默认全部库存：一行显示聚合+桶合计，展开看分层明细，三视图切换保留筛选', async ({ page }) => {
  test.setTimeout(180000);
  await openApp(page);
  const suffix = randomUUID().slice(0, 8);
  const product = await createProduct(page, `全部库存-${suffix}`);
  const batch = await createBatch(page, product.id, `L-${suffix}`);
  // 独立仓库：避免其他用例的桶/盘点数据进本页合并行。
  const warehouse = await createWarehouse(page, `全部库存仓-${suffix}`);

  // 同一仓品两层：按包数和吨数登记 3 包 / 0.9165 吨；按件重登记 3 件 / 0.9175 吨。
  await confirmInbound(page, {
    warehouseCode: warehouse.code,
    productCode: product.id,
    lines: [{ productCode: product.id, packages: 3, weightGrams: 916500 }],
  });
  await confirmInbound(page, {
    warehouseCode: warehouse.code,
    productCode: product.id,
    lines: [
      {
        productCode: product.id,
        packages: 3,
        weightGrams: 917500,
        measureMode: 'piece_weight',
        batchId: batch.id,
        grade: '优等品',
        pieceWeightsGrams: [305500, 305500, 306500],
      },
    ],
  });

  // 缺省 = 全部库存合并视图：一行 = 仓库 × 货主 × 商品，包/吨为两层合计。
  await page.goto(`/stock?product=${encodeURIComponent(product.name)}`);
  const row = stockRow(page, product.name);
  await expect(row).toHaveCount(1);
  await expect(row.getByTestId('stock-row-packages')).toHaveText('6');
  await expect(row.getByTestId('stock-row-tonnes')).toHaveText(tonnes(916500 + 917500));
  await expect(page.getByRole('columnheader', { name: /库存包数（合计）/ })).toBeVisible();
  await expect(page.getByRole('columnheader', { name: /待发（合计）/ })).toBeVisible();
  await expect(page.getByRole('columnheader', { name: /可发（合计）/ })).toBeVisible();
  await expect(page.getByTestId('stock-layer-hint')).toContainText('总重量按各件实际重量合计');
  await expect(page.getByTestId('stock-layer-hint')).toContainText('合计包括两种计量方式');
  const layers = page.getByRole('radiogroup', { name: '库存计量方式视图' });
  for (const label of ['全部库存', '按包数和吨数登记', '按件重登记'])
    await expect(layers.getByText(label, { exact: true })).toBeVisible();

  // 展开行：先显示分层明细（按包数和吨数登记/按件重登记/合计），再显示最近变动；不额外请求。
  await row.getByRole('button', { name: '展开最近流水' }).click();
  const breakdown = page.getByTestId('stock-layer-breakdown');
  await expect(breakdown).toBeVisible();
  await expect(breakdown.getByTestId('stock-layer-aggregate')).toContainText('按包数和吨数登记');
  await expect(breakdown.getByTestId('stock-layer-aggregate')).toContainText(`3 包 / ${tonnes(916500)} 吨`);
  await expect(breakdown.getByTestId('stock-layer-bucket')).toContainText('按件重登记');
  await expect(breakdown.getByTestId('stock-layer-bucket')).toContainText(`3 件 / ${tonnes(917500)} 吨`);
  await expect(breakdown.getByTestId('stock-layer-total')).toContainText('全部库存');
  await expect(breakdown.getByTestId('stock-layer-total')).toContainText(`6 包 / ${tonnes(916500 + 917500)} 吨`);
  await expect(page.getByTestId('stock-peek')).toBeVisible();
  await screenshotWidths(page, 'p3-3b2b2-stock-all-layers');

  // 按包数和吨数登记视图：保持改造前单层口径（只看按包数和吨数登记），筛选条件保留。
  await layers.getByText('按包数和吨数登记', { exact: true }).click();
  await expect(page).toHaveURL(/layer=aggregate/);
  await expect(page.getByRole('columnheader', { name: '库存包数', exact: true })).toBeVisible();
  await expect(stockRow(page, product.name).getByTestId('stock-row-packages')).toHaveText('3');
  await expect(stockRow(page, product.name).getByTestId('stock-row-tonnes')).toHaveText(tonnes(916500));

  // 按件重登记视图：逐桶明细面板，筛选仍保留。
  await layers.getByText('按件重登记', { exact: true }).click();
  await expect(page).toHaveURL(/layer=bucket/);
  await expect(page.getByTestId('stock-bucket-layer')).toBeVisible();
  const bucketRows = page.getByTestId('stock-bucket-table').locator('tbody tr[data-row-key]');
  await expect(bucketRows).toHaveCount(2);
  await expect(bucketRows.filter({ hasText: '305.5 kg' }).getByTestId('stock-bucket-pieces')).toHaveText('2');
  await expect(bucketRows.filter({ hasText: '306.5 kg' }).getByTestId('stock-bucket-pieces')).toHaveText('1');
  await expect.poll(() => new URL(page.url()).searchParams.get('product')).toBe(product.name);

  // 回到全部库存：URL 缺省 layer，合并行恢复合计。
  await page.getByRole('radiogroup', { name: '库存计量方式视图' }).getByText('全部库存', { exact: true }).click();
  await expect(page).not.toHaveURL(/layer=/);
  await expect(stockRow(page, product.name).getByTestId('stock-row-packages')).toHaveText('6');

  console.log(
    'P3_3B2B2_WEB_ALL_LAYERS',
    JSON.stringify({ product: product.name, aggregate: '3/0.9165t', bucket: '3/0.9175t', total: '6/1.8340t' }),
  );
});

test('只有桶库存的仓品出现在全部库存；可查看件重桶，不提供聚合调整；空范围显示空态', async ({ page }) => {
  test.setTimeout(180000);
  await openApp(page);
  const suffix = randomUUID().slice(0, 8);
  const product = await createProduct(page, `仅桶-${suffix}`);
  const batch = await createBatch(page, product.id, `B-${suffix}`);
  const warehouse = await createWarehouse(page, `仅桶仓-${suffix}`);
  await confirmInbound(page, {
    warehouseCode: warehouse.code,
    productCode: product.id,
    lines: [
      {
        productCode: product.id,
        packages: 2,
        weightGrams: 611000,
        measureMode: 'piece_weight',
        batchId: batch.id,
        grade: '优等品',
        pieceWeightsGrams: [305500, 305500],
      },
    ],
  });

  await page.goto(`/stock?product=${encodeURIComponent(product.name)}`);
  const row = stockRow(page, product.name);
  await expect(row).toHaveCount(1);
  await expect(row.getByTestId('stock-row-packages')).toHaveText('2');
  await expect(row.getByTestId('stock-row-tonnes')).toHaveText(tonnes(611000));
  // 只有桶库存：没有 live 聚合行，不提供按包数和吨数登记「调整库存」。
  await row.getByTestId('stock-row-more').click();
  await expect(page.getByRole('menuitem', { name: '调整库存', exact: true })).toHaveCount(0);
  await page.keyboard.press('Escape');

  await row.getByRole('button', { name: '展开最近流水' }).click();
  const breakdown = page.getByTestId('stock-layer-breakdown');
  await expect(breakdown.getByTestId('stock-layer-aggregate')).toContainText(`0 包 / ${tonnes(0)} 吨`);
  await expect(breakdown.getByTestId('stock-layer-bucket')).toContainText(`2 件 / ${tonnes(611000)} 吨`);
  await expect(breakdown.getByTestId('stock-layer-total')).toContainText(`2 包 / ${tonnes(611000)} 吨`);

  // P25 §3.1.8/§3.4：查看件重明细移入「更多」菜单，打开行级库存明细抽屉的件重明细页签（不再跳全量桶视图，不改主表筛选）。
  const beforeDrawer = page.url();
  await row.getByTestId('stock-row-more').click();
  await page.getByRole('menuitem', { name: '查看件重明细', exact: true }).click();
  await expect(page.getByTestId('stock-row-detail-drawer')).toBeVisible();
  await expect(page.getByRole('tab', { name: '件重明细' })).toHaveAttribute('aria-selected', 'true');
  const drawerTable = page.getByTestId('stock-row-buckets-table');
  // 行抽屉列按 P25 §3.4.5 收窄为批号/等级/件重/件数/重量/粗位置；商品名在顶部“当前行范围”说明中。
  await expect(page.getByTestId('stock-row-buckets-scope')).toContainText(product.name);
  await expect(drawerTable).toContainText(batch.batchNo);
  await expect(drawerTable.getByTestId('stock-bucket-pieces')).toHaveText('2');
  await expect(page.getByTestId('stock-row-buckets-summary')).toHaveText('共 1 个桶 · 2 件 · 0.6110 吨');
  expect(new URL(page.url()).searchParams.get('layer')).toBeNull();
  expect(page.url()).toBe(beforeDrawer);
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('stock-row-detail-drawer')).toHaveCount(0);

  // 空范围：全部库存合并列表给出空态，汇总按现有口径显示缺值。
  await page.goto('/stock/query?product=nonexistent-p3-3b2b2');
  await expect(page.getByText('未找到该商品', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: '清空条件' })).toBeVisible();
  await expect(page.getByRole('button', { name: '查看全部库存' })).toBeVisible();
  await expect(page.locator('[data-summary-field="packages"]')).toHaveText('—');
  await page.goto('/stock/query?warehouse=nonexistent-p3-3b2b2');
  await expect(page.getByText('没有符合条件的库存', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: '清空条件' })).toBeVisible();
  await expect(page.getByRole('button', { name: '查看全部库存' })).toBeVisible();
  await screenshotWidths(page, 'p3-3b2b2-stock-all-layers-empty');
});

test('报表与工作台不再显示「仅按包数和吨数登记」提示，统计方式说明改成两层合计', async ({ page }) => {
  test.setTimeout(120000);
  await openApp(page);
  await page.goto('/reports/stock-summary');
  await expect(page.getByTestId('report-layer-notice')).toHaveCount(0);
  const basis = page.getByTestId('report-layer-basis');
  await expect(basis).toContainText('按包数和吨数登记的库存，加上按件重登记的库存');
  await expect(basis).toContainText('临时记录不计入');
  await page.goto('/');
  await expect(page.getByTestId('workbench-layer-notice')).toHaveCount(0);
  await expect(page.getByTestId('workbench-content')).toBeVisible();
});
