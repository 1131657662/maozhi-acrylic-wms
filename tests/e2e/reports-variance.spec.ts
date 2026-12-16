import { randomUUID } from 'node:crypto';
import { mkdir } from 'node:fs/promises';
import { expect, type Page } from '@playwright/test';
import { tonnes } from '@wms/contracts';
import { test } from './list-test';
import { e2eDatabase, post } from './inventory-helpers';
import { insertStockCell } from '../../scripts/stock-fixture';
import { E2E_WEB_ORIGIN } from '../../scripts/e2e-endpoints';
import type { Database } from '../../apps/api/src/db/mysql';
import { fullyVisibleRows } from './report-helpers';

const rows = (page: Page) =>
  page
    .getByTestId('report-count-variance-list')
    .locator('tbody tr[data-row-key]:has(td[data-export-field])');

const today = () => new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10);

async function varianceCell(db: Database) {
  const suffix = randomUUID().slice(0, 8),
    warehouseCode = `VAR-WH-${suffix}`,
    productA = `VAR-A-${suffix}`,
    productB = `VAR-B-${suffix}`;
  await db.run(
    'INSERT INTO master_warehouses(code,name,created_at,updated_at) VALUES(?,?,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))',
    [warehouseCode, `盘点差异仓-${suffix}`],
  );
  for (const code of [productA, productB]) {
    await db.run(
      `INSERT INTO master_products(code,name,model,source_kind,created_at,updated_at,origin_kind,inventory_eligible,owner_code)
      VALUES(?,?,?,'erp-product',UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),'legacy',1,(SELECT code FROM master_owners WHERE is_default=1))`,
      [code, `盘点差异商品-${code}`, `VAR-MODEL-${suffix}`],
    );
    await insertStockCell(db, { warehouseCode, productCode: code, packages: 6, tonnes: 1.8 });
  }
  return { warehouseCode, productA, productB, model: `VAR-MODEL-${suffix}` };
}

async function readLine(
  page: Page,
  id: string,
  productCode: string,
  expectedRevision: number,
  packages: number,
  weightGrams: number,
) {
  const response = await page.request.put(`/api/v1/stocktakes/${id}/lines/${productCode}`, {
    headers: { Origin: E2E_WEB_ORIGIN, 'Idempotency-Key': randomUUID() },
    data: { expectedRevision, actual: { packages, weightGrams } },
  });
  expect(response.status()).toBe(200);
}

async function seedVariance(page: Page) {
  const db = e2eDatabase(),
    cell = await varianceCell(db).finally(() => db.close());
  const created = await post(page, '/stocktakes', { warehouseCode: cell.warehouseCode, mode: 'blind' });
  expect(created.status()).toBe(200);
  const take = (await created.json()).data as { id: string; number: string; revision: number };
  // A：盘亏 1 包 / 0.2769 吨；B：账实一致。准确率分母仍为 2 行。
  await readLine(page, take.id, cell.productA, 0, 5, 1_523_100);
  await readLine(page, take.id, cell.productB, 0, 6, 1_800_000);
  return { ...cell, take };
}

async function cleanupTake(page: Page, id: string) {
  const response = await page.request.get(`/api/v1/stocktakes/${id}`);
  if (!response.ok()) return;
  const take = (await response.json()).data as { status: string; revision: number };
  if (take.status !== 'counting') return;
  await post(page, `/stocktakes/${id}/void`, {
    expectedRevision: take.revision,
    reason: 'P9-3 盘点差异报表用例清理',
  });
}

function expectedKpi(
  data: { summary: { kpis: { key: string; value: number | null; unit: string }[] } },
  key: string,
) {
  const kpi = data.summary.kpis.find((item) => item.key === key);
  if (kpi?.value === null || kpi?.value === undefined) return '—';
  return kpi.unit === 'grams' ? tonnes(kpi.value) : kpi.value.toLocaleString('zh-CN');
}

