import { expect, type Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { test } from './list-test';
import { e2eDatabase } from './inventory-helpers';
import { seedListEvidence } from '../../scripts/e2e-list-fixtures';
import { p51Order, p51Send } from './p5-1-helpers';

const pages = [
  { kind: 'inbound', path: '/inbound', field: 'documentNo', prefix: 'WL-RK-', label: '搜索入库单号', sort: '登记时间' },
  { kind: 'outbound', path: '/', field: 'documentNo', prefix: 'WL-CK-', label: '搜索出库单号', sort: '建单时间' },
  { kind: 'stock', path: '/stock/query', field: 'product', prefix: 'WL-P', label: '商品', sort: '库存包数（合计）' },
  { kind: 'audit', path: '/audit', field: 'action', prefix: 'list.fixture', label: '操作类型', sort: '时间' },
] as const;

test.beforeAll(async () => {
  const db = e2eDatabase();
  try {
    await seedListEvidence(db);
  } finally {
    await db.close();
  }
});
async function expand(page: Page) {
  const button = page.getByText('展开', { exact: false });
  if (await button.count()) await button.first().click();
}
async function rowsReady(page: Page, kind: string, count: number) {
  await expect(page.getByTestId(kind + '-list').locator('tbody tr[data-row-key]')).toHaveCount(count);
  await expect(page.locator('.ant-spin-blur')).toHaveCount(0);
}
async function screenshotWidths(page: Page, name: string) {
  for (const width of [1440, 1280]) {
    await page.setViewportSize({ width, height: 960 });
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.getByTestId('list-results')).toBeVisible();
    await expect(page.locator('.ant-skeleton')).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
    await page.screenshot({ path: '.local/evidence/' + name + '-' + width + '.png' });
  }
}
for (const item of pages) {
  test('B1b1 ' + item.kind + ' 统一查询/200行/排序/选择清空/双宽度', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(item.path + '?' + item.field + '=' + item.prefix + '&pageSize=200');
    await rowsReady(page, item.kind, 200);
    await expand(page);
    await screenshotWidths(page, 'b1b1-' + item.kind);
    const table = page.getByTestId(item.kind + '-list');
    await table.locator('tbody tr[data-row-key]').first().getByRole('checkbox').check();
    const p8List = item.kind === 'inbound' || item.kind === 'outbound';
    const stockSelectionBar = page.getByTestId('stock-selection-bar');
    const stockSelectedText =
      '已选择 1 条；跨搜索已选 1 行，当前结果内 1 行；换搜索、翻页仍保留已选';
    const expectSelected = async () => {
      if (p8List) {
        await expect(page.getByText('已选 1 条', { exact: true })).toBeVisible();
        return;
      }
      if (item.kind === 'stock') {
        // P19 T32：库存查询选择状态在固定 34px 已选栏（role=status），不在表体内渲染旧提示。
        await expect(stockSelectionBar).toHaveAttribute('role', 'status');
        await expect(stockSelectionBar).toHaveText(stockSelectedText);
        await expect(page.getByTestId('stock-selection-clear')).toHaveAttribute('aria-label', '清空选择');
        await expect(table.getByRole('status').filter({ hasText: '已选择' })).toHaveCount(0);
        return;
      }
      const selectedLabel = '已选择 1 条；变更筛选将清空选择';
      await expect(table.getByRole('status').filter({ hasText: selectedLabel })).toHaveText(selectedLabel);
    };
    await expectSelected();
    if (item.kind === 'inbound' || item.kind === 'outbound') {
      await table.evaluate((root, kind) => {
        const left = root
          .querySelector(kind === 'inbound' ? 'th[data-column-key="receiptNo"]' : 'th[data-column-key="orderNo"]')!
          .getBoundingClientRect().right;
        const right = root.querySelector('th[data-column-key="status"]')!.getBoundingClientRect().left;
        const date = root.querySelector('th[data-column-key="createdAt"]')!.getBoundingClientRect();
        root.querySelector('.ant-table-body')!.scrollBy({ left: date.left + date.width / 2 - (left + right) / 2 });
      }, item.kind);
    }
    const sorted = page.waitForResponse((res) => res.url().includes('/api/v1/web/lists/' + item.kind + '?'));
    await table.getByRole('columnheader', { name: item.sort, exact: true }).click();
    await expect(page).toHaveURL(/sortBy=/);
    await rowsReady(page, item.kind, 200);
    const expected = await (await sorted).json();
    await expect(table.locator('tbody tr[data-row-key]').first()).toHaveAttribute(
      'data-row-key',
      String(expected.data.items[0].id),
    );
    await expectSelected();
    if (item.kind === 'stock') {
      // 保留清空入口覆盖：确认清空后固定栏状态消失（列表/已选同一状态）。
      await page.getByTestId('stock-selection-clear').click();
      // O3b/A20：清空已选改为锚定 Popconfirm（非 dialog 角色）。
      const clearConfirm = page.locator('.ant-popconfirm:visible').filter({ hasText: '清空已选？' });
      await expect(clearConfirm).toBeVisible();
      await expect(page.getByRole('dialog').filter({ hasText: '清空已选？' })).toHaveCount(0);
      await clearConfirm.getByRole('button', { name: '清空已选', exact: true }).click();
      await expect(clearConfirm).toBeHidden();
      await expect(stockSelectionBar).toHaveCount(0);
    }
    if (item.kind === 'stock') {
      // 查询页商品条件已改为主数据联想；无匹配走 URL 兼容旧文本参数。
      await page.goto('/stock/query?product=NO-MATCH');
    } else {
      const input =
        item.kind === 'audit'
          ? page.getByRole('textbox', { name: '关键字' })
          : item.field === 'documentNo'
            ? page.getByRole('searchbox', { name: item.label })
            : page.getByRole('textbox', { name: new RegExp('^' + item.label) });
      await input.fill('NO-MATCH');
      await input.press('Enter');
    }
    await expect(
      page.getByText(
        item.kind === 'audit'
          ? '该时间范围内没有操作记录'
          : item.kind === 'inbound'
            ? '暂无匹配单据'
            : item.kind === 'stock'
              ? '未找到该商品'
              : '没有符合条件的记录，可调整筛选条件或重置后重试',
      ),
    ).toBeVisible();
    if (p8List) await expect(page.getByText(/^已选 \d+ 条$/)).toHaveCount(0);
    else if (item.kind === 'stock') {
      await expect(stockSelectionBar).toHaveCount(0);
      await expect(table.getByRole('status').filter({ hasText: '已选择' })).toHaveCount(0);
    } else {
      const selectedLabel = '已选择 1 条；变更筛选将清空选择';
      await expect(table.getByRole('status').filter({ hasText: selectedLabel })).toHaveCount(0);
    }
    await page.getByRole('button', { name: item.kind === 'inbound' ? '重置筛选' : /^重\s*置$/ }).click();
    await expect(
      page
        .getByTestId(item.kind + '-list')
        .locator('tbody tr[data-row-key]')
        .first(),
    ).toBeVisible();
    expect(errors).toEqual([]);
    console.log(
      'B1B1_UI ' + JSON.stringify({ page: item.kind, widths: [1440, 1280], rows: 200, pageOverflow: 0, errors: 0 }),
    );
  });
}

