import { expect, type Page } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import type { Workbench, WorkbenchTodo } from '@wms/contracts';
import { test } from './list-test';

const evidence = '.local/evidence/workbench/2026-12-12-p13/e2e';

/**
 * P13 密度夹具：有收发 + 4 条队列行（3 张已扫码超时 + 1 张待确认入库）+
 * 10 条车号（页面 6 chip + 查看全部 95）+ 10 条最近操作。
 */
async function sample(page: Page, zero = false) {
  await page.route('**/api/v1/web/dashboard', async (route) => {
    const response = await route.fetch(),
      body = await response.json(),
      data: Workbench = body.data;
    const today = data.today.data!,
      pending = data.pending.data!;
    today.inbound.grams.value = 653217600;
    today.outbound.grams.value = 8500;
    today.inbound.packages.value = 1330;
    today.outbound.packages.value = 2;
    today.inboundChange.value = 12.5;
    today.outboundChange.value = -2;
    const item = (n: number): WorkbenchTodo => ({
      href: '/outbound/' + n,
      number: 'CK20261212-' + n,
      label: '计划中',
      at: data.asOf,
      warehouse: '成品仓',
      elapsedHours: 170 + n,
      overdue: true,
    });
    pending.stale.items = [1, 2].map(item);
    pending.stale.count.value = 8;
    pending.inbound.items = [
      {
        href: '/inbound/201',
        number: 'RK20261212-201',
        label: '待确认',
        at: data.asOf,
        warehouse: '成品仓',
        elapsedHours: 4,
        overdue: false,
      },
    ];
    pending.inbound.count.value = 2;
    pending.outbound.items = [];
    pending.outbound.count.value = 0;
    pending.stocktake.items = [];
    pending.stocktake.count.value = 0;
    pending.total.value = 2;
    pending.missingScanTime.value = 3;
    for (const [i, p] of data.trend14d.data!.entries()) {
      p.inbound.grams.value = zero ? 0 : (30 + i * 5) * 1_000_000;
      p.outbound.grams.value = zero ? 0 : (12 + i) * 1_000_000;
      // 吨与包必须同时已知：缺数会让 P13 趋势按「数量待核实」收窄，不再画图。
      p.inbound.packages.value = zero ? 0 : 10 + i;
      p.outbound.packages.value = zero ? 0 : 4 + i;
    }
    const row = data.recent.data![0];
    if (!row) throw new Error('缺少审计夹具');
    data.recent.data = Array.from({ length: 10 }, (_, i) => ({
      ...row,
      id: 'event:' + (i + 1),
      objectType: i < 6 ? '入库单' : '系统维护',
      action: i < 6 ? '登记入库' : '备份完成',
      objectLabel: i < 6 ? '成品仓' : '本地备份',
      summary: '已完成',
      href: null,
    }));
    // 固定 10 条响应（页面只展示前 6 条 chip）与 95 单总数，覆盖车号上限密度。
    const vehicle = data.vehicleOrders.data!,
      base = vehicle.items[0];
    if (!base) throw new Error('缺少车号夹具');
    const chips = [
      ['A8a579759', 'RK-20261209-038', '待确认'],
      ['B4A-Web改后车号', 'CK-20261209-010', '计划中'],
      ['B4E-出库车', 'CK-20261209-019', '计划中'],
      ['NUMBER-TEST', 'CK-20261209-024', '已扫码，待确认'],
      ['P24-出库车', 'CK-20261209-014', '计划中'],
      ['P25-E2E', 'CK-20261209-013', '计划中'],
    ] as const;
    vehicle.items = Array.from({ length: 10 }, (_, i) => {
      const [plate, number, label] = chips[i] ?? [`加长车号-${i + 1}-QA`, `CK-20261209-${30 + i}`, '计划中'];
      return { ...base, vehicle: plate, number, label, href: `/outbound/${i + 1}` };
    });
    vehicle.total.value = 95;
    await route.fulfill({ response, json: body });
  });
}

