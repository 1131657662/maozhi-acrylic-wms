import { expect, type Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { WEB_LIST_VIEW_SCHEMA_VERSION } from '@wms/contracts';
import { seedListEvidence } from '../../scripts/e2e-list-fixtures';
import { e2eDatabase, inventoryCell, post } from './inventory-helpers';
import { test } from './list-test';

const VIEWS = `b6b-list-views:owner:inbound:v${WEB_LIST_VIEW_SCHEMA_VERSION}`;
const DEFAULT = `b6b-list-default-view:owner:inbound:v${WEB_LIST_VIEW_SCHEMA_VERSION}`;
const rows = (page: Page) => page.getByTestId('inbound-list').locator('tbody tr[data-row-key]');
const bar = (page: Page) => page.getByTestId('default-view-bar');
const trigger = (page: Page) => page.getByTestId('list-filters').getByRole('button', { name: '视图' });

test.beforeAll(async () => {
  const db = e2eDatabase();
  try {
    await seedListEvidence(db);
  } finally {
    await db.close();
  }
});

/** 保存一个带显式条件的视图并设为默认（URL 模式进入 → 保存 → 选中 → 设为默认）。 */
async function saveAndDefault(page: Page, keyword = 'WL-RK-00000') {
  await page.goto(`/inbound?keyword=${keyword}`);
  await expect(rows(page)).toHaveCount(10);
  await trigger(page).click();
  await page.getByRole('menuitem', { name: '保存当前视图…' }).click();
  await page.getByRole('textbox', { name: '视图名称' }).fill('W01 常用');
  await page.getByRole('button', { name: /确\s*定/ }).click();
  await expect(trigger(page)).toBeFocused();
  await trigger(page).click();
  await page.getByRole('menuitem', { name: '设为默认视图' }).click();
  await expect(page.getByText('已将「W01 常用」设为默认视图')).toBeVisible();
}

async function selectView(page: Page) {
  await trigger(page).click();
  await page.getByRole('menuitem', { name: /W01 常用/ }).click();
  await trigger(page).click();
}

test('P10 设为默认：默认 key 与视图 key 分离，首屏一次请求即按默认条件，刷新仍应用', async ({ page }) => {
  const requests: string[] = [];
  page.on('request', (request) => {
    if (request.url().includes('/web/lists/inbound?')) requests.push(request.url());
  });
  // 无默认时不占位、无布局位移。
  await page.goto('/inbound');
  await expect(rows(page)).toHaveCount(50);
  await expect(bar(page)).toHaveCount(0);

  await saveAndDefault(page);
  const stored = await page.evaluate(
    ([viewsKey, defaultKey]) => ({
      views: JSON.parse(localStorage.getItem(viewsKey) ?? 'null'),
      defaultValue: JSON.parse(localStorage.getItem(defaultKey) ?? 'null'),
    }),
    [VIEWS, DEFAULT] as const,
  );
  expect(stored.defaultValue).toEqual({ name: 'W01 常用' });
  expect(stored.views[0]).toMatchObject({ name: 'W01 常用', params: { keyword: 'WL-RK-00000' } });
  expect(stored.views[0]).not.toHaveProperty('isDefault');

  requests.length = 0;
  await page.goto('/inbound');
  await expect(bar(page)).toBeVisible();
  await expect(page.getByTestId('default-view-name')).toHaveText('W01 常用');
  // UI-CONSISTENCY：名称未截断不弹 Tooltip（无原生 title）；只有真实截断（scrollWidth > clientWidth）才弹。
  const name = page.getByTestId('default-view-name');
  const nameTip = page.getByRole('tooltip');
  expect(await name.getAttribute('title')).toBeNull();
  await name.hover();
  await expect(nameTip).toHaveCount(0);
  await name.evaluate((element) => {
    (element as HTMLElement).style.width = '32px';
  });
  await page.mouse.move(0, 0);
  await name.hover();
  await expect(nameTip).toHaveText('W01 常用');
  await page.mouse.move(0, 0);
  await name.evaluate((element) => {
    (element as HTMLElement).style.removeProperty('width');
  });
  await name.hover();
  await expect(nameTip).toHaveCount(0);
  await page.mouse.move(0, 0);
  // 清除按钮 Tooltip 与 aria-label 一致；focus 显示、blur/Esc 关闭（F-02：trigger 含 focus）。
  const clearDefault = bar(page).getByRole('button', { name: '清除默认视图筛选' });
  await clearDefault.hover();
  await expect(page.getByRole('tooltip')).toHaveText('清除默认视图筛选');
  await page.mouse.move(0, 0);
  await expect(page.getByRole('tooltip')).toHaveCount(0);
  expect(await clearDefault.getAttribute('title')).toBeNull();
  await clearDefault.focus();
  await expect(page.getByRole('tooltip')).toHaveText('清除默认视图筛选');
  await clearDefault.blur();
  await expect(page.getByRole('tooltip')).toHaveCount(0);
  await clearDefault.focus();
  await expect(page.getByRole('tooltip')).toHaveText('清除默认视图筛选');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('tooltip')).toHaveCount(0);
  await clearDefault.blur();
  await page.mouse.move(0, 0);
  await expect(rows(page)).toHaveCount(10);
  // 首屏首个列表请求就带默认条件：没有「先全部、再默认」的二次请求。
  expect(requests[0]).toContain('keyword=WL-RK-00000');
  expect(requests.filter((url) => !url.includes('keyword=WL-RK-00000'))).toEqual([]);
  // 应用默认不改写 URL。
  expect(await page.evaluate(() => location.search)).toBe('');
  console.log('P10_DEFAULT first_request=' + (requests[0] ?? '') + ' rows=10 url_rewritten=0');
});

