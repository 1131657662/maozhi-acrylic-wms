import { expect, type Page } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import { listTime, tonnes } from '@wms/contracts';
import { test } from './list-test';
import { E2E_WEB_ORIGIN } from '../../scripts/e2e-endpoints';
import { fullyVisibleRows, padReportRows } from './report-helpers';

const ledgerQuery = 'fromDay=2026-01-01&toDay=2026-03-31&product=RPT-P&pageSize=50';
const rows = (page: Page) =>
  page
    .getByTestId('stock-journal-list')
    .locator('tbody tr[data-row-key]:has(td[data-export-field])');

function kpiValue(data: { summary: { kpis: { key: string; value: number | null; unit: string }[] } }, key: string) {
  const kpi = data.summary.kpis.find((item) => item.key === key);
  if (kpi?.value === null || kpi?.value === undefined) return '—';
  return kpi.unit === 'ratio' ? `${(kpi.value * 100).toFixed(1)}%` : tonnes(kpi.value);
}

test('P9-2 库存流水：复用 journal 读模型、4 个结论、关键列、行抽屉前后值与依据、1440/1280 无横滚', async ({
  page,
}) => {
  await mkdir('.local/evidence/p18-visual', { recursive: true });
  const pending = page.waitForResponse(
    (response) => new URL(response.url()).pathname.endsWith('/web/stock/journal') && response.status() === 200,
  );
  await page.goto('/reports/stock-ledger?' + ledgerQuery);
  const data = (await (await pending).json()).data;
  await expect(rows(page).first()).toBeVisible({ timeout: 20000 });
  await expect(rows(page)).toHaveCount(data.items.length);
  expect(data.items.length).toBeGreaterThanOrEqual(5);

  const cards = page.getByTestId('report-kpi-cards').locator('[data-kpi-key]');
  await expect(cards).toHaveCount(4);
  for (const [key, kpiKey] of [
    ['movementCount', 'movementCount'],
    ['inboundGrams', 'inboundGrams'],
    ['outboundGrams', 'outboundGrams'],
    ['closingGrams', 'closingGrams'],
  ] as const) {
    const kpi = data.summary.kpis.find((item: { key: string }) => item.key === kpiKey);
    const expected =
      kpiKey === 'movementCount'
        ? (kpi?.value ?? 0).toLocaleString('zh-CN')
        : kpiValue(data, kpiKey);
    await expect(page.locator(`[data-kpi-key="${key}"] [data-kpi-value]`)).toHaveText(expected);
  }
  // 独立审查 06：流水重量主值标题明确吨单位，副行只列包数、不重复同一吨数。
  for (const [key, label] of [
    ['inboundGrams', '本期入库（吨）'],
    ['outboundGrams', '本期出库（吨）'],
    ['closingGrams', '期末结存（吨）'],
  ]) {
    const card = page.locator(`[data-kpi-key="${key}"]`);
    await expect(card).toContainText(label);
    const value = await card.locator('[data-kpi-value]').innerText();
    const text = await card.innerText();
    if (value !== '—') expect(text.split(value).length - 1).toBe(1);
    await expect(card).toContainText('包');
  }
  await expect(page.locator('[data-kpi-key="inboundGrams"] a')).toHaveAttribute(
    'aria-label',
    /本期入库（吨） .* 吨，查看入库明细/,
  );
  await expect(page.getByTestId('report-context-bar')).toBeVisible();
    await expect(page.getByTestId('report-watermarks')).not.toContainText('流水水位');
  await expect(page.getByTestId('report-related')).toBeVisible();
  await expect(page.getByRole('button', { name: '导出', exact: true })).toHaveCount(1);

  const shell = page.getByTestId('stock-journal-table-shell');
  for (const [key, label] of [
    ['createdAt', '时间'],
    ['typeLabel', '业务类型'],
    ['sourceNo', '来源单号'],
    ['warehouseName', '仓库'],
    ['productName', '商品名称'],
    ['packagesDelta', '变动（包）'],
    ['afterPackages', '变动后（包）'],
    ['checkState', '完整性'],
  ])
    await expect(shell.locator(`thead th[data-column-key="${key}"]`)).toContainText(label);
  await expect(page.getByTestId('resize-createdAt')).toBeVisible();
  await expect(
    rows(page).first().locator('td[data-export-field="productName"] .report-cell-secondary'),
  ).not.toHaveText('');

  const container = await shell.locator('.ant-table-container').boundingBox();
  for (const key of ['packagesDelta', 'afterPackages']) {
    const box = await shell.locator(`thead th[data-column-key="${key}"]`).boundingBox();
    expect(box).not.toBeNull();
    expect(box!.x).toBeGreaterThanOrEqual(container!.x);
    expect(box!.x + box!.width).toBeLessThanOrEqual(container!.x + container!.width + 1);
  }

  const first = rows(page).first();
  const firstId = await first.getAttribute('data-row-key');
  const item = data.items.find((row: { id: string }) => row.id === firstId);
  await expect(page.getByText('双击行查看变动依据', { exact: true })).toBeVisible();
  await first.locator('td[data-export-field="productName"]').dblclick();
  const drawer = page.getByRole('dialog');
  await expect(drawer).toBeVisible();
  await expect(page.locator('tr.ant-table-row-selected')).toHaveCount(0);
  await expect(drawer).not.toContainText(/T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z/);
  await expect(drawer).toContainText(listTime(item.createdAt));
  await expect(drawer).toContainText('库存流水依据');
  // P20 V09/F-04：流水抽屉前后值/本次变动吨主包副（吨4位、包/件整数、正负号保留）。
  const unit = item.inventoryLayer === 'bucket' ? '件' : '包';
  const signed = (value: number, text: string) => (value > 0 ? `+${text}` : text);
  const quantityText = (packages: number | null, grams: number | null) =>
    packages === null && grams === null
      ? '—'
      : `${grams === null ? '—' : `${tonnes(grams)} 吨`} / ${
          packages === null ? '—' : `${packages} ${unit}`
        }`;
  await expect(page.getByTestId('journal-drawer-before')).toHaveText(
    quantityText(item.beforePackages, item.beforeGrams),
  );
  await expect(page.getByTestId('journal-drawer-delta')).toHaveText(
    `${signed(item.gramsDelta, tonnes(item.gramsDelta))} 吨 / ${signed(
      item.packagesDelta,
      String(item.packagesDelta),
    )} ${unit}`,
  );
  await expect(page.getByTestId('journal-drawer-after')).toHaveText(
    quantityText(item.afterPackages, item.afterGrams),
  );
  await expect(drawer).toContainText('来源单');
  await expect(drawer).toContainText(item.sourceNo || '未关联来源单');
  await expect(drawer).toContainText('依据 / 原因');
  await expect(drawer).toContainText(item.reason || '历史记录未提供原因');
  expect(await page.locator('body').innerText()).not.toMatch(/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/i);
  await drawer.getByRole('button', { name: '关闭' }).click();
  await expect(drawer).toBeHidden();

  for (const width of [1440, 1280]) {
    await page.setViewportSize({ width, height: width === 1440 ? 960 : 800 });
    await page.evaluate(() => window.scrollTo(0, 0));
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
    await page.screenshot({
      path: `.local/evidence/p18-visual/reports-ledger-${width}.png`,
      fullPage: false,
      animations: 'disabled',
    });
  }
  for (const width of [1440, 1280]) {
    await page.setViewportSize({ width, height: width === 1440 ? 960 : 800 });
    await rows(page).first().locator('td[data-export-field="productName"]').dblclick();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.screenshot({
      path: `.local/evidence/p18-visual/reports-ledger-drawer-${width}.png`,
      fullPage: false,
      animations: 'disabled',
    });
    await page.getByRole('dialog').getByRole('button', { name: '关闭' }).click();
    await expect(page.getByRole('dialog')).toBeHidden();
  }
});

