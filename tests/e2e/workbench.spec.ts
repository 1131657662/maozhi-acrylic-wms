import { mkdir } from 'node:fs/promises';
import { expect, type Page } from '@playwright/test';
import type { Workbench, WorkbenchTodo } from '@wms/contracts';
import { test } from './list-test';

const EVIDENCE = '.local/evidence/workbench/2026-12-12-p13/e2e';

/** 工作台是单请求快照：所有用例只在响应夹具上改值，不新增 API/写操作。 */
async function dashboardFixture(page: Page, mutate: (body: { data: Workbench }) => void) {
  await page.route('**/api/v1/web/dashboard', async (route) => {
    const response = await route.fetch();
    const body = await response.json();
    mutate(body);
    await route.fulfill({ response, json: body });
  });
}

function todo(
  href: string,
  number: string,
  label: string,
  at: string,
  extra: Partial<WorkbenchTodo> = {},
): WorkbenchTodo {
  return { href, number, label, at, warehouse: '成品仓', elapsedHours: 3, overdue: false, ...extra };
}

/** 队列夹具：同单跨组（/outbound/101 同时在已扫码超时与待发货）、超时优先、各类型都有明细。 */
function queueFixture(body: { data: Workbench }) {
  const asOf = body.data.asOf;
  const pending = body.data.pending.data!;
  pending.stale.items = [
    todo('/outbound/101', 'CK-20261212-101', '计划中', asOf, { elapsedHours: 170, overdue: true }),
    todo('/outbound/102', 'CK-20261212-102', '计划中', asOf, { elapsedHours: 96, overdue: true }),
  ];
  pending.inbound.items = [todo('/inbound/201', 'RK-20261212-201', '待确认', asOf, { elapsedHours: 5 })];
  pending.outbound.items = [
    todo('/outbound/101', 'CK-20261212-101', '计划中', asOf, { elapsedHours: 170, overdue: true }),
  ];
  // 盘点行故意标已超时：验证「左条只表达已超时」对非 stale 类型同样成立，且超时行有「已超时」文字标签。
  pending.stocktake.items = [
    todo('/stocktakes/301', 'PD-20261212-301', '进行中', asOf, { elapsedHours: 7, overdue: true }),
  ];
  pending.stale.count.value = 8;
  pending.inbound.count.value = 3;
  pending.outbound.count.value = 2;
  pending.stocktake.count.value = 1;
  // 接口口径：pending.total = 待确认入库 + 未完成出库（apps/api/.../pending.ts），不含盘点/已扫码超时。
  pending.total.value = 5;
  pending.missingScanTime.value = 3;
}

function clearPending(body: { data: Workbench }) {
  const pending = body.data.pending.data!;
  for (const key of ['stale', 'inbound', 'outbound', 'stocktake'] as const) {
    pending[key].items = [];
    pending[key].count.value = 0;
  }
  pending.missingScanTime.value = 0;
  pending.total.value = 0;
}

const queueRows = (page: Page) => page.getByTestId('workbench-todos').locator('.wb-queue-row');
const queueMeta = (page: Page) => page.getByTestId('workbench-todos').locator('.wb-queue-meta');
const queueChip = (page: Page, name: RegExp) => page.getByTestId('workbench-todos').getByRole('button', { name });