test('F12 入库勾选不进出库且不触发跨列表打印；侧栏切换返回不复活，同列表详情返回仍恢复', async ({ page }) => {
  test.setTimeout(120000);
  const side = page.locator('aside.ant-layout-sider');
  await page.goto('/inbound?pageSize=50&documentNo=WL-RK-');
  await rowsReady(page, 'inbound', 50);
  const inbound = page.getByTestId('inbound-list');
  const firstInboundRow = inbound.locator('tbody tr[data-row-key]').first();
  const inboundNumber = (await firstInboundRow.locator('td[data-export-field="receiptNo"]').innerText())
    .trim()
    .split(/\r?\n/)[0]!;
  expect(inboundNumber).toMatch(/^WL-RK-/);
  await firstInboundRow.getByRole('checkbox').check();
  await expect(page.getByText('已选 1 条', { exact: true })).toBeVisible();

  // 侧栏切到出库列表：出库列表行集与入库完全不同，但旧实现同为空筛选 key → 出库出现“已选 1 条”。
  await side.getByRole('link', { name: '出库列表' }).click();
  await expect(page).toHaveURL(/\/outbound/);
  await expect(page.getByTestId('outbound-list').locator('tbody tr[data-row-key]').first()).toBeVisible();
  await expect(page.getByText('已选 1 条', { exact: true })).toHaveCount(0);
  await expect(page.getByTestId('outbound-list-print')).toHaveAttribute('aria-disabled', 'true');
  // 出库页打印入口不消费入库遗留选择：禁用态点击不打开打印面板，也不出现入库单号。
  await page.getByTestId('outbound-list-print').click({ force: true });
  await expect(page.getByTestId('print-panel')).toHaveCount(0);
  await expect(page.getByTestId('outbound-list')).toBeVisible();
  expect(await page.locator('body').innerText()).not.toContain(inboundNumber);

  // 再切回入库列表：旧选择不复活；表头打印入口仍为未选禁用态。
  await side.getByRole('link', { name: '入库记录' }).click();
  await expect(page).toHaveURL(/\/inbound/);
  await expect(inbound.locator('tbody tr[data-row-key]').first()).toBeVisible();
  await expect(page.getByText('已选 1 条', { exact: true })).toHaveCount(0);
  await expect(page.getByTestId('inbound-list-print')).toHaveAttribute('aria-disabled', 'true');
  await expect(inbound.locator('tbody tr[data-row-key]').first().getByRole('checkbox')).not.toBeChecked();

  // 同一列表、同一业务范围：进入详情再返回仍恢复选中（保留 P8-L 的恢复价值）。
  const selectedKey = await inbound.locator('tbody tr[data-row-key]').first().getAttribute('data-row-key');
  expect(selectedKey).toBeTruthy();
  await inbound.locator('tbody tr[data-row-key]').first().getByRole('checkbox').check();
  await expect(page.getByText('已选 1 条', { exact: true })).toBeVisible();
  // 从列表内链接进入详情（单页路由切换，保持同一会话内存），返回时同业务范围恢复选中。
  await inbound
    .locator(`tbody tr[data-row-key="${selectedKey}"] td[data-export-field="receiptNo"] a`)
    .click();
  await expect(page).toHaveURL(new RegExp(`/inbound/${selectedKey}`));
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/\/inbound(\?|$)/);
  await expect(inbound.locator('tbody tr[data-row-key]').first()).toBeVisible();
  await expect(page.getByTestId('inbound-list').locator('tbody tr[data-row-key]')).toHaveCount(50);
  await expect(page.getByText('已选 1 条', { exact: true })).toBeVisible();
  await expect(inbound.locator(`tbody tr[data-row-key="${selectedKey}"]`).getByRole('checkbox')).toBeChecked();
  console.log('F12_CROSS_LIST inbound_to_outbound_cleared=1 return_not_revived=1 detail_back_restored=1');
});