test('P9-2 库存流水：层筛选与分页/排序写 URL，旧页面不支持的条件下拉时提示并丢弃', async ({ page }) => {
  test.setTimeout(60000);
  await page.goto('/reports/stock-ledger?' + ledgerQuery);
  await expect(rows(page).first()).toBeVisible({ timeout: 20000 });

  const pageResponse = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname.endsWith('/web/stock/journal') &&
      new URL(response.url()).searchParams.get('page') === '2',
  );
  await page.locator('.ant-pagination-next button').click();
  expect((await pageResponse).status()).toBe(200);
  await expect(page).toHaveURL(/page=2/);

  const sortResponse = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname.endsWith('/web/stock/journal') &&
      new URL(response.url()).searchParams.get('sortBy') === 'createdAt' &&
      Boolean(new URL(response.url()).searchParams.get('direction')),
  );
  await page.locator('thead th[data-column-key="createdAt"]').click();
  expect((await sortResponse).status()).toBe(200);
  await expect(page).toHaveURL(/sortBy=createdAt/);

  await page.goto('/reports/stock-ledger?' + ledgerQuery);
  await expect(rows(page).first()).toBeVisible({ timeout: 20000 });
  await page.getByRole('button', { name: '更多筛选' }).click();
  const drawer = page.getByRole('dialog');
  await drawer.getByLabel('库存计量方式').click();
  // 等待可见的下拉与选项就绪后再点击，避免命中隐藏/动画中的 antd Select 节点导致未提交。
  const layerDropdown = page.locator('.ant-select-dropdown:visible');
  await expect(layerDropdown).toHaveCount(1);
  const layerOption = layerDropdown.locator('.ant-select-item-option').filter({ hasText: '按件重登记' });
  await expect(layerOption).toBeVisible();
  // 等待 antd 下拉入场动画真正结束（ant-slide-up-appear/enter 类已移除且无运行中的动画），
  // 避免点击落在动画中的选项上只获得 active 而不触发选中（T113-F-01）。
  await expect
    .poll(
      () =>
        layerDropdown.evaluate((el) => {
          const classes = typeof el.className === 'string' ? el.className : '';
          const moving = el
            .getAnimations({ subtree: true })
            .some((animation) => animation.pending || animation.playState === 'running');
          return !/ant-slide-up-(appear|enter)/.test(classes) && !moving;
        }),
      { message: '库存层下拉入场动画尚未结束', timeout: 10000 },
    )
    .toBe(true);
  const layerRequest = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname.endsWith('/web/stock/journal') &&
      new URL(response.url()).searchParams.get('layer') === 'bucket',
  );
  await layerOption.click();
  await expect(drawer).toContainText('按件重登记');
  const layerData = (await (await layerRequest).json()).data;
  await expect(page).toHaveURL(/layer=bucket/);
  for (const row of layerData.items) expect(row.inventoryLayer).toBe('bucket');
  await drawer.getByRole('button', { name: '关闭' }).click();
  await expect(drawer).toBeHidden();

  const droppedRequest = page.waitForResponse(
    (response) => new URL(response.url()).pathname.endsWith('/web/stock/journal'),
  );
  await page.goto('/reports/stock-ledger?' + ledgerQuery + '&basis=restated&cutoffDay=2026-03-31');
  const droppedUrl = new URL((await droppedRequest).url());
  expect(droppedUrl.searchParams.get('basis')).toBeNull();
  expect(droppedUrl.searchParams.get('cutoffDay')).toBeNull();
  await expect(page.getByTestId('ledger-dropped-conditions')).toContainText('已忽略本页不支持的条件');
  await expect(page.getByTestId('ledger-dropped-conditions')).toContainText('统计方式');
});