test('P13 eight blocks, one shared request, contract copy and first screen', async ({ page }) => {
  const requests: string[] = [],
    errors: string[] = [];
  page.on('request', (request) => {
    if (request.url().includes('/api/v1/')) requests.push(request.url());
  });
  page.on('pageerror', (error) => errors.push(error.message));
  // 首屏判据用固定队列夹具（3 行），不依赖全量运行时的共享临时库累积单据（曾累积 522 单/13 行把趋势推出首屏）。
  await dashboardFixture(page, queueFixture);
  await page.goto('/');
  const content = page.getByTestId('workbench-content'),
    meta = page.getByTestId('workbench-meta');
  await expect(content).toBeVisible();
  // P3-3b2b-2：工作台今日/趋势已并入实桶，「仅按包数和吨数登记」提示必须移除，改为合口径说明。
  await expect(page.getByTestId('workbench-layer-notice')).toHaveCount(0);
  await expect(content).not.toContainText(/[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}/i);
  await expect(page.getByRole('main')).not.toContainText(/口径|快照|幂等|事务|回滚|落库|校验|枚举|接口/);
  // P13.2/P13.3：页头无描述句，数据行只留「数据截至 …」。
  await expect(meta).toContainText('数据截至');
  await expect(meta).not.toContainText('含按件重登记库存');
  await expect(page.getByText('今天该干什么', { exact: false })).toHaveCount(0);
  for (const title of ['待我处理', '快捷入口', '近14天收发趋势', '最近操作', '车号、目录与交接'])
    await expect(page.getByText(title, { exact: true }).first()).toBeVisible();
  // 「今天先处理」摘要条已删除（P13.5）。
  await expect(page.getByText('今天先处理', { exact: true })).toHaveCount(0);
  const trend = page.getByTestId('workbench-trend');
  await expect(trend).toBeVisible();
  await expect(trend.getByRole('link')).toHaveAttribute('href', /\/reports\/stock-summary\?/);
  await expect(page.locator('a[href*="/reports/monthly"]')).toHaveCount(0);
  expect(requests.filter((url) => url.endsWith('/web/dashboard'))).toHaveLength(1);
  expect(requests.filter((url) => url.includes('/stocktakes?status=counting'))).toHaveLength(0);
  for (const [label, href] of [
    ['登记入库', '/inbound/new'],
    ['新建出库', '/outbound/new'],
    ['开始盘点', '/stocktakes/new'],
    ['上传目录', '/catalog'],
  ])
    await expect(page.getByRole('link', { name: label, exact: true }).first()).toHaveAttribute('href', href!);
  await mkdir(EVIDENCE, { recursive: true });
  await page.setViewportSize({ width: 1440, height: 960 });
  // §P13.2：1440×960 首屏见 4 KPI、队列首行与趋势开头。
  await expect(page.locator('.wms-workbench-kpis')).toBeInViewport({ ratio: 1 });
  await expect(queueRows(page).first()).toBeInViewport({ ratio: 1 });
  await expect(trend).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false);
  await page.screenshot({ path: `${EVIDENCE}/workbench-1440.png`, fullPage: true });
  await page.setViewportSize({ width: 1280, height: 800 });
  // §P13.2：快捷入口在 1280×800 首屏可见。
  await expect(page.getByTestId('workbench-quick-actions')).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false);
  await page.screenshot({ path: `${EVIDENCE}/workbench-1280.png`, fullPage: true });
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
  await dashboardFixture(page, (body) => {
    if (!failed) return;
    body.data.catalogHealth = { verification: 'failed', reason: '目录尚未初始化，请上传目录', data: null };
    body.data.today = { verification: 'failed', reason: '该区块加载失败，请刷新重试', data: null };
    body.data.verification = 'failed';
  });
  await page.goto('/');
  await expect(page.getByText('部分数据加载失败', { exact: true })).toBeVisible();
  await expect(page.getByTestId('workbench-inbound')).toContainText('—');
  await expect(page.getByTestId('workbench-inbound')).not.toContainText('0 吨');
  // 目录健康并入默认收起的折叠带：摘要行给「部分数据不可用」，展开后可见具体原因与重试。
  const band = page.getByTestId('workbench-evidence-band');
  await expect(band).toContainText('部分数据不可用');
  await page.getByText('车号、目录与交接', { exact: true }).click();
  await expect(band.getByText('目录尚未初始化，请上传目录', { exact: true })).toBeVisible();
  await expect(band.getByRole('button', { name: /重\s*试/ })).toBeVisible();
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
  // P13.8：整页失败改「数据未能加载」+ 内联重试，不再只显示区块级文案。
  await expect(page.getByText('数据未能加载', { exact: true })).toBeVisible();
  expect(calls).toBe(1);
  await page.getByRole('button', { name: /重\s*试/ }).click();
  await expect(page.getByTestId('workbench-content')).toBeVisible();
  expect(calls).toBe(2);
});

