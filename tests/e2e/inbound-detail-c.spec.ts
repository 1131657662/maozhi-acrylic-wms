import { randomUUID } from 'node:crypto';
import { expect, type Page } from '@playwright/test';
import { inboundReceiptSchema, type InboundReceipt } from '@wms/contracts';
import { e2eDatabase, inventoryCell, post } from './inventory-helpers';
import { test } from './list-test';

const region = (page: Page) => page.getByRole('region', { name: '入库核对区' });
const submit = (page: Page) => page.getByRole('button', { name: '核对并确认入库' });
const timeline = (page: Page) => page.getByTestId('object-audit-timeline');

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

async function checkSummary(page: Page, receipt: InboundReceipt) {
  const summary = region(page);
  const totals = summary.getByLabel('单据核对合计');
  await expect(summary.getByText('2 行', { exact: true })).toBeVisible();
  await expect(totals).toHaveText(`仓库 ${receipt.warehouseName} · 确认后增加 6 包、0.8134 吨`);
  await expect(totals).toBeInViewport({ ratio: 1 });
  const information = page.getByRole('region', { name: '关键信息' });
  await expect(information).toContainText(receipt.ownerName);
  await expect(information).toContainText(receipt.warehouseName);
}

async function checkWidth(page: Page, receipt: InboundReceipt, width: number) {
  await page.setViewportSize({ width, height: width === 1440 ? 900 : 800 });
  await page.goto(`/inbound/${receipt.id}#receipt-confirmation`);
  await expect(region(page)).toBeFocused();
  await checkSummary(page, receipt);
  await expect(submit(page)).toBeInViewport({ ratio: 1 });
  const button = submit(page);
  const totalsBox = await region(page).getByLabel('单据核对合计').boundingBox();
  const buttonBox = await button.boundingBox();
  expect(totalsBox!.x + totalsBox!.width).toBeLessThan(buttonBox!.x);
  const metrics = await page.locator('.receipt-object').evaluate((root) => {
    const rect = (q: string) => root.querySelector(q)!.getBoundingClientRect();
    const actions = rect('[data-testid="document-bottom-actions"]'),
      main = rect('.object-main');
    const heads = Array.from(root.querySelectorAll('thead th')),
      foot = [...root.querySelectorAll('tfoot td')];
    let column = 0;
    const deltas = foot.map((cell) => {
      column += (cell as HTMLTableCellElement).colSpan;
      return Math.abs(heads[column - 1]!.getBoundingClientRect().right - cell.getBoundingClientRect().right);
    });
    return {
      header: rect('.object-header').height,
      facts: rect('.object-facts').height,
      fullWidth: actions.width === main.width && actions.left === main.left,
      stacked: actions.top >= main.bottom,
      row: rect('tbody tr').height,
      th: heads[0]!.getBoundingClientRect().height,
      gaps: deltas,
      bar: rect('.object-confirm').height,
      collapsed: rect('.receipt-lookups').height,
    };
  });
  expect(metrics.header).toBeLessThanOrEqual(104);
  expect(metrics.facts).toBeLessThanOrEqual(90);
  expect(metrics.bar).toBe(64);
  expect(metrics.collapsed).toBeLessThanOrEqual(78);
  expect(metrics.th).toBe(36);
  expect(metrics.row).toBe(44);
  expect(Math.max(...metrics.gaps)).toBeLessThanOrEqual(1);
  if (width === 1440) {
    for (const selector of [
      '.object-header',
      '.object-facts',
      '.object-main tfoot',
      '[data-testid="document-bottom-actions"]',
      '.object-confirm',
    ])
      await expect(page.locator(selector)).toBeInViewport({ ratio: 1 });
  }
  expect(metrics.stacked && metrics.fullWidth).toBe(true);
  const info = page.locator('.object-information');
  await expect(info).not.toHaveAttribute('open', '');
  await info.locator('summary').click();
  // P21：空柜号在单据信息定向显示 —；其他缺失字段仍按既有规则显示「未记录」（展开全部可见）。
  await expect(
    info
      .locator('dl > div')
      .filter({ has: page.locator('dt', { hasText: /^柜号$/ }) })
      .locator('dd'),
  ).toHaveText('—');
  await info.getByRole('button', { name: '展开全部', exact: true }).click();
  await expect(info.getByText('未记录', { exact: true }).first()).toBeVisible();
  await info.getByRole('button', { name: '收起', exact: true }).click();
  const heights = await info.locator('dl > div').evaluateAll((items) => {
    const cols = new Map<number, number[]>();
    for (const item of items) {
      const { left, top, bottom } = item.getBoundingClientRect();
      cols.set(left, [...(cols.get(left) ?? []), top, bottom]);
    }
    return Array.from(cols.values(), (y) => Math.max(...y) - Math.min(...y));
  });
  expect(heights).toHaveLength(3);
  expect(Math.max(...heights) - Math.min(...heights)).toBeLessThanOrEqual(120);
  await info.locator('summary').click();
  const stamp = timeline(page).locator('time').first();
  await expect(stamp).toHaveCSS('width', '160px');
  await expect(stamp).toHaveCSS('white-space', 'nowrap');
  await page.evaluate(() => window.scrollTo(0, 0));
  const titleLinks = page.locator('.object-heading').getByRole('link');
  // OVR-4（P0-1）：未配置打印模板时，管理员的「前往打印配置」从 Tooltip 内移出为标题区独立可达入口。
  await expect(titleLinks).toHaveCount(3);
  await expect(titleLinks.nth(0)).toHaveAccessibleName('返回入库记录');
  await expect(titleLinks.nth(1)).toHaveAttribute('href', '/inbound/new?from=' + receipt.id);
  await expect(titleLinks.nth(2)).toHaveAccessibleName('前往打印配置');
  await expect(titleLinks.nth(2)).toHaveAttribute('href', '/print-config?tab=templates');
  await expect(page.getByTestId('document-bottom-actions').getByRole('button', { name: '核对并作废' })).toBeVisible();
  await expect(page.getByRole('button', { name: '核对并作废' })).toHaveCount(1);
  await submit(page).click({ trial: true });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
  await page.screenshot({ path: `.local/evidence/inbound-object-page/detail-${width}.png`, animations: 'disabled' });
  await page.screenshot({
    path: `.local/evidence/inbound-object-page/full-${width}.png`,
    fullPage: true,
    animations: 'disabled',
  });
}