test('P9-3 盘点差异：默认只看差异、准确率分母可见、行跳盘点详情、零写与 1440/1280 无横滚', async ({
  page,
}) => {
  test.setTimeout(120000);
  await mkdir('.local/evidence/p18-visual', { recursive: true });
  const seeded = await seedVariance(page);
  const day = today(),
    // 用本用例唯一仓库隔离全量累计盘点单，分母只含本夹具 2 行。
    query = `fromDay=${day}&toDay=${day}&warehouse=${encodeURIComponent(seeded.warehouseCode)}`,
    writes: string[] = [];
  page.on('request', (request) => {
    if (new URL(request.url()).pathname.startsWith('/api/v1') && request.method() !== 'GET')
      writes.push(`${request.method()} ${request.url()}`);
  });
  try {
    const pending = page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname.endsWith('/web/reports/count-variance') && response.status() === 200,
    );
    await page.goto('/reports/count-variance?' + query);
    const data = (await (await pending).json()).data;
    await expect(rows(page).first()).toBeVisible({ timeout: 20000 });
    expect(data.totals.totalLines).toBe(2);
    expect(data.totals.differenceLines).toBe(1);
    expect(data.totals.accuracy).toBeCloseTo(0.5, 6);
    // 默认 scope=diff：只有盘亏行，但准确率分母仍是 2 行。
    expect(data.items).toHaveLength(1);
    expect(data.total).toBe(1);
    expect(data.items[0].documentNo).toBe(seeded.take.number);
    expect(data.items[0].directionLabel).toBe('盘亏');

    const cards = page.getByTestId('report-kpi-cards').locator('[data-kpi-key]');
    await expect(cards).toHaveCount(4);
    for (const key of ['differencePackages', 'differenceGrams', 'differenceLines', 'unconfirmedDocuments'])
      await expect(page.locator(`[data-kpi-key="${key}"] [data-kpi-value]`)).toHaveText(
        expectedKpi(data, key),
      );
  await expect(page.getByTestId('report-kpi-cards')).toContainText('2 行中 1 行 · 准确率 50.0%');
  // P18-7：删除页面中部重复的“盘点准确率”整块；准确率/分母只在指标条与顶部注记与 KPI 副标题可见。
  await expect(page.getByTestId('report-accuracy')).toHaveCount(0);
  await expect(page.getByTestId('report-chart-slot')).toContainText('准确率 50.0%');
  await expect(page.getByTestId('report-chart-slot')).toContainText('分母为当前筛选范围全部盘点行');
    await expect(page.getByTestId('report-context-bar')).toBeVisible();
    await expect(page.getByTestId('report-related')).toBeVisible();

    const shell = page.getByTestId('report-count-variance-table-shell');
    for (const [key, label] of [
      ['countDate', '盘点日期'],
      ['documentNo', '盘点单号'],
      ['countKindLabel', '类型'],
      ['warehouseName', '仓库'],
      ['productName', '商品名称'],
      ['bookPackages', '账面（包）'],
      ['actualPackages', '实盘（包）'],
      ['differencePackages', '差异（包）'],
      ['directionLabel', '差异原因'],
      ['statusLabel', '状态'],
      ['checkState', '完整性'],
    ])
      await expect(shell.locator(`thead th[data-column-key="${key}"]`)).toContainText(label);
    await expect(page.getByTestId('resize-documentNo')).toBeVisible();
    for (const hidden of ['ownerName', 'confirmedBy', 'confirmedAt'])
      await expect(shell.locator(`thead th[data-column-key="${hidden}"]`)).toHaveCount(0);
    await expect(rows(page).first()).toContainText('待复核');
    // P18：商品列显示名称 + 规格；盘点单号/日期完整不截断。
    await expect(
      rows(page).first().locator('td[data-export-field="productName"] .report-cell-secondary'),
    ).toHaveText(seeded.model);
    await expect(rows(page).first().locator('td[data-export-field="documentNo"]')).toHaveText(
      seeded.take.number,
    );
    await expect(rows(page).first().locator('td[data-export-field="countDate"]')).toHaveText(day);
    const container = await shell.locator('.ant-table-container').boundingBox();
    for (const key of ['differencePackages', 'checkState']) {
      const box = await shell.locator(`thead th[data-column-key="${key}"]`).boundingBox();
      expect(box).not.toBeNull();
      expect(box!.x).toBeGreaterThanOrEqual(container!.x);
      expect(box!.x + box!.width).toBeLessThanOrEqual(container!.x + container!.width + 1);
    }

    const detailLink = rows(page).first().locator('td[data-export-field="documentNo"] a');
    await expect(detailLink).toHaveAttribute('href', `/stocktakes/${seeded.take.id}`);
    await detailLink.click();
    await expect(page).toHaveURL(new RegExp(`/stocktakes/${seeded.take.id}`));
    await page.goBack();
    await expect(page).toHaveURL(/\/reports\/count-variance\?/);

    const allPending = page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname.endsWith('/web/reports/count-variance') &&
        new URL(response.url()).searchParams.get('scope') === 'all',
    );
    await page.getByTestId('report-filter-section').getByText('全部盘点行', { exact: true }).click();
    const all = (await (await allPending).json()).data;
    expect(all.items).toHaveLength(2);
    expect(all.total).toBe(2);
    await expect(rows(page)).toHaveCount(2);
    // IR-01：已录相等行显示「相符」，盘亏保留「盘亏」，不再出现「无差异」合并态。
    const byProduct = new Map(
      all.items.map((row: { productCode: string; directionLabel: string }) => [row.productCode, row]),
    );
    expect(byProduct.get(seeded.productA)?.directionLabel).toBe('盘亏');
    expect(byProduct.get(seeded.productB)?.directionLabel).toBe('相符');
    expect(all.items.map((row: { directionLabel: string }) => row.directionLabel)).not.toContain('无差异');
    await expect(rows(page).filter({ hasText: seeded.productA })).toContainText('盘亏');
    await expect(rows(page).filter({ hasText: seeded.productB })).toContainText('相符');

    const shortagePending = page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname.endsWith('/web/reports/count-variance') &&
        new URL(response.url()).searchParams.get('direction') === 'shortage',
    );
    await page.getByTestId('report-filter-section').getByText('盘亏', { exact: true }).click();
    const shortage = (await (await shortagePending).json()).data;
    expect(shortage.items).toHaveLength(1);
    await expect(rows(page)).toHaveCount(1);

    for (const width of [1440, 1280]) {
      await page.setViewportSize({ width, height: width === 1440 ? 960 : 800 });
      await page.evaluate(() => window.scrollTo(0, 0));
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
      if (width === 1280) {
        // 1280 目标：页面不横滚、差异/完整性可见、日期与单号完整不截断。
        for (const key of ['countDate', 'documentNo', 'differencePackages', 'checkState']) {
          const cell = rows(page).first().locator(`td[data-export-field="${key}"]`);
          const overflow = await cell.evaluate((element) => element.scrollWidth - element.clientWidth);
          expect(overflow).toBeLessThanOrEqual(1);
        }
        const tableInfo = await shell.evaluate((root) => {
          const body = root.querySelector<HTMLElement>('.ant-table-body');
          const content = root.querySelector<HTMLElement>('.ant-table-content');
          const table = body?.querySelector('table') ?? null;
          return {
            body: body ? { client: body.clientWidth, scroll: body.scrollWidth } : null,
            content: content ? { client: content.clientWidth, scroll: content.scrollWidth } : null,
            tableWidth: table ? Math.round(table.getBoundingClientRect().width) : null,
            headers: Array.from(root.querySelectorAll('thead th[data-column-key]')).map((th) => ({
              key: th.getAttribute('data-column-key'),
              width: Math.round(th.getBoundingClientRect().width),
            })),
          };
        });
        console.log('P18_VARIANCE_TABLE', JSON.stringify(tableInfo));
        const shellOverflow = (tableInfo.body?.scroll ?? 0) - (tableInfo.body?.client ?? 0);
        expect(shellOverflow).toBeLessThanOrEqual(1);
        const firstBox = await rows(page).first().boundingBox();
        const visible = await fullyVisibleRows(page, 'count-variance', 800);
        console.log(
          'P18_VARIANCE_LAYOUT',
          JSON.stringify({ firstTop: Math.round(firstBox!.y), visible, rowHeight: Math.round(firstBox!.height) }),
        );
        expect(visible).toBeGreaterThanOrEqual(1);
      }
      await page.screenshot({
        path: `.local/evidence/p18-visual/reports-variance-${width}.png`,
        fullPage: false,
        animations: 'disabled',
      });
    }
    expect(writes).toEqual([]);
  } finally {
    await cleanupTake(page, seeded.take.id);
  }
});