test('P13 单据队列：同单按 href 合并、状态叠标签、chips 计数与本页过滤', async ({ page }) => {
  await dashboardFixture(page, queueFixture);
  await page.goto('/');
  const rows = queueRows(page);
  // 4 条明细单 + 跨组同单合并：stale(2) + inbound(1) + stocktake(1)，outbound 的 /outbound/101 与 stale 同单。
  await expect(rows).toHaveCount(4);
  await expect(page.locator('.wb-queue-number', { hasText: 'CK-20261212-101' })).toHaveCount(1);
  const shared = rows.filter({ hasText: 'CK-20261212-101' });
  await expect(shared).toContainText('已扫码超时');
  await expect(shared).toContainText('待发货');
  // 排序：已超时优先（含超时盘点），再按入库 → 出库 → 盘点。
  await expect(rows.nth(0)).toContainText('CK-20261212-101');
  await expect(rows.nth(1)).toContainText('CK-20261212-102');
  await expect(rows.nth(2)).toContainText('PD-20261212-301');
  await expect(rows.nth(3)).toContainText('RK-20261212-201');
  // 行内容：单号 / 仓库·状态 / 时间依据 / 状态标签 / 查看依据；不再有「详情 / 去处理」。
  await expect(rows.nth(3)).toContainText('成品仓 · 待确认');
  await expect(rows.nth(3)).toContainText('建单已 0 天');
  await expect(rows.nth(0)).toContainText('距扫码结束 170.0 小时');
  // 盘点行：时间是「盘点数据时间」+「已锁仓」，不写「快照」、也不误用「距扫码结束」。
  await expect(rows.nth(2)).toContainText('盘点数据时间');
  await expect(rows.nth(2)).toContainText('已锁仓 7.0 小时');
  await expect(rows.nth(2)).not.toContainText('已扫码结束');
  // 非 stale 的逾期行补「已超时」文字标签（不靠颜色单独传达）。
  await expect(rows.nth(2)).toHaveClass(/wb-queue-row--overdue/);
  await expect(rows.nth(2)).toContainText('已超时');
  await expect(rows.nth(3)).not.toHaveClass(/wb-queue-row--overdue/);
  for (const row of await rows.all())
    await expect(row.getByRole('button', { name: '查看依据', exact: true })).toBeVisible();
  // R-01：依据区内边距走 token（上/下 8、左/右 16）；展开/收起不改行内其他结构。
  const basis = rows.first().getByRole('button', { name: '查看依据', exact: true });
  await basis.click();
  await expect(basis).toHaveAttribute('aria-expanded', 'true');
  const detail = rows.first().locator('.wb-queue-detail');
  await expect(detail).toBeVisible();
  expect(
    await detail.evaluate((node) => {
      const style = getComputedStyle(node);
      return [style.paddingTop, style.paddingBottom, style.paddingLeft, style.paddingRight];
    }),
  ).toEqual(['8px', '8px', '16px', '16px']);
  await basis.click();
  await expect(detail).toHaveCount(0);
  // R-09 口径：待确认 KPI 用接口 total（= 待确认入库 3 + 未完成出库 2），与分项一致。
  const pendingCard = page.getByTestId('workbench-pending');
  await expect(pendingCard.locator('.wb-kpi-value')).toHaveText('5');
  await expect(pendingCard.locator('.wb-kpi-context')).toContainText('入库 3');
  await expect(pendingCard.locator('.wb-kpi-context')).toContainText('出库 2');
  // chips：「全部」不显示数字，分类显示接口 count；默认「全部」在本页过滤，meta 无单一列表链接。
  const all = queueChip(page, /^全部/);
  await expect(all).toHaveAttribute('aria-pressed', 'true');
  await expect(all.locator('b')).toHaveCount(0);
  const counts: [RegExp, string][] = [
    [/^已扫码超时/, '8'],
    [/^待确认入库/, '3'],
    [/^待发货/, '2'],
    [/^进行中盘点/, '1'],
  ];
  for (const [name, count] of counts) await expect(queueChip(page, name).locator('b')).toHaveText(count);
  // meta 行：本页展示 N 张 + 「N 张缺少扫码结束时间」；「全部」不给单一列表入口。
  await expect(queueMeta(page)).toContainText('本页展示 4 张');
  await expect(queueMeta(page)).toContainText('3 张缺少扫码结束时间');
  await expect(queueMeta(page).getByRole('link')).toHaveCount(0);
  // 具体类型 chip：本页过滤（不跳转）+ 唯一列表入口；键盘过滤后焦点仍在同一 chip。
  const stocktake = queueChip(page, /^进行中盘点/);
  await stocktake.focus();
  await page.keyboard.press('Enter');
  await expect(stocktake).toHaveAttribute('aria-pressed', 'true');
  expect(await page.evaluate(() => document.activeElement?.textContent)).toContain('进行中盘点');
  await expect(page).toHaveURL('/');
  await expect(rows).toHaveCount(1);
  await expect(queueMeta(page)).toContainText('本页展示 1 张');
  await expect(queueMeta(page).getByRole('link', { name: '在列表中查看', exact: true })).toHaveAttribute(
    'href',
    '/stocktakes?status=counting',
  );
  await queueChip(page, /^已扫码超时/).click();
  await expect(rows).toHaveCount(2);
  await expect(queueMeta(page).getByRole('link', { name: '查看全部 8 张', exact: true })).toHaveAttribute(
    'href',
    '/outbound?quickStatus=pending&stale=true',
  );
  await queueChip(page, /^待确认入库/).click();
  await expect(queueMeta(page).getByRole('link', { name: '查看全部 3 张', exact: true })).toHaveAttribute(
    'href',
    '/inbound?postingState=pending&history=live',
  );
  await queueChip(page, /^待发货/).click();
  await expect(rows).toHaveCount(1);
  await expect(queueMeta(page).getByRole('link', { name: '查看全部 2 张', exact: true })).toHaveAttribute(
    'href',
    '/outbound?quickStatus=pending',
  );
  // 同一地址入口在队列内只出现一处：meta 行 1 个，空态/其他位置不重复。
  await expect(page.getByTestId('workbench-todos').locator('a[href="/outbound?quickStatus=pending"]')).toHaveCount(1);
});