test('P10 URL 显式条件优先，仅 page 等非筛选键仍套默认，查看全部清条件并可再次套用', async ({ page }) => {
  await saveAndDefault(page);

  await page.goto('/inbound?keyword=WL-RK-000001');
  await expect(bar(page)).toHaveCount(0);
  await expect(rows(page)).toHaveCount(1);

  // 非筛选键（page/sortBy/direction）不触发 URL 模式；页码被忽略，回第 1 页，URL 不被改写。
  await page.goto('/inbound?page=2&sortBy=receiptNo&direction=asc');
  await expect(bar(page)).toBeVisible();
  await expect(rows(page)).toHaveCount(10);
  expect(new URL(page.url()).searchParams.get('page')).toBe('2');
  await expect(page.getByTestId('inbound-list').locator('li[title="1"].ant-pagination-item-active')).toHaveCount(1);

  await page.getByRole('button', { name: '查看全部' }).click();
  await expect(bar(page)).toHaveCount(0);
  await expect(rows(page)).toHaveCount(50);
  expect(await page.evaluate(() => location.search)).toBe('');

  // 刷新且 URL 无业务筛选 → 再次套用默认（显式默认的正确语义）。
  await page.goto('/inbound');
  await expect(bar(page)).toBeVisible();
  await expect(rows(page)).toHaveCount(10);
  console.log('P10_PRIORITY url_mode=1 page_only_default=1 view_all=50 reapply=1');
});

test('P10 取消默认、重命名默认视图、删除默认视图都会同步默认指向', async ({ page }) => {
  await saveAndDefault(page);

  // 默认标记：主色 ★ + 文本「默认」。
  await selectView(page);
  await expect(page.getByRole('menuitem', { name: /W01 常用/ })).toContainText('默认');
  await page.getByRole('menuitem', { name: '取消默认视图' }).click();
  await expect(page.getByText('已取消默认视图')).toBeVisible();
  expect(await page.evaluate((key) => localStorage.getItem(key), DEFAULT)).toBeNull();
  await page.goto('/inbound');
  await expect(bar(page)).toHaveCount(0);

  // 重新设默认后重命名：默认指向新名，刷新仍生效。
  await selectView(page);
  await page.getByRole('menuitem', { name: '设为默认视图' }).click();
  await expect(page.getByText('已将「W01 常用」设为默认视图')).toBeVisible();
  await selectView(page);
  await page.getByRole('menuitem', { name: '重命名…' }).click();
  await page.getByRole('textbox', { name: '新视图名称' }).fill('W02 常用');
  await page.getByRole('button', { name: /确\s*定/ }).click();
  await expect(page.getByText('已重命名默认视图为「W02 常用」')).toBeVisible();
  expect(await page.evaluate((key) => JSON.parse(localStorage.getItem(key)!).name, DEFAULT)).toBe('W02 常用');
  await page.goto('/inbound');
  await expect(page.getByTestId('default-view-name')).toHaveText('W02 常用');
  await expect(rows(page)).toHaveCount(10);

  // 删除默认视图：同批清默认 key、回全部，不留下悬空默认。
  await trigger(page).click();
  await page.getByRole('menuitem', { name: /W02 常用/ }).click();
  await trigger(page).click();
  await page.getByRole('menuitem', { name: '删除' }).click();
  // A28/P0-9：删除默认视图走 Popconfirm 并点名目标视图，确认后才清默认 key/回落全部。
  const removeConfirm = page.locator('.ant-popconfirm:visible').filter({ hasText: '删除此保存视图？' });
  await expect(removeConfirm).toContainText('W02 常用');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await removeConfirm.getByRole('button', { name: /删\s*除/ }).click();
  await expect(page.getByText('默认视图已删除，已回到全部')).toBeVisible();
  expect(await page.evaluate((key) => localStorage.getItem(key), DEFAULT)).toBeNull();
  expect(await page.evaluate((key) => localStorage.getItem(key), VIEWS)).toBe('[]');
  await expect(rows(page)).toHaveCount(50);
  console.log('P10_SYNC cancel=1 rename_follow=1 delete_clears_default=1');
});

test('P10 默认视图失效（视图不存在 / 参数无法识别）回落全部并中文提示，不自动覆盖视图', async ({ page }) => {
  await page.addInitScript(
    ([viewsKey, defaultKey]) => {
      localStorage.setItem(
        viewsKey,
        JSON.stringify([{ schemaVersion: 1, name: '已被删除的视图', params: {}, columns: {} }]),
      );
      localStorage.setItem(defaultKey, JSON.stringify({ name: '不存在的视图' }));
    },
    [VIEWS, DEFAULT] as const,
  );
  await page.goto('/inbound');
  await expect(page.getByTestId('default-view-notice')).toHaveText('默认视图已失效，已回到全部');
  await expect(rows(page)).toHaveCount(50);
  expect(await page.evaluate((key) => localStorage.getItem(key), DEFAULT)).toBeNull();

  // 参数键不被该页接受：本次回全部，但保留用户视图与默认标记（不自动改写、不静默丢条件）。
  await page.addInitScript(
    ([viewsKey, defaultKey]) => {
      localStorage.setItem(
        viewsKey,
        JSON.stringify([
          { schemaVersion: 1, name: '异常视图', params: { keyword: 'WL-RK-00000', 未知参数: 'x' }, columns: {} },
        ]),
      );
      localStorage.setItem(defaultKey, JSON.stringify({ name: '异常视图' }));
    },
    [VIEWS, DEFAULT] as const,
  );
  await page.goto('/inbound');
  await expect(page.getByTestId('default-view-notice')).toHaveText('默认视图已失效，已回到全部');
  await expect(rows(page)).toHaveCount(50);
  expect(await page.evaluate((key) => localStorage.getItem(key), DEFAULT)).toBe('{"name":"异常视图"}');
  console.log('P10_INVALID missing_self_heal=1 unknown_params=fallback keep_view=1');
});

