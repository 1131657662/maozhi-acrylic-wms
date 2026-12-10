import { mkdir } from 'node:fs/promises';
import { expect } from '@playwright/test';
import { test } from './list-test';

test('B7b eight blocks, one shared request, responsive first screen and deferred charts', async ({ page }) => {
  const requests: string[] = [],
    errors: string[] = [];
  page.on('request', (request) => {
    if (request.url().includes('/api/v1/')) requests.push(request.url());
  });
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/');
  await expect(page.getByTestId('workbench-content')).toBeVisible();
  // P3-3b2b-2：工作台今日/趋势已并入实桶，「仅聚合层」提示必须移除，改为合口径说明。
  await expect(page.getByTestId('workbench-layer-notice')).toHaveCount(0);
  await expect(page.getByTestId('workbench-content')).not.toContainText(
    /[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}/i,
  );
  await expect(page.getByRole('main')).not.toContainText(/口径|快照|幂等|事务|回滚|落库|校验|枚举|接口/);
  await expect(page.getByTestId('workbench-trend')).toBeVisible();
  await expect(page.getByTestId('workbench-trend').getByRole('link')).toHaveAttribute(
    'href',
    /\/reports\/stock-summary\?/,
  );
  await expect(page.locator('a[href*="/reports/monthly"]')).toHaveCount(0);
  for (const title of ['今天先处理', '待我处理', '目录健康', '交接证据', '今日车号关联单据', '最近操作', '快捷入口'])
    await expect(page.getByText(title, { exact: true })).toBeVisible();
  expect(requests.filter((url) => url.endsWith('/web/dashboard'))).toHaveLength(1);
  expect(requests.filter((url) => url.includes('/stocktakes?status=counting'))).toHaveLength(0);
  for (const [label, href] of [
    ['登记入库', '/inbound/new'],
    ['新建出库', '/outbound/new'],
    ['开始盘点', '/stocktakes/new'],
    ['上传目录', '/catalog'],
  ])
    await expect(page.getByRole('link', { name: label, exact: true }).first()).toHaveAttribute('href', href!);
  await mkdir('.local/evidence/p7-1', { recursive: true });
  for (const width of [1440, 1280]) {
    await page.setViewportSize({ width, height: 960 });
    await expect(page.getByTestId('workbench-todos')).toBeInViewport({ ratio: 1 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false);
    await page.screenshot({ path: `.local/evidence/p7-1/workbench-${width}.png`, fullPage: true });
  }
  expect(errors).toEqual([]);
});

test('T1 secondary typography uses solid token colors on workbench and dashboard', async ({ page }) => {
  for (const route of ['/', '/dashboard?fromDay=2026-04-01&toDay=2026-04-06&basis=posted']) {
    await page.goto(route);
    await expect(page.getByTestId(route === '/' ? 'workbench-content' : 'analysis-content')).toBeVisible();
    const colors = await page.evaluate(() => {
      const allElements = Array.from(document.querySelectorAll<HTMLElement>('*'));
      const secondary = allElements
        .filter((element) => element.classList.contains('ant-typography-secondary'))
        .map((element) => getComputedStyle(element).color);
      const alphaDerived = allElements
        .map((element) => getComputedStyle(element).color.replace(/\s/g, ''))
        .filter((value) => /^rgba\(0,0,0,0?\.45\)$/i.test(value));
      return { secondary, alphaDerived };
    });
    expect(colors.secondary.length, route).toBeGreaterThan(0);
    expect(new Set(colors.secondary), route).toEqual(new Set(['rgb(82, 97, 109)']));
    expect(colors.alphaDerived, route).toEqual([]);
  }
});

test('B7b missing and failed data retain reasons; refresh recovers', async ({ page }) => {
  let failed = true;
  await page.route('**/api/v1/web/dashboard', async (route) => {
    const response = await route.fetch(),
      body = await response.json();
    if (failed) {
      body.data.catalogHealth = { verification: 'unverifiable', reason: '目录尚未初始化，请上传目录', data: null };
      body.data.today = { verification: 'failed', reason: '该区块加载失败，请刷新重试', data: null };
      body.data.verification = 'failed';
    }
    await route.fulfill({ response, json: body });
  });
  await page.goto('/');
  await expect(page.getByText('部分数据加载失败', { exact: true })).toBeVisible();
  await expect(page.getByText('目录尚未初始化，请上传目录', { exact: true })).toBeVisible();
  await expect(page.getByTestId('workbench-inbound')).toContainText('—');
  await expect(page.getByTestId('workbench-inbound')).not.toContainText('0 吨');
  failed = false;
  await page.getByRole('button', { name: /刷\s*新/, exact: true }).click();
  await expect(page.getByText('部分数据加载失败', { exact: true })).toHaveCount(0);
});

test('B7b early request network failure shows retry without a duplicate automatic request', async ({ page }) => {
  let calls = 0;
  await page.route('**/api/v1/web/dashboard', async (route) => {
    calls++;
    if (calls === 1) await route.abort('failed');
    else await route.continue();
  });
  await page.goto('/');
  await expect(page.getByText('该区块加载失败，请刷新重试', { exact: true })).toBeVisible();
  expect(calls).toBe(1);
  await page.getByRole('button', { name: /刷\s*新/, exact: true }).click();
  await expect(page.getByTestId('workbench-content')).toBeVisible();
  expect(calls).toBe(2);
});

test('P7-1 今天先处理摘要条：固定顺序、计数与组链接', async ({ page }) => {
  await page.route('**/api/v1/web/dashboard', async (route) => {
    const response = await route.fetch(),
      body = await response.json(),
      pending = body.data.pending.data;
    pending.stale.count.value = 8;
    pending.inbound.count.value = 3;
    pending.outbound.count.value = 2;
    pending.stocktake.count.value = 1;
    pending.total.value = 14;
    await route.fulfill({ response, json: body });
  });
  await page.goto('/');
  const links = page.getByTestId('workbench-summary').getByRole('link');
  await expect(links).toHaveCount(4);
  const items = [
    ['已扫码超时', '8', '/outbound?quickStatus=pending&stale=true'],
    ['待确认入库', '3', '/inbound?postingState=pending&history=live'],
    ['待发货', '2', '/outbound?quickStatus=pending'],
    ['进行中盘点', '1', '/stocktakes?status=counting'],
  ] as const;
  for (const [index, [label, count, href]] of items.entries()) {
    await expect(links.nth(index)).toContainText(label);
    await expect(links.nth(index)).toContainText(count);
    await expect(links.nth(index)).toHaveAttribute('href', href);
  }
});

test('P7-1 今天先处理全零只显示无事可做', async ({ page }) => {
  await page.route('**/api/v1/web/dashboard', async (route) => {
    const response = await route.fetch(),
      body = await response.json(),
      pending = body.data.pending.data;
    for (const key of ['stale', 'inbound', 'outbound', 'stocktake'] as const) pending[key].count.value = 0;
    pending.total.value = 0;
    await route.fulfill({ response, json: body });
  });
  await page.goto('/');
  const summary = page.getByTestId('workbench-summary');
  await expect(summary).toContainText('今天没有待处理事项');
  await expect(summary.getByRole('link')).toHaveCount(0);
});

test('P7-1 KPI 迷你线只给今日收发，待确认/盘点不造历史环比', async ({ page }) => {
  await page.route('**/api/v1/web/dashboard', async (route) => {
    const response = await route.fetch(),
      body = await response.json();
    for (const [index, point] of body.data.trend14d.data.entries()) {
      point.inbound.grams.value = (10 + index) * 1_000_000;
      point.outbound.grams.value = (4 + index) * 1_000_000;
      point.inbound.packages.value = 10 + index;
      point.outbound.packages.value = 4 + index;
    }
    await route.fulfill({ response, json: body });
  });
  await page.goto('/');
  for (const kind of ['inbound', 'outbound'] as const)
    await expect(page.getByTestId(`workbench-${kind}`).locator('.wb-spark svg')).toHaveCount(1);
  for (const kind of ['pending', 'stocktake'] as const) {
    const card = page.getByTestId(`workbench-${kind}`);
    await expect(card.locator('.wb-spark svg')).toHaveCount(0);
    await expect(card).toContainText('无历史数据，不计算环比');
    await expect(card).not.toContainText('较昨日 —');
  }
});

test('P7-1 趋势未知不补 0：迷你线给原因、汇总用 — 加原因', async ({ page }) => {
  const reason = '存在无法归期的收发记录，数量待核实';
  await page.route('**/api/v1/web/dashboard', async (route) => {
    const response = await route.fetch(),
      body = await response.json();
    body.data.today.reason = reason;
    body.data.trend14d.reason = reason;
    for (const point of body.data.trend14d.data)
      for (const kind of ['inbound', 'outbound'] as const) {
        point[kind].grams.value = null;
        point[kind].packages.value = null;
        point[kind].grams.reason = reason;
        point[kind].packages.reason = reason;
      }
    await route.fulfill({ response, json: body });
  });
  await page.goto('/');
  await expect(page.getByTestId('workbench-inbound').locator('.wb-spark-empty')).toContainText(reason);
  const summary = page.getByTestId('workbench-trend-summary');
  await expect(summary).toContainText('14 天合计');
  await expect(summary.getByText('—').first()).toBeVisible();
  await summary.getByText('—').first().hover();
  await expect(page.getByRole('tooltip')).toContainText(reason);
});

test('P7-1 数据行一行 + ⓘ 给完整统计说明', async ({ page }) => {
  await page.goto('/');
  const meta = page.getByTestId('workbench-meta');
  await expect(meta).toContainText('含实桶合计');
  await expect(meta).not.toContainText('件重');
  await expect(meta).not.toContainText('折吨');
  await meta.getByRole('button', { name: '统计说明', exact: true }).focus();
  await expect(page.getByRole('tooltip')).toContainText('件重桶层');
});

test('P7-1 首屏分区骨架保留区块标题', async ({ page }) => {
  let release = () => {};
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route('**/api/v1/web/dashboard', async (route) => {
    await gate;
    await route.continue();
  });
  await page.goto('/');
  const skeleton = page.getByTestId('workbench-skeleton');
  await expect(skeleton).toBeVisible({ timeout: 15000 });
  for (const title of ['待我处理', '近14天收发趋势', '最近操作', '快捷入口', '今日车号关联单据', '目录健康', '交接证据'])
    await expect(skeleton.getByText(title, { exact: true })).toBeVisible();
  release();
  await expect(page.getByTestId('workbench-content')).toBeVisible();
});

test('P7-1 分区失败只替换该区块并提供重试', async ({ page }) => {
  let calls = 0;
  await page.route('**/api/v1/web/dashboard', async (route) => {
    calls += 1;
    const response = await route.fetch(),
      body = await response.json();
    if (calls === 1) {
      body.data.today = { verification: 'failed', reason: '今日收发加载失败，请重试', data: null };
      body.data.pending = { verification: 'failed', reason: '待办加载失败，请重试', data: null };
      body.data.verification = 'failed';
    }
    await route.fulfill({ response, json: body });
  });
  await page.goto('/');
  await expect(page.getByText('部分数据加载失败', { exact: true })).toBeVisible();
  await expect(page.getByTestId('workbench-inbound')).toContainText('—');
  await expect(page.getByTestId('workbench-todos').getByText('待办加载失败，请重试', { exact: true })).toBeVisible();
  await expect(page.getByTestId('workbench-todos').getByRole('button', { name: /重\s*试/ })).toBeVisible();
  await page.getByTestId('workbench-inbound').getByRole('button', { name: /重\s*试/ }).click();
  await expect(page.getByText('部分数据加载失败', { exact: true })).toHaveCount(0);
  await expect(page.getByTestId('workbench-content')).toContainText('已扫码超时');
  expect(calls).toBe(2);
});

test('P7-1 车号 6 条 + 查看全部弹出层与上限说明', async ({ page }) => {
  await page.route('**/api/v1/web/dashboard', async (route) => {
    const response = await route.fetch(),
      body = await response.json();
    const base = body.data.vehicleOrders.data.items[0] ?? {
      vehicle: '沪A00000',
      kind: 'outbound',
      number: 'CK20261209-0',
      label: '计划中',
      href: '/outbound/0',
      count: {
        value: 1,
        unit: '单',
        period: { from: body.data.asOf, to: body.data.asOf },
        basis: 'posted',
        verification: 'verified',
        reason: null,
      },
    };
    body.data.vehicleOrders.data.items = Array.from({ length: 10 }, (_, index) => ({
      ...base,
      vehicle: `沪A${String(index).padStart(5, '0')}`,
      number: `CK20261209-${index + 1}`,
      href: `/outbound/${index + 1}`,
    }));
    body.data.vehicleOrders.data.total.value = 79;
    await route.fulfill({ response, json: body });
  });
  await page.goto('/');
  const vehicles = page
    .locator('.wb-panel')
    .filter({ has: page.getByRole('heading', { name: '今日车号关联单据', exact: true }) });
  await expect(vehicles.locator('.wb-vehicle-chip')).toHaveCount(6);
  const all = vehicles.getByTestId('workbench-vehicles-all');
  await expect(all).toContainText('79');
  await all.click();
  const popover = page.locator('.ant-popover:visible');
  await expect(popover.locator('li')).toHaveCount(11);
  await expect(popover).toContainText('仅列今日最近 10 条');
});

test('P7-1 待办空组给专用下一步动作', async ({ page }) => {
  await page.route('**/api/v1/web/dashboard', async (route) => {
    const response = await route.fetch(),
      body = await response.json(),
      pending = body.data.pending.data;
    for (const key of ['stale', 'inbound', 'outbound', 'stocktake'] as const) {
      pending[key].count.value = 0;
      pending[key].items = [];
    }
    pending.total.value = 0;
    await route.fulfill({ response, json: body });
  });
  await page.goto('/');
  const expected = [
    ['stale', '查看出库列表', '/outbound'],
    ['inbound', '去登记入库', '/inbound/new'],
    ['outbound', '查看出库列表', '/outbound'],
    ['stocktake', '去开始盘点', '/stocktakes/new'],
  ] as const;
  for (const [key, action, href] of expected) {
    const group = page.locator(`[data-group="${key}"]`);
    await expect(group).toContainText('暂无待处理');
    await expect(group.getByRole('link', { name: action, exact: true })).toHaveAttribute('href', href);
  }
});