for (const [width, height] of [
  [1440, 960],
  [1280, 800],
  [2560, 1440],
  [1024, 768],
] as const) {
  test(`工作台 ${width} 密度、真实悬停与四档截图`, async ({ page }) => {
    await sample(page);
    await page.setViewportSize({ width, height });
    await page.goto('/');
    const content = page.getByTestId('workbench-content'),
      trend = page.getByTestId('workbench-trend'),
      todos = page.getByTestId('workbench-todos');
    // 趋势是 lazy 分块：首个用例要为 dev server 冷编译留出加载时间，断言本身仍严格要求 1 个 Canvas。
    await expect(trend.locator('canvas')).toHaveCount(1, { timeout: 20000 });
    await expect(page.locator('polyline')).toHaveCount(0);
    await expect(content.locator('canvas')).toHaveCount(1, { timeout: 20000 });
    await expect(content.locator('.wb-card-link')).toHaveCount(4);
    await expect(page.getByTestId('workbench-inbound')).toContainText('653.22');
    await expect(page.getByTestId('workbench-outbound')).toContainText('0.0085');
    await expect(page.getByTestId('workbench-inbound')).toContainText('较昨日 ↑ 12.5%');
    await expect(page.getByTestId('workbench-pending').getByRole('link', { name: /出库/ })).toHaveAttribute(
      'href',
      '/outbound?quickStatus=pending',
    );
    // 盘点 0 单：上下文写「当前没有进行中的盘点」，不再写「已锁仓」（F1/A5）。
    const stocktake = page.getByTestId('workbench-stocktake');
    await expect(stocktake).toContainText('当前没有进行中的盘点');
    await expect(stocktake).not.toContainText('已锁仓');
    await expect(page.getByRole('tab', { name: '作业' })).toHaveAttribute('aria-selected', 'true');
    await expect(content.locator('.wb-recent-row:visible')).toHaveCount(5);
    // 单据队列：一行一张单、行高 44、超时行左条红色且带文字标签；其余中性。
    const rows = todos.locator('.wb-queue-row');
    await expect(rows).toHaveCount(3);
    await expect(todos.locator('.wb-queue-meta')).toContainText('本页展示 3 张');
    await expect(todos.locator('.wb-queue-meta')).toContainText('3 张缺少扫码结束时间');
    const first = rows.first();
    await expect(first).toHaveClass(/wb-queue-row--overdue/);
    await expect(first).toContainText('已扫码超时');
    await expect(first.locator('.wb-queue-tag--error')).toHaveCount(1);
    await expect(first).toContainText('距扫码结束');
    await expect(rows.nth(2)).not.toHaveClass(/wb-queue-row--overdue/);
    await expect(rows.nth(2)).toContainText('建单已 0 天');
    await expect(todos.locator('.wb-chip', { hasText: '全部' }).locator('b')).toHaveCount(0);
    for (const [label, count] of [
      ['已扫码超时', '8'],
      ['待确认入库', '2'],
      ['待发货', '0'],
      ['进行中盘点', '0'],
    ] as const)
      await expect(todos.locator('.wb-chip', { hasText: label }).locator('b')).toHaveText(count);
    await expect(page.getByTestId('workbench-inbound').locator('.wb-spark svg')).toHaveCount(1);
    await expect(page.getByTestId('workbench-pending').locator('.wb-spark svg')).toHaveCount(0);
    await expect(page.getByTestId('workbench-trend-summary')).toContainText('14 天合计');
    const dims = await content.evaluate((node) => {
      const rows = Array.from(node.querySelectorAll<HTMLElement>('.wb-queue-row'));
      const kpis = Array.from(node.querySelectorAll<HTMLElement>('.wb-kpi'));
      const tiles = Array.from(node.querySelectorAll<HTMLElement>('.wb-quick-tile'));
      return {
        content: node.getBoundingClientRect().width,
        overflow: document.documentElement.scrollWidth - innerWidth,
        pageHeight: document.documentElement.scrollHeight,
        heights: kpis.map((el) => el.getBoundingClientRect().height),
        tiles: tiles.map((el) => el.getBoundingClientRect().height),
        rowHeights: rows.map((el) => el.querySelector<HTMLElement>('.wb-queue-main')!.getBoundingClientRect().height),
        border: rows.map((el) => getComputedStyle(el).borderInlineStartColor),
        // 末行 `border-bottom: 0` 会退化成 currentColor，取非末行做中性边框参照。
        borderBottom: rows.map((el) => getComputedStyle(el).borderBottomColor),
        changeColors: Array.from(node.querySelectorAll('.wb-change'), (el) => getComputedStyle(el).color),
      };
    });
    expect(dims.content).toBeLessThanOrEqual(1400);
    expect(dims.overflow).toBe(0);
    // §P13.2 / P13-26：1440 有收发验收硬上限 1,520（设计目标 1,400 保留；零收发放 t6 视觉 harness 判 ≤1,240）。
    if (width === 1440) expect(dims.pageHeight).toBeLessThanOrEqual(1520);
    // KPI 四卡等高（±2）且数字带 ≤112px；快捷入口 tile 56–64（上限 72）；队列行 44。
    expect(Math.max(...dims.heights) - Math.min(...dims.heights)).toBeLessThanOrEqual(2);
    expect(Math.max(...dims.heights)).toBeLessThanOrEqual(112);
    expect(dims.tiles).toHaveLength(4);
    for (const tile of dims.tiles) {
      expect(tile).toBeGreaterThanOrEqual(56);
      expect(tile).toBeLessThanOrEqual(72);
    }
    for (const height of dims.rowHeights) expect(height).toBeCloseTo(44, 0);
    // 左条只表达已超时：前 2 行（超时）红、第 3 行中性且与边框 token 同色。
    expect(new Set(dims.border.slice(0, 2)).size).toBe(1);
    expect(dims.border[2]).not.toBe(dims.border[0]);
    expect(dims.border[2]).toBe(dims.borderBottom[1]);
    expect(new Set(dims.changeColors)).toEqual(new Set(['rgb(82, 97, 109)']));
    await mkdir(evidence, { recursive: true });
    await page.screenshot({ path: `${evidence}/density-${width}.png`, fullPage: true });
    await writeFile(`${evidence}/layout-${width}.json`, JSON.stringify(dims, null, 2));
    await trend.locator('canvas').scrollIntoViewIfNeeded();
    const box = (await trend.locator('canvas').boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    const tip = trend.locator('.wb-point-tip:visible');
    await expect(tip.locator('div')).toHaveCount(4);
    const lines = await tip.locator('div').allTextContents();
    expect(lines[0]).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    const numeric = lines.slice(1).map((line) => Number(line.match(/-?[\d.]+/)![0]));
    expect(numeric[2]).toBeCloseTo(numeric[0] - numeric[1], 4);
    if (width === 1440) {
      await trend.screenshot({ path: `${evidence}/trend-hover.png` });
      // 折叠带默认收起；展开后车号 6 chip + 查看全部弹出层（层内 ≤10 条 + 上限说明）。
      const band = page.getByTestId('workbench-evidence-band');
      await expect(band.locator('.wb-vehicle-chip:visible')).toHaveCount(0);
      await page.getByText('车号、目录与交接', { exact: true }).click();
      await expect(band.locator('.wb-vehicle-chip')).toHaveCount(6);
      // chip 单行：容器不足时卡内横向滚动，按钮不被遮挡、页面不横滚。
      const chipRows = await band
        .locator('.wb-vehicle-chip')
        .evaluateAll((nodes) => new Set(nodes.map((node) => Math.round(node.getBoundingClientRect().top))).size);
      expect(chipRows).toBe(1);
      // UI-CONSISTENCY S-08 例外：车辆 chips 横向滚动条按设计隐藏，不被全站细滚动条规则重新显示。
      const chipScroll = await band.locator('.wb-vehicle-chips').evaluate((node) => {
        const style = getComputedStyle(node);
        return { overflowX: style.overflowX, scrollbarWidth: style.scrollbarWidth };
      });
      expect(chipScroll.overflowX).toBe('auto');
      expect(chipScroll.scrollbarWidth).toBe('none');
      expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false);
      await expect(band.getByTestId('workbench-vehicles-all')).toContainText('95');
      await band.getByTestId('workbench-vehicles-all').click();
      const popover = page.locator('.ant-popover:visible');
      await expect(popover.locator('li')).toHaveCount(10);
      await expect(popover).toContainText('仅列今日最近 10 条');
      await page.keyboard.press('Escape');
      await page.screenshot({ path: `${evidence}/band-${width}.png`, fullPage: true });
    }
    await page.getByRole('tab', { name: '系统' }).click();
    await expect(content.locator('.wb-recent-row:visible')).toHaveCount(4);
  });
}

