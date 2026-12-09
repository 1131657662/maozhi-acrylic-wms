import { expect, type Page } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import type { Workbench, WorkbenchTodo } from '@wms/contracts';
import { test } from './list-test';

const evidence = '.local/evidence/p7-1';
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
      number: 'CK20261123-' + n,
      label: '计划中',
      at: data.asOf,
      warehouse: '成品仓',
      elapsedHours: 170 + n,
      overdue: true,
    });
    pending.stale.items = [1, 2, 3, 4, 5].map(item);
    pending.stale.count.value = 8;
    for (const [i, p] of data.trend14d.data!.entries()) {
      p.inbound.grams.value = zero ? 0 : (30 + i * 5) * 1_000_000;
      p.outbound.grams.value = zero ? 0 : (12 + i) * 1_000_000;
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
    // P7 L3 R1：固定 10 条响应（页面只展示前 6 条 chip）与 95 单总数，覆盖车号上限密度。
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
]) {
  test(`工作台 ${width} 密度、真实悬停与四档截图`, async ({ page }) => {
    await sample(page);
    await page.setViewportSize({ width, height });
    await page.goto('/');
    const content = page.getByTestId('workbench-content'),
      trend = page.getByTestId('workbench-trend');
    await expect(trend.locator('canvas')).toHaveCount(1);
    await expect(page.locator('polyline')).toHaveCount(0);
    await expect(content.locator('canvas')).toHaveCount(1);
    await expect(content.locator('.wb-card-link')).toHaveCount(4);
    await expect(page.getByTestId('workbench-inbound')).toContainText('653.22');
    await expect(page.getByTestId('workbench-outbound')).toContainText('0.0085');
    await expect(page.getByTestId('workbench-pending').getByRole('link', { name: /出库/ })).toHaveAttribute(
      'href',
      '/outbound?quickStatus=pending',
    );
    await expect(page.getByRole('tab', { name: '作业' })).toHaveAttribute('aria-selected', 'true');
    await expect(content.locator('.wb-log:visible')).toHaveCount(5);
    const firstGroup = content.locator('.wb-group').first();
    await expect(firstGroup).toContainText('已显示 3 条，共 8 条');
    await expect(firstGroup.locator('.ant-tag-error')).toHaveCount(3);
    await expect(firstGroup.getByRole('link', { name: '查看全部 8', exact: true })).toHaveAttribute(
      'href',
      '/outbound?quickStatus=pending&stale=true',
    );
    await expect(page.getByTestId('workbench-inbound').locator('.wb-spark svg')).toHaveCount(1);
    await expect(page.getByTestId('workbench-pending').locator('.wb-spark svg')).toHaveCount(0);
    await expect(page.getByTestId('workbench-trend-summary')).toContainText('14 天合计');
    const vehicles = content
      .locator('.wb-panel')
      .filter({ has: page.getByRole('heading', { name: '今日车号关联单据', exact: true }) });
    await expect(vehicles.locator('.wb-vehicle-chip')).toHaveCount(6);
    await expect(vehicles.getByTestId('workbench-vehicles-all')).toContainText('95');
    const dims = await content.evaluate((node) => ({
      content: node.getBoundingClientRect().width,
      overflow: document.documentElement.scrollWidth - innerWidth,
      pageHeight: document.documentElement.scrollHeight,
      heights: Array.from(node.querySelectorAll('.wb-kpi'), (el) => el.getBoundingClientRect().height),
      evidence: Array.from(node.querySelectorAll('.wb-evidence > section'), (el) => el.getBoundingClientRect().height),
      changeColors: Array.from(node.querySelectorAll('.wb-change'), (el) => getComputedStyle(el).color),
      chipRows: new Set(
        Array.from(
          node.querySelectorAll('.wb-vehicle-chip'),
          (el) => Math.round(el.getBoundingClientRect().top),
        ),
      ).size,
    }));
    expect(dims.content).toBeLessThanOrEqual(1400);
    expect(dims.overflow).toBe(0);
    if (width === 1440) expect(dims.pageHeight).toBeLessThanOrEqual(2000);
    expect(dims.chipRows).toBe(1);
    for (const heights of [dims.heights, dims.evidence])
      expect(Math.max(...heights) - Math.min(...heights)).toBeLessThanOrEqual(2);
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
      await vehicles.getByTestId('workbench-vehicles-all').click();
      const popover = page.locator('.ant-popover:visible');
      await expect(popover.locator('li')).toHaveCount(11);
      await expect(popover).toContainText('仅列今日最近 10 条');
      await page.keyboard.press('Escape');
    }
    await page.getByRole('tab', { name: '系统' }).click();
    await expect(page.locator('.wb-log:visible')).toHaveCount(4);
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
    await expect(page.getByRole('tooltip')).toContainText('点击卡片查看下方待办');
    const result = page.waitForResponse((response) => {
      const url = new URL(response.url());
      return url.pathname.endsWith('/web/lists/' + kind) && url.searchParams.get(key) === value && response.ok();
    });
    await pending.getByRole('link', { name: new RegExp('^' + label + ' ') }).click();
    await result;
    expect(new URL(page.url()).searchParams.get(key)).toBe(value);
  }
});
test('全零趋势保留画布、空态与每日零值', async ({ page }) => {
  await sample(page, true);
  await page.goto('/');
  const trend = page.getByTestId('workbench-trend');
  await expect(trend.getByRole('status')).toHaveText('暂无数据');
  await expect(trend.locator('canvas')).toBeVisible();
  await expect(page.getByTestId('workbench-inbound').locator('.wb-spark-empty')).toContainText('暂无');
  await expect(page.getByTestId('workbench-inbound').locator('.wb-spark svg')).toHaveCount(0);
  await trend.getByText('每日明细').click();
  await expect(trend.locator('details div').first()).toContainText('0.0000 吨');
});
