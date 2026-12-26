import { expect, type Page } from '@playwright/test';
import { theme } from 'antd';
import {
  stockBucketListSchema,
  tonnes,
  WEB_LIST_VIEW_SCHEMA_VERSION,
  webStockQueryListSchema,
  type WebStockQueryList,
} from '@wms/contracts';
import { T1_THEME_TOKENS } from '../../apps/web/src/theme/design-tokens';
import { test } from './list-test';
import { signInAs } from './session';
import {
  cleanupP25AggregateScope,
  cleanupP25Fixture,
  cleanupP25GapRows,
  cleanupP25PageRows,
  cleanupP25SummaryStress,
  seedP25AggregateScope,
  seedP25Fixture,
  seedP25GapRows,
  seedP25PageRows,
  seedP25SummaryStress,
  type P25AggregateScope,
  type P25Fixture,
  type P25PageRows,
  type P25SummaryStress,
} from './p25-stock-fixture';

test.describe.configure({ timeout: 240_000 });

const LIST_PATH = '/api/v1/web/lists/stock';
const BUCKETS_PATH = '/api/v1/stock/buckets';
const DEFAULT_COLUMNS = ['productName', 'warehouseCode', 'ownerName', 'packages', 'weightGrams', 'pending', 'available', 'agingBuckets', 'action'];
const RECOMMENDED_WIDTH: Record<string, number> = {
  productName: 180,
  warehouseCode: 108,
  ownerName: 100,
  packages: 92,
  weightGrams: 96,
  pending: 90,
  available: 90,
  agingBuckets: 140,
  action: 92,
};

// 主表行：排除展开行内部「最近流水」嵌套表的 tbody（其 tbody 有祖先 tr），避免把流水行计成主表行。
const rows = (page: Page) =>
  page.getByTestId('stock-list').locator('xpath=.//tbody[not(ancestor::tr)]/tr[@data-row-key]');
const listBody = (page: Page) => page.getByTestId('stock-table-shell').locator('.ant-table-body').first();
const summaryField = (page: Page, key: string) => page.locator(`[data-summary-field="${key}"]`);

async function openStock(page: Page, url: string): Promise<{ data: WebStockQueryList; requestUrl: URL }> {
  const pending = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === LIST_PATH &&
      response.request().method() === 'GET',
  );
  await page.goto(url);
  const response = await pending;
  const requestUrl = new URL(response.url());
  if (response.status() !== 200) {
    throw new Error(`stock list request failed: status=${response.status()} url=${requestUrl}`);
  }
  return { data: webStockQueryListSchema.parse((await response.json()).data), requestUrl };
}

/** data-row-key 是服务端返回的行身份（row.id）；按 API 返回的 id 精确定位，避免同名/同仓库串行。 */
async function rowForItem(page: Page, item: { id: string }) {
  const index = await rows(page).evaluateAll(
    (nodes, id) => nodes.findIndex((node) => node.getAttribute('data-row-key') === id),
    item.id,
  );
  expect(index, `找不到行 ${item.id}`).toBeGreaterThanOrEqual(0);
  return rows(page).nth(index);
}