test('UIC-3 入/出库单号与柜号拆分搜索：各只匹配各字段、AND、旧 keyword 兼容与重置', async ({ page }) => {
  test.setTimeout(120000);
  const marker = `SPLIT-${randomUUID().slice(0, 8)}`;
  const receiptNo = `${marker}-RK`;
  const inboundContainer = `${marker}-IN`;
  const created = await p51Send(page, 'POST', '/inbound', {
    receiptNo,
    supplierCode: 'DEMO-SUPPLIER',
    warehouseCode: 'DEMO-WH',
    vehicleNo: 'UIC3-IN',
    containerNo: inboundContainer,
    lines: [{ productCode: 'ACR-032', packages: 1, weightGrams: 300000 }],
  });
  expect(created.status()).toBe(200);
  const { order } = await p51Order(page, ['UIC3 拆分搜索'], { vehicleNo: 'UIC3-OUT', containerNo: `${marker}-OUT` });
  const outboundContainer = `${marker}-OUT`;
  const emptyInbound = '暂无匹配单据';
  const emptyOutbound = '没有符合条件的记录，可调整筛选条件或重置后重试';

  // 入库：单号只匹配 receipt_no、柜号只匹配 container_no，两字段 AND。
  await page.goto('/inbound?pageSize=20');
  const inboundBar = page.getByTestId('list-filters');
  const inboundDoc = inboundBar.getByRole('searchbox', { name: '搜索入库单号' });
  const inboundContainerInput = inboundBar.getByRole('textbox', { name: '搜索柜号' });
  const inboundLink = page.getByTestId('inbound-list').getByRole('link', { name: receiptNo, exact: true });
  const inboundChips = page.getByRole('group', { name: '已用筛选条件' });
  await inboundDoc.fill(inboundContainer);
  await inboundDoc.press('Enter');
  await expect(page).toHaveURL(/documentNo=/);
  expect(new URL(page.url()).searchParams.has('keyword')).toBe(false);
  await expect(inboundChips).toContainText(`入库单号：${inboundContainer}`);
  await expect(page.getByText(emptyInbound)).toBeVisible();
  await inboundDoc.fill(receiptNo);
  await inboundDoc.press('Enter');
  await expect.poll(() => new URL(page.url()).searchParams.get('documentNo')).toBe(receiptNo);
  await expect(inboundLink).toBeVisible();
  await inboundContainerInput.fill(receiptNo);
  await inboundContainerInput.press('Enter');
  await expect.poll(() => new URL(page.url()).searchParams.get('containerNo')).toBe(receiptNo);
  await expect(page.getByText(emptyInbound)).toBeVisible();
  await inboundContainerInput.fill(inboundContainer);
  await inboundContainerInput.press('Enter');
  await expect.poll(() => new URL(page.url()).searchParams.get('containerNo')).toBe(inboundContainer);
  await expect(inboundLink).toBeVisible();
  await inboundDoc.fill(inboundContainer);
  await inboundDoc.press('Enter');
  await expect(page.getByText(emptyInbound)).toBeVisible();
  await inboundDoc.fill(receiptNo);
  await inboundDoc.press('Enter');
  await expect
    .poll(() => {
      const search = new URL(page.url()).searchParams;
      return [search.get('documentNo'), search.get('containerNo')];
    })
    .toEqual([receiptNo, inboundContainer]);
  await expect(inboundLink).toBeVisible();
  await expect(inboundChips).toContainText(`入库单号：${receiptNo}`);
  await expect(inboundChips).toContainText(`柜号：${inboundContainer}`);
  // 旧 keyword URL 仍按合并口径查询并显示统一 chip；输入框不回填 keyword，新查询提交不携带 keyword。
  await page.goto(`/inbound?keyword=${inboundContainer}`);
  await expect(inboundLink).toBeVisible();
  await expect(inboundChips).toContainText(`单号 / 柜号：${inboundContainer}`);
  await expect(inboundDoc).toHaveValue('');
  await expect(inboundContainerInput).toHaveValue('');
  await inboundBar.getByRole('button', { name: /查\s*询/ }).click();
  await expect(page).not.toHaveURL(/keyword=/);
  await inboundBar.getByRole('button', { name: /重\s*置/ }).click();
  await expect(inboundDoc).toHaveValue('');
  await expect(inboundContainerInput).toHaveValue('');
  await expect(page).not.toHaveURL(/documentNo=|containerNo=|keyword=/);

  // 出库：单号只匹配 order_no、柜号匹配计划/趟次柜号；AND；旧 keyword 兼容。
  await page.goto('/outbound?pageSize=20');
  const outboundBar = page.getByTestId('list-filters');
  const outboundDoc = outboundBar.getByRole('searchbox', { name: '搜索出库单号' });
  const outboundContainerInput = outboundBar.getByRole('textbox', { name: '搜索柜号' });
  const outboundLink = page.getByTestId('outbound-list').getByRole('link', { name: order.orderNo, exact: true });
  const outboundChips = page.getByRole('group', { name: '已用筛选条件' });
  await outboundDoc.fill(outboundContainer);
  await outboundDoc.press('Enter');
  await expect(page).toHaveURL(/documentNo=/);
  expect(new URL(page.url()).searchParams.has('keyword')).toBe(false);
  await expect(page.getByText(emptyOutbound)).toBeVisible();
  await outboundDoc.fill(order.orderNo);
  await outboundDoc.press('Enter');
  await expect.poll(() => new URL(page.url()).searchParams.get('documentNo')).toBe(order.orderNo);
  await expect(outboundLink).toBeVisible();
  await outboundContainerInput.fill(order.orderNo);
  await outboundContainerInput.press('Enter');
  await expect.poll(() => new URL(page.url()).searchParams.get('containerNo')).toBe(order.orderNo);
  await expect(page.getByText(emptyOutbound)).toBeVisible();
  await outboundContainerInput.fill(outboundContainer);
  await outboundContainerInput.press('Enter');
  await expect.poll(() => new URL(page.url()).searchParams.get('containerNo')).toBe(outboundContainer);
  await expect(outboundLink).toBeVisible();
  await expect(outboundChips).toContainText(`出库单号：${order.orderNo}`);
  await expect(outboundChips).toContainText(`柜号：${outboundContainer}`);
  await page.goto(`/outbound?keyword=${outboundContainer}`);
  await expect(outboundLink).toBeVisible();
  await expect(outboundChips).toContainText(`单号 / 柜号：${outboundContainer}`);
  await expect(outboundDoc).toHaveValue('');
  await expect(outboundContainerInput).toHaveValue('');
});