test('U06 两行合计、双宽定位只导航，同页入账刷新详情和本单审计', async ({ page }) => {
  const receipt = await twoLineReceipt(page);
  const writes: string[] = [];
  page.on('request', (req) => {
    if (req.method() === 'POST') writes.push(new URL(req.url()).pathname);
  });
  for (const width of [1440, 1280]) await checkWidth(page, receipt, width);
  const table = page.getByRole('table', { name: '商品明细' });
  const rows = table.locator('tbody tr');
  await expect(rows).toHaveCount(2);
  const headers = await table.getByRole('columnheader').allTextContents();
  for (const [i, line] of receipt.lines.entries()) {
    const cells = rows.nth(i).getByRole('cell');
    await expect(cells.first()).toHaveText(String(i + 1));
    await expect(cells.nth(headers.indexOf('包数'))).toHaveText(String(line.packages));
    await expect(cells.nth(headers.indexOf('总重量（吨）'))).toHaveText((line.weightGrams / 1000000).toFixed(4));
  }
  await expect(table.locator('tfoot')).toContainText('原单合计 · 2 行');
  await expect(page.getByLabel('关键信息').getByText('沪A12345', { exact: true })).toBeVisible();
  await expect(page.getByText(/选填/)).toHaveCount(0);
  await expect(timeline(page)).toContainText('owner');
  await expect(timeline(page)).not.toContainText('确认入库');
  await submit(page).click();
  expect(writes).toEqual([]);
  await page.getByRole('button', { name: '确认入账', exact: true }).click();
  await expect(page.getByLabel('入账状态：已确认入账', { exact: true })).toHaveText('已确认入账');
  await expect(timeline(page)).toContainText('确认入库');
  const changes = page.getByTestId('date-correction-panel');
  await expect(changes.locator('summary')).toHaveText('更正与业务日期 · 无更正');
  await expect(changes.getByRole('button', { name: '更正业务日期' })).toBeHidden();
  await changes.locator('summary').click();
  await expect(changes.getByRole('button', { name: '更正业务日期' })).toBeVisible();
  await expect(page.getByTestId('correction-summary')).toContainText('有效数量');
  await changes.getByText('原始业务日期与更正记录', { exact: true }).click();
  await expect(page.getByText('暂无日期更正记录')).toBeVisible();
  await expect(submit(page)).toHaveCount(0);
  await expect(page.locator('button.ant-btn-primary:visible')).toHaveCount(0);
  await expect(page.getByRole('button', { name: '数量更正' })).toBeEnabled();
  expect(await timeline(page).evaluate((el) => el.nextElementSibling === null)).toBe(true);
  expect(writes).toEqual([`/api/v1/inbound/${receipt.id}/confirm`]);
});