test('P13 待办全部清零只写「今天没有待处理事项」', async ({ page }) => {
  await dashboardFixture(page, clearPending);
  await page.goto('/');
  const todos = page.getByTestId('workbench-todos');
  await expect(todos).toContainText('今天没有待处理事项');
  await expect(queueRows(page)).toHaveCount(0);
  await expect(queueMeta(page)).toContainText('本页展示 0 张');
  await expect(queueMeta(page).getByRole('link')).toHaveCount(0);
  // 空态只给「去登记入库」这类动作，不重复列表入口。
  await expect(todos.getByRole('link', { name: '去登记入库', exact: true })).toHaveAttribute('href', '/inbound/new');
});

test('P13 KPI 迷你线只给今日收发，待确认/盘点不造历史环比', async ({ page }) => {
  await dashboardFixture(page, (body) => {
    const today = body.data.today.data!;
    today.inbound.grams.value = 653_217_600;
    today.inbound.packages.value = 1330;
    today.outbound.grams.value = 8_500;
    today.outbound.packages.value = 2;
    today.inboundChange.value = 12.5;
    today.outboundChange.value = -2;
    for (const [index, point] of body.data.trend14d.data!.entries()) {
      point.inbound.grams.value = (10 + index) * 1_000_000;
      point.outbound.grams.value = (4 + index) * 1_000_000;
      point.inbound.packages.value = 10 + index;
      point.outbound.packages.value = 4 + index;
    }
  });
  await page.goto('/');
  for (const kind of ['inbound', 'outbound'] as const)
    await expect(page.getByTestId(`workbench-${kind}`).locator('.wb-spark svg')).toHaveCount(1);
  for (const kind of ['pending', 'stocktake'] as const) {
    const card = page.getByTestId(`workbench-${kind}`);
    await expect(card.locator('.wb-spark svg')).toHaveCount(0);
    // P13.8：待确认/盘点不显示环比行，也不再写「无历史数据，不计算环比」这类实现说明。
    await expect(card).not.toContainText('较昨日');
    await expect(card).not.toContainText('无历史数据');
    await expect(card.locator('.wb-change')).toHaveCount(0);
    await expect(card.locator('.wb-kpi-context')).not.toContainText('环比');
  }
  // 收发卡有值才显示环比，且为中性灰。
  await expect(page.getByTestId('workbench-inbound')).toContainText('较昨日 ↑ 12.5%');
  await expect(page.getByTestId('workbench-outbound')).toContainText('较昨日 ↓ 2%');
});