async function splitRow(page: Page, cells: Record<string, string>) {
  const labels: Record<string, string> = { batchNo: '批号', grade: '等级', pieceWeightGrams: '单件重量（kg）' };
  let locator = rows(page);
  for (const [field, text] of Object.entries(cells)) {
    const label = labels[field] ?? field;
    const index = await page
      .getByTestId('stock-list')
      .locator('thead th')
      .evaluateAll(
        (nodes, target) =>
          nodes.findIndex((node) => (node.textContent ?? '').replace(/\s+/g, '') === target.replace(/\s+/g, '')),
        label,
      );
    expect(index, `列 ${label} 存在`).toBeGreaterThanOrEqual(0);
    locator = locator.filter({
      has: page
        .locator(`td:nth-child(${index + 1})`)
        .filter({ hasText: new RegExp(`^\\s*${escapeRegExp(text)}\\s*$`) }),
    });
  }
  return locator;
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

async function openRowDetailByCheck(page: Page, row: ReturnType<typeof rows>) {
  const trigger = row.getByRole('button', { name: '核对', exact: true });
  const gapResponse = page.waitForResponse((response) => {
    const url = new URL(response.url());
    return url.pathname === LIST_PATH && url.searchParams.get('view') === 'rows' && url.searchParams.get('pageSize') === '200';
  });
  await trigger.click();
  const response = await gapResponse;
  await expect(page.getByTestId('stock-row-detail-drawer')).toBeVisible();
  await expect(page.getByTestId('stock-gap-drawer')).toBeVisible();
  return { trigger, gapData: webStockQueryListSchema.parse((await response.json()).data), gapRequest: new URL(response.url()) };
}

async function chooseMoreAction(page: Page, row: ReturnType<typeof rows>, name: string) {
  await row.getByTestId('stock-row-more').click();
  await page.getByRole('menuitem', { name, exact: true }).click();
}

function parseRowScope(url: URL): Record<string, unknown> {
  const raw = url.searchParams.get('rowScope');
  expect(raw, '请求必须携带 rowScope').not.toBeNull();
  return JSON.parse(raw!) as Record<string, unknown>;
}

/** A12/R-03：同一关键态同时保存真实 1440×960 与 1280×800 截图（文件名带真实宽度），结束后回到 1440×960。 */
async function captureBothViewports(page: Page, name: string) {
  for (const [width, height] of [
    [1440, 960],
    [1280, 800],
  ] as const) {
    await page.setViewportSize({ width, height });
    await expect.poll(() => page.evaluate(() => [innerWidth, innerHeight])).toEqual([width, height]);
    await page.screenshot({
      path: `.local/evidence/p25/${name}-${width}.png`,
      fullPage: false,
      animations: 'disabled',
    });
  }
  await page.setViewportSize({ width: 1440, height: 960 });
  await expect.poll(() => page.evaluate(() => [innerWidth, innerHeight])).toEqual([1440, 960]);
}

test.beforeEach(async ({ page }) => {
  // 首用例可能触发 Umi dev 首次编译：先等壳层可用，再进入库存查询。
  await page.goto('/');
  await expect(page.getByRole('heading', { name: '工作台', exact: true })).toBeVisible({ timeout: 120_000 });
});

test('P25 A02/A10 首屏 1440×960 与 1280×800：推荐列完整可见、无表内横向滚动、行数 ≥7/≥5，工具栏分组与数值样式', async ({ page }) => {
  let scope: P25AggregateScope | undefined;
  try {
  // T20：自建并清理的 10 款聚合库存夹具以 zzzz 前缀商品编码置于「按商品编码降序」首屏，
  // 不使用筛选 URL（避免 filter chip 额外一行改变首屏高度），也不依赖全库默认列表顺序/前序遗留数据。
  scope = await seedP25AggregateScope(10, 'zzzzP25FS');
  const { data } = await openStock(page, '/stock/query?pageSize=50&sortBy=productCode&direction=desc');
  expect(data.items.length).toBeGreaterThanOrEqual(10);
  expect(data.items.slice(0, 10).map((item) => item.productCode).sort()).toEqual([...scope.codes].sort());
  await expect(page.getByTestId('stock-table-shell')).toBeVisible();
  await expect(rows(page)).toHaveCount(data.items.length);

  // A09：顶部“当前筛选合计（全部 N 条）”与表底“当前页合计（本页 M 条）”来自同一响应。
  await expect(page.getByTestId('stock-filter-total')).toHaveText(`当前筛选合计（全部 ${data.total} 条）`);
  await expect(summaryField(page, 'productName')).toHaveText(`当前页合计（本页 ${data.items.length} 条）`);
  const pagePackages = data.items.reduce((sum, row) => sum + row.packages, 0);
  const pageWeight = data.items.reduce((sum, row) => sum + row.weightGrams, 0);
  await expect(summaryField(page, 'packages')).toHaveText(String(pagePackages));
  await expect(summaryField(page, 'weightGrams')).toHaveText(tonnes(pageWeight));
  await expect(page.getByTestId('stock-density-summary')).toContainText(
    `${tonnes(data.summary.onHand.weightGrams)} 吨 · ${data.summary.onHand.packages} 包`,
  );

  // A10：工具栏分组 — 层/视图一组，查看全部流水在结果工具栏，不在视图组；统计条不再重复“视图”。
  const layerView = page.getByTestId('stock-layer-view-group');
  await expect(layerView.getByRole('radiogroup', { name: '库存计量方式视图' })).toBeVisible();
  await expect(layerView.getByRole('radiogroup', { name: '结果视图' })).toBeVisible();
  await expect(layerView.getByTestId('stock-all-movements')).toHaveCount(0);
  const allMovements = page.getByTestId('stock-all-movements');
  await expect(allMovements).toBeVisible();
  await expect(allMovements).toHaveAttribute('href', /^\/reports\/stock-ledger/);
  await expect(page.getByTestId('stock-summary-group')).toContainText('当前筛选合计');
  await expect(page.getByTestId('stock-source-label')).toHaveCount(0);
  const densityText = await page.getByTestId('stock-density-summary').innerText();
  expect(densityText).not.toContain('视图');
  // P25 T19：主摘要行不再显示「覆盖」计数（避免多仓/多货主换行）；计数移入同一「统计方式」Tooltip。
  expect(densityText).not.toContain('覆盖');

  // A10：统计方式 Tooltip 合并了层口径、当前筛选/当前页区别与“统计范围：库存商品”，不丢说明。
  await page.getByTestId('stock-summary-scope').focus();
  const tooltip = page.locator('.ant-tooltip:not(.ant-tooltip-hidden)').last();
  await expect(tooltip).toContainText('统计范围：库存商品');
  await expect(tooltip).toContainText('本栏为当前筛选合计');
  await expect(tooltip).toContainText('表底“当前页合计”只累加本页返回行');
  await expect(tooltip).toContainText('按包数和吨数登记');
  await expect(tooltip).toContainText('按件重登记');
  await expect(tooltip.getByTestId('stock-summary-coverage')).toHaveText(
    `覆盖 ${data.summary.ownerCount} 货主 · ${data.summary.warehouseCount} 仓 · ${data.summary.productCount} 款`,
  );
  await page.getByTestId('stock-summary-scope').blur();

  // A10/S4：有效 0 用次色弱化但不隐藏；14px、等宽数字、右对齐；可发权重大于待发。
  const token = theme.getDesignToken({ token: T1_THEME_TOKENS });
  const cssColor = (value: string) =>
    page.evaluate((color) => {
      const probe = document.createElement('span');
      probe.style.color = color;
      return probe.style.color;
    }, value);
  const secondary = await cssColor(token.colorTextSecondary);
  const zeroPendingIndex = data.items.findIndex(
    (item) => item.pending.packages === 0 && item.pending.weightGrams === 0 && item.pendingUnknown !== true && item.pendingAllocation !== 'unallocated',
  );
  expect(zeroPendingIndex).toBeGreaterThanOrEqual(0);
  const zeroPendingRow = await rowForItem(page, data.items[zeroPendingIndex]!);
  const zeroPending = zeroPendingRow.getByTestId('stock-pending');
  await expect(zeroPending).toContainText('0 包');
  await expect(zeroPending).toContainText('0.0000 吨');
  await expect(zeroPending.locator(':scope > span').nth(0)).toHaveCSS('color', secondary);
  await expect(zeroPending.locator(':scope > span').nth(1)).toHaveCSS('color', secondary);
  await expect(zeroPending).toHaveCSS('font-size', '14px');
  const numericIndex = data.items.findIndex(
    (item) =>
      item.available.packages > 0 &&
      item.availableUnknown !== true &&
      item.pendingUnknown !== true &&
      item.pendingAllocation !== 'unallocated' &&
      item.packages > 0,
  );
  expect(numericIndex).toBeGreaterThanOrEqual(0);
  const numericRow = await rowForItem(page, data.items[numericIndex]!);
  for (const field of ['packages', 'weightGrams'] as const) {
    await expect(numericRow.locator(`td[data-export-field="${field}"]`)).toHaveCSS('text-align', 'right');
    await expect(numericRow.getByTestId(field === 'packages' ? 'stock-row-packages' : 'stock-row-tonnes')).toHaveCSS(
      'font-size',
      '14px',
    );
    const numeric = await numericRow
      .getByTestId(field === 'packages' ? 'stock-row-packages' : 'stock-row-tonnes')
      .evaluate((node) => getComputedStyle(node).fontVariantNumeric);
    expect(numeric).toContain('tabular-nums');
  }
  expect(await numericRow.getByTestId('stock-pending').evaluate((node) => getComputedStyle(node).fontWeight)).toBe('400');
  expect(await numericRow.getByTestId('stock-available').evaluate((node) => getComputedStyle(node).fontWeight)).toBe('600');
  await expect(numericRow.getByTestId('stock-available')).toHaveCSS('font-size', '14px');

  // A10：库龄仍为五档分布（不改单一实际天数）。
  await page.getByTestId('stock-aging').first().focus();
  const agingTip = page.locator('.ant-tooltip:not(.ant-tooltip-hidden)').last();
  for (const label of ['0–30 天', '31–60 天', '61–90 天', '91–180 天', '>180 天']) await expect(agingTip).toContainText(label);
  await page.getByTestId('stock-aging').first().blur();

  const measurements: Record<string, unknown>[] = [];
  for (const viewport of [
    { width: 1440, height: 960, minRows: 7 },
    { width: 1280, height: 800, minRows: 5 },
  ]) {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    await page.evaluate(() => window.scrollTo(0, 0));
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    // 1280 下侧栏收起有过渡：待表体可用宽稳定（无内部横向滚动）再量测，避免在过渡中间态误判。
    await expect.poll(() => listBody(page).evaluate((body) => body.scrollWidth <= body.clientWidth + 1)).toBe(true);
    // P25 T11 V-04：视图切换/高度重算后，等表底合计与分页在 scrollY=0 时完整回到首屏（桌面 1440 仍 7 行，1280 保底 5 行）。
    await expect
      .poll(
        () =>
          page.evaluate(() => {
            const footer = document.querySelector('[data-testid="stock-list"] tfoot.ant-table-summary');
            const pager = document.querySelector('[data-testid="stock-list"] .ant-pagination');
            if (!footer || !pager) return false;
            const footerRect = footer.getBoundingClientRect();
            const pagerRect = pager.getBoundingClientRect();
            return window.scrollY === 0 && footerRect.bottom <= innerHeight && pagerRect.bottom <= innerHeight;
          }),
        { timeout: 8000 },
      )
      .toBe(true);
    const metrics = await page.evaluate((keys) => {
      const root = document.querySelector('[data-testid="stock-list"]') as HTMLElement;
      const body = root.querySelector('.ant-table-body') as HTMLElement;
      const bodyRect = body.getBoundingClientRect();
      const footer = root.querySelector('tfoot.ant-table-summary') as HTMLElement | null;
      const footerRect = footer?.getBoundingClientRect();
      const pager = root.querySelector('.ant-pagination') as HTMLElement | null;
      const pagerRect = pager?.getBoundingClientRect();
      const columns = keys.map((key) => {
        const th = root.querySelector(`thead th[data-column-key="${key}"]`) as HTMLElement | null;
        const rect = th?.getBoundingClientRect();
        return {
          key,
          width: rect?.width ?? 0,
          left: rect?.left ?? 0,
          right: rect?.right ?? 0,
          inBody: Boolean(rect && rect.left >= bodyRect.left - 2 && rect.right <= bodyRect.right + 2),
          fixedClass: th?.className ?? '',
        };
      });
      const rowEls = [...root.querySelectorAll<HTMLElement>('tbody tr[data-row-key]')];
      const fullyVisibleRows = rowEls.filter((el) => {
        const rect = el.getBoundingClientRect();
        return rect.top >= bodyRect.top - 1 && rect.bottom <= bodyRect.bottom + 1;
      }).length;
      return {
        bodyClientWidth: body.clientWidth,
        bodyScrollWidth: body.scrollWidth,
        bodyRect: { left: bodyRect.left, right: bodyRect.right, top: bodyRect.top, bottom: bodyRect.bottom },
        columns,
        fullyVisibleRows,
        rowHeight: rowEls[0]?.getBoundingClientRect().height ?? 0,
        rowCount: rowEls.length,
        pageScrollWidth: document.documentElement.scrollWidth,
        pageClientWidth: document.documentElement.clientWidth,
        scrollY: window.scrollY,
        innerHeight: window.innerHeight,
        docScrollHeight: document.documentElement.scrollHeight,
        docClientHeight: document.documentElement.clientHeight,
        footer: footerRect
          ? {
              top: footerRect.top,
              bottom: footerRect.bottom,
              height: footerRect.height,
              text: (footer?.textContent ?? '').replace(/\s+/g, ' ').trim(),
            }
          : null,
        pager: pagerRect
          ? {
              top: pagerRect.top,
              bottom: pagerRect.bottom,
              height: pagerRect.height,
              text: (pager?.textContent ?? '').replace(/\s+/g, ' ').trim(),
            }
          : null,
      };
    }, DEFAULT_COLUMNS);
    expect(metrics.bodyScrollWidth, `表体不应横向滚动 ${viewport.width}`).toBeLessThanOrEqual(metrics.bodyClientWidth + 1);
    expect(metrics.pageScrollWidth).toBeLessThanOrEqual(metrics.pageClientWidth);
    for (const column of metrics.columns) {
      expect(column.width, `${viewport.width} ${column.key} 宽度`).toBeGreaterThan(0);
      expect(column.inBody, `${viewport.width} ${column.key} 必须完整落在表体可用宽内`).toBe(true);
      expect(Math.abs(column.width - RECOMMENDED_WIDTH[column.key]!), `${column.key} 推荐列宽`).toBeLessThanOrEqual(2);
    }
    expect(metrics.columns.find((column) => column.key === 'productName')!.fixedClass).toContain('ant-table-cell-fix');
    expect(metrics.columns.find((column) => column.key === 'action')!.fixedClass).toContain('ant-table-cell-fix');
    expect(metrics.fullyVisibleRows, `${viewport.width} 首屏完整数据行`).toBeGreaterThanOrEqual(viewport.minRows);
    expect(metrics.rowHeight).toBeLessThanOrEqual(60);
    // P25 T11 V-04：表底合计与分页在 1440×960 / 1280×800 的 scrollY=0 首屏完整可见（bottom<=innerHeight）。
    expect(metrics.scrollY, '量测时页面回到顶部 scrollY=0').toBe(0);
    expect(metrics.footer, '表底合计行存在').not.toBeNull();
    expect(metrics.pager, '分页存在').not.toBeNull();
    expect(metrics.footer!.top).toBeGreaterThanOrEqual(0);
    expect(metrics.footer!.bottom, `${viewport.width} 表底 bottom<=innerHeight`).toBeLessThanOrEqual(metrics.innerHeight + 0.5);
    expect(metrics.pager!.top).toBeGreaterThanOrEqual(0);
    expect(metrics.pager!.bottom, `${viewport.width} 分页 bottom<=innerHeight`).toBeLessThanOrEqual(metrics.innerHeight + 0.5);
    // T11 量测口径：分页底部保留既有 TABLE_BOTTOM_GAP=16 的安全距离（允许 1px 取整）。
    expect(metrics.pager!.bottom).toBeLessThanOrEqual(metrics.innerHeight - 15);
    expect(metrics.footer!.top).toBeGreaterThanOrEqual(metrics.bodyRect.bottom - 2);
    expect(metrics.bodyRect.bottom).toBeLessThanOrEqual(metrics.footer!.top + 2);
    expect(metrics.footer!.text).toContain('当前页合计（本页 ');
    expect(metrics.pager!.text).toMatch(/条\/页/);
    // V-04：表格自身不再为旧 7 行保底额外撑高。文档高度与视口的绝对差会受筛选 chip 等既有上方内容影响；
    // 改为相对分页底部的稳定闸门：分页下方只允许既有 PageShell 底部留白（T11/T19 实测约 67px，给 3px 取整余量）。
    expect(metrics.docScrollHeight - metrics.pager!.bottom, `${viewport.width} 分页下方仅既有底部留白`).toBeLessThanOrEqual(70);
    // P25-14：不可归龄保持 14px/18px 两行完整显示，不缩字号、不裁切。
    if (viewport.width === 1280) {
      const unaging = page.getByTestId('stock-unaging').first();
      await expect(unaging).toBeVisible();
      await expect(unaging).toContainText('不可归龄');
      await expect(unaging).toContainText('吨');
      await expect(unaging).toHaveCSS('font-size', '14px');
      await expect(unaging).toHaveCSS('line-height', '18px');
      const unagingBox = await unaging.evaluate((node) => {
        const el = node as HTMLElement;
        const cell = el.closest('td') as HTMLElement | null;
        const rect = el.getBoundingClientRect();
        const cellRect = cell?.getBoundingClientRect();
        return {
          insideCell: Boolean(cellRect && rect.top >= cellRect.top - 1 && rect.bottom <= cellRect.bottom + 1 && rect.left >= cellRect.left - 1 && rect.right <= cellRect.right + 1),
          scrollWidth: el.scrollWidth,
          clientWidth: el.clientWidth,
          scrollHeight: el.scrollHeight,
          clientHeight: el.clientHeight,
        };
      });
      expect(unagingBox.insideCell, '不可归龄状态与吨数完整位于库龄单元格内').toBe(true);
      expect(unagingBox.scrollWidth).toBeLessThanOrEqual(unagingBox.clientWidth + 1);
      expect(unagingBox.scrollHeight).toBeLessThanOrEqual(unagingBox.clientHeight + 2);
    }
    measurements.push({ viewport, ...metrics });
    await page.screenshot({
      path: `.local/evidence/p25/e2e-default-${viewport.width}.png`,
      fullPage: false,
      animations: 'disabled',
    });
  }
  console.log('P25_E2E_A02', JSON.stringify(measurements));
  } finally {
    if (scope) await cleanupP25AggregateScope(scope);
  }
});

test('P25 V-04 1280×800 默认（含不可归龄行）：保底 5 完整行、表底合计/分页首屏可见且表格不额外撑高页面', async ({ page }) => {
  let scope: P25AggregateScope | undefined;
  try {
  // T20：自建并清理的 10 款不可归龄聚合行以 zzzz 前缀置于「按商品编码降序」首屏，不受全库遗留数据顺序影响；
  // 不加筛选 chip 行（保持与默认首屏相同上方高度，避免引入非 V-04 范围的检索条高度）。
  scope = await seedP25AggregateScope(10, 'zzzzP25V04');
  const { data } = await openStock(page, '/stock/query?pageSize=50&sortBy=productCode&direction=desc');
  expect(data.items.slice(0, 10).map((item) => item.productCode).sort()).toEqual([...scope.codes].sort());
  expect(data.items.length).toBeGreaterThanOrEqual(5);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect.poll(() => page.evaluate(() => [innerWidth, innerHeight])).toEqual([1280, 800]);
  // 侧栏收起有过渡：等表体可用宽与高度稳定，且表底/分页在 scrollY=0 首屏内。
  await expect.poll(() => listBody(page).evaluate((body) => body.scrollWidth <= body.clientWidth + 1)).toBe(true);
  await expect
    .poll(
      () =>
        page.evaluate(() => {
          const footer = document.querySelector('[data-testid="stock-list"] tfoot.ant-table-summary');
          const pager = document.querySelector('[data-testid="stock-list"] .ant-pagination');
          if (!footer || !pager) return false;
          const fr = footer.getBoundingClientRect();
          const pr = pager.getBoundingClientRect();
          return window.scrollY === 0 && fr.bottom <= innerHeight + 0.5 && pr.bottom <= innerHeight + 0.5;
        }),
      { timeout: 8000 },
    )
    .toBe(true);
  const metrics = await page.evaluate(() => {
    const root = document.querySelector('[data-testid="stock-list"]') as HTMLElement;
    const body = root.querySelector('.ant-table-body') as HTMLElement;
    const bodyRect = body.getBoundingClientRect();
    const footer = root.querySelector('tfoot.ant-table-summary') as HTMLElement;
    const footerRect = footer.getBoundingClientRect();
    const pager = root.querySelector('.ant-pagination') as HTMLElement;
    const pagerRect = pager.getBoundingClientRect();
    const rowEls = [...root.querySelectorAll<HTMLElement>('tbody tr[data-row-key]')];
    const fullyVisibleRows = rowEls.filter((el) => {
      const rect = el.getBoundingClientRect();
      return rect.top >= bodyRect.top - 1 && rect.bottom <= bodyRect.bottom + 1;
    }).length;
    const unagingEl = root.querySelector('[data-testid="stock-unaging"]') as HTMLElement | null;
    const unagingRect = unagingEl?.getBoundingClientRect();
    const unagingCell = unagingEl?.closest('td')?.getBoundingClientRect();
    const unaging = unagingEl
      ? {
          text: (unagingEl.textContent ?? '').replace(/\s+/g, ' ').trim(),
          fontSize: getComputedStyle(unagingEl).fontSize,
          lineHeight: getComputedStyle(unagingEl).lineHeight,
          height: unagingRect!.height,
          scrollWidth: unagingEl.scrollWidth,
          clientWidth: unagingEl.clientWidth,
          scrollHeight: unagingEl.scrollHeight,
          clientHeight: unagingEl.clientHeight,
          insideCell: Boolean(
            unagingCell &&
              unagingRect!.top >= unagingCell.top - 1 &&
              unagingRect!.bottom <= unagingCell.bottom + 1 &&
              unagingRect!.left >= unagingCell.left - 1 &&
              unagingRect!.right <= unagingCell.right + 1,
          ),
        }
      : null;
    return {
      innerWidth: window.innerWidth,
      innerHeight: window.innerHeight,
      scrollY: window.scrollY,
      docScrollHeight: document.documentElement.scrollHeight,
      docClientHeight: document.documentElement.clientHeight,
      bodyTop: bodyRect.top,
      bodyBottom: bodyRect.bottom,
      bodyClientHeight: body.clientHeight,
      bodyClientWidth: body.clientWidth,
      bodyScrollWidth: body.scrollWidth,
      fullyVisibleRows,
      rowHeight: rowEls[0]?.getBoundingClientRect().height ?? 0,
      footerTop: footerRect.top,
      footerBottom: footerRect.bottom,
      footerHeight: footerRect.height,
      pagerTop: pagerRect.top,
      pagerBottom: pagerRect.bottom,
      pagerHeight: pagerRect.height,
      footerText: (footer.textContent ?? '').replace(/\s+/g, ' ').trim(),
      pagerText: (pager.textContent ?? '').replace(/\s+/g, ' ').trim(),
      unaging,
    };
  });
  expect(metrics.scrollY).toBe(0);
  expect(metrics.bodyScrollWidth).toBeLessThanOrEqual(metrics.bodyClientWidth + 1);
  expect(metrics.fullyVisibleRows, '1280×800 至少 5 个完整数据行').toBeGreaterThanOrEqual(5);
  expect(metrics.footerTop).toBeGreaterThanOrEqual(0);
  expect(metrics.footerBottom).toBeLessThanOrEqual(800 + 0.5);
  expect(metrics.pagerTop).toBeGreaterThanOrEqual(0);
  expect(metrics.pagerBottom).toBeLessThanOrEqual(800 + 0.5);
  expect(metrics.pagerBottom).toBeLessThanOrEqual(800 - 15);
  // 表底紧随表体底部（表底/分页是自然回到首屏，不是被页面滚动或裁切）。
  expect(Math.abs(metrics.footerTop - metrics.bodyBottom)).toBeLessThanOrEqual(2);
  expect(metrics.footerText).toContain(`当前页合计（本页 ${data.items.length} 条）`);
  expect(metrics.pagerText).toMatch(/条\/页/);
  // V-04：文档高度相对分页底部只允许既有 PageShell 底部留白（T11/T19 实测约 67px，给 3px 取整余量），
  // 不写死依赖数据环境的绝对文档高度；分页本身必须已在 800 首屏内（上方断言）。
  expect(metrics.docScrollHeight - metrics.pagerBottom, '分页下方仅既有底部留白').toBeLessThanOrEqual(70);
  // P25-14：不可归龄行仍为 14px/18px 两行完整显示（不被缩字号/裁切），使 rowHeight 自然为高行口径。
  expect(metrics.unaging, '默认 1280 视图含不可归龄行').not.toBeNull();
  expect(metrics.unaging!.text).toContain('不可归龄');
  expect(metrics.unaging!.text).toContain('吨');
  expect(metrics.unaging!.fontSize).toBe('14px');
  expect(metrics.unaging!.lineHeight).toBe('18px');
  expect(metrics.unaging!.insideCell).toBe(true);
  expect(metrics.unaging!.scrollWidth).toBeLessThanOrEqual(metrics.unaging!.clientWidth + 1);
  expect(metrics.unaging!.scrollHeight).toBeLessThanOrEqual(metrics.unaging!.clientHeight + 2);
  expect(metrics.unaging!.height).toBeGreaterThanOrEqual(34);
  await page.screenshot({ path: '.local/evidence/p25/e2e-default-1280.png', fullPage: false, animations: 'disabled' });
  console.log('P25_E2E_V04_1280', JSON.stringify(metrics));
  } finally {
    if (scope) await cleanupP25AggregateScope(scope);
  }
});

test('P25 T19/T20 多货主/18仓/432条摘要不换行：1280 表底分页仍首屏且 5 行可见', async ({ page }) => {
  let stress: P25SummaryStress | undefined;
  try {
    stress = await seedP25SummaryStress();
    // T19/T20：不加筛选 chip（与默认首屏同一上方高度），直接向默认列表追加 2 货主×24 款×18 仓=432 行；
    // 断言使用响应动态计数（≥ 本夹具规模），既覆盖全库多货主多仓又不依赖具体遗留条数；结束精确清理不污染其他 spec。
    const { data } = await openStock(page, '/stock/query?pageSize=50');
    expect(data.total).toBeGreaterThanOrEqual(432);
    expect(data.summary.ownerCount).toBeGreaterThanOrEqual(2);
    expect(data.summary.warehouseCount).toBeGreaterThanOrEqual(18);
    expect(data.summary.productCount).toBeGreaterThanOrEqual(24);
    await expect(rows(page)).toHaveCount(50);
    const density = page.getByTestId('stock-density-summary');
    await expect(density).toBeVisible();
    expect(await density.innerText()).not.toContain('覆盖');

    const results: Record<string, unknown>[] = [];
    for (const viewport of [
      { width: 1440, height: 960, minRows: 7 },
      { width: 1280, height: 800, minRows: 5 },
    ]) {
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      await page.evaluate(() => window.scrollTo(0, 0));
      await expect.poll(() => page.evaluate(() => [innerWidth, innerHeight])).toEqual([viewport.width, viewport.height]);
      await expect.poll(() => listBody(page).evaluate((body) => body.scrollWidth <= body.clientWidth + 1)).toBe(true);
      await expect
        .poll(
          () =>
            page.evaluate(() => {
              const footer = document.querySelector('[data-testid="stock-list"] tfoot.ant-table-summary');
              const pager = document.querySelector('[data-testid="stock-list"] .ant-pagination');
              if (!footer || !pager) return false;
              const footerRect = footer.getBoundingClientRect();
              const pagerRect = pager.getBoundingClientRect();
              return window.scrollY === 0 && footerRect.bottom <= innerHeight + 0.5 && pagerRect.bottom <= innerHeight + 0.5;
            }),
          { timeout: 8000 },
        )
        .toBe(true);
      const metrics = await page.evaluate(() => {
        const root = document.querySelector('[data-testid="stock-list"]') as HTMLElement;
        const body = root.querySelector('.ant-table-body') as HTMLElement;
        const bodyRect = body.getBoundingClientRect();
        const footer = root.querySelector('tfoot.ant-table-summary') as HTMLElement;
        const footerRect = footer.getBoundingClientRect();
        const pager = root.querySelector('.ant-pagination') as HTMLElement;
        const pagerRect = pager.getBoundingClientRect();
        const bar = document.querySelector('[data-testid="stock-density-summary"]') as HTMLElement;
        const barRect = bar.getBoundingClientRect();
        const childTops = [...bar.children].map((child) => child.getBoundingClientRect().top);
        const rowEls = [...root.querySelectorAll<HTMLElement>('tbody tr[data-row-key]')];
        const fullyVisibleRows = rowEls.filter((el) => {
          const rect = el.getBoundingClientRect();
          return rect.top >= bodyRect.top - 1 && rect.bottom <= bodyRect.bottom + 1;
        }).length;
        return {
          innerWidth: window.innerWidth,
          innerHeight: window.innerHeight,
          scrollY: window.scrollY,
          docScrollHeight: document.documentElement.scrollHeight,
          summaryHeight: barRect.height,
          summaryChildCount: childTops.length,
          summaryTopSpread: Math.max(...childTops) - Math.min(...childTops),
          summaryText: (bar.innerText ?? '').replace(/\s+/g, ' ').trim(),
          bodyClientWidth: body.clientWidth,
          bodyScrollWidth: body.scrollWidth,
          bodyTop: bodyRect.top,
          bodyBottom: bodyRect.bottom,
          fullyVisibleRows,
          rowHeights: rowEls.slice(0, 9).map((el) => el.getBoundingClientRect().height),
          footerTop: footerRect.top,
          footerBottom: footerRect.bottom,
          pagerTop: pagerRect.top,
          pagerBottom: pagerRect.bottom,
          footerText: (footer.textContent ?? '').replace(/\s+/g, ' ').trim(),
          pagerText: (pager.textContent ?? '').replace(/\s+/g, ' ').trim(),
        };
      });
      // 摘要主行必须保持单行：全部子项同一水平线、高度约 22px（≤32），不显示「覆盖」占宽。
      expect(metrics.summaryChildCount).toBeGreaterThanOrEqual(5);
      expect(metrics.summaryTopSpread, '多货主/多仓摘要主行不得换行').toBeLessThanOrEqual(1.5);
      expect(metrics.summaryHeight, '摘要主行高度保持单行').toBeLessThanOrEqual(32);
      expect(metrics.summaryText).not.toContain('覆盖');
      expect(metrics.summaryText).toContain(`当前筛选合计（全部 ${data.total} 条）`);
      expect(metrics.bodyScrollWidth).toBeLessThanOrEqual(metrics.bodyClientWidth + 1);
      expect(metrics.fullyVisibleRows, `${viewport.width} 完整数据行`).toBeGreaterThanOrEqual(viewport.minRows);
      expect(metrics.scrollY).toBe(0);
      expect(metrics.footerTop).toBeGreaterThanOrEqual(0);
      expect(metrics.footerBottom).toBeLessThanOrEqual(viewport.height + 0.5);
      expect(metrics.pagerTop).toBeGreaterThanOrEqual(0);
      expect(metrics.pagerBottom).toBeLessThanOrEqual(viewport.height + 0.5);
      expect(metrics.pagerBottom).toBeLessThanOrEqual(viewport.height - 15);
      expect(metrics.footerTop).toBeGreaterThanOrEqual(metrics.bodyBottom - 2);
      expect(metrics.footerText).toContain('当前页合计（本页 50 条）');
      expect(metrics.pagerText).toMatch(/条\/页/);
      // 文档高度改为相对分页底部：分页下方只允许既有 PageShell 底部留白（T11/T19 实测约 67px，给 3px 取整余量），
      // 不依赖数据环境或上方内容高度的绝对文档高度。
      expect(metrics.docScrollHeight - metrics.pagerBottom).toBeLessThanOrEqual(70);
      await page.screenshot({
        path: `.local/evidence/p25/e2e-summary-multi-${viewport.width}.png`,
        fullPage: false,
        animations: 'disabled',
      });
      results.push({ viewport, ...metrics });
    }
    // 覆盖计数未丢失：移入同一只读「统计方式」Tooltip，悬停/聚焦可读。
    await page.getByTestId('stock-summary-scope').focus();
    const coverageTip = page.locator('.ant-tooltip:not(.ant-tooltip-hidden)').last();
    await expect(coverageTip.getByTestId('stock-summary-coverage')).toHaveText(
      `覆盖 ${data.summary.ownerCount} 货主 · ${data.summary.warehouseCount} 仓 · ${data.summary.productCount} 款`,
    );
    await expect(coverageTip).toContainText('统计范围：库存商品');
    await page.getByTestId('stock-summary-scope').blur();
    expect(await density.innerText()).not.toContain('覆盖');
    console.log('P25_E2E_T20_MULTI_SUMMARY', JSON.stringify(results));
  } finally {
    if (stress) await cleanupP25SummaryStress(stress);
  }
});

test('P25 T23/T24 带单筛选 chip（warehouseCodes/owner）1280×800 首屏：5行、表底分页首屏、摘要单行、14px不可归龄', async ({
  page,
}) => {
  let stress: P25SummaryStress | undefined;
  try {
    stress = await seedP25SummaryStress();
    const chipBar = page.getByTestId('stock-query-chips');
    const cases = [
      {
        id: 'warehouse',
        url: `/stock/query?warehouseCodes=${stress.warehouseCodes[0]}&pageSize=50`,
        chipText: `仓库：${stress.warehouseNames[0]}`,
        expectedTotal: 24,
        expectedOwners: 2,
        expectedWarehouses: 1,
        expectedProducts: 24,
      },
      {
        id: 'owner',
        url: `/stock/query?owner=${encodeURIComponent(stress.ownerCode)}&pageSize=50`,
        chipText: `货主：${stress.ownerName}`,
        expectedTotal: 216,
        expectedOwners: 1,
        expectedWarehouses: 18,
        expectedProducts: 12,
      },
    ];
    const results: Record<string, unknown>[] = [];
    for (const item of cases) {
      const { data } = await openStock(page, item.url);
      expect(data.total).toBe(item.expectedTotal);
      expect(data.items.length).toBe(Math.min(item.expectedTotal, 50));
      expect(data.summary.ownerCount).toBe(item.expectedOwners);
      expect(data.summary.warehouseCount).toBe(item.expectedWarehouses);
      expect(data.summary.productCount).toBe(item.expectedProducts);
      // 单筛选 chip 确实生效（仓库/货主各一种），不是无 chip 的默认态。
      await expect(chipBar).toContainText(item.chipText);
      expect(await chipBar.locator('.ant-tag').count()).toBeGreaterThanOrEqual(1);

      for (const viewport of [
        { width: 1440, height: 960, minRows: 7 },
        { width: 1280, height: 800, minRows: 5 },
      ]) {
        await page.setViewportSize({ width: viewport.width, height: viewport.height });
        await page.evaluate(() => window.scrollTo(0, 0));
        await expect.poll(() => page.evaluate(() => [innerWidth, innerHeight])).toEqual([viewport.width, viewport.height]);
        await expect.poll(() => listBody(page).evaluate((body) => body.scrollWidth <= body.clientWidth + 1)).toBe(true);
        await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
        await expect
          .poll(
            () =>
              page.evaluate(() => {
                const footer = document.querySelector('[data-testid="stock-list"] tfoot.ant-table-summary');
                const pager = document.querySelector('[data-testid="stock-list"] .ant-pagination');
                if (!footer || !pager) return false;
                const footerRect = footer.getBoundingClientRect();
                const pagerRect = pager.getBoundingClientRect();
                return (
                  window.scrollY === 0 &&
                  footerRect.bottom <= innerHeight + 0.5 &&
                  pagerRect.bottom <= innerHeight + 0.5
                );
              }),
            { timeout: 8000 },
          )
          .toBe(true);
        const metrics = await page.evaluate(() => {
          const root = document.querySelector('[data-testid="stock-list"]') as HTMLElement;
          const body = root.querySelector('.ant-table-body') as HTMLElement;
          const bodyRect = body.getBoundingClientRect();
          const footer = root.querySelector('tfoot.ant-table-summary') as HTMLElement;
          const footerRect = footer.getBoundingClientRect();
          const pager = root.querySelector('.ant-pagination') as HTMLElement;
          const pagerRect = pager.getBoundingClientRect();
          const bar = document.querySelector('[data-testid="stock-density-summary"]') as HTMLElement;
          const barRect = bar.getBoundingClientRect();
          const childTops = [...bar.children].map((child) => child.getBoundingClientRect().top);
          const chips = document.querySelector('[data-testid="stock-query-chips"]') as HTMLElement | null;
          const rowEls = [...root.querySelectorAll<HTMLElement>('tbody tr[data-row-key]')];
          const fullyVisibleRows = rowEls.filter((el) => {
            const rect = el.getBoundingClientRect();
            return rect.top >= bodyRect.top - 1 && rect.bottom <= bodyRect.bottom + 1;
          }).length;
          const unagingEls = [...root.querySelectorAll<HTMLElement>('[data-testid="stock-unaging"]')];
          const unagingStats = unagingEls.map((el) => {
            const style = getComputedStyle(el);
            const rect = el.getBoundingClientRect();
            const cell = el.closest('td')?.getBoundingClientRect();
            return {
              fontSize: style.fontSize,
              lineHeight: style.lineHeight,
              insideCell: Boolean(
                cell &&
                  rect.top >= cell.top - 1 &&
                  rect.bottom <= cell.bottom + 1 &&
                  rect.left >= cell.left - 1 &&
                  rect.right <= cell.right + 1,
              ),
              scrollWidth: el.scrollWidth,
              clientWidth: el.clientWidth,
              scrollHeight: el.scrollHeight,
              clientHeight: el.clientHeight,
            };
          });
          return {
            innerWidth: window.innerWidth,
            innerHeight: window.innerHeight,
            scrollY: window.scrollY,
            docScrollHeight: document.documentElement.scrollHeight,
            pageScrollWidth: document.documentElement.scrollWidth,
            pageClientWidth: document.documentElement.clientWidth,
            chipText: (chips?.innerText ?? '').replace(/\s+/g, ' ').trim(),
            chipTagCount: chips?.querySelectorAll('.ant-tag').length ?? 0,
            summaryHeight: barRect.height,
            summaryChildCount: childTops.length,
            summaryTopSpread: Math.max(...childTops) - Math.min(...childTops),
            summaryText: (bar.innerText ?? '').replace(/\s+/g, ' ').trim(),
            bodyClientWidth: body.clientWidth,
            bodyScrollWidth: body.scrollWidth,
            bodyBottom: bodyRect.bottom,
            fullyVisibleRows,
            rowHeight: rowEls[0]?.getBoundingClientRect().height ?? 0,
            footerTop: footerRect.top,
            footerBottom: footerRect.bottom,
            footerHeight: footerRect.height,
            pagerTop: pagerRect.top,
            pagerBottom: pagerRect.bottom,
            footerText: (footer.textContent ?? '').replace(/\s+/g, ' ').trim(),
            pagerText: (pager.textContent ?? '').replace(/\s+/g, ' ').trim(),
            unagingCount: unagingEls.length,
            unagingAllComplete:
              unagingEls.length > 0 &&
              unagingStats.every(
                (stat) =>
                  stat.fontSize === '14px' &&
                  stat.lineHeight === '18px' &&
                  stat.insideCell &&
                  stat.scrollWidth <= stat.clientWidth + 1 &&
                  stat.scrollHeight <= stat.clientHeight + 2,
              ),
            unagingSample: unagingStats[0] ?? null,
          };
        });
        // 带筛选 chip 的结果态：统一按 V-05 / T23 口径核对（1440 仍 ≥7、1280 仍 ≥5）。
        expect(metrics.chipText).toContain(item.chipText);
        expect(metrics.chipTagCount).toBeGreaterThanOrEqual(1);
        expect(metrics.summaryChildCount).toBeGreaterThanOrEqual(5);
        expect(metrics.summaryTopSpread, '带 chip 摘要主行仍单行不换行').toBeLessThanOrEqual(1.5);
        expect(metrics.summaryHeight, '带 chip 摘要主行高度保持单行').toBeLessThanOrEqual(32);
        expect(metrics.summaryText).not.toContain('覆盖');
        expect(metrics.summaryText).toContain(`当前筛选合计（全部 ${data.total} 条）`);
        expect(metrics.pageScrollWidth).toBeLessThanOrEqual(metrics.pageClientWidth);
        expect(metrics.bodyScrollWidth).toBeLessThanOrEqual(metrics.bodyClientWidth + 1);
        expect(metrics.fullyVisibleRows, `${item.id} chip ${viewport.width} 完整数据行`).toBeGreaterThanOrEqual(
          viewport.minRows,
        );
        expect(metrics.rowHeight).toBe(57);
        expect(metrics.scrollY).toBe(0);
        expect(metrics.footerTop).toBeGreaterThanOrEqual(0);
        expect(metrics.footerBottom).toBeLessThanOrEqual(viewport.height + 0.5);
        expect(metrics.pagerTop).toBeGreaterThanOrEqual(0);
        expect(metrics.pagerBottom).toBeLessThanOrEqual(viewport.height + 0.5);
        // V-05 核心：带 chip 的 1280×800 下分页底边须 ≤ innerHeight-15；1440 同口径保留 15px 安全距离。
        expect(metrics.pagerBottom, `${item.id} chip ${viewport.width} 分页 bottom<=innerHeight-15`).toBeLessThanOrEqual(
          viewport.height - 15,
        );
        expect(metrics.footerTop).toBeGreaterThanOrEqual(metrics.bodyBottom - 2);
        expect(metrics.footerText).toContain(`当前页合计（本页 ${data.items.length} 条）`);
        expect(metrics.pagerText).toMatch(/条\/页/);
        expect(metrics.docScrollHeight - metrics.pagerBottom, '分页下方仅既有 PageShell 留白（≤70）').toBeLessThanOrEqual(70);
        // 不可归龄保持 14px/18px 两行完整不裁切（本夹具全部聚合行无流水→不可归龄）。
        expect(metrics.unagingCount).toBeGreaterThanOrEqual(viewport.minRows);
        expect(metrics.unagingAllComplete, '带 chip 下全部不可归龄保持 14px/18px 完整不裁切').toBe(true);
        await page.screenshot({
          path: `.local/evidence/p25/e2e-chip-${item.id}-${viewport.width}.png`,
          fullPage: false,
          animations: 'disabled',
        });
        results.push({ chip: item.id, viewport, ...metrics });
      }
    }
    console.log('P25_E2E_T24_CHIPS', JSON.stringify(results));
  } finally {
    if (stress) await cleanupP25SummaryStress(stress);
  }
});

test('P25 A03 无偏好新用户得到推荐布局，老用户 show/order/fixed/width 保留且不被静默改写', async ({ page }) => {
  await openStock(page, '/stock/query');
  for (const header of ['商品名称', '仓库', '货主', '库存包数（合计）', '重量（吨，合计）', '待发（合计）', '可发（合计）', '库龄', '操作']) {
    await expect(page.getByRole('columnheader', { name: header, exact: true })).toBeVisible();
  }
  for (const hidden of ['商品规格', '业务编码', '最近变动', '区域', '包装特征', '提示']) {
    await expect(page.getByRole('columnheader', { name: hidden, exact: true })).toHaveCount(0);
  }

  // 老用户：模拟已保存的 stock 列偏好（隐藏待发、宽度 215、固定货主列、自定义顺序）。
  const origin = new URL(page.url()).origin;
  const oldColumns = {
    pending: { show: false },
    ownerName: { order: 0, fixed: 'left' },
    weightGrams: { order: 1, width: 215 },
    packages: { order: 2 },
  };
  const saved = await page.request.put('/api/v1/me/list-preferences/stock', {
    headers: { Origin: origin },
    data: { schemaVersion: WEB_LIST_VIEW_SCHEMA_VERSION, columns: oldColumns },
  });
  expect(saved.status()).toBe(200);

  const listRequests: string[] = [];
  const prefWrites: string[] = [];
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (url.pathname === LIST_PATH) listRequests.push(url.toString());
    if (request.method() === 'PUT' && url.pathname === '/api/v1/me/list-preferences/stock') prefWrites.push(url.toString());
  });
  await openStock(page, '/stock/query');
  await expect(page.getByRole('columnheader', { name: '待发（合计）', exact: true })).toHaveCount(0);
  const weightWidth = await page.locator('thead th[data-column-key="weightGrams"]').evaluate((node) => node.getBoundingClientRect().width);
  expect(Math.abs(weightWidth - 215)).toBeLessThanOrEqual(2);
  // 自定义顺序：货主列在重量列之前（DOM 中 th 顺序）。
  const keys = await page.locator('thead th[data-column-key]').evaluateAll((nodes) => nodes.map((node) => (node as HTMLElement).dataset.columnKey));
  expect(keys.indexOf('ownerName')).toBeGreaterThanOrEqual(0);
  expect(keys.indexOf('ownerName')).toBeLessThan(keys.indexOf('weightGrams'));
  expect(keys.indexOf('weightGrams')).toBeLessThan(keys.indexOf('packages'));
  // 老用户保留：加载/刷新不自动改写列偏好。
  const stored = await page.request.get('/api/v1/me/list-preferences/stock');
  const storedData = (await stored.json()).data as { schemaVersion: number; columns: Record<string, Record<string, unknown>> };
  expect(storedData.schemaVersion).toBe(WEB_LIST_VIEW_SCHEMA_VERSION);
  expect(storedData.columns.pending).toMatchObject({ show: false });
  expect(storedData.columns.weightGrams).toMatchObject({ order: 1, width: 215 });
  expect(storedData.columns.ownerName).toMatchObject({ order: 0, fixed: 'left' });
  expect(prefWrites).toHaveLength(0);
  expect(listRequests.length).toBeGreaterThan(0);
  await page.screenshot({ path: '.local/evidence/p25/e2e-old-user-1440.png', fullPage: false, animations: 'disabled' });
});