test('P10 默认视图引用已不存在的货主：忽略该条件、保留其余条件并常显中文提示', async ({ page }) => {
  await page.addInitScript(
    ([viewsKey, defaultKey]) => {
      localStorage.setItem(
        viewsKey,
        JSON.stringify([
          {
            schemaVersion: 1,
            name: 'W01 常用',
            params: { keyword: 'WL-RK-00000', owner: 'WL-NO-OWNER' },
            columns: {},
          },
        ]),
      );
      localStorage.setItem(defaultKey, JSON.stringify({ name: 'W01 常用' }));
    },
    [VIEWS, DEFAULT] as const,
  );
  await page.goto('/inbound');
  await expect(bar(page)).toBeVisible();
  await expect(page.getByTestId('default-view-notice')).toContainText('已不存在');
  await expect(page.getByTestId('default-view-notice')).toContainText('货主');
  // UI-CONSISTENCY：提示条不再始终弹 Tooltip，未截断不弹；真实截断才显示全文。
  const noticeLine = page.getByTestId('default-view-notice').locator('.ellipsis');
  await expect(noticeLine).toHaveCount(1);
  await noticeLine.hover();
  await expect(page.getByRole('tooltip')).toHaveCount(0);
  await noticeLine.evaluate((element) => {
    (element as HTMLElement).style.width = '40px';
  });
  await page.mouse.move(0, 0);
  await noticeLine.hover();
  await expect(page.getByRole('tooltip')).toContainText('已不存在');
  await expect(page.getByRole('tooltip')).toContainText('货主');
  await page.mouse.move(0, 0);
  await expect(page.getByRole('tooltip')).toHaveCount(0);
  await expect(rows(page)).toHaveCount(10);
  // 不改写用户视图，也不取消默认。
  const view = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)!)[0], VIEWS);
  expect(view.params.owner).toBe('WL-NO-OWNER');
  expect(await page.evaluate((key) => localStorage.getItem(key), DEFAULT)).toBe('{"name":"W01 常用"}');
  console.log('P10_IGNORED owner_condition_ignored=1 rest_kept=1 notice=1');
});

test('P10 清空本地存储与用户隔离：不崩、不出现 undefined、工具条仍可用', async ({ page }) => {
  // 其它账号的默认不影响当前账号。
  await page.addInitScript(
    (key) => localStorage.setItem(key, JSON.stringify({ name: 'W01 常用' })),
    `b6b-list-default-view:admin:inbound:v${WEB_LIST_VIEW_SCHEMA_VERSION}`,
  );
  await page.goto('/inbound');
  await expect(bar(page)).toHaveCount(0);
  await expect(rows(page)).toHaveCount(50);

  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await expect(bar(page)).toHaveCount(0);
  await expect(page.getByText('默认视图：undefined')).toHaveCount(0);
  await expect(rows(page)).toHaveCount(50);
  await trigger(page).click();
  await expect(page.getByRole('menuitem', { name: '保存当前视图…' })).toBeVisible();
  console.log('P10_STORAGE user_isolation=1 cleared=1 toolbar_visible=1');
});

test('P10 从详情返回按还原 URL：有显式条件不叠加默认，无条件下恢复默认', async ({ page }) => {
  await saveAndDefault(page);

  await page.goto('/inbound?keyword=WL-RK-000001');
  await expect(rows(page)).toHaveCount(1);
  await rows(page).first().getByRole('link').first().click();
  await expect(page).toHaveURL(/\/inbound\/[^?]+/);
  await page.goBack();
  await expect(page).toHaveURL(/keyword=WL-RK-000001/);
  await expect(bar(page)).toHaveCount(0);
  await expect(rows(page)).toHaveCount(1);

  await page.goto('/inbound');
  await expect(bar(page)).toBeVisible();
  await page.locator('[data-testid="inbound-list"] tbody tr[data-row-key] a').first().click();
  await expect(page).toHaveURL(/\/inbound\/[^?]+/);
  await page.goBack();
  await expect(rows(page)).toHaveCount(10);
  await expect(bar(page)).toBeVisible();
  console.log('P10_BACK url_mode=1 default_mode=1 stacked_conditions=0');
});