test('P13 趋势未知不补 0：迷你线给原因、汇总用 — 加原因', async ({ page }) => {
  const reason = '存在无法归期的收发记录，数量待核实';
  await dashboardFixture(page, (body) => {
    body.data.today.reason = reason;
    body.data.trend14d.reason = reason;
    for (const point of body.data.trend14d.data!)
      for (const kind of ['inbound', 'outbound'] as const) {
        point[kind].grams.value = null;
        point[kind].packages.value = null;
        point[kind].grams.reason = reason;
        point[kind].packages.reason = reason;
      }
  });
  await page.goto('/');
  await expect(page.getByTestId('workbench-inbound').locator('.wb-spark-empty')).toContainText(reason);
  const trend = page.getByTestId('workbench-trend');
  await expect(trend).toContainText('数量待核实');
  const summary = page.getByTestId('workbench-trend-summary');
  await expect(summary).toContainText('14 天合计');
  await expect(summary.getByText('—').first()).toBeVisible();
  await summary.getByText('—').first().hover();
  await expect(page.getByRole('tooltip')).toContainText(reason);
});

test('P13 趋势日期集合不齐：13/14 天、无合计与表尾、明细仍可展开', async ({ page }) => {
  await dashboardFixture(page, (body) => {
    body.data.trend14d.data = body.data.trend14d.data!.slice(0, 13);
  });
  await page.goto('/');
  const trend = page.getByTestId('workbench-trend');
  await expect(trend.getByRole('status')).toContainText('近 14 天日期数据不完整（13/14 天）');
  // 日期集合不齐：不给合计、不画图、没有表尾 tfoot。
  await expect(page.getByTestId('workbench-trend-summary')).toHaveCount(0);
  await expect(trend.locator('canvas')).toHaveCount(0);
  await expect(trend.locator('tfoot')).toHaveCount(0);
  // 每日明细仍可展开核对，且为 6 列数据表。
  await trend.getByText('每日明细').click();
  const headers = trend.locator('thead th');
  await expect(headers).toHaveCount(6);
  for (const [index, title] of ['日期', '入库（吨）', '入库（包）', '出库（吨）', '出库（包）', '净额（吨）'].entries())
    await expect(headers.nth(index)).toHaveText(title!);
  await expect(trend.locator('tbody tr')).toHaveCount(13);
  await expect(trend.locator('tfoot')).toHaveCount(0);
});

test('P13 数据行一行 + ⓘ 给完整统计说明', async ({ page }) => {
  await page.goto('/');
  const meta = page.getByTestId('workbench-meta');
  await expect(meta).toContainText('数据截至');
  await expect(meta).not.toContainText('含按件重登记库存');
  await expect(meta).not.toContainText('件重');
  await expect(meta).not.toContainText('折吨');
  await meta.getByRole('button', { name: '统计说明', exact: true }).focus();
  const tooltip = page.getByRole('tooltip');
  await expect(tooltip).toContainText('含按件重登记库存');
  await expect(tooltip).toContainText('重量按各件实际重量合计');
});

test('P13 首屏分区骨架保留区块标题', async ({ page }) => {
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
  for (const title of ['待我处理', '快捷入口', '近14天收发趋势', '最近操作', '车号、目录与交接'])
    await expect(skeleton.getByText(title, { exact: true })).toBeVisible();
  // 4 卡骨架保留标签，队列行/趋势/快捷入口 tile 各有骨架。
  for (const label of ['今日入库', '今日出库', '待确认', '进行中盘点'])
    await expect(skeleton.getByText(label, { exact: true })).toBeVisible();
  await expect(skeleton.locator('.wb-quick-tile-skeleton')).toHaveCount(4);
  release();
  await expect(page.getByTestId('workbench-content')).toBeVisible();
});

test('P13 分区失败只替换该区块并提供重试', async ({ page }) => {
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
  // 未失败块与失败块各自给原因/重试；未知不显示 0。
  await expect(page.getByTestId('workbench-inbound').getByRole('button', { name: /重\s*试/ })).toBeVisible();
  const todos = page.getByTestId('workbench-todos');
  await expect(todos.getByText('待办加载失败，请重试', { exact: true })).toBeVisible();
  await todos.getByRole('button', { name: /重\s*试/ }).click();
  await expect(page.getByText('部分数据加载失败', { exact: true })).toHaveCount(0);
  await expect(page.getByTestId('workbench-content')).toContainText('已扫码超时');
  await expect(queueRows(page).first()).toBeVisible();
  expect(calls).toBe(2);
  // 重试真实恢复后焦点落回队列区块容器（P13.8），不是 BODY。
  expect(await page.evaluate(() => document.activeElement?.id)).toBe('queue-panel');
});