test('P25 A03 应用推荐核对布局：先确认、取消不写；确认只写 stock 列偏好，不改筛选/排序/显示方案/保存视图/默认视图', async ({ page }) => {
  const origin = new URL(page.url()).origin;
  const oldColumns = { pending: { show: false }, weightGrams: { order: 1, width: 215 }, packages: { order: 2 } };
  const saved = await page.request.put('/api/v1/me/list-preferences/stock', {
    headers: { Origin: origin },
    data: { schemaVersion: WEB_LIST_VIEW_SCHEMA_VERSION, columns: oldColumns },
  });
  expect(saved.status()).toBe(200);

  const filterUrl = '/stock/query?warehouseCodes=DEMO-WH&sortBy=packages&direction=desc&pageSize=20';
  await openStock(page, filterUrl);
  await expect(page.getByRole('columnheader', { name: '待发（合计）', exact: true })).toHaveCount(0);
  // 写入保存视图与显示方案本机偏好（有效结构），应用推荐布局前后必须逐字不变。
  const savedViewsKey = `b6b-list-views:owner:stock:v${WEB_LIST_VIEW_SCHEMA_VERSION}`;
  const displayKey = 'b6b-stock-display:v1:owner';
  const defaultKey = `b6b-list-default-view:owner:stock:v${WEB_LIST_VIEW_SCHEMA_VERSION}`;
  await page.evaluate(
    ([viewsKey, display]) => {
      localStorage.setItem(
        viewsKey,
        JSON.stringify([{ schemaVersion: 1, name: 'P25 保存视图', params: { warehouseCodes: 'DEMO-WH' }, columns: { pending: { show: false } } }]),
      );
      localStorage.setItem(display, JSON.stringify({ view: 'rows', split: '', show: ['aging', 'externalCode'] }));
    },
    [savedViewsKey, displayKey] as const,
  );
  await page.reload();
  await expect(page.getByTestId('stock-table-shell')).toBeVisible();
  const before = await page.evaluate(
    ([viewsKey, display, defKey]) => ({
      views: localStorage.getItem(viewsKey),
      display: localStorage.getItem(display),
      defaultView: localStorage.getItem(defKey),
      href: location.href,
    }),
    [savedViewsKey, displayKey, defaultKey] as const,
  );
  expect(before.defaultView).toBeNull();
  const planBefore = await (await page.request.get('/api/v1/stock/display-plan')).json();

  const prefWrites: string[] = [];
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (request.method() === 'PUT' && url.pathname.startsWith('/api/v1/me/list-preferences/')) prefWrites.push(url.pathname);
  });

  // 打开列设置 → 点击应用推荐核对布局 → 出现确认；取消不写偏好。
  await page.getByTestId('stock-column-setting').click();
  await expect(page.getByTestId('stock-apply-recommended-layout')).toBeVisible();
  await page.getByTestId('stock-apply-recommended-layout').click();
  const confirmCancel = page.getByRole('dialog', { name: '应用推荐核对布局？' });
  await expect(confirmCancel).toBeVisible();
  await expect(confirmCancel).toContainText('将重置当前「库存查询」的列显隐、顺序和宽度为推荐核对布局');
  await expect(confirmCancel).toContainText('不会修改筛选、排序、显示方案、客户图显示项、保存视图或默认视图');
  await expect(confirmCancel).toContainText('也不改变列 key、schema 或版本');
  await confirmCancel.getByRole('button', { name: /^取\s*消$/ }).click();
  await expect(confirmCancel).toBeHidden();
  expect(prefWrites).toHaveLength(0);
  const afterCancel = (await (await page.request.get('/api/v1/me/list-preferences/stock')).json()).data as {
    columns: Record<string, Record<string, unknown>>;
  };
  expect(afterCancel.columns.pending).toMatchObject({ show: false });
  expect(afterCancel.columns.weightGrams).toMatchObject({ order: 1, width: 215 });
  await expect(page.getByRole('columnheader', { name: '待发（合计）', exact: true })).toHaveCount(0);

  // 重新打开列设置（取消后 Popover 已随模态关闭）并确认应用。
  await page.getByTestId('stock-column-setting').click();
  await expect(page.getByTestId('stock-apply-recommended-layout')).toBeVisible();
  await page.getByTestId('stock-apply-recommended-layout').click();
  const confirmApply = page.getByRole('dialog', { name: '应用推荐核对布局？' });
  const applied = page.waitForResponse(
    (response) =>
      response.request().method() === 'PUT' &&
      new URL(response.url()).pathname === '/api/v1/me/list-preferences/stock' &&
      response.status() === 200,
  );
  await confirmApply.getByRole('button', { name: /^应用推荐布局$/ }).click();
  await applied;
  await expect(page.getByText('已应用推荐核对布局，仅更新当前账号的库存查询列偏好')).toBeVisible();
  await expect(page.getByRole('columnheader', { name: '待发（合计）', exact: true })).toBeVisible();
  const nowWidth = await page.locator('thead th[data-column-key="weightGrams"]').evaluate((node) => node.getBoundingClientRect().width);
  expect(Math.abs(nowWidth - 96)).toBeLessThanOrEqual(2);
  await expect.poll(async () => {
    const pref = (await (await page.request.get('/api/v1/me/list-preferences/stock')).json()).data as {
      columns: Record<string, Record<string, unknown>>;
    };
    return [pref.columns.pending?.show, pref.columns.weightGrams?.width, pref.columns.weightGrams?.order, pref.columns.packages?.order];
  }).toEqual([true, 96, 4, 3]);

  // 只写 stock 列偏好：筛选/排序 URL、显示方案、保存视图、默认视图、客户图显示项均不变。
  const after = await page.evaluate(
    ([viewsKey, display, defKey]) => ({
      views: localStorage.getItem(viewsKey),
      display: localStorage.getItem(display),
      defaultView: localStorage.getItem(defKey),
      href: location.href,
    }),
    [savedViewsKey, displayKey, defaultKey] as const,
  );
  expect(after).toEqual(before);
  expect(new URL(after.href).searchParams.get('warehouseCodes')).toBe('DEMO-WH');
  expect(new URL(after.href).searchParams.get('sortBy')).toBe('packages');
  expect(new URL(after.href).searchParams.get('direction')).toBe('desc');
  const planAfter = await (await page.request.get('/api/v1/stock/display-plan')).json();
  // traceId 每次请求不同；只比较显示方案数据本体。
  expect(planAfter.data).toEqual(planBefore.data);
  expect(prefWrites).toEqual(['/api/v1/me/list-preferences/stock']);
  // schema/version 不变，列偏好仍为单数 stock 写入口。
  const pref = (await (await page.request.get('/api/v1/me/list-preferences/stock')).json()).data as { schemaVersion: number };
  expect(pref.schemaVersion).toBe(WEB_LIST_VIEW_SCHEMA_VERSION);
  await page.screenshot({ path: '.local/evidence/p25/e2e-applied-1440.png', fullPage: false, animations: 'disabled' });
});