for (const item of pages.slice(0, 2)) {
  test('B1b1 ' + item.kind + ' 详情返回保留筛选/页码/排序', async ({ page }) => {
    const query = '?keyword=' + item.prefix + '&page=2&pageSize=20&sortBy=createdAt&direction=asc';
    await page.goto(item.path + query);
    await rowsReady(page, item.kind, 20);
    await page
      .getByTestId(item.kind + '-list')
      .locator('tbody tr[data-row-key] a')
      .first()
      .click();
    await page.getByRole('link', { name: /返回(入库记录|出库列表)/ }).click();
    expect(new URL(page.url()).search).toBe(query);
    await rowsReady(page, item.kind, 20);
    console.log('B1B1_RETURN ' + item.kind + ' query_and_page=preserved');
  });
}

test('B6b Step 2 商品反查摘要与命中行展开', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 960 });
  await page.goto('/inbound?productCodes=WL-P000001&pageSize=20');
  await rowsReady(page, 'inbound', 1);
  await expect(page.getByTestId('matched-summary')).toContainText('命中：');
  await expect(page.getByTestId('inbound-list')).toContainText('1 单 · 2 行 · 2 包 · 0.6000 吨');
  await page.getByTestId('inbound-list').getByRole('button', { name: '展开命中行' }).first().click();
  await expect(page.getByTestId('matched-lines-table')).toBeVisible();
  await expect(page.getByTestId('matched-lines-table').getByText('WL-P000001', { exact: true })).toHaveCount(2);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
  await page.screenshot({ path: '.local/evidence/b6b-step2-inbound-1440.png' });
  console.log('B6B_STEP2_UI inbound=summary+expanded rows=1 width=1440 pageOverflow=0');
});

test('B1b1 日志历史分页与前后值抽屉', async ({ page }) => {
  await page.goto('/audit?action=list.fixture&page=2&pageSize=200');
  await rowsReady(page, 'audit', 40);
  await page.getByTestId('audit-list').getByRole('button', { name: '查看详情' }).first().click();
  await expect(page.getByRole('heading', { name: '操作前' })).not.toBeVisible();
  await page.getByRole('dialog').getByText('原始数据', { exact: true }).click();
  await expect(page.getByRole('heading', { name: '操作前' })).toBeVisible();
  await expect(page.getByRole('dialog').getByText('"packages": 1', { exact: false })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  console.log('B1B1_LOG_DRAWER page2=40 before=1 after=2 esc=closed');
});