test('P10 报表壳工具条：设为默认后顶部条在筛选后、KPI 前，条件进入首屏请求', async ({ page }) => {
  const requests: string[] = [];
  page.on('request', (request) => {
    if (request.url().includes('/web/reports/details?')) requests.push(request.url());
  });
  await page.goto('/reports/details?product=RPT-P');
  const toolbar = page.getByTestId('report-filter-section');
  const trigger = toolbar.getByTestId('report-view-trigger');
  await expect(trigger).toBeVisible();
  await expect(toolbar.getByTestId('report-view-current')).toContainText('当前：全部');
  // F-01：报表工具条「当前：…」名称改用测量式 OverflowText：未截断不弹、真实截断才显示全文、无原生 title。
  const currentState = toolbar.getByTestId('report-view-current');
  const currentLine = currentState.locator('.ellipsis');
  await expect(currentLine).toHaveText('当前：全部');
  expect(await currentLine.getAttribute('title')).toBeNull();
  expect(await currentState.getAttribute('title')).toBeNull();
  await page.mouse.move(0, 0);
  await currentLine.hover();
  await expect(page.getByRole('tooltip')).toHaveCount(0);
  await currentLine.focus();
  await expect(page.getByRole('tooltip')).toHaveCount(0);
  await currentLine.blur();
  await currentLine.evaluate((element) => {
    (element as HTMLElement).style.width = '40px';
  });
  await page.mouse.move(0, 0);
  await currentLine.hover();
  await expect(page.getByRole('tooltip')).toHaveText('当前：全部');
  await page.mouse.move(0, 0);
  await currentLine.evaluate((element) => {
    (element as HTMLElement).style.removeProperty('width');
  });
  await currentLine.hover();
  await expect(page.getByRole('tooltip')).toHaveCount(0);
  await page.mouse.move(0, 0);
  // V08 方案 A：保存当前视图（紧凑「视图 ▾」菜单 + 名称弹窗），原整行工具条不再出现。
  await trigger.click();
  await page.getByRole('menuitem', { name: '保存当前视图…' }).click();
  await page.getByRole('textbox', { name: '视图名称' }).fill('报表常用');
  await page.getByRole('button', { name: /确\s*定/ }).click();
  await expect(trigger).toBeFocused();
  await expect(toolbar.getByTestId('report-view-current')).toContainText('报表常用');
  await trigger.click();
  await page.getByRole('menuitem', { name: '设为默认视图' }).click();
  await expect(page.getByText('已将「报表常用」设为默认视图')).toBeVisible();
  await expect(toolbar.getByTestId('report-view-default')).toContainText('默认：报表常用');
  // F-01：「默认：…」名称同样只在真实截断时显示全文；未截断 hover/focus 不弹、无原生 title。
  const defaultState = toolbar.getByTestId('report-view-default');
  const defaultLine = defaultState.locator('.ellipsis');
  await expect(defaultLine).toHaveText('默认：报表常用');
  expect(await defaultLine.getAttribute('title')).toBeNull();
  expect(await defaultState.getAttribute('title')).toBeNull();
  await page.mouse.move(0, 0);
  await defaultLine.hover();
  await expect(page.getByRole('tooltip')).toHaveCount(0);
  await defaultLine.focus();
  await expect(page.getByRole('tooltip')).toHaveCount(0);
  await defaultLine.blur();
  await defaultLine.evaluate((element) => {
    (element as HTMLElement).style.width = '40px';
  });
  await page.mouse.move(0, 0);
  await defaultLine.hover();
  await expect(page.getByRole('tooltip')).toHaveText('默认：报表常用');
  await page.mouse.move(0, 0);
  await defaultLine.evaluate((element) => {
    (element as HTMLElement).style.removeProperty('width');
  });
  await defaultLine.hover();
  await expect(page.getByRole('tooltip')).toHaveCount(0);
  await page.mouse.move(0, 0);

  requests.length = 0;
  await page.goto('/reports/details');
  await expect(bar(page)).toBeVisible();
  await expect(page.getByTestId('default-view-name')).toHaveText('报表常用');
  await expect(page.getByTestId('report-filter-section').getByTestId('report-view-current')).toContainText('报表常用');
  expect(requests[0]).toContain('product=RPT-P');
  // 位置：筛选区之后、图表/KPI 之前。
  const order = await page.evaluate(() => {
    const section = document.querySelector('[data-testid="report-filter-section"]');
    const barNode = document.querySelector('[data-testid="default-view-bar"]');
    const chart = document.querySelector('[data-testid="report-chart-slot"]');
    if (!section || !barNode) return null;
    const after = (left: Element, right: Element) =>
      Boolean(left.compareDocumentPosition(right) & Node.DOCUMENT_POSITION_FOLLOWING);
    return { afterFilter: after(section, barNode), beforeChart: chart ? after(barNode, chart) : true };
  });
  expect(order).toEqual({ afterFilter: true, beforeChart: true });
  // 菜单键盘：默认标记可见、Esc 关闭并归还焦点。
  const reportTrigger = page.getByTestId('report-filter-section').getByTestId('report-view-trigger');
  await reportTrigger.click();
  await expect(page.getByRole('menuitem', { name: /报表常用/ })).toContainText('默认');
  await page.getByRole('menuitem', { name: /报表常用/ }).press('Escape');
  await expect(reportTrigger).toBeFocused();
  // F-02 工具条壳：取消默认同样退出默认态并归位选择（顶部条消失、default key 删除、下次进入无条）。
  await reportTrigger.click();
  await page.getByRole('menuitem', { name: '取消默认视图' }).click();
  await expect(page.getByText('已取消默认视图')).toBeVisible();
  await expect(bar(page)).toHaveCount(0);
  expect(await page.evaluate((key) => localStorage.getItem(key), 'b6b-list-default-view:owner:report-details:v1')).toBeNull();
  await page.goto('/reports/details');
  await expect(bar(page)).toHaveCount(0);
  // 页面隔离：inbound 的默认不影响报表页。
  expect(await page.evaluate((key) => localStorage.getItem(key), DEFAULT)).toBeNull();
  console.log('P10_REPORT first_request=' + (requests[0] ?? '') + ' bar_after_filter=1');
});