test('P25 A03 默认视图激活时应用推荐布局禁用并说明原因，不自动清除默认视图', async ({ page }) => {
  const savedViewsKey = `b6b-list-views:owner:stock:v${WEB_LIST_VIEW_SCHEMA_VERSION}`;
  const defaultKey = `b6b-list-default-view:owner:stock:v${WEB_LIST_VIEW_SCHEMA_VERSION}`;
  await page.addInitScript(
    ([viewsKey, defKey]) => {
      localStorage.setItem(
        viewsKey,
        JSON.stringify([{ schemaVersion: 1, name: 'P25 默认', params: { warehouseCodes: 'DEMO-WH' }, columns: {} }]),
      );
      localStorage.setItem(defKey, JSON.stringify({ name: 'P25 默认' }));
    },
    [savedViewsKey, defaultKey] as const,
  );
  const { requestUrl } = await openStock(page, '/stock/query');
  expect(requestUrl.searchParams.get('warehouseCodes')).toBe('DEMO-WH');
  expect(new URL(page.url()).search).toBe('');
  await expect(page.getByTestId('default-view-bar')).toBeVisible();
  await expect(page.getByTestId('default-view-name')).toHaveText('P25 默认');
  // P25 T8 R-03：默认视图生效态真实 1440/1280 双视口证据。
  await captureBothViewports(page, 'e2e-default-view');

  const prefWrites: string[] = [];
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (request.method() === 'PUT' && url.pathname.startsWith('/api/v1/me/list-preferences/')) prefWrites.push(url.pathname);
  });
  await page.getByTestId('stock-column-setting').click();
  const applyButton = page.getByTestId('stock-apply-recommended-layout');
  await expect(applyButton).toBeVisible();
  await expect(applyButton).toBeDisabled();
  await expect(page.getByTestId('stock-apply-recommended-disabled-reason')).toHaveText(
    '当前使用默认视图 P25 默认，请先退出默认视图再应用',
  );
  await applyButton.click({ force: true });
  await expect(page.getByRole('dialog', { name: '应用推荐核对布局？' })).toHaveCount(0);
  expect(prefWrites).toHaveLength(0);
  expect(await page.evaluate((key) => localStorage.getItem(key), defaultKey)).toBe(JSON.stringify({ name: 'P25 默认' }));
  await expect(page.getByTestId('default-view-bar')).toBeVisible();
  await page.screenshot({ path: '.local/evidence/p25/e2e-default-view-disabled-1440.png', fullPage: false, animations: 'disabled' });
  // 真实 1280×800：列设置弹层在视口切换后可能重排/关闭，关闭则重开并再次确认禁用态与说明可见。
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect.poll(() => page.evaluate(() => [innerWidth, innerHeight])).toEqual([1280, 800]);
  if (!(await page.getByTestId('stock-apply-recommended-layout').isVisible().catch(() => false))) {
    await page.getByTestId('stock-column-setting').click();
  }
  await expect(page.getByTestId('stock-apply-recommended-layout')).toBeVisible();
  await expect(page.getByTestId('stock-apply-recommended-layout')).toBeDisabled();
  await expect(page.getByTestId('stock-apply-recommended-disabled-reason')).toBeVisible();
  await expect(page.getByTestId('stock-apply-recommended-disabled-reason')).toHaveText(
    '当前使用默认视图 P25 默认，请先退出默认视图再应用',
  );
  await page.screenshot({ path: '.local/evidence/p25/e2e-default-view-disabled-1280.png', fullPage: false, animations: 'disabled' });
  await page.setViewportSize({ width: 1440, height: 960 });
});

test('P25 A04 展开行只留摘要/最近3条流水/件重入口；高度 ≤260、下一条主行可见、无第三层纵向滚动', async ({ page }) => {
  const { data } = await openStock(page, '/stock/query?pageSize=20');
  const target = data.items.find((item) => item.packages > 0 || item.bucket.pieces > 0);
  expect(target).toBeTruthy();
  const row = await rowForItem(page, target!);
  const bucketRequests: string[] = [];
  page.on('request', (request) => {
    if (new URL(request.url()).pathname === BUCKETS_PATH) bucketRequests.push(request.url());
  });
  await row.getByRole('button', { name: '展开最近流水' }).click();
  const expanded = page.locator('.ant-table-expanded-row').first();
  const breakdown = expanded.getByTestId('stock-layer-breakdown');
  await expect(breakdown).toBeVisible();
  await expect(breakdown.getByTestId('stock-layer-aggregate')).toContainText('按包数和吨数登记');
  await expect(breakdown.getByTestId('stock-layer-bucket')).toContainText('按件重登记');
  await expect(breakdown.getByTestId('stock-layer-total')).toContainText('全部库存');
  await expect(breakdown.getByTestId('stock-layer-rough-aggregate')).toBeVisible();
  await expect(breakdown.getByTestId('stock-layer-rough-bucket')).toHaveCount(0);
  await expect(breakdown.getByRole('button', { name: '更新粗位置', exact: true })).toHaveCount(1);
  // 不再逐桶渲染“查看件重明细（N 件）”：未分行行只有一个件数入口（有实桶时）。
  await expect(breakdown.getByTestId('stock-peek-buckets-open')).toHaveCount(target!.bucket.pieces > 0 ? 1 : 0);
  const peek = expanded.getByTestId('stock-peek');
  await expect(peek).toBeVisible();
  expect(await peek.locator('tbody tr[data-row-key]').count()).toBeLessThanOrEqual(3);
  await expect(peek.getByRole('button', { name: '查看全部流水' })).toBeVisible();
  expect(bucketRequests).toHaveLength(0);

  const measure = async () =>
    page.evaluate(() => {
      const body = document.querySelector('[data-testid="stock-table-shell"] .ant-table-body') as HTMLElement;
      const bodyRect = body.getBoundingClientRect();
      const expandedRow = document.querySelector('.ant-table-expanded-row') as HTMLElement;
      const next = expandedRow.nextElementSibling as HTMLElement | null;
      const nextRect = next?.getBoundingClientRect();
      const inner = expandedRow.querySelector('[data-testid="stock-peek-expanded"]') as HTMLElement;
      const innerRect = inner.getBoundingClientRect();
      const scrollables = [...expandedRow.querySelectorAll<HTMLElement>('*')].filter((el) => {
        const style = getComputedStyle(el);
        return ['auto', 'scroll'].includes(style.overflowY) && el.scrollHeight > el.clientHeight + 1;
      });
      return {
        expandedHeight: expandedRow.getBoundingClientRect().height,
        nextRowVisiblePx: nextRect
          ? Math.max(0, Math.min(bodyRect.bottom, nextRect.bottom) - Math.max(bodyRect.top, nextRect.top))
          : 0,
        innerLeftGap: innerRect.left - bodyRect.left,
        innerWidth: innerRect.width,
        bodyClientWidth: body.clientWidth,
        innerScrollableCount: scrollables.length,
        hasNextRow: Boolean(next),
      };
    });

  const wide = await measure();
  expect(wide.hasNextRow).toBe(true);
  expect(wide.expandedHeight).toBeLessThanOrEqual(260);
  expect(wide.nextRowVisiblePx).toBeGreaterThan(0);
  expect(wide.innerScrollableCount).toBe(0);
  await page.screenshot({ path: '.local/evidence/p25/e2e-expanded-1440.png', fullPage: false, animations: 'disabled' });

  await page.setViewportSize({ width: 1280, height: 800 });
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  const narrow = await measure();
  expect(narrow.hasNextRow).toBe(true);
  expect(narrow.expandedHeight).toBeLessThanOrEqual(260);
  expect(narrow.nextRowVisiblePx).toBeGreaterThan(0);
  expect(narrow.innerScrollableCount).toBe(0);
  expect(narrow.innerLeftGap).toBeLessThanOrEqual(80);
  expect(narrow.innerWidth).toBeGreaterThanOrEqual(narrow.bodyClientWidth * 0.6);
  await page.screenshot({ path: '.local/evidence/p25/e2e-expanded-1280.png', fullPage: false, animations: 'disabled' });
  expect(bucketRequests).toHaveLength(0);
  console.log('P25_E2E_A04_EXPANDED', JSON.stringify({ wide, narrow }));
});