test('U06 历史单只读，空明细与缺失字段按对象页规则显示', async ({ page }) => {
  const db = e2eDatabase(),
    id = randomUUID();
  const writes: string[] = [];
  page.on('request', (req) => {
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method())) {
      writes.push(req.method() + ' ' + new URL(req.url()).pathname);
    }
  });
  try {
    await db.run(
      `INSERT INTO inbound_receipts(id,receipt_no,status,posting_state,owner_code,legacy_supplier_code,warehouse_code,created_by,created_at)
      VALUES (?,?,'audited','legacy','DEMO-SUPPLIER','DEMO-SUPPLIER','DEMO-WH','owner','2020-01-01')`,
      [id, `U06-${id}`],
    );
    await page.goto(`/inbound/${id}`);
    await expect(page.getByText('历史单据 · 仅供查阅', { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: /核对并确认|更正|作废|撤销/ })).toHaveCount(0);
    // B9 + U06：历史单保留全页唯一可聚焦的禁用打印入口（不隐藏、非原生 disabled），
    // 用外层 Tooltip + aria-disabled 说明「单据状态不允许打印」；悬停/聚焦/点击/键盘均不得打开打印面板或发写请求。
    const print = page.getByRole('button', { name: /打\s*印/ });
    await expect(print).toHaveCount(1);
    await expect(print).toBeVisible();
    await expect(print).toHaveAttribute('aria-disabled', 'true');
    await expect(print).toHaveAttribute('aria-expanded', 'false');
    await expect(print).toHaveClass(/wms-print-trigger-disabled/);
    expect(await print.evaluate((el) => (el as HTMLButtonElement).disabled)).toBe(false);
    // aria-disabled 会让 Playwright 常规 click 因 element is not enabled 拒绝；直接在按钮上触发 DOM click
    // 验证即使事件到达 onClick 处理器也会被 disabled 拦截，不打开面板、不发任务请求。
    await print.evaluate((el) => (el as HTMLButtonElement).click());
    await expect(page.getByTestId('print-panel')).toHaveCount(0);
    await expect(print).toHaveAttribute('aria-expanded', 'false');
    await print.hover();
    await expect(page.getByRole('tooltip')).toContainText('单据状态不允许打印');
    await expect(page.getByTestId('print-panel')).toHaveCount(0);
    await print.focus();
    await expect(page.getByRole('tooltip')).toContainText('单据状态不允许打印');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Space');
    await expect(page.getByTestId('print-panel')).toHaveCount(0);
    await expect(print).toHaveAttribute('aria-expanded', 'false');
    expect(writes).toEqual([]);
    await expect(page.getByText('当前状态无可执行操作')).toBeVisible();
    const table = page.getByRole('table', { name: '商品明细' });
    await expect(table.getByText('无明细行')).toBeVisible();
    await expect(table.locator('tfoot')).toHaveCount(0);
    await expect(table.getByRole('columnheader', { name: /型号|行备注/ })).toHaveCount(0);
    await expect(page.getByLabel('关键信息').getByText('车号')).toHaveCount(0);
    await expect(timeline(page)).toBeVisible();
  } finally {
    await db.close();
  }
});