test('P13 车号 6 条 + 查看全部弹出层与上限说明（折叠带展开）', async ({ page }) => {
  await dashboardFixture(page, (body) => {
    const base = body.data.vehicleOrders.data!.items[0] ?? {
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
    body.data.vehicleOrders.data!.items = Array.from({ length: 10 }, (_, index) => ({
      ...base,
      vehicle: `沪A${String(index).padStart(5, '0')}`,
      number: `CK20261209-${index + 1}`,
      href: `/outbound/${index + 1}`,
    }));
    body.data.vehicleOrders.data!.total.value = 79;
  });
  await page.goto('/');
  // 折叠带默认收起：摘要行只列异常，不写「无异常」；收起时车号 chip 不可见。
  const band = page.getByTestId('workbench-evidence-band');
  await expect(band).not.toContainText('无异常');
  await expect(band.locator('.wb-vehicle-chip:visible')).toHaveCount(0);
  await page.getByText('车号、目录与交接', { exact: true }).click();
  await expect(band.locator('.wb-vehicle-chip')).toHaveCount(6);
  const all = band.getByTestId('workbench-vehicles-all');
  await expect(all).toContainText('79');
  await all.click();
  const popover = page.locator('.ant-popover:visible');
  // 弹出层只列本次响应 ≤10 条，另给上限说明。
  await expect(popover.locator('li')).toHaveCount(10);
  await expect(popover).toContainText('仅列今日最近 10 条');
  await page.keyboard.press('Escape');
  // 展开后三块并排（1440 三列）。
  const blocks = band.locator('.wb-evidence-grid > .wb-evidence-block');
  await expect(blocks).toHaveCount(3);
  const tops = await blocks.evaluateAll((nodes) => nodes.map((node) => Math.round(node.getBoundingClientRect().top)));
  expect(new Set(tops).size).toBe(1);
});

test('P13 分类 0 与分类计数未知：返回全部待办，不重复列表入口', async ({ page }) => {
  await dashboardFixture(page, (body) => {
    const pending = body.data.pending.data!;
    pending.stale.items = [];
    pending.stale.count.value = 0;
    pending.inbound.items = [];
    pending.inbound.count.value = 0;
    pending.outbound.items = [];
    pending.outbound.count.value = 0;
    pending.stocktake.items = [
      todo('/stocktakes/301', 'PD-20261212-301', '进行中', body.data.asOf, { elapsedHours: 7 }),
    ];
    pending.stocktake.count.value = 1;
    pending.total.value = 1;
    pending.missingScanTime.value = 0;
  });
  await page.goto('/');
  const todos = page.getByTestId('workbench-todos');
  await queueChip(page, /^待确认入库/).click();
  await expect(todos).toContainText('当前没有待确认入库单');
  await expect(queueRows(page)).toHaveCount(0);
  const empty = todos.locator('.wb-queue-empty');
  await expect(empty.getByRole('link')).toHaveCount(0);
  const back = empty.getByRole('button', { name: '返回全部待办', exact: true });
  await expect(back).toBeVisible();
  // 列表入口只在 meta 行：分类 0 时给「在列表中查看」。
  await expect(queueMeta(page).getByRole('link', { name: '在列表中查看', exact: true })).toHaveAttribute(
    'href',
    '/inbound?postingState=pending&history=live',
  );
  await back.click();
  await expect(queueChip(page, /^全部/)).toHaveAttribute('aria-pressed', 'true');
  await expect(queueRows(page)).toHaveCount(1);
  expect(await page.evaluate(() => document.activeElement?.textContent)).toContain('全部');
});

test('P13 分类计数未知：写「数量待核实」并给返回全部待办，不猜 0', async ({ page }) => {
  await dashboardFixture(page, (body) => {
    const pending = body.data.pending.data!;
    pending.stale.items = [];
    pending.stale.count.value = 0;
    pending.inbound.items = [];
    pending.inbound.count.value = null;
    pending.outbound.items = [];
    pending.outbound.count.value = 0;
    pending.stocktake.items = [];
    pending.stocktake.count.value = 0;
    pending.total.value = null;
    pending.missingScanTime.value = 0;
  });
  await page.goto('/');
  const todos = page.getByTestId('workbench-todos');
  await queueChip(page, /^待确认入库/).click();
  await expect(todos).toContainText('本页未返回待确认入库明细，数量待核实');
  await expect(todos.getByRole('button', { name: '返回全部待办', exact: true })).toBeVisible();
  // 未知不补 0：分类 chip 显示「—」而不是 0。
  await expect(queueChip(page, /^待确认入库/).locator('b')).toHaveText('—');
});

test('P13 每日明细断点：<1280 用 MM-DD 并可访问完整日期，1280 起为完整日期', async ({ page }) => {
  await dashboardFixture(page, (body) => {
    for (const point of body.data.trend14d.data!) {
      point.inbound.grams.value = 10_000_000;
      point.outbound.grams.value = 5_000_000;
      point.inbound.packages.value = 10;
      point.outbound.packages.value = 5;
    }
  });
  // §P13.6 是严格小于：<1280 收成 MM-DD；1280 本身仍用完整日期（t15/3a7ff8e2 断点边界）。
  for (const [width, compact] of [
    [1024, true],
    [1279, true],
    [1280, false],
    [1440, false],
  ] as const) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/');
    const trend = page.getByTestId('workbench-trend');
    await expect(trend.locator('canvas')).toHaveCount(1, { timeout: 20000 });
    await trend.getByText('每日明细').click();
    const dateCell = trend.locator('tbody tr').first().locator('th');
    if (compact) {
      const short = dateCell.locator('.wb-daily-date');
      await expect(short).toHaveText(/^\d{2}-\d{2}$/);
      // 完整日期通过可聚焦元素的可访问名给出，不用裸 title。
      await expect(short).toHaveAttribute('aria-label', /^\d{4}-\d{2}-\d{2}$/);
      await expect(short).toHaveAttribute('tabindex', '0');
      expect(await short.getAttribute('title')).toBeNull();
      await short.focus();
      await expect(page.getByRole('tooltip')).toContainText(/^\d{4}-\d{2}-\d{2}$/);
    } else {
      await expect(dateCell).toHaveText(/^\d{4}-\d{2}-\d{2}$/);
      await expect(dateCell.locator('.wb-daily-date')).toHaveCount(0);
    }
  }
});