test('P25 A04/A05/A08 15/50/200 桶展开高度一致；200 桶抽屉严格范围、无旧行占位、分页一次一请求并回焦', async ({ page }) => {
  let fixture: P25Fixture | undefined;
  try {
    fixture = await seedP25Fixture();
    const fx = fixture;
    const { data } = await openStock(
      page,
      `/stock/query?warehouseCodes=${fx.warehouse.code}&pageSize=20&sortBy=productCode&direction=desc`,
    );
    await expect(rows(page)).toHaveCount(4);
    expect(data.items.every((item) => item.warehouseCode === fx.warehouse.code)).toBe(true);
    const bucketRequests: URL[] = [];
    page.on('request', (request) => {
      const url = new URL(request.url());
      if (url.pathname === BUCKETS_PATH) bucketRequests.push(url);
    });

    const heights: Record<number, number> = {};
    for (const item of fx.bulk) {
      const row = rows(page).filter({ hasText: item.name });
      await expect(row).toHaveCount(1);
      await row.getByRole('button', { name: '展开最近流水' }).click();
      const expanded = page.locator('.ant-table-expanded-row:visible').first();
      await expect(expanded.getByTestId('stock-peek-expanded')).toBeVisible();
      await expect(expanded.getByTestId('stock-peek-buckets-open')).toHaveText(`查看件重明细（${item.count} 件）`);
      const metrics = await page.evaluate(() => {
        const body = document.querySelector('[data-testid="stock-table-shell"] .ant-table-body') as HTMLElement;
        const bodyRect = body.getBoundingClientRect();
        const expandedRow = [...document.querySelectorAll<HTMLElement>('.ant-table-expanded-row')].find((el) => {
          const rect = el.getBoundingClientRect();
          return rect.height > 0 && getComputedStyle(el).display !== 'none';
        }) as HTMLElement;
        const next = expandedRow.nextElementSibling as HTMLElement | null;
        const nextRect = next?.getBoundingClientRect();
        const scrollables = [...expandedRow.querySelectorAll<HTMLElement>('*')].filter((el) => {
          const style = getComputedStyle(el);
          return ['auto', 'scroll'].includes(style.overflowY) && el.scrollHeight > el.clientHeight + 1;
        });
        return {
          height: expandedRow.getBoundingClientRect().height,
          nextVisiblePx: nextRect
            ? Math.max(0, Math.min(bodyRect.bottom, nextRect.bottom) - Math.max(bodyRect.top, nextRect.top))
            : 0,
          hasNext: Boolean(next),
          innerScrollableCount: scrollables.length,
        };
      });
      expect(metrics.hasNext, `${item.count} 桶展开后必须有下一条主行`).toBe(true);
      expect(metrics.height, `${item.count} 桶展开高度`).toBeLessThanOrEqual(260);
      expect(metrics.nextVisiblePx, `${item.count} 桶展开后下一条主行可见`).toBeGreaterThan(0);
      expect(metrics.innerScrollableCount, `${item.count} 桶展开区不得出现内部纵向滚动`).toBe(0);
      heights[item.count] = metrics.height;
    }
    const heightValues = Object.values(heights);
    expect(Math.max(...heightValues) - Math.min(...heightValues), '15/50/200 桶展开高度不变').toBeLessThanOrEqual(2);
    expect(bucketRequests, '打开页签前/仅展开不请求桶').toHaveLength(0);
    expect(data.items.find((item) => item.productCode === fx.bulk[2]!.code)?.bucket.pieces).toBe(200);
    console.log('P25_E2E_A04_HEIGHTS', JSON.stringify({ heights, bucketRequestsBeforeDrawer: bucketRequests.length }));

    // 200 桶行：展开区入口 → 行级抽屉「件重明细」页签。
    const bulk200 = fx.bulk.find((item) => item.count === 200)!;
    // 循环最后一次展开的即 200 桶行；其按钮名称已变为“收起最近流水”，直接取当前可见展开区入口。
    const openButton = page.locator('.ant-table-expanded-row:visible').first().getByTestId('stock-peek-buckets-open');
    await expect(openButton).toHaveText('查看件重明细（200 件）');
    const bucketResponse = page.waitForResponse(
      (response) => new URL(response.url()).pathname === BUCKETS_PATH && new URL(response.url()).searchParams.get('page') === '1',
    );
    await openButton.click();
    const response = await bucketResponse;
    const bucketData = stockBucketListSchema.parse((await response.json()).data);
    const requestUrl = new URL(response.url());
    await expect(page.getByTestId('stock-row-detail-drawer')).toBeVisible();
    await expect(page.getByRole('tab', { name: '件重明细' })).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByTestId('stock-row-buckets-scope')).toContainText(
      `${fx.warehouse.name} · 合成货主 · ${bulk200.name} · 1.5dtex * 38mm`,
    );
    await expect(page.getByTestId('stock-row-buckets-scope')).toContainText('本行不分行：覆盖本行范围内的全部批号、等级与单件重量。');
    await expect(page.getByTestId('stock-row-buckets-summary')).toHaveText(
      `共 ${bucketData.total} 个桶 · ${bucketData.summary.pieces} 件 · ${tonnes(bucketData.summary.weightGrams)} 吨`,
    );
    expect(bucketData.total).toBe(200);
    expect(bucketData.summary.pieces).toBe(200);
    expect(bucketData.pageSize).toBe(50);
    expect(bucketData.items).toHaveLength(50);
    expect(parseRowScope(requestUrl)).toEqual({
      warehouseCode: fx.warehouse.code,
      ownerCode: 'DEMO-SUPPLIER',
      productCode: bulk200.code,
    });
    expect([...requestUrl.searchParams.keys()].sort()).toEqual(['direction', 'page', 'pageSize', 'rowScope', 'sortBy']);
    expect(bucketRequests).toHaveLength(1);
    const drawerTable = page.getByTestId('stock-row-buckets-table');
    await expect(drawerTable.locator('tbody tr[data-row-key]')).toHaveCount(50);
    await expect(drawerTable.locator('.ant-pagination')).toContainText('共 200 个桶');
    await screenDrawer(page, 'e2e-row-buckets-200');

    // 翻页：延迟第二页响应期间必须显示加载态且不得残留第一页行/旧 summary（无 keepPreviousData）。
    let release!: () => void;
    let held = false;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route('**/api/v1/stock/buckets?**', async (route) => {
      const url = new URL(route.request().url());
      if (!held && url.searchParams.get('page') === '2') {
        held = true;
        await gate;
      }
      await route.continue();
    });
    try {
      const page2Response = page.waitForResponse(
        (candidate) => new URL(candidate.url()).pathname === BUCKETS_PATH && new URL(candidate.url()).searchParams.get('page') === '2',
      );
      await drawerTable.locator('.ant-pagination-next button').click();
      await expect(page.getByTestId('stock-row-buckets-loading')).toHaveText('正在读取当前行件重明细…');
      await expect(page.getByTestId('stock-row-buckets-summary')).toHaveCount(0);
      await expect(drawerTable.locator('tbody tr[data-row-key]')).toHaveCount(0);
      expect(held).toBe(true);
      release();
      const page2 = stockBucketListSchema.parse((await (await page2Response).json()).data);
      expect(page2.page).toBe(2);
      expect(page2.total).toBe(200);
      await expect(page.getByTestId('stock-row-buckets-summary')).toHaveText(
        `共 ${page2.total} 个桶 · ${page2.summary.pieces} 件 · ${tonnes(page2.summary.weightGrams)} 吨`,
      );
      await expect(drawerTable.locator('tbody tr[data-row-key]')).toHaveCount(50);
      await expect(drawerTable.locator('.ant-pagination')).toContainText('共 200 个桶');
    } finally {
      release();
      await page.unroute('**/api/v1/stock/buckets?**');
    }
    expect(bucketRequests).toHaveLength(2);
    expect([...bucketRequests[1]!.searchParams.keys()].sort()).toEqual(['direction', 'page', 'pageSize', 'rowScope', 'sortBy']);
    expect(bucketRequests[1]!.searchParams.get('rowScope')).toBe(bucketRequests[0]!.searchParams.get('rowScope'));

    // Esc 关闭：不改 URL/展开行，回焦展开区触发按钮。
    const beforeClose = page.url();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('stock-row-detail-drawer')).toHaveCount(0);
    await expect(openButton).toBeFocused();
    expect(page.url()).toBe(beforeClose);
    // antd 会保留此前展开过的隐藏行节点；可见的展开行仍只有当前这一条。
    await expect(page.locator('.ant-table-expanded-row:visible')).toHaveCount(1);
  } finally {
    if (fixture) await cleanupP25Fixture(fixture);
  }
});

async function screenDrawer(page: Page, name: string) {
  await page.screenshot({ path: `.local/evidence/p25/${name}-1440.png`, fullPage: false, animations: 'disabled' });
}

test('P25 A05/A08 行级抽屉两页签各守其范围：默认分仓核对含当前筛选上下文，不打开件重不请求桶；切页签保留缓存', async ({ page }) => {
  let fixture: P25Fixture | undefined;
  try {
    fixture = await seedP25Fixture();
    const fx = fixture;
    const { data } = await openStock(
      page,
      `/stock/query?owner=DEMO-SUPPLIER&productCode=${encodeURIComponent(fx.main.code)}&warehouseCodes=${fx.warehouse.code}&split=batch-grade&pageSize=50`,
    );
    expect(data.items).toHaveLength(5);
    const bucketRequests: URL[] = [];
    page.on('request', (request) => {
      const url = new URL(request.url());
      if (url.pathname === BUCKETS_PATH) bucketRequests.push(url);
    });
    const targetRow = await splitRow(page, { batchNo: 'A', grade: '优等品' });
    await expect(targetRow).toHaveCount(1);

    const { gapData, gapRequest, trigger } = await openRowDetailByCheck(page, targetRow);
    // 分仓核对：当前列表筛选上下文（仓库筛选）+ 目标货主/商品；view=rows、page=1、pageSize=200。
    expect(gapRequest.searchParams.get('view')).toBe('rows');
    expect(gapRequest.searchParams.get('page')).toBe('1');
    expect(gapRequest.searchParams.get('pageSize')).toBe('200');
    expect(gapRequest.searchParams.get('owner')).toBe('DEMO-SUPPLIER');
    expect(gapRequest.searchParams.get('productCode')).toBe(fx.main.code);
    expect(gapRequest.searchParams.get('warehouseCodes')).toBe(fx.warehouse.code);
    expect(gapRequest.searchParams.get('split')).toBeNull();
    expect(gapData.items.every((item) => item.warehouseCode === fx.warehouse.code)).toBe(true);
    expect(gapData.items.every((item) => item.productCode === fx.main.code && item.ownerCode === 'DEMO-SUPPLIER')).toBe(true);
    await expect(page.getByRole('tab', { name: '分仓核对' })).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByTestId('stock-gap-scope-title')).toHaveText(
      `当前列表筛选上下文 + 货主 合成货主 + 商品 ${fx.main.name}`,
    );
    await expect(page.getByTestId('stock-gap-scope-filters')).toHaveText('当前生效筛选：仓库筛选');
    await expect(page.getByTestId('stock-gap-drawer')).toContainText(fx.warehouse.name);
    await expect(page.getByTestId('stock-gap-drawer')).not.toContainText(fx.otherWarehouse.name);
    await expect(page.getByTestId('stock-gap-drawer').locator('tbody tr[data-row-key]')).toHaveCount(gapData.items.length);
    await expect(page.getByTestId('stock-gap-apply-hint')).toContainText('仅此主动动作会改变主表范围');
    // 未打开件重明细前不请求桶。
    expect(bucketRequests).toHaveLength(0);
    // P25 T8 R-03：分仓核对页签真实 1440×960 与 1280×800 双视口截图（文件名即真实宽度）。
    await captureBothViewports(page, 'e2e-row-drawer-gap');

    // 切到件重明细：只发起一次严格 rowScope 查询（仓库+货主+商品+批号 A+等级 优等品），不含旧过滤字段。
    const bucketResponse = page.waitForResponse((response) => new URL(response.url()).pathname === BUCKETS_PATH);
    await page.getByRole('tab', { name: '件重明细' }).click();
    const response = await bucketResponse;
    const bucketData = stockBucketListSchema.parse((await response.json()).data);
    const requestUrl = new URL(response.url());
    expect(parseRowScope(requestUrl)).toEqual({
      warehouseCode: fx.warehouse.code,
      ownerCode: 'DEMO-SUPPLIER',
      productCode: fx.main.code,
      batchNo: 'A',
      grade: '优等品',
    });
    expect([...requestUrl.searchParams.keys()].sort()).toEqual(['direction', 'page', 'pageSize', 'rowScope', 'sortBy']);
    expect(bucketData.total).toBe(1);
    expect(bucketData.items).toHaveLength(1);
    expect(bucketData.items[0]).toMatchObject({ batchNo: 'A', grade: '优等品', pieceWeightGrams: 305500, pieces: 2 });
    expect(bucketData.summary).toEqual({ pieces: 2, weightGrams: 611000 });
    await expect(page.getByTestId('stock-row-buckets-scope')).toContainText('批号：A');
    await expect(page.getByTestId('stock-row-buckets-scope')).toContainText('等级：优等品');
    await expect(page.getByTestId('stock-row-buckets-summary')).toHaveText('共 1 个桶 · 2 件 · 0.6110 吨');
    const drawerTable = page.getByTestId('stock-row-buckets-table');
    await expect(drawerTable.locator('tbody tr[data-row-key]')).toHaveCount(1);
    await expect(drawerTable).toContainText('305.5 kg');
    await expect(drawerTable).toContainText('优等品');
    await expect(drawerTable).not.toContainText('AB');
    await expect(drawerTable).not.toContainText('合格品');
    expect(bucketRequests).toHaveLength(1);
    // P25 T8 R-03：件重明细页签真实 1440×960 与 1280×800 双视口截图。
    await captureBothViewports(page, 'e2e-row-drawer-buckets');

    // 切回分仓核对再回件重明细：同一页签保留挂载与缓存，不再请求桶。
    await page.getByRole('tab', { name: '分仓核对' }).click();
    await expect(page.getByRole('tab', { name: '分仓核对' })).toHaveAttribute('aria-selected', 'true');
    await page.getByRole('tab', { name: '件重明细' }).click();
    await expect(page.getByTestId('stock-row-buckets-summary')).toHaveText('共 1 个桶 · 2 件 · 0.6110 吨');
    expect(bucketRequests).toHaveLength(1);
    // 修正原先把 1440 视口误命名成 drawer-1280 的问题：这里先切到真实 1280×800 再截图。
    await page.setViewportSize({ width: 1280, height: 800 });
    await expect.poll(() => page.evaluate(() => [innerWidth, innerHeight])).toEqual([1280, 800]);
    await page.screenshot({ path: '.local/evidence/p25/e2e-drawer-1280.png', fullPage: false, animations: 'disabled' });
    await page.setViewportSize({ width: 1440, height: 960 });
    await expect.poll(() => page.evaluate(() => [innerWidth, innerHeight])).toEqual([1440, 960]);

    // 关闭（Esc）：改写主表 URL 的请求为 0，URL 与行不变、焦点回触发按钮。
    const beforeUrl = page.url();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('stock-row-detail-drawer')).toHaveCount(0);
    await expect(trigger).toBeFocused();
    expect(page.url()).toBe(beforeUrl);
    await expect(rows(page)).toHaveCount(5);
    expect(bucketRequests).toHaveLength(1);
  } finally {
    if (fixture) await cleanupP25Fixture(fixture);
  }
});

test('P25 A05/A08 严格当前行：批号 A/AB 不串、无批号/无等级显式 null、件重按整数克；切换行无上一行占位', async ({ page }) => {
  let fixture: P25Fixture | undefined;
  try {
    fixture = await seedP25Fixture();
    const fx = fixture;
    await openStock(
      page,
      `/stock/query?owner=DEMO-SUPPLIER&productCode=${encodeURIComponent(fx.main.code)}&warehouseCodes=${fx.warehouse.code}&split=batch-grade&pageSize=50`,
    );
    const bucketRequests: URL[] = [];
    page.on('request', (request) => {
      const url = new URL(request.url());
      if (url.pathname === BUCKETS_PATH) bucketRequests.push(url);
    });

    // (AB, 优等品)：旧 LIKE 会命中 A/AB；严格 rowScope 精确等于 AB，只返回 1 桶 3 件 0.9165 吨。
    const rowAB = await splitRow(page, { batchNo: 'AB', grade: '优等品' });
    await expect(rowAB).toHaveCount(1);
    await chooseMoreAction(page, rowAB, '查看件重明细');
    await expect(page.getByTestId('stock-row-detail-drawer')).toBeVisible();
    await expect(page.getByRole('tab', { name: '件重明细' })).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByTestId('stock-row-buckets-summary')).toHaveText('共 1 个桶 · 3 件 · 0.9165 吨');
    expect(parseRowScope(bucketRequests[0]!)).toEqual({
      warehouseCode: fx.warehouse.code,
      ownerCode: 'DEMO-SUPPLIER',
      productCode: fx.main.code,
      batchNo: 'AB',
      grade: '优等品',
    });
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('stock-row-detail-drawer')).toHaveCount(0);
    await expect(rowAB.getByTestId('stock-row-more')).toBeFocused();

    // (未分批, 未分级)：rowScope 必须显式 null+null，不得省略为“不限”；只返回无批号无等级桶。
    const rowNone = await splitRow(page, { batchNo: '未分批', grade: '未分级' });
    await expect(rowNone).toHaveCount(1);
    await chooseMoreAction(page, rowNone, '查看件重明细');
    await expect(page.getByTestId('stock-row-buckets-summary')).toHaveText('共 1 个桶 · 5 件 · 1.2500 吨');
    const noneScope = parseRowScope(bucketRequests[1]!);
    expect(noneScope).toEqual({
      warehouseCode: fx.warehouse.code,
      ownerCode: 'DEMO-SUPPLIER',
      productCode: fx.main.code,
      batchNo: null,
      grade: null,
    });
    expect(Object.hasOwn(noneScope, 'batchNo')).toBe(true);
    expect(Object.hasOwn(noneScope, 'grade')).toBe(true);
    await expect(page.getByTestId('stock-row-buckets-table')).toContainText('250.0 kg');
    await expect(page.getByTestId('stock-row-buckets-table')).not.toContainText('AB');
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('stock-row-detail-drawer')).toHaveCount(0);

    // 切换行：延迟 (AB, 未分级) 的范围响应，期间必须加载态且不得短暂显示上一行桶数据。
    let release!: () => void;
    let held = false;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route('**/api/v1/stock/buckets?**', async (route) => {
      const scope = parseRowScope(new URL(route.request().url()));
      if (!held && scope.batchNo === 'AB' && scope.grade === null) {
        held = true;
        await gate;
      }
      await route.continue();
    });
    try {
      const rowABNone = await splitRow(page, { batchNo: 'AB', grade: '未分级' });
      await expect(rowABNone).toHaveCount(1);
      const responsePromise = page.waitForResponse((response) => {
        const url = new URL(response.url());
        return url.pathname === BUCKETS_PATH && JSON.parse(url.searchParams.get('rowScope') ?? '{}').grade === null;
      });
    await chooseMoreAction(page, rowABNone, '查看件重明细');
      await expect(page.getByTestId('stock-row-buckets-loading')).toHaveText('正在读取当前行件重明细…');
      await expect(page.getByTestId('stock-row-buckets-summary')).toHaveCount(0);
      await expect(page.getByTestId('stock-row-buckets-table').locator('tbody tr[data-row-key]')).toHaveCount(0);
      await expect(page.getByTestId('stock-row-buckets-table')).not.toContainText('250.0 kg');
      expect(held).toBe(true);
      release();
      const response = await responsePromise;
      const scope = parseRowScope(new URL(response.url()));
      expect(scope).toEqual({
        warehouseCode: fx.warehouse.code,
        ownerCode: 'DEMO-SUPPLIER',
        productCode: fx.main.code,
        batchNo: 'AB',
        grade: null,
      });
      const data = stockBucketListSchema.parse((await response.json()).data);
      expect(data.total).toBe(1);
      expect(data.summary).toEqual({ pieces: 1, weightGrams: 500000 });
      await expect(page.getByTestId('stock-row-buckets-summary')).toHaveText('共 1 个桶 · 1 件 · 0.5000 吨');
      await expect(page.getByTestId('stock-row-buckets-table')).toContainText('500.0 kg');
      await expect(page.getByTestId('stock-row-buckets-table')).toContainText('未分级');
      await expect(page.getByTestId('stock-row-buckets-table')).not.toContainText('250.0 kg');
    } finally {
      release();
      await page.unroute('**/api/v1/stock/buckets?**');
    }
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('stock-row-detail-drawer')).toHaveCount(0);

    // 按件重明细分行：rowScope 追加整数克 pieceWeightGrams（305500，不二次换算）。
    await openStock(
      page,
      `/stock/query?owner=DEMO-SUPPLIER&productCode=${encodeURIComponent(fx.main.code)}&warehouseCodes=${fx.warehouse.code}&split=bucket&pageSize=50`,
    );
    const bucketRow = await splitRow(page, { batchNo: 'AB', grade: '优等品', pieceWeightGrams: '305.5' });
    await expect(bucketRow).toHaveCount(1);
    const countBefore = bucketRequests.length;
    await chooseMoreAction(page, bucketRow, '查看件重明细');
    await expect(page.getByTestId('stock-row-buckets-summary')).toHaveText('共 1 个桶 · 3 件 · 0.9165 吨');
    const pieceScope = parseRowScope(bucketRequests[countBefore]!);
    expect(pieceScope).toEqual({
      warehouseCode: fx.warehouse.code,
      ownerCode: 'DEMO-SUPPLIER',
      productCode: fx.main.code,
      batchNo: 'AB',
      grade: '优等品',
      pieceWeightGrams: 305500,
    });
    expect(Number.isInteger(pieceScope.pieceWeightGrams)).toBe(true);
    await expect(page.getByTestId('stock-row-buckets-scope')).toContainText('单件重量：305.5 kg');
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('stock-row-detail-drawer')).toHaveCount(0);
    console.log('P25_E2E_A05_ROWSCOPES', JSON.stringify(bucketRequests.map((url) => parseRowScope(url))));
  } finally {
    if (fixture) await cleanupP25Fixture(fixture);
  }
});