test('P9-3 盘点差异：没有盘点行时准确率不可计算，不显示 0% 或 100%', async ({ page }) => {
  const day = today(),
    pending = page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname.endsWith('/web/reports/count-variance') && response.status() === 200,
    );
  await page.goto(`/reports/count-variance?fromDay=${day}&toDay=${day}&product=NO-SUCH-VARIANCE`);
  const data = (await (await pending).json()).data;
  expect(data.totals.totalLines).toBe(0);
  expect(data.totals.accuracy).toBeNull();
  await expect(rows(page)).toHaveCount(0);
  await expect(page.getByText('没有符合条件的记录，可调整筛选条件或重置后重试')).toBeVisible();
  await expect(page.getByTestId('report-kpi-cards').locator('[data-kpi-key]')).toHaveCount(4);
  await expect(page.getByTestId('report-accuracy')).toHaveCount(0);
  await expect(page.getByTestId('report-kpi-cards')).toContainText('0 行中 0 行 · 准确率不可计算');
  await expect(page.getByTestId('report-chart-slot')).toContainText('准确率不显示为 0% 或 100%');
  const accuracy = await page.getByTestId('report-chart-slot').innerText();
  expect(accuracy).not.toContain('0.0%');
  expect(accuracy).not.toContain('100.0%');
});