test('P20 V08 方案 A：仅六张报表提供紧凑视图入口，/statements 不新增保存视图入口', async ({ page }) => {
  test.setTimeout(90000);
  for (const path of [
    '/reports/details',
    '/reports/stock-summary',
    '/reports/stock-ledger',
    '/reports/aging',
    '/reports/turnover',
    '/reports/count-variance',
  ]) {
    await page.goto(path);
    await expect(page.getByTestId('report-filter-section').getByTestId('report-view-trigger')).toBeVisible();
  }
  await page.goto('/statements');
  await expect(page.getByTestId('statement-page-title')).toBeVisible();
  await expect(page.getByTestId('report-view-trigger')).toHaveCount(0);
  await expect(page.getByTestId('report-view-menu')).toHaveCount(0);
});

test('P10 1440/1280 顶部条单行不挤压、无横滚；菜单键盘可达', async ({ page }) => {
  await saveAndDefault(page);
  for (const width of [1440, 1280]) {
    await page.setViewportSize({ width, height: width === 1440 ? 960 : 800 });
    await page.goto('/inbound');
    await expect(bar(page)).toBeVisible();
    const box = (await bar(page).boundingBox())!;
    expect(box.height).toBeLessThanOrEqual(40);
    expect(box.width).toBeGreaterThan(600);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
    await page.screenshot({
      path: `.local/evidence/p10-default-view/bar-${width}.png`,
      animations: 'disabled',
    });
  }
  // 键盘：ArrowDown 打开、Esc 关闭并归还焦点，新增动作项不改变键盘路径。
  await trigger(page).press('ArrowDown');
  await expect(page.getByRole('menuitem', { name: '全部', exact: true })).toBeVisible();
  await page.getByRole('menuitem', { name: '全部', exact: true }).press('Escape');
  await expect(trigger(page)).toBeFocused();
  await trigger(page).press('ArrowDown');
  // 键盘选中「全部」退出默认态（重新选中默认视图本身按 F-04 保持默认态）。
  await page.getByRole('menuitem', { name: '全部', exact: true }).press('Enter');
  await expect(bar(page)).toHaveCount(0);
  console.log('P10_LAYOUT 1440=1 1280=1 keyboard=1');
});

test('P10 默认态首屏列不被 ProTable 初始化回显覆盖：隐藏列保持、无 14→15 翻转', async ({ page }) => {
  await page.addInitScript(
    ([viewsKey, defaultKey]) => {
      localStorage.setItem(
        viewsKey,
        JSON.stringify([
          {
            schemaVersion: 1,
            name: 'W01 常用',
            params: { keyword: 'WL-RK-00000' },
            // 默认视图隐藏「登记时间」：进入默认态后首屏到稳定态都必须是 14 列（P21 加柜号）。
            columns: { createdAt: { show: false } },
          },
        ]),
      );
      localStorage.setItem(defaultKey, JSON.stringify({ name: 'W01 常用' }));
    },
    [VIEWS, DEFAULT] as const,
  );
  const puts: string[] = [];
  page.on('request', (request) => {
    if (request.method() === 'PUT' && request.url().includes('/me/list-preferences/inbound')) puts.push(request.url());
  });
  const headerKeys = () =>
    page.evaluate(() =>
      Array.from(document.querySelectorAll('thead th[data-column-key]')).map((th) => th.getAttribute('data-column-key')),
    );

  await page.goto('/inbound');
  await expect(bar(page)).toBeVisible();
  await page.waitForFunction(() => document.querySelectorAll('thead th[data-column-key]').length > 0);
  const first = await headerKeys();
  await page.waitForTimeout(1200);
  const stable = await headerKeys();
  expect(stable).toEqual(first);
  expect(stable).not.toContain('createdAt');
  expect(stable).toHaveLength(14);
  // ProTable 初始化/受控同步回显不得写服务端列偏好。
  expect(puts).toEqual([]);
  expect(
    await page
      .request.get('/api/v1/me/list-preferences/inbound')
      .then((response) => response.json())
      .then((body) => body.data.columns),
  ).toEqual({});

  // 用户主动改列仍生效：勾选回隐藏列 → 出现并持久化（overlay 只拦非用户触发）。
  await page.getByTestId('inbound-list').getByRole('img', { name: 'setting', exact: true }).click();
  await page
    .getByRole('treeitem')
    .filter({ hasText: '登记时间' })
    .first()
    .locator('.ant-tree-checkbox')
    .click();
  await page.keyboard.press('Escape');
  await expect.poll(async () => (await headerKeys()).includes('createdAt')).toBe(true);
  await expect
    .poll(async () =>
      page
        .request.get('/api/v1/me/list-preferences/inbound')
        .then((response) => response.json())
        .then((body) => body.data.columns?.createdAt?.show),
    )
    .toBe(true);
  console.log('P10_COLUMNS first=14 stable=14 hidden_kept=1 mount_echo_writes=0 user_edit_persisted=1');
});