test('P25 A07 rowScope API：精确批号/空值/件重/跨仓边界与旧 LIKE 语义不变，分页/排序/summary 同范围，非法 422', async ({ page }) => {
  let fixture: P25Fixture | undefined;
  try {
    fixture = await seedP25Fixture();
    const fx = fixture;
    const baseScope = { warehouseCode: fx.warehouse.code, ownerCode: 'DEMO-SUPPLIER', productCode: fx.main.code };
    const bucketUrl = (scope: object | undefined, extra: Record<string, string | number> = {}) => {
      const params = new URLSearchParams();
      if (scope) params.set('rowScope', JSON.stringify(scope));
      for (const [key, value] of Object.entries(extra)) params.set(key, String(value));
      return `/api/v1/stock/buckets?${params.toString()}`;
    };
    const fetchBuckets = async (scope: object | undefined, extra: Record<string, string | number> = {}) => {
      const response = await page.request.get(bucketUrl(scope, extra));
      expect(response.status()).toBe(200);
      return stockBucketListSchema.parse((await response.json()).data);
    };
    const describe = (data: ReturnType<typeof stockBucketListSchema.parse>) =>
      data.items.map((item) => [item.batchNo, item.grade, item.pieceWeightGrams, item.pieces]);

    // 基础范围：严格当前仓+货主+商品 → 5 桶 15 件 4.4995 吨（不含第二仓 7 件）。
    const base = await fetchBuckets(baseScope, { pageSize: 50 });
    expect(base.total).toBe(5);
    expect(base.items).toHaveLength(5);
    expect(base.summary).toEqual({ pieces: 15, weightGrams: 4_499_500 });
    expect(base.items.every((item) => item.warehouseCode === fx.warehouse.code)).toBe(true);
    expect(base.items.every((item) => item.ownerCode === 'DEMO-SUPPLIER' && item.productCode === fx.main.code)).toBe(true);
    expect(base.items.some((item) => item.warehouseCode === fx.otherWarehouse.code)).toBe(false);

    // 批号 A vs AB 子串碰撞：A 只返回 2 桶（优等 2 件 + 合格 4 件），绝不包含 AB。
    const batchA = await fetchBuckets({ ...baseScope, batchNo: 'A' }, { pageSize: 50 });
    expect(batchA.total).toBe(2);
    expect(batchA.summary).toEqual({ pieces: 6, weightGrams: 1_833_000 });
    expect(batchA.items.every((item) => item.batchNo === 'A')).toBe(true);
    expect(batchA.items.some((item) => item.batchNo === 'AB')).toBe(false);
    const batchAB = await fetchBuckets({ ...baseScope, batchNo: 'AB' }, { pageSize: 50 });
    expect(batchAB.total).toBe(2);
    expect(batchAB.summary).toEqual({ pieces: 4, weightGrams: 1_416_500 });
    expect(batchAB.items.every((item) => item.batchNo === 'AB')).toBe(true);

    // 无批号：batchNo:null 按 b.batch_id IS NULL，只返回无批号 1 桶 5 件。
    const noBatch = await fetchBuckets({ ...baseScope, batchNo: null }, { pageSize: 50 });
    expect(noBatch.total).toBe(1);
    expect(noBatch.summary).toEqual({ pieces: 5, weightGrams: 1_250_000 });
    expect(noBatch.items.every((item) => item.batchNo === null && item.batchId === null)).toBe(true);

    // 无等级：grade:null 只返回空等级 2 桶（无批号 5 件 + AB 1 件）；grade 缺席才是不限。
    const noGrade = await fetchBuckets({ ...baseScope, grade: null }, { pageSize: 50 });
    expect(noGrade.total).toBe(2);
    expect(noGrade.summary).toEqual({ pieces: 6, weightGrams: 1_750_000 });
    expect(noGrade.items.every((item) => item.grade === null)).toBe(true);
    const grade = await fetchBuckets({ ...baseScope, grade: '优等品' }, { pageSize: 50 });
    expect(grade.total).toBe(2);
    expect(grade.summary).toEqual({ pieces: 5, weightGrams: 1_527_500 });
    expect(grade.items.every((item) => item.grade === '优等品')).toBe(true);
    const omitted = await fetchBuckets({ ...baseScope }, { pageSize: 50 });
    expect(omitted.total).toBe(base.total);

    // 单件重量整数克精确等值。
    const piece = await fetchBuckets({ ...baseScope, pieceWeightGrams: 305500 }, { pageSize: 50 });
    expect(piece.total).toBe(3);
    expect(piece.summary).toEqual({ pieces: 9, weightGrams: 2_749_500 });
    expect(piece.items.every((item) => item.pieceWeightGrams === 305500)).toBe(true);
    const pieceOther = await fetchBuckets({ ...baseScope, pieceWeightGrams: 305600 }, { pageSize: 50 });
    expect(pieceOther.total).toBe(0);
    expect(pieceOther.items).toEqual([]);
    expect(pieceOther.summary).toEqual({ pieces: 0, weightGrams: 0 });

    // 组合 AND：batchNo A + grade 优等品 → 唯一 1 桶 2 件 0.6110 吨。
    const combined = await fetchBuckets({ ...baseScope, batchNo: 'A', grade: '优等品' }, { pageSize: 50 });
    expect(combined.total).toBe(1);
    expect(describe(combined)).toEqual([['A', '优等品', 305500, 2]]);
    expect(combined.summary).toEqual({ pieces: 2, weightGrams: 611000 });
    const emptyScope = await fetchBuckets({ ...baseScope, batchNo: 'NO-SUCH', grade: '优等品' }, { pageSize: 50 });
    expect(emptyScope.total).toBe(0);
    expect(emptyScope.items).toEqual([]);

    // 跨仓不混入：第二仓范围只返回该仓 1 桶 7 件。
    const otherWh = await fetchBuckets({ ...baseScope, warehouseCode: fx.otherWarehouse.code }, { pageSize: 50 });
    expect(otherWh.total).toBe(1);
    expect(otherWh.summary).toEqual({ pieces: 7, weightGrams: 2_138_500 });
    expect(otherWh.items[0]).toMatchObject({ warehouseCode: fx.otherWarehouse.code, batchNo: 'A', pieces: 7 });

    // 旧参数语义不变：batchNo=A 仍为包含匹配（命中 A 与 AB 共 4 桶），未传 rowScope 路径保持旧口径。
    const legacy = await fetchBuckets(undefined, {
      owner: 'DEMO-SUPPLIER',
      productCode: fx.main.code,
      warehouseCodes: fx.warehouse.code,
      batchNo: 'A',
      pageSize: 50,
    });
    expect(legacy.total).toBe(4);
    expect(legacy.items.map((item) => item.batchNo).sort()).toEqual(['A', 'A', 'AB', 'AB']);
    expect(legacy.summary).toEqual({ pieces: 10, weightGrams: 3_249_500 });

    // 分页/排序/total/summary 同一范围：按件数降序逐页取完，与全量一致。
    const pageSize = 2;
    const collected: string[] = [];
    const pieceOrder: number[] = [];
    for (let pageNo = 1; pageNo <= 3; pageNo += 1) {
      const paged = await fetchBuckets(baseScope, { page: pageNo, pageSize, sortBy: 'pieces', direction: 'desc' });
      expect(paged.total).toBe(5);
      expect(paged.summary).toEqual(base.summary);
      expect(paged.page).toBe(pageNo);
      expect(paged.pageSize).toBe(pageSize);
      for (const item of paged.items) {
        collected.push(item.id);
        pieceOrder.push(item.pieces);
      }
    }
    expect(new Set(collected).size).toBe(5);
    expect([...collectionIds(base)].sort()).toEqual([...collected].sort());
    expect(pieceOrder).toEqual([...pieceOrder].sort((left, right) => right - left));

    // 严格校验：未知键/非法 JSON/数组/重复参数 → 422，无部分结果、不回显输入。
    const invalidRaw: string[] = [
      JSON.stringify({ ...baseScope, unknownKey: 'x' }),
      '{bad json',
      JSON.stringify([baseScope]),
      '',
    ];
    for (const raw of invalidRaw) {
      const response = await page.request.get(`/api/v1/stock/buckets?rowScope=${encodeURIComponent(raw)}`);
      expect(response.status(), `非法 rowScope 应 422: ${raw}`).toBe(422);
      const body = (await response.json()) as {
        code?: string;
        message?: string;
        data?: { fields?: Array<{ path?: unknown[] }>; items?: unknown };
      };
      expect(body.code).toBe('VALIDATION_ERROR');
      expect(body.message).toBe('提交内容或格式不正确');
      // 现有错误中间件在 data.fields 给出校验字段；无部分结果、不回显输入值。
      expect(body.data?.fields?.some((field) => field.path?.includes('rowScope'))).toBe(true);
      expect(body.data?.items).toBeUndefined();
      expect(JSON.stringify(body.data)).not.toContain(fx.main.name);
    }
    const params = new URLSearchParams();
    params.append('rowScope', JSON.stringify(baseScope));
    params.append('rowScope', JSON.stringify(baseScope));
    params.set('pageSize', '50');
    const duplicate = await page.request.get(`/api/v1/stock/buckets?${params.toString()}`);
    expect(duplicate.status()).toBe(422);
    // 传入合法 rowScope 同时带既有批次参数：全部 AND（旧 batchNo=AB 包含 + 新 batchNo=A 精确 → 0）。
    const andOld = await fetchBuckets({ ...baseScope, batchNo: 'A' }, { batchNo: 'AB', pageSize: 50 });
    expect(andOld.total).toBe(0);
    expect(andOld.items).toEqual([]);
    console.log(
      'P25_E2E_A07',
      JSON.stringify({
        base: { total: base.total, summary: base.summary },
        batchA: { total: batchA.total, rows: describe(batchA) },
        noBatch: describe(noBatch),
        noGrade: describe(noGrade),
        piece: describe(piece),
        legacy: { total: legacy.total, rows: describe(legacy) },
        invalidCount: invalidRaw.length + 1,
      }),
    );
  } finally {
    if (fixture) await cleanupP25Fixture(fixture);
  }
});

function collectionIds(data: ReturnType<typeof stockBucketListSchema.parse>): string[] {
  return data.items.map((item) => item.id);
}

test('P25 A06 打开/切页签/关闭不改主表：URL、滚动、勾选、展开行保持，Esc 回焦触发按钮', async ({ page }) => {
  let fixture: P25Fixture | undefined;
  let extra: P25AggregateScope | undefined;
  try {
    fixture = await seedP25Fixture();
    const fx = fixture;
    // T20：限定到夹具两仓（桶主商品所在仓 4 行 + 12 条聚合补充行 = 16 行），不依赖全库默认第 1 页。
    extra = await seedP25AggregateScope(12, 'P25AG');
    await openStock(page, `/stock/query?warehouseCodes=${fx.warehouse.code},${extra.warehouse.code}&pageSize=50`);
    const initialRowCount = await rows(page).count();
    expect(initialRowCount).toBe(16);
    const totalLabel = await page.getByTestId('stock-filter-total').innerText();

    // 勾选第一行、展开第二行、把表体滚到 160。
    const firstRow = rows(page).first();
    await firstRow.locator('input[type="checkbox"]').check();
    await expect(page.getByTestId('stock-selection-bar')).toContainText('已选择 1 条');
    await rows(page).nth(1).getByRole('button', { name: '展开最近流水' }).click();
    await expect(page.locator('.ant-table-expanded-row')).toHaveCount(1);
    await listBody(page).evaluate((body) => {
      body.scrollTop = 160;
      body.dispatchEvent(new Event('scroll', { bubbles: true }));
    });
    const before = await page.evaluate(() => ({
      scrollTop: (document.querySelector('[data-testid="stock-table-shell"] .ant-table-body') as HTMLElement).scrollTop,
      href: location.href,
    }));
    expect(before.scrollTop).toBeGreaterThanOrEqual(160);
    expect(before.href).not.toContain('rowScope');

    // 目标行：主仓内的 P25 主商品（有实桶）。
    const targetRow = rows(page).filter({ hasText: fx.main.name }).filter({ hasText: fx.warehouse.name });
    await expect(targetRow).toHaveCount(1);
    const checkTrigger = targetRow.getByRole('button', { name: '核对', exact: true });
    const gapResponse = page.waitForResponse((response) => {
      const url = new URL(response.url());
      return url.pathname === LIST_PATH && url.searchParams.get('pageSize') === '200';
    });
    await checkTrigger.dispatchEvent('click');
    await gapResponse;
    await expect(page.getByTestId('stock-row-detail-drawer')).toBeVisible();
    await expect(page.getByTestId('stock-gap-drawer')).toBeVisible();

    const during = await page.evaluate(() => ({
      scrollTop: (document.querySelector('[data-testid="stock-table-shell"] .ant-table-body') as HTMLElement).scrollTop,
      href: location.href,
    }));
    expect(during.href).toBe(before.href);
    expect(Math.abs(during.scrollTop - before.scrollTop)).toBeLessThanOrEqual(2);
    await expect(firstRow.locator('input[type="checkbox"]')).toBeChecked();
    await expect(page.getByTestId('stock-selection-bar')).toContainText('已选择 1 条');
    await expect(page.locator('.ant-table-expanded-row')).toHaveCount(1);
    await expect(page.getByTestId('stock-filter-total')).toHaveText(totalLabel);

    // 切到件重明细加载当前行桶：仍不改主表。
    const bucketResponse = page.waitForResponse((response) => new URL(response.url()).pathname === BUCKETS_PATH);
    await page.getByRole('tab', { name: '件重明细' }).click();
    await bucketResponse;
    await expect(page.getByTestId('stock-row-buckets-summary')).toContainText('个桶');
    expect(await page.evaluate(() => location.href)).toBe(before.href);
    const afterTab = await page.evaluate(
      () => (document.querySelector('[data-testid="stock-table-shell"] .ant-table-body') as HTMLElement).scrollTop,
    );
    expect(Math.abs(afterTab - before.scrollTop)).toBeLessThanOrEqual(2);

    // Esc 关闭：状态保持、回焦“核对”按钮。
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('stock-row-detail-drawer')).toHaveCount(0);
    await expect(checkTrigger).toBeFocused();
    const after = await page.evaluate(() => ({
      scrollTop: (document.querySelector('[data-testid="stock-table-shell"] .ant-table-body') as HTMLElement).scrollTop,
      href: location.href,
    }));
    expect(after.href).toBe(before.href);
    expect(Math.abs(after.scrollTop - before.scrollTop)).toBeLessThanOrEqual(2);
    await expect(firstRow.locator('input[type="checkbox"]')).toBeChecked();
    await expect(page.locator('.ant-table-expanded-row')).toHaveCount(1);
    await expect(rows(page)).toHaveCount(initialRowCount);
    await expect(page.getByTestId('stock-filter-total')).toHaveText(totalLabel);
  } finally {
    if (fixture) await cleanupP25Fixture(fixture);
    if (extra) await cleanupP25AggregateScope(extra);
  }
});