test('P13 趋势失败重试后真实恢复，焦点落回 #trend-panel', async ({ page }) => {
  let calls = 0;
  await page.route('**/api/v1/web/dashboard', async (route) => {
    calls += 1;
    const response = await route.fetch(),
      body = await response.json();
    if (calls === 1) body.data.trend14d = { verification: 'failed', reason: '趋势加载失败，请重试', data: null };
    else
      // 种子响应的逐日包数可能为未知；恢复态补成「已知且非零」，确保趋势按 ready 画图（不是缺数收窄）。
      for (const point of body.data.trend14d.data ?? []) {
        point.inbound.grams.value = 10_000_000;
        point.outbound.grams.value = 5_000_000;
        point.inbound.packages.value = 10;
        point.outbound.packages.value = 5;
      }
    await route.fulfill({ response, json: body });
  });
  await page.goto('/');
  const trend = page.getByTestId('workbench-trend');
  await expect(trend.getByText('趋势加载失败，请重试', { exact: true })).toBeVisible();
  await trend.getByRole('button', { name: /重\s*试/ }).click();
  // 真实恢复：重新拉取同一快照后出现图与合计，不是只弹提示。
  await expect(trend.locator('canvas')).toHaveCount(1, { timeout: 20000 });
  await expect(page.getByTestId('workbench-trend-summary')).toBeVisible();
  expect(calls).toBe(2);
  // P13.8：键盘/点击重试恢复后焦点落 #trend-panel（tabindex=-1），不是 BODY。
  await expect.poll(() => page.evaluate(() => document.activeElement?.id)).toBe('trend-panel');
});