test('待确认副链接分别应用入库入账状态与出库待发货筛选', async ({ page }) => {
  for (const [kind, label, key, value] of [
    ['inbound', '入库', 'postingState', 'pending'],
    ['outbound', '出库', 'quickStatus', 'pending'],
  ] as const) {
    await page.goto('/');
    const pending = page.getByTestId('workbench-pending');
    await pending.getByRole('button', { name: /统计说明/ }).focus();
    await expect(page.getByRole('tooltip')).toContainText('待确认入库与未完成出库合计');
    const result = page.waitForResponse((response) => {
      const url = new URL(response.url());
      return url.pathname.endsWith('/web/lists/' + kind) && url.searchParams.get(key) === value && response.ok();
    });
    await pending.getByRole('link', { name: new RegExp('^' + label + ' ') }).click();
    await result;
    expect(new URL(page.url()).searchParams.get(key)).toBe(value);
  }
});

test('P13 全零趋势收窄：不画 Canvas、一行摘要、每日明细仍可展开', async ({ page }) => {
  await sample(page, true);
  await page.goto('/');
  const trend = page.getByTestId('workbench-trend');
  await expect(trend.getByRole('status')).toContainText('14 天各日收发量均为 0');
  await expect(trend.getByRole('status').getByRole('link', { name: '查看报表', exact: true })).toBeVisible();
  // 全零不画空坐标轴：Canvas 0、合计隐藏、卡高 ≤140px。
  await expect(trend.locator('canvas')).toHaveCount(0);
  await expect(page.getByTestId('workbench-trend-summary')).toHaveCount(0);
  expect((await trend.boundingBox())!.height).toBeLessThanOrEqual(140);
  await expect(page.getByTestId('workbench-inbound').locator('.wb-spark-empty')).toContainText('近 14 天无收发');
  await expect(page.getByTestId('workbench-inbound').locator('.wb-spark svg')).toHaveCount(0);
  // 每日明细默认收起，保留入口可展开核对；零值为 0.00，不是「暂无数据」文本堆。
  await expect(trend.locator('table')).toHaveCount(0);
  await trend.getByText('每日明细').click();
  await expect(trend.locator('thead th')).toHaveCount(6);
  await expect(trend.locator('tbody tr')).toHaveCount(14);
  // 首列是 th[scope=row]，数值列从第一个 td 开始；零值为 0.00，不写成文本堆或补 4 位。
  await expect(trend.locator('tbody tr').first().locator('th')).toHaveAttribute('scope', 'row');
  await expect(trend.locator('tbody tr').first().locator('td').first()).toHaveText('0.00');
  await expect(trend.locator('tfoot')).toHaveCount(0);
});