test('P9-2 库存流水导出使用 stock-journal kind 且与屏幕同筛选', async ({ page }) => {
  test.setTimeout(90000);
  await page.goto('/reports/stock-ledger?' + ledgerQuery);
  await expect(rows(page).first()).toBeVisible({ timeout: 20000 });
  await page.getByRole('button', { name: '导出', exact: true }).click();
  await page.getByRole('radio', { name: /^全部筛选结果/ }).check();
  const created = page.waitForResponse(
    (response) => response.url().endsWith('/web/exports') && response.request().method() === 'POST',
  );
  await page.getByRole('button', { name: '生成 XLSX' }).click();
  const response = await created;
  expect(response.status()).toBe(202);
  const body = response.request().postDataJSON() as {
    kind: string;
    query: Record<string, string>;
    columns: string[];
  };
  expect(body.kind).toBe('stock-journal');
  expect(body.query.product).toBe('RPT-P');
  expect(body.query.fromDay).toBe('2026-01-01');
  expect(body.columns[0]).toBe('createdAt');
  const job = (await response.json()).data as { id: string; kind: string };
  expect(job.kind).toBe('stock-journal');
  await page.request.post(`/api/v1/web/exports/${job.id}/cancel`, { headers: { Origin: E2E_WEB_ORIGIN } });
});

test('P9-2 库存组入口改指库存流水报表，不再使用退役的 /stock/journal 页面', async ({ page }) => {
  await page.goto('/stock/query?pageSize=20');
  const entry = page.getByTestId('stock-all-movements');
  await expect(entry).toBeVisible({ timeout: 20000 });
  await expect(entry).toHaveAttribute('href', /\/reports\/stock-ledger\?/);
  await expect(page.locator('a[href^="/stock/journal"]')).toHaveCount(0);
});

test('P18-3 库存流水首屏容量：1440 ≥9 行、1280 ≥6 行且无横滚', async ({ page }) => {
  test.setTimeout(90000);
  await mkdir('.local/evidence/p18-visual', { recursive: true });
  await padReportRows(page, '**/web/stock/journal?**', 20);
  await page.goto('/reports/stock-ledger?' + ledgerQuery);
  await expect(rows(page)).toHaveCount(20, { timeout: 20000 });
  const measured: Record<string, number>[] = [];
  for (const [width, height, minimum] of [
    [1440, 960, 9],
    [1280, 800, 6],
  ] as const) {
    await page.setViewportSize({ width, height });
    await page.evaluate(() => window.scrollTo(0, 0));
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
    const first = await rows(page).first().boundingBox();
    const visible = await fullyVisibleRows(page, 'stock-journal', height);
    measured.push({ width, firstTop: Math.round(first!.y), visible });
    expect(visible).toBeGreaterThanOrEqual(minimum);
    await page.screenshot({
      path: `.local/evidence/p18-visual/reports-ledger-layout-${width}.png`,
      fullPage: false,
      animations: 'disabled',
    });
  }
  console.log('P18_LEDGER_LAYOUT', JSON.stringify(measured));
});