test('P25 A06 仅主动“选择此款全部匹配仓库”改变主表：目标 owner/product、清仓库/split/view/planGap、回第1页、保留其余筛选', async ({ page }) => {
  let fixture: P25Fixture | undefined;
  try {
    fixture = await seedP25Fixture();
    const fx = fixture;
    const url =
      `/stock/query?warehouseCodes=${fx.warehouse.code}&batchNo=A&grade=${encodeURIComponent('优等品')}` +
      `&split=batch-grade&view=rows&page=1&pageSize=20&keyword=${encodeURIComponent('P25')}`;
    await openStock(page, url);
    const targetRow = await splitRow(page, { batchNo: 'A', grade: '优等品' });
    await expect(targetRow).toHaveCount(1);
    await expect(rows(page).filter({ hasText: fx.main.name })).toHaveCount(1);
    const before = page.url();

    await openRowDetailByCheck(page, targetRow);
    // 打开抽屉不改主表；点主动按钮前 URL 原样。
    await expect(page.getByRole('tab', { name: '分仓核对' })).toHaveAttribute('aria-selected', 'true');
    expect(page.url()).toBe(before);
    const appliedPromise = page.waitForResponse((response) => {
      const request = new URL(response.url());
      return (
        request.pathname === LIST_PATH &&
        request.searchParams.get('owner') === 'DEMO-SUPPLIER' &&
        request.searchParams.get('productCode') === fx.main.code
      );
    });
    await page.getByTestId('stock-gap-drawer').getByRole('button', { name: '选择此款全部匹配仓库', exact: true }).click();
    const applied = webStockQueryListSchema.parse((await (await appliedPromise).json()).data);

    await expect(page.getByTestId('stock-row-detail-drawer')).toHaveCount(0);
    const after = new URL(page.url());
    expect(after.searchParams.get('owner')).toBe('DEMO-SUPPLIER');
    expect(after.searchParams.get('productCode')).toBe(fx.main.code);
    expect(after.searchParams.get('warehouseCodes')).toBeNull();
    expect(after.searchParams.get('warehouse')).toBeNull();
    expect(after.searchParams.get('split')).toBeNull();
    expect(after.searchParams.get('view')).toBeNull();
    expect(after.searchParams.get('planGap')).toBeNull();
    expect([null, '1']).toContain(after.searchParams.get('page'));
    expect(after.searchParams.get('pageSize')).toBe('20');
    // 其它未在 patch 中的筛选保留。
    expect(after.searchParams.get('batchNo')).toBe('A');
    expect(after.searchParams.get('grade')).toBe('优等品');
    expect(after.searchParams.get('keyword')).toBe('P25');
    // 新结果只含目标 owner/product；可自然跨筛选外仓库（原仓库筛选已清）。
    expect(applied.items.length).toBeGreaterThan(0);
    expect(applied.items.every((item) => item.ownerCode === 'DEMO-SUPPLIER' && item.productCode === fx.main.code)).toBe(true);
    const warehouses = new Set(applied.items.map((item) => item.warehouseCode));
    expect(warehouses.has(fx.warehouse.code)).toBe(true);
    expect(warehouses.has(fx.otherWarehouse.code)).toBe(true);
    await expect(rows(page)).toHaveCount(applied.items.length);
    await expect(page.getByTestId('stock-list')).toContainText(fx.main.name);
    await expect(page.getByTestId('stock-filter-total')).toHaveText(`当前筛选合计（全部 ${applied.total} 条）`);
  } finally {
    if (fixture) await cleanupP25Fixture(fixture);
  }
});

test('P25 A09 汇总标签同响应；筛选范围变化延迟响应不混旧结果，失败保留条件可重试，空/有效0/加载可辨', async ({ page }) => {
  // 分页/排序保留旧表 + 明确 busy；筛选范围变化必须清旧 summary/rows/footer。
  const pageRows = await seedP25PageRows(25);
  try {
    // 合法页大小仅 20/50/100/200；T20：限定到独立货主的 25 行夹具（DEMO-WH 合成仓库），
    // 既有分页/排序/延迟/失败/空断言不受全库前导遗留数据影响，且仓库 facet 在该货主范围内始终可见。
    const scopedUrl = `/stock/query?owner=${encodeURIComponent(pageRows.ownerCode)}&pageSize=20`;
    const initial = await openStock(page, scopedUrl);
    expect(initial.data.total).toBeGreaterThan(20);
    expect(initial.data.items).toHaveLength(20);
    await expect(page.getByTestId('stock-filter-total')).toHaveText(`当前筛选合计（全部 ${initial.data.total} 条）`);
    await expect(summaryField(page, 'productName')).toHaveText('当前页合计（本页 20 条）');

  // 1) 翻页：延迟第 2 页，旧表保留 + busy 明确，不展示为新结果。
  const beforeKeys = await rows(page).evaluateAll((nodes) => nodes.map((node) => node.getAttribute('data-row-key')));
  let releasePage!: () => void;
  let pageHeld = false;
  const pageGate = new Promise<void>((resolve) => {
    releasePage = resolve;
  });
  await page.route('**/api/v1/web/lists/stock?**', async (route) => {
    const url = new URL(route.request().url());
    if (!pageHeld && url.searchParams.get('page') === '2') {
      pageHeld = true;
      await pageGate;
    }
    await route.continue();
  });
  try {
    const page2Response = page.waitForResponse(
      (response) => new URL(response.url()).pathname === LIST_PATH && new URL(response.url()).searchParams.get('page') === '2',
    );
    await page.getByTestId('stock-list').locator('.ant-pagination-next button').click();
    await expect(page.getByRole('status', { name: '正在更新列表，暂显示上次结果', exact: true })).toBeVisible();
    expect(await rows(page).evaluateAll((nodes) => nodes.map((node) => node.getAttribute('data-row-key')))).toEqual(beforeKeys);
    await expect(page.getByTestId('stock-filter-total')).toHaveText(`当前筛选合计（全部 ${initial.data.total} 条）`);
    releasePage();
    const page2 = webStockQueryListSchema.parse((await (await page2Response).json()).data);
    expect(page2.page).toBe(2);
    await expect(rows(page)).toHaveCount(page2.items.length);
    const afterKeys = await rows(page).evaluateAll((nodes) => nodes.map((node) => node.getAttribute('data-row-key')));
    expect(afterKeys).not.toEqual(beforeKeys);
    expect(new URL(page.url()).searchParams.get('page')).toBe('2');
    await expect(page.getByRole('status', { name: '正在更新列表，暂显示上次结果', exact: true })).toHaveCount(0);
    await expect(summaryField(page, 'productName')).toHaveText(`当前页合计（本页 ${page2.items.length} 条）`);
  } finally {
    releasePage();
    await page.unroute('**/api/v1/web/lists/stock?**');
  }

  // 2) 排序：延迟 weightGrams 升序请求，旧表 + busy，返回后按新顺序展示。
  let releaseSort!: () => void;
  let sortHeld = false;
  const sortGate = new Promise<void>((resolve) => {
    releaseSort = resolve;
  });
  await page.route('**/api/v1/web/lists/stock?**', async (route) => {
    const url = new URL(route.request().url());
    if (!sortHeld && url.searchParams.get('sortBy') === 'weightGrams') {
      sortHeld = true;
      await sortGate;
    }
    await route.continue();
  });
  try {
    const keysBeforeSort = await rows(page).evaluateAll((nodes) => nodes.map((node) => node.getAttribute('data-row-key')));
    const sortResponse = page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname === LIST_PATH && new URL(response.url()).searchParams.get('sortBy') === 'weightGrams',
    );
    await page.getByRole('columnheader', { name: '重量（吨，合计）', exact: true }).click();
    await expect(page.getByRole('status', { name: '正在更新列表，暂显示上次结果', exact: true })).toBeVisible();
    expect(await rows(page).evaluateAll((nodes) => nodes.map((node) => node.getAttribute('data-row-key')))).toEqual(keysBeforeSort);
    releaseSort();
    const sorted = webStockQueryListSchema.parse((await (await sortResponse).json()).data);
    expect(new URL(page.url()).searchParams.get('sortBy')).toBe('weightGrams');
    expect(sorted.items.map((item) => item.weightGrams)).toEqual([...sorted.items.map((item) => item.weightGrams)].sort((a, b) => a - b));
    await expect(rows(page)).toHaveCount(sorted.items.length);
    const weights = await rows(page)
      .getByTestId('stock-row-tonnes')
      .evaluateAll((nodes) => nodes.map((node) => Number((node.textContent ?? '').replace(/,/g, ''))));
    expect(weights).toEqual([...weights].sort((a, b) => a - b));
  } finally {
    releaseSort();
    await page.unroute('**/api/v1/web/lists/stock?**');
  }

  // 3) 筛选范围变化（仓库快捷条选中“合成仓库”DEMO-WH）：延迟响应时不显示旧 summary/总数/行/表底。
  await openStock(page, scopedUrl);
  const oldTop = await page.getByTestId('stock-filter-total').innerText();
  let releaseScope!: () => void;
  let scopeHeld = false;
  const scopeGate = new Promise<void>((resolve) => {
    releaseScope = resolve;
  });
  await page.route('**/api/v1/web/lists/stock?**', async (route) => {
    const url = new URL(route.request().url());
    if (!scopeHeld && url.searchParams.get('warehouseCodes') === 'DEMO-WH') {
      scopeHeld = true;
      await scopeGate;
    }
    await route.continue();
  });
  try {
    const facet = page.getByTestId('stock-warehouse-bar').getByTestId('stock-warehouse-facet').filter({ hasText: '合成仓库' });
    const scopeResponse = page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname === LIST_PATH && new URL(response.url()).searchParams.get('warehouseCodes') === 'DEMO-WH',
    );
    await expect(facet.first()).toBeVisible();
    await facet.first().click();
    await expect.poll(() => new URL(page.url()).searchParams.get('warehouseCodes')).toBe('DEMO-WH');
    await expect(page.getByTestId('stock-summary-loading')).toHaveText('正在按当前筛选重新统计…');
    await expect(page.getByTestId('stock-summary-loading')).toBeVisible();
    await expect(page.getByTestId('stock-filter-total')).toHaveCount(0);
    await expect(page.getByTestId('stock-density-summary')).toHaveCount(0);
    await expect(page.getByTestId('list-skeleton')).toBeVisible();
    await expect(page.getByRole('status', { name: '正在查询列表', exact: true })).toBeVisible();
    await expect(page.locator('[data-summary-field="productName"]')).toHaveCount(0);
    await expect(rows(page)).toHaveCount(0);
    await expect(page.getByText(oldTop, { exact: true })).toHaveCount(0);
    // P25 T8 R-03：筛选范围加载态真实 1440×960 与 1280×800 双视口证据。
    await captureBothViewports(page, 'e2e-scope-loading');
    expect(scopeHeld).toBe(true);
    releaseScope();
    const scoped = webStockQueryListSchema.parse((await (await scopeResponse).json()).data);
    expect(scoped.items.every((item) => item.warehouseCode === 'DEMO-WH')).toBe(true);
    await expect(page.getByTestId('stock-summary-loading')).toHaveCount(0);
    await expect(page.getByTestId('stock-filter-total')).toHaveText(`当前筛选合计（全部 ${scoped.total} 条）`);
    await expect(summaryField(page, 'productName')).toHaveText(`当前页合计（本页 ${scoped.items.length} 条）`);
    await expect(rows(page)).toHaveCount(scoped.items.length);
    await expect(page.getByTestId('list-skeleton')).toHaveCount(0);
  } finally {
    releaseScope();
    await page.unroute('**/api/v1/web/lists/stock?**');
  }

  // 4) 失败：新筛选请求 500 → 不展示旧 summary/行；条件保留，可重试恢复。
  await openStock(page, scopedUrl);
  await page.route('**/api/v1/web/lists/stock?**', (route) => {
    const url = new URL(route.request().url());
    if (url.searchParams.get('warehouseCodes') === 'DEMO-WH') {
      return route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({ code: 'INTERNAL_ERROR', message: 'P25 验收失败注入', traceId: 'p25-failure', data: null }),
      });
    }
    return route.continue();
  });
  try {
    const retryFacet = page.getByTestId('stock-warehouse-bar').getByTestId('stock-warehouse-facet').filter({ hasText: '合成仓库' });
    await expect(retryFacet.first()).toBeVisible();
    await retryFacet.first().click();
    await expect(page.getByText('暂时无法读取', { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: /重\s*试/ })).toBeVisible();
    await expect(page.getByTestId('stock-density-summary')).toHaveCount(0);
    await expect(page.getByTestId('stock-filter-total')).toHaveCount(0);
    await expect(page.locator('[data-summary-field="productName"]')).toHaveCount(0);
    await expect(rows(page)).toHaveCount(0);
    expect(new URL(page.url()).searchParams.get('warehouseCodes')).toBe('DEMO-WH');
    // P25 T8 R-03：失败态真实 1440×960 与 1280×800 双视口证据。
    await captureBothViewports(page, 'e2e-scope-failed');
    await page.unroute('**/api/v1/web/lists/stock?**');
    const retryResponse = page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname === LIST_PATH && new URL(response.url()).searchParams.get('warehouseCodes') === 'DEMO-WH',
    );
    await page.getByRole('button', { name: /重\s*试/ }).click();
    const recovered = webStockQueryListSchema.parse((await (await retryResponse).json()).data);
    await expect(page.getByText('暂时无法读取', { exact: true })).toHaveCount(0);
    await expect(page.getByTestId('stock-filter-total')).toHaveText(`当前筛选合计（全部 ${recovered.total} 条）`);
    await expect(rows(page)).toHaveCount(recovered.items.length);
  } finally {
    await page.unroute('**/api/v1/web/lists/stock?**');
  }

  // 5) 合法空结果：0 条不是失败；空态、顶部 0 条、表底 0 条与缺值破折号可辨。
  const empty = await openStock(page, '/stock/query?productCode=NO-SUCH-P25-E2E');
  expect(empty.data.total).toBe(0);
  expect(empty.data.items).toEqual([]);
  await expect(page.getByText('未找到该商品', { exact: true })).toBeVisible();
  await expect(page.getByTestId('stock-summary-loading')).toHaveCount(0);
  await expect(page.getByTestId('stock-filter-total')).toHaveText('当前筛选合计（全部 0 条）');
  await expect(summaryField(page, 'productName')).toHaveText('当前页合计（本页 0 条）');
  await expect(summaryField(page, 'packages')).toHaveText('—');
  await expect(page.getByText('暂时无法读取', { exact: true })).toHaveCount(0);
  await expect(rows(page)).toHaveCount(0);
  // P25 T8 R-03：合法空态真实 1440×960 与 1280×800 双视口证据。
  await captureBothViewports(page, 'e2e-empty');
  } finally {
    await cleanupP25PageRows(pageRows);
  }
});