test('P10 出库数量列排序走页面状态源：默认态写 URL 并退出默认，行序变化；无默认行为不变', async ({ page }) => {
  const db = e2eDatabase();
  let cell: { productCode: string; warehouseCode: string };
  try {
    cell = await inventoryCell(db);
  } finally {
    await db.close();
  }
  // 两个计划量不同的出库单（5 包 / 1 包），用**每次运行唯一**的车辆号隔离：既排除同库其它 spec
  // （会建 plannedPackages=100 的单），也排除本用例 repeat 运行自己累积的数据。
  const marker = `P10-SORT-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  for (const packages of [5, 1]) {
    const created = await post(page, '/outbound', {
      warehouseCode: cell.warehouseCode,
      customerCode: 'DEMO-CUST-1',
      vehicleNo: `${marker}-${packages}`,
      lines: [{ productCode: cell.productCode, plannedPackages: packages, plannedWeightGrams: packages * 300_000 }],
    });
    expect(created.status()).toBe(200);
  }
  const list = page.getByTestId('outbound-list');
  const firstPlanned = () => list.locator('tbody tr[data-row-key]').first().locator('td[data-export-field="plannedPackages"]').innerText();
  const filterBar = page.getByTestId('list-filters');
  const trigger = () => filterBar.getByRole('button', { name: '视图' });

  await page.goto(`/outbound?vehicle=${marker}`);
  await expect(list.locator('tbody tr[data-row-key]')).toHaveCount(2, { timeout: 20000 });
  await trigger().click();
  await page.getByRole('menuitem', { name: '保存当前视图…' }).click();
  await page.getByRole('textbox', { name: '视图名称' }).fill('出库常用');
  await page.getByRole('button', { name: /确\s*定/ }).click();
  await trigger().click();
  await page.getByRole('menuitem', { name: '设为默认视图' }).click();
  await expect(page.getByText('已将「出库常用」设为默认视图')).toBeVisible();

  await page.goto('/outbound');
  await expect(bar(page)).toBeVisible();
  // 默认视图带唯一车辆号条件：结果只剩本用例两单，绝对行序断言才不依赖同库其它数据。
  await expect(list.locator('tbody tr[data-row-key]')).toHaveCount(2);
  await expect.poll(firstPlanned).toContain('1 包');
  const requests: string[] = [];
  page.on('request', (request) => {
    if (request.url().includes('/web/lists/outbound?')) requests.push(request.url());
  });
  // 数量列排序：写 URL、按 A7 退出默认态（顶部条消失）、行序跟着变。
  await list.getByRole('button', { name: '计划排序' }).click();
  await page.getByRole('menuitem', { name: '包数降序' }).click();
  await expect(bar(page)).toHaveCount(0);
  await expect(list.locator('tbody tr[data-row-key]')).toHaveCount(2);
  await expect.poll(firstPlanned).toContain('5 包');
  expect(requests.some((url) => url.includes('sortBy=plannedPackages') && url.includes('direction=desc'))).toBe(true);
  expect(new URL(page.url()).searchParams.get('sortBy')).toBe('plannedPackages');

  // 无默认时行为不变：仍然写 URL 并重查。
  await page.evaluate(() => localStorage.clear());
  await page.goto('/outbound');
  await expect(bar(page)).toHaveCount(0);
  requests.length = 0;
  await list.getByRole('button', { name: '计划排序' }).click();
  await page.getByRole('menuitem', { name: '包数升序' }).click();
  await expect
    .poll(() => requests.some((url) => url.includes('sortBy=plannedPackages') && url.includes('direction=asc')))
    .toBe(true);
  expect(new URL(page.url()).searchParams.get('direction')).toBe('asc');
  console.log('P10_SORT request_sort=1 bar_hidden=1 rows_reordered=1 no_default_unchanged=1');
});

test('P10 取消默认同路退出默认态：顶部条消失、无选中/★、key 删除、下次进入全部', async ({ page }) => {
  await saveAndDefault(page);
  await page.goto('/inbound');
  await expect(bar(page)).toBeVisible();
  await selectView(page);
  await expect(page.getByRole('menuitem', { name: /W01 常用/ })).toContainText('默认');
  await page.getByRole('menuitem', { name: '取消默认视图' }).click();
  await expect(page.getByText('已取消默认视图')).toBeVisible();
  await expect(bar(page)).toHaveCount(0);
  expect(await page.evaluate((key) => localStorage.getItem(key), DEFAULT)).toBeNull();
  await expect(rows(page)).toHaveCount(50);
  // 选择归位「全部」：菜单无 ★/「默认」，全部项为选中态。
  await trigger(page).click();
  await expect(page.getByTestId('default-view-mark')).toHaveCount(0);
  await expect(page.getByRole('menuitem', { name: '全部', exact: true })).toHaveClass(/selected/);
  await expect(page.getByRole('menuitem', { name: /W01 常用/ })).not.toHaveClass(/selected/);
  await page.keyboard.press('Escape');
  await page.goto('/inbound');
  await expect(bar(page)).toHaveCount(0);
  await expect(rows(page)).toHaveCount(50);
  console.log('P10_CANCEL bar_gone=1 selected_all=1 star_gone=1 key_removed=1 next_entry_all=1');
});

test('P10 重命名默认视图后顶部条名称实时更新', async ({ page }) => {
  await saveAndDefault(page);
  await page.goto('/inbound');
  await expect(page.getByTestId('default-view-name')).toHaveText('W01 常用');
  await selectView(page);
  await page.getByRole('menuitem', { name: '重命名…' }).click();
  await page.getByRole('textbox', { name: '新视图名称' }).fill('W02 常用');
  await page.getByRole('button', { name: /确\s*定/ }).click();
  // 不刷新页面即更新为实时默认名。
  await expect(page.getByTestId('default-view-name')).toHaveText('W02 常用');
  expect(await page.evaluate((key) => JSON.parse(localStorage.getItem(key)!).name, DEFAULT)).toBe('W02 常用');
  await page.goto('/inbound');
  await expect(page.getByTestId('default-view-name')).toHaveText('W02 常用');
  console.log('P10_RENAME_BAR live_name=1 reload_name=1');
});

test('P10 重新选中默认视图本身保持默认态：顶部条保留、URL 不变、不重复请求', async ({ page }) => {
  await saveAndDefault(page);
  await page.goto('/inbound');
  await expect(bar(page)).toBeVisible();
  const before = await page.evaluate(() => location.search);
  const requests: string[] = [];
  page.on('request', (request) => {
    if (request.url().includes('/web/lists/inbound?')) requests.push(request.url());
  });
  await selectView(page);
  await expect(bar(page)).toBeVisible();
  expect(await page.evaluate(() => location.search)).toBe(before);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(600);
  expect(requests).toEqual([]);
  console.log('P10_RESELECT bar_kept=1 url_unchanged=1 extra_requests=0');
});

test('P10 存储不可写：默认只落会话内存、中文失败提示、刷新后无默认', async ({ page }) => {
  await page.addInitScript(() => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key: string, value: string) {
      if (key.startsWith('b6b-list-default-view:')) throw new Error('quota');
      return original.call(this, key, value);
    };
  });
  await page.goto('/inbound?keyword=WL-RK-00000');
  await expect(rows(page)).toHaveCount(10);
  await trigger(page).click();
  await page.getByRole('menuitem', { name: '保存当前视图…' }).click();
  await page.getByRole('textbox', { name: '视图名称' }).fill('W01 常用');
  await page.getByRole('button', { name: /确\s*定/ }).click();
  await trigger(page).click();
  await page.getByRole('menuitem', { name: '设为默认视图' }).click();
  await expect(page.getByText('设置默认视图失败，请重试')).toBeVisible();
  expect(await page.evaluate((key) => localStorage.getItem(key), DEFAULT)).toBeNull();

  // 同一 SPA 会话内再进入（客户端路由，不刷新）：会话内默认仍生效。
  await page.getByRole('link', { name: '出库列表' }).click();
  await expect(page.getByTestId('outbound-list')).toBeVisible({ timeout: 20000 });
  await page.getByRole('link', { name: '入库记录' }).click();
  await expect(bar(page)).toBeVisible();
  await expect(page.getByTestId('default-view-name')).toHaveText('W01 常用');
  // 刷新（整页重载）后会话内默认不再存在。
  await page.reload();
  await expect(page.getByTestId('inbound-list').locator('tbody tr[data-row-key]')).toHaveCount(50);
  await expect(bar(page)).toHaveCount(0);
  console.log('P10_SESSION_DEFAULT toast=1 not_persisted=1 in_session=1 after_reload=0');
});

test('UIC-3 含 documentNo/containerNo 的保存/默认视图：首请求生效、输入与 chips 回填、× 与重置清除', async ({ page }) => {
  test.setTimeout(120000);
  const containerNo = `UIC3-DV-${randomUUID().slice(0, 8)}`;
  const db = e2eDatabase();
  try {
    await db.run("UPDATE inbound_receipts SET container_no=? WHERE receipt_no='WL-RK-000001'", [containerNo]);
  } finally {
    await db.close();
  }
  const requests: string[] = [];
  page.on('request', (request) => {
    if (request.url().includes('/web/lists/inbound?')) requests.push(request.url());
  });
  const docInput = () => page.getByTestId('list-filters').getByRole('searchbox', { name: '搜索入库单号' });
  const containerInput = () => page.getByTestId('list-filters').getByRole('textbox', { name: '搜索柜号' });
  const chips = page.getByRole('group', { name: '已用筛选条件' });

  await page.goto(`/inbound?documentNo=WL-RK-000001&containerNo=${containerNo}`);
  await expect(rows(page)).toHaveCount(1);
  await trigger(page).click();
  await page.getByRole('menuitem', { name: '保存当前视图…' }).click();
  await page.getByRole('textbox', { name: '视图名称' }).fill('W02 拆分');
  await page.getByRole('button', { name: /确\s*定/ }).click();
  await trigger(page).click();
  await page.getByRole('menuitem', { name: '设为默认视图' }).click();
  await expect(page.getByText('已将「W02 拆分」设为默认视图')).toBeVisible();
  const stored = await page.evaluate(
    ([viewsKey, defaultKey]) => ({
      views: JSON.parse(localStorage.getItem(viewsKey) ?? 'null'),
      defaultValue: JSON.parse(localStorage.getItem(defaultKey) ?? 'null'),
    }),
    [VIEWS, DEFAULT] as const,
  );
  expect(stored.defaultValue).toEqual({ name: 'W02 拆分' });
  expect(stored.views[0]).toMatchObject({
    name: 'W02 拆分',
    params: { documentNo: 'WL-RK-000001', containerNo },
  });
  expect(stored.views[0].params).not.toHaveProperty('keyword');

  // 默认视图进入首屏一次请求即带 documentNo + containerNo（先全部再过滤为零次）。
  requests.length = 0;
  await page.goto('/inbound');
  await expect(bar(page)).toBeVisible();
  await expect(rows(page)).toHaveCount(1);
  expect(requests[0]).toContain('documentNo=WL-RK-000001');
  expect(requests[0]).toContain(`containerNo=${containerNo}`);
  expect(requests.filter((url) => !url.includes('documentNo=WL-RK-000001'))).toEqual([]);
  expect(await page.evaluate(() => location.search)).toBe('');
  await expect(docInput()).toHaveValue('WL-RK-000001');
  await expect(containerInput()).toHaveValue(containerNo);
  await expect(chips).toContainText('入库单号：WL-RK-000001');
  await expect(chips).toContainText(`柜号：${containerNo}`);

  // 默认条 ×：清除含新字段在内的业务筛选（含退出默认态）。
  await bar(page).getByRole('button', { name: '清除默认视图筛选' }).click();
  await expect(bar(page)).toHaveCount(0);
  await expect(rows(page)).toHaveCount(50);
  await expect(docInput()).toHaveValue('');
  await expect(containerInput()).toHaveValue('');
  await expect(chips).toHaveCount(0);
  expect(new URL(page.url()).searchParams.has('documentNo')).toBe(false);
  expect(new URL(page.url()).searchParams.has('containerNo')).toBe(false);

  // 重置：清空两输入与 chips、URL 回默认，且不整页刷新（SPA 标记保留）。
  await page.goto(`/inbound?documentNo=WL-RK-000001&containerNo=${containerNo}`);
  await expect(rows(page)).toHaveCount(1);
  await page.evaluate(() => {
    (window as unknown as { __resetMarker?: string }).__resetMarker = 'kept';
  });
  await page.getByTestId('list-filters').getByRole('button', { name: /重\s*置/ }).click();
  await expect(docInput()).toHaveValue('');
  await expect(containerInput()).toHaveValue('');
  await expect(chips).toHaveCount(0);
  await expect(rows(page)).toHaveCount(50);
  expect(new URL(page.url()).searchParams.has('documentNo')).toBe(false);
  expect(new URL(page.url()).searchParams.has('containerNo')).toBe(false);
  expect(await page.evaluate(() => (window as unknown as { __resetMarker?: string }).__resetMarker)).toBe('kept');
  console.log('UIC3_VIEW default_first_request=documentNo+containerNo inputs=1 chips=1 clear=1 reset=1');
});

test('P10×F11 库存默认视图 → 查截止携带生效货主/仓库（入口链接不丢条件）', async ({ page }) => {
  test.setTimeout(180000);
  // 独立单跑时先等应用完成首次编译/加载，再经页面同源代理读取库存列表。
  await page.goto('/inbound');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible({ timeout: 120000 });
  // 以当前库存列表第一条真实货主构造默认视图，避免依赖固定的默认货主编码。
  const listed = await (await page.request.get('/api/v1/web/lists/stock?scope=inventory&page=1&pageSize=50')).json();
  const ownerCode = String(listed.data.items[0].ownerCode);
  expect(ownerCode).toBeTruthy();
  // 列表夹具商品名固定为「列表验收腈纶长规格名称」+ 6 位序号；取不含空格且只命中 000000 的关键字，
  // 避免列表请求把含空格关键字改写为 fragments（state.params 仍保留 keyword 供截止入口承接）。
  const keyword = '000000';
  const productName = '列表验收腈纶长规格名称 000000';
  const STOCK_VIEWS = `b6b-list-views:owner:stock:v${WEB_LIST_VIEW_SCHEMA_VERSION}`;
  const STOCK_DEFAULT = `b6b-list-default-view:owner:stock:v${WEB_LIST_VIEW_SCHEMA_VERSION}`;
  await page.addInitScript(
    ([viewsKey, defaultKey, owner, text]) => {
      localStorage.setItem(
        viewsKey,
        JSON.stringify([
          {
            schemaVersion: 1,
            name: '库存截止范围',
            params: { owner, warehouseCodes: 'DEMO-WH', keyword: text },
            columns: {},
          },
        ]),
      );
      localStorage.setItem(defaultKey, JSON.stringify({ name: '库存截止范围' }));
    },
    [STOCK_VIEWS, STOCK_DEFAULT, ownerCode, keyword] as const,
  );
  const firstList = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === '/api/v1/web/lists/stock' && response.status() === 200,
  );
  await page.goto('/stock/query');
  const listUrl = new URL((await firstList).url());
  // 默认视图不写 URL，但首屏列表请求已带生效条件。
  expect(listUrl.searchParams.get('owner')).toBe(ownerCode);
  expect(listUrl.searchParams.get('warehouseCodes')).toBe('DEMO-WH');
  expect(listUrl.searchParams.get('keyword')).toBe(keyword);
  expect(await page.evaluate(() => location.search)).toBe('');
  const stockBar = page.getByTestId('default-view-bar');
  await expect(stockBar).toBeVisible();
  await expect(page.getByTestId('default-view-name')).toHaveText('库存截止范围');
  await expect(page.getByTestId('stock-list')).toContainText(productName);

  const link = page.getByTestId('stock-as-of-link');
  await expect(link).toBeVisible();
  const href = new URL((await link.getAttribute('href')) ?? '', 'http://e2e.local');
  expect(href.pathname).toBe('/stock/as-of');
  expect(href.searchParams.get('ownerCodes')).toBe(ownerCode);
  expect(href.searchParams.get('warehouseCodes')).toBe('DEMO-WH');
  expect(href.searchParams.get('keyword')).toBe(keyword);
  for (const key of ['page', 'pageSize', 'sortBy', 'direction', 'scope'])
    expect(href.searchParams.has(key)).toBe(false);

  // 清除默认视图后回到原行为：链接不再携带默认视图条件（无显式筛选为空链接）。
  await stockBar.getByRole('button', { name: '清除默认视图筛选' }).click();
  await expect(stockBar).toHaveCount(0);
  await expect
    .poll(async () => (await link.getAttribute('href')) ?? '')
    .toBe('/stock/as-of');
  console.log('F11_STOCK_DEFAULT asof_href_owner=' + ownerCode + ' warehouse=DEMO-WH link_scope=effective clear=empty');
});