test('P25 A11 既有入口回归：行内仅核对为文字主操作，其余在更多；全量桶层视图与全量流水入口保留', async ({ page }) => {
  let fixture: P25Fixture | undefined;
  try {
  // 隔离运行本 spec 时种子库默认只有聚合库存；写入桶夹具以验证全量桶层视图确实有行可核对。
  fixture = await seedP25Fixture();
  const { data } = await openStock(page, '/stock/query?pageSize=20&layer=all');
  const target = data.items.find((item) => item.bucket.pieces > 0) ?? data.items[0]!;
  const row = await rowForItem(page, target);
  await expect(row.getByRole('button', { name: '核对', exact: true })).toHaveCount(1);
  await expect(row.getByRole('button', { name: '调整库存', exact: true })).toHaveCount(0);
  await expect(row.getByRole('button', { name: /^查看件重明细/ })).toHaveCount(0);
  await expect(row.getByRole('button', { name: '更新粗位置', exact: true })).toHaveCount(0);
  await expect(row.getByTestId('stock-row-more')).toBeVisible();
  await row.getByTestId('stock-row-more').click();
  const menu = page.locator('.ant-dropdown:not(.ant-dropdown-hidden) .ant-dropdown-menu');
  await expect(menu.getByRole('menuitem', { name: '详情', exact: true })).toBeVisible();
  await expect(menu.getByRole('menuitem', { name: '加入已选', exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  // 图例/统计与“查看全部流水”入口仍在结果工具栏。
  const allMovements = page.getByTestId('stock-all-movements');
  await expect(allMovements).toBeVisible();
  await expect(allMovements).toHaveAttribute('href', /^\/reports\/stock-ledger/);
  await expect(page.getByTestId('stock-density-summary')).toBeVisible();
  // P25 T8：A11 标题与断言对齐——真正切到全量桶层视图，确认桶表与管理员行内桶级操作仍在（非仅主表行）。
  const bucketResponse = page.waitForResponse((response) => new URL(response.url()).pathname === BUCKETS_PATH);
  await page.getByRole('radiogroup', { name: '库存计量方式视图' }).getByText('按件重登记', { exact: true }).click();
  await bucketResponse;
  await expect(page).toHaveURL(/layer=bucket/);
  await expect(page.getByTestId('stock-bucket-layer')).toBeVisible();
  const bucketRows = page.getByTestId('stock-bucket-table').locator('tbody tr[data-row-key]');
  await expect(bucketRows.first()).toBeVisible();
  await expect(bucketRows.first().getByRole('button', { name: '更新粗位置', exact: true })).toBeVisible();
  await expect(bucketRows.first().getByRole('button', { name: '调整件数', exact: true })).toBeVisible();
  } finally {
    if (fixture) await cleanupP25Fixture(fixture);
  }
});

test('P25-11 分行行不可展开且无 /stock/peek 422；split 更多无更新粗位置，全量桶层与行抽屉桶级粗位置入口保留', async ({
  page,
}) => {
  let fixture: P25Fixture | undefined;
  try {
    fixture = await seedP25Fixture();
    const fx = fixture;
    const peekResponses: { status: number; url: string }[] = [];
    page.on('response', (response) => {
      if (new URL(response.url()).pathname === '/api/v1/stock/peek') {
        peekResponses.push({ status: response.status(), url: response.url() });
      }
    });

    // layer=all + split=batch-grade：同仓/同货主/同商品 5 个分行行，显式开启粗位置列。
    const { data } = await openStock(
      page,
      `/stock/query?owner=DEMO-SUPPLIER&productCode=${encodeURIComponent(fx.main.code)}&warehouseCodes=${fx.warehouse.code}&layer=all&split=batch-grade&show=rough&pageSize=50`,
    );
    await expect(rows(page)).toHaveCount(5);
    expect(
      data.items.every(
        (item) =>
          item.warehouseCode === fx.warehouse.code &&
          item.ownerCode === 'DEMO-SUPPLIER' &&
          item.productCode === fx.main.code &&
          item.inventoryLayer === 'bucket',
      ),
    ).toBe(true);
    await expect(page.getByRole('columnheader', { name: '区域', exact: true })).toBeVisible();
    await expect(page.getByRole('columnheader', { name: '包装特征', exact: true })).toBeVisible();

    // 全部 5 个 split 行展开按钮禁用；强制触发点击也不出现展开行、不请求 /stock/peek（无 422、无错误告警/流水）。
    for (let index = 0; index < 5; index += 1) {
      const expand = rows(page).nth(index).getByRole('button', { name: '展开最近流水', exact: true });
      await expect(expand).toBeVisible();
      await expect(expand).toBeDisabled();
      await expand.dispatchEvent('click');
    }
    await expect(page.locator('.ant-table-expanded-row:visible')).toHaveCount(0);
    await expect(page.locator('.ant-table-expanded-row')).toHaveCount(0);
    expect(peekResponses).toHaveLength(0);
    expect(peekResponses.filter((item) => item.status >= 400)).toHaveLength(0);
    await expect(page.getByText('暂时无法读取', { exact: true })).toHaveCount(0);
    await expect(page.getByText('该商品暂无流水', { exact: true })).toHaveCount(0);

    // split 行「更多」菜单：无“更新粗位置”（聚合层目标）、无“调整库存”；保留“查看件重明细”行抽屉入口。
    for (let index = 0; index < 5; index += 1) {
      await rows(page).nth(index).getByTestId('stock-row-more').click();
      const menu = page.locator('.ant-dropdown:not(.ant-dropdown-hidden) .ant-dropdown-menu');
      await expect(menu.getByRole('menuitem', { name: '查看件重明细', exact: true })).toBeVisible();
      await expect(menu.getByRole('menuitem', { name: '更新粗位置', exact: true })).toHaveCount(0);
      await expect(menu.getByRole('menuitem', { name: '调整库存', exact: true })).toHaveCount(0);
      await page.keyboard.press('Escape');
      await expect(page.locator('.ant-dropdown:not(.ant-dropdown-hidden)')).toHaveCount(0);
    }

    // 行级件重明细抽屉仍可打开，且管理员桶级操作“更新粗位置/调整件数”保留（本次只打开不保存）。
    const targetRow = await splitRow(page, { batchNo: 'A', grade: '优等品' });
    await chooseMoreAction(page, targetRow, '查看件重明细');
    await expect(page.getByTestId('stock-row-buckets-summary')).toHaveText('共 1 个桶 · 2 件 · 0.6110 吨');
    await expect(page.getByTestId('stock-row-bucket-rough')).toBeVisible();
    await expect(page.getByTestId('stock-row-bucket-adjust')).toBeVisible();
    await page.getByTestId('stock-row-bucket-rough').click();
    await expect(page.getByTestId('rough-location-target')).toContainText('按件重登记');
    await page.locator('.ant-drawer:visible').last().locator('.ant-drawer-close').click();
    await expect(page.getByTestId('rough-location-target')).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('stock-row-detail-drawer')).toHaveCount(0);

    // 全量桶层视图仍保留管理员行内“更新粗位置/调整件数”，可打开桶级粗位置抽屉。
    const bucketListResponse = page.waitForResponse((response) => new URL(response.url()).pathname === BUCKETS_PATH);
    await page.goto(
      `/stock/query?layer=bucket&owner=DEMO-SUPPLIER&productCode=${encodeURIComponent(fx.main.code)}&warehouseCodes=${fx.warehouse.code}&pageSize=50`,
    );
    await bucketListResponse;
    await expect(page.getByTestId('stock-bucket-layer')).toBeVisible();
    const bucketRows = page.getByTestId('stock-bucket-table').locator('tbody tr[data-row-key]');
    await expect(bucketRows).toHaveCount(5);
    for (let index = 0; index < 5; index += 1) {
      await expect(bucketRows.nth(index).getByRole('button', { name: '更新粗位置', exact: true })).toBeVisible();
      await expect(bucketRows.nth(index).getByRole('button', { name: '调整件数', exact: true })).toBeVisible();
    }
    await bucketRows.first().getByRole('button', { name: '更新粗位置', exact: true }).click();
    await expect(page.getByTestId('rough-location-target')).toContainText('按件重登记');
    await page.locator('.ant-drawer:visible').last().locator('.ant-drawer-close').click();
    await expect(page.getByTestId('rough-location-target')).toHaveCount(0);
    // 全程无 /stock/peek（422 无从发生）。
    expect(peekResponses).toHaveLength(0);
    console.log('P25_E2E_T8_SPLIT', JSON.stringify({ splitRows: 5, peekResponses: peekResponses.length, bucketRows: 5 }));
  } finally {
    if (fixture) await cleanupP25Fixture(fixture);
  }
});

test('P25 operator 行抽屉桶级操作只读；admin 调整件数/更新粗位置可打开且取消不写', async ({ page }) => {
  let fixture: P25Fixture | undefined;
  try {
    fixture = await seedP25Fixture();
    const fx = fixture;
    const username = `p25-op-${fx.suffix}`;
    const origin = new URL(page.url()).origin;
    const created = await page.request.post('/api/v1/accounts', {
      headers: { Origin: origin },
      data: { username, displayName: '合成仓管员', password: 'Operator-password-123', role: 'operator' },
    });
    expect(created.status()).toBe(200);
    const stockUrl =
      `/stock/query?owner=DEMO-SUPPLIER&productCode=${encodeURIComponent(fx.main.code)}` +
      `&warehouseCodes=${fx.warehouse.code}&split=batch-grade&pageSize=50`;
    const writes: string[] = [];
    page.on('request', (request) => {
      const url = new URL(request.url());
      if (url.pathname.startsWith('/api/v1/stock/') && request.method() !== 'GET') {
        writes.push(`${request.method()} ${url.pathname}`);
      }
    });

    // operator：行抽屉件重明细可见，但桶级调整/粗位置写入口不存在。
    await page.context().clearCookies();
    await signInAs(page, username, 'Operator-password-123');
    await openStock(page, stockUrl);
    await expect(rows(page)).toHaveCount(5);
    const operatorRow = await splitRow(page, { batchNo: 'A', grade: '优等品' });
    await chooseMoreAction(page, operatorRow, '查看件重明细');
    await expect(page.getByTestId('stock-row-buckets-summary')).toHaveText('共 1 个桶 · 2 件 · 0.6110 吨');
    const drawerTable = page.getByTestId('stock-row-buckets-table');
    await expect(drawerTable.locator('tbody tr[data-row-key]')).toHaveCount(1);
    await expect(drawerTable.getByTestId('stock-row-bucket-adjust')).toHaveCount(0);
    await expect(drawerTable.getByTestId('stock-row-bucket-rough')).toHaveCount(0);
    await expect(drawerTable.getByRole('button', { name: '调整件数', exact: true })).toHaveCount(0);
    await expect(drawerTable.getByRole('button', { name: '更新粗位置', exact: true })).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('stock-row-detail-drawer')).toHaveCount(0);

    // admin：同一行抽屉出现调整件数/更新粗位置；分别打开并取消，零写请求。
    await page.context().clearCookies();
    await signInAs(page, 'owner', 'e2e-only-password');
    await openStock(page, stockUrl);
    await expect(rows(page)).toHaveCount(5);
    const adminRow = await splitRow(page, { batchNo: 'A', grade: '优等品' });
    await chooseMoreAction(page, adminRow, '查看件重明细');
    await expect(page.getByTestId('stock-row-buckets-summary')).toHaveText('共 1 个桶 · 2 件 · 0.6110 吨');
    const adjustButton = page.getByTestId('stock-row-bucket-adjust');
    const roughButton = page.getByTestId('stock-row-bucket-rough');
    await expect(adjustButton).toBeVisible();
    await expect(adjustButton).toHaveText('调整件数');
    await expect(roughButton).toBeVisible();
    await expect(roughButton).toHaveText('更新粗位置');

    await roughButton.click();
    await expect(page.getByTestId('rough-location-target')).toContainText('按件重登记');
    await page.locator('.ant-drawer:visible').last().locator('.ant-drawer-close').click();
    await expect(page.getByTestId('rough-location-target')).toHaveCount(0);
    await adjustButton.click();
    await expect(page.getByTestId('bucket-adjust-before')).toHaveText('2');
    await page.locator('.ant-drawer:visible').last().locator('.ant-drawer-close').click();
    await expect(page.getByTestId('bucket-adjust-before')).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('stock-row-detail-drawer')).toHaveCount(0);
    expect(writes).toEqual([]);
    console.log('P25_E2E_T8_ROLES', JSON.stringify({ operatorButtons: 0, adminButtons: ['调整件数', '更新粗位置'], writes }));
  } finally {
    if (fixture) await cleanupP25Fixture(fixture);
  }
});

test('P25 A06 真实 planGap=1 且 page=2 前置：主动应用清 planGap 并回到第 1 页', async ({ page }) => {
  let gaps: Awaited<ReturnType<typeof seedP25GapRows>> | undefined;
  try {
    gaps = await seedP25GapRows(21);
    // T20：限定到本夹具商品（21 条真实缺口行），全库若有更多缺口行也不会挤掉第 2 页夹具目标。
    const { data, requestUrl } = await openStock(
      page,
      `/stock/query?planGap=1&page=2&pageSize=20&keyword=${encodeURIComponent(`P25G${gaps.suffix}`)}`,
    );
    expect(requestUrl.searchParams.get('planGap')).toBe('1');
    expect(requestUrl.searchParams.get('page')).toBe('2');
    expect(data.page).toBe(2);
    expect(data.total).toBeGreaterThanOrEqual(21);
    expect(data.items.length).toBeGreaterThan(0);
    expect(data.items.every((item) => item.hasGap === true)).toBe(true);
    const target = data.items.find((item) => gaps!.codes.includes(item.productCode));
    expect(target, '第 2 页含本夹具真实缺口行').toBeTruthy();
    const targetRow = await rowForItem(page, target!);
    await expect(targetRow.getByTestId('stock-row-gap-inline')).toBeVisible();

    const { gapData } = await openRowDetailByCheck(page, targetRow);
    expect(gapData.items.every((item) => item.ownerCode === target!.ownerCode && item.productCode === target!.productCode)).toBe(true);
    expect(gapData.items.some((item) => item.warehouseCode === 'DEMO-WH')).toBe(true);
    const appliedPromise = page.waitForResponse((response) => {
      const url = new URL(response.url());
      return (
        url.pathname === LIST_PATH &&
        url.searchParams.get('owner') === 'DEMO-SUPPLIER' &&
        url.searchParams.get('productCode') === target!.productCode
      );
    });
    await page.getByTestId('stock-gap-drawer').getByRole('button', { name: '选择此款全部匹配仓库', exact: true }).click();
    const appliedResponse = await appliedPromise;
    const appliedUrl = new URL(appliedResponse.url());
    const applied = webStockQueryListSchema.parse((await appliedResponse.json()).data);
    expect(applied.page).toBe(1);
    expect(appliedUrl.searchParams.get('planGap')).toBeNull();
    expect(appliedUrl.searchParams.get('page')).not.toBe('2');
    expect(appliedUrl.searchParams.get('owner')).toBe('DEMO-SUPPLIER');
    expect(appliedUrl.searchParams.get('productCode')).toBe(target!.productCode);
    await expect(page.getByTestId('stock-row-detail-drawer')).toHaveCount(0);
    const after = new URL(page.url());
    expect(after.searchParams.get('planGap')).toBeNull();
    expect([null, '1']).toContain(after.searchParams.get('page'));
    expect(after.searchParams.get('owner')).toBe('DEMO-SUPPLIER');
    expect(after.searchParams.get('productCode')).toBe(target!.productCode);
    await expect(rows(page)).toHaveCount(applied.items.length);
    await expect(rows(page).first()).toBeVisible();
    await expect(page.getByTestId('stock-list')).toContainText('P25缺口商品');
    console.log(
      'P25_E2E_A06_PLANGAP_PAGE',
      JSON.stringify({
        before: { planGap: '1', page: 2, total: data.total, pageItems: data.items.length },
        appliedRequest: appliedUrl.search,
        appliedPage: applied.page,
        appliedTotal: applied.total,
      }),
    );
  } finally {
    if (gaps) await cleanupP25GapRows(gaps);
  }
});

test('P25 A04 非分行行件重入口 N=行内按件重登记件数（5 桶 15 件），不是桶数', async ({ page }) => {
  let fixture: P25Fixture | undefined;
  try {
    fixture = await seedP25Fixture();
    const fx = fixture;
    const { data } = await openStock(
      page,
      `/stock/query?warehouseCodes=${fx.warehouse.code}&productCode=${encodeURIComponent(fx.main.code)}&pageSize=20`,
    );
    await expect(rows(page)).toHaveCount(1);
    expect(data.items[0]!.bucket.pieces).toBe(15);
    const row = rows(page).first();
    await row.getByRole('button', { name: '展开最近流水' }).click();
    const expanded = page.locator('.ant-table-expanded-row:visible').first();
    const openButton = expanded.getByTestId('stock-peek-buckets-open');
    await expect(openButton).toHaveText('查看件重明细（15 件）');
    await expect(openButton).not.toContainText('5 个桶');
    const bucketResponsePromise = page.waitForResponse((response) => new URL(response.url()).pathname === BUCKETS_PATH);
    await openButton.click();
    const bucketResponse = await bucketResponsePromise;
    const bucketData = stockBucketListSchema.parse((await bucketResponse.json()).data);
    expect(bucketData.total).toBe(5);
    expect(bucketData.summary).toEqual({ pieces: 15, weightGrams: 4_499_500 });
    expect(parseRowScope(new URL(bucketResponse.url()))).toEqual({
      warehouseCode: fx.warehouse.code,
      ownerCode: 'DEMO-SUPPLIER',
      productCode: fx.main.code,
    });
    await expect(page.getByTestId('stock-row-buckets-summary')).toHaveText('共 5 个桶 · 15 件 · 4.4995 吨');
    await expect(page.getByTestId('stock-row-buckets-scope')).toContainText(
      '本行不分行：覆盖本行范围内的全部批号、等级与单件重量。',
    );
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('stock-row-detail-drawer')).toHaveCount(0);
    console.log('P25_E2E_A04_PIECES_VS_BUCKETS', JSON.stringify({ button: '查看件重明细（15 件）', buckets: 5, pieces: 15 }));
  } finally {
    if (fixture) await cleanupP25Fixture(fixture);
  }
});
