import { expect } from '@playwright/test';
import { E2E_WEB_ORIGIN } from '../../scripts/e2e-endpoints';
import { test } from './list-test';
import { e2eDatabase } from './inventory-helpers';
import { chooseOwner, ownerCandidate, ownerCopy } from './owner-filter-helpers';

const defaultOwnerCode = 'DEMO-SUPPLIER';
const inactiveOwnerCode = 'S9002';
const contactName = '陈敏';
const contactAddress = '上海市合成路 1 号';
/** P1-3 偏好只是本 spec 的展示夹具：afterAll 必须恢复，避免污染后续新单默认计量/现场入口。 */
let originalPreferences:
  | {
      defaultCustomerCode: string | null;
      preferredMeasureMode: string | null;
      preferredPickMode: string | null;
    }
  | null = null;

test.beforeAll(async () => {
  const db = e2eDatabase();
  try {
    await db.run(
      `INSERT INTO party_contacts(id,party_type,owner_ref_code,name,phone,address,active,created_at,updated_at)
      VALUES('33333333-3333-4333-8333-333333333333','owner',?,?,?,?,1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))
      ON DUPLICATE KEY UPDATE name=VALUES(name),phone=VALUES(phone),address=VALUES(address)`,
      [defaultOwnerCode, contactName, '13800000000', contactAddress],
    );
    await db.run(
      `INSERT INTO party_contact_defaults(party_type,party_code,contact_id)
      VALUES('owner',?,'33333333-3333-4333-8333-333333333333')
      ON DUPLICATE KEY UPDATE contact_id=VALUES(contact_id)`,
      [defaultOwnerCode],
    );
    // Q6 probe: an inactive owner can still be addressed explicitly by URL for historical queries.
    await db.run(
      `INSERT INTO master_owners(code,name,active,is_default,created_at,updated_at,source_del_flag)
      VALUES(?, '停用货主', 0, 0, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3), 0)
      ON DUPLICATE KEY UPDATE name=VALUES(name),active=0`,
      [inactiveOwnerCode],
    );
    // P1-3 owner tab: preferences are display-only columns.
    const original = await db.get(
      'SELECT default_customer_code,preferred_measure_mode,preferred_pick_mode FROM master_owners WHERE code=?',
      [defaultOwnerCode],
    );
    originalPreferences = original
      ? {
          defaultCustomerCode: original.default_customer_code == null ? null : String(original.default_customer_code),
          preferredMeasureMode:
            original.preferred_measure_mode == null ? null : String(original.preferred_measure_mode),
          preferredPickMode: original.preferred_pick_mode == null ? null : String(original.preferred_pick_mode),
        }
      : null;
    await db.run(
      `UPDATE master_owners SET default_customer_code='DEMO-CUST-2',preferred_measure_mode='piece_weight',
      preferred_pick_mode='manual' WHERE code=?`,
      [defaultOwnerCode],
    );
  } finally {
    await db.close();
  }
});

test.afterAll(async () => {
  if (!originalPreferences) return;
  const db = e2eDatabase();
  try {
    await db.run(
      `UPDATE master_owners SET default_customer_code=?,preferred_measure_mode=?,preferred_pick_mode=?
      WHERE code=?`,
      [
        originalPreferences.defaultCustomerCode,
        originalPreferences.preferredMeasureMode,
        originalPreferences.preferredPickMode,
        defaultOwnerCode,
      ],
    );
  } finally {
    await db.close();
  }
});

test('P1_2 入库货主多选、URL 显式、清除与不记忆', async ({ page }) => {
  await page.goto('/inbound');
  const bar = page.getByTestId('list-filters');
  await expect(bar.getByLabel(ownerCopy.label, { exact: true })).toBeVisible();
  expect(new URL(page.url()).searchParams.has('owner')).toBe(false);
  const before = await page.getByTestId('inbound-list').locator('tbody tr[data-row-key]').count();

  await chooseOwner(page, bar);
  await bar.getByRole('button', { name: /查\s*询/ }).click();
  await expect.poll(() => new URL(page.url()).searchParams.get('owner')).toBe(defaultOwnerCode);
  const chip = page.getByRole('group', { name: '已用筛选条件' });
  await expect(chip.getByText('货主：合成货主')).toBeVisible();
  await expect(page.getByTestId('inbound-list').locator('tbody tr[data-row-key]')).toHaveCount(before);
  // Q2: no owner memory in browser storage.
  const stored = await page.evaluate(() =>
    Object.keys(localStorage).filter(
      (key) => /owner/i.test(key) && !/^web-sidebar-(collapsed|open-groups):/.test(key),
    ),
  );
  expect(stored).toEqual([]);

  await chip.getByLabel('移除货主').click();
  await expect.poll(() => new URL(page.url()).searchParams.has('owner')).toBe(false);
  await expect(page.getByTestId('inbound-list').locator('tbody tr[data-row-key]')).toHaveCount(before);

  // Q11: candidates and tags show name + default contact + address, never the owner code.
  await bar.getByLabel(ownerCopy.label, { exact: true }).click();
  const option = ownerCandidate(page, '合成货主');
  await expect(option).toContainText(contactName);
  await expect(option).toContainText(contactAddress);
  await expect(option).not.toContainText(defaultOwnerCode);
  await page.keyboard.press('Escape');
});

test('P1_2 未识别的货主筛选给出中文错误与清除动作，不退回全量', async ({ page }) => {
  await page.goto('/inbound?owner=NOPE');
  const alert = page.getByRole('alert').filter({ hasText: ownerCopy.unknown });
  await expect(alert).toBeVisible();
  await expect(page.getByTestId('inbound-list').locator('tbody tr[data-row-key]')).toHaveCount(0);
  await alert.getByRole('button', { name: ownerCopy.clear }).click();
  await expect.poll(() => new URL(page.url()).searchParams.has('owner')).toBe(false);
  await expect(page.getByTestId('inbound-list').locator('tbody tr[data-row-key]').first()).toBeVisible();
});

test('P1_2 停用货主 URL 可查、显示已停用标签与空态，清除后回全部启用', async ({ page }) => {
  await page.goto(`/inbound?owner=${inactiveOwnerCode}`);
  const chip = page.getByRole('group', { name: '已用筛选条件' });
  await expect(chip.getByText('停用货主（已停用）')).toBeVisible();
  // P1-3 F4：所选货主已停用且无历史时，空态说明「已停用，历史无记录」，不再用通用「暂无入库单」。
  await expect(page.getByText(ownerCopy.inactiveEmpty)).toBeVisible();
  await expect(page.getByRole('button', { name: ownerCopy.viewAll })).toBeVisible();
  await page.getByRole('button', { name: ownerCopy.viewAll }).click();
  await expect.poll(() => new URL(page.url()).searchParams.has('owner')).toBe(false);
  await expect(page.getByTestId('inbound-list').locator('tbody tr[data-row-key]').first()).toBeVisible();
});

test('P1_2 看板与库存流水的未知货主给出专用清除动作', async ({ page }) => {
  await page.goto('/dashboard?fromDay=2026-11-01&toDay=2026-11-20&owner=NOPE');
  const dashboardAlert = page.getByRole('alert').filter({ hasText: ownerCopy.unknown });
  await expect(dashboardAlert).toBeVisible();
  await expect(page.getByText('看板数据暂不可用')).toHaveCount(0);
  await dashboardAlert.getByRole('button', { name: ownerCopy.clear }).click();
  await expect.poll(() => new URL(page.url()).searchParams.has('owner')).toBe(false);
  await expect(page.getByTestId('analysis-content')).toBeVisible();

  await page.goto('/reports/stock-ledger?owner=NOPE');
  const journalAlert = page.getByRole('alert').filter({ hasText: ownerCopy.unknown });
  await expect(journalAlert).toBeVisible();
  await journalAlert.getByRole('button', { name: ownerCopy.clear }).click();
  await expect.poll(() => new URL(page.url()).searchParams.has('owner')).toBe(false);
  await expect(page.getByTestId('stock-journal-list')).toBeVisible();
});

test('P1_2 库存概览显示货主列，默认全部货主时每行可区分', async ({ page }) => {
  for (const width of [1440, 1280]) {
    await page.setViewportSize({ width, height: width === 1440 ? 960 : 800 });
    await page.goto('/stock/query');
    const list = page.getByTestId('stock-list');
    await expect(list.getByRole('columnheader', { name: '货主', exact: true })).toBeVisible();
    await expect(list.locator('tbody tr[data-row-key]').first()).toContainText('合成货主');
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
  }
});

test('P1_2 报表四页查询/重置保留货主，合计/导出/下钻不回落全部货主', async ({ page }) => {
  test.setTimeout(120000);
  const base = new URLSearchParams({
    source: 'erp-product',
    fromDay: '2026-01-01',
    toDay: '2026-03-31',
    product: 'RPT-P',
    owner: defaultOwnerCode,
  });
  for (const [path, kind] of [
    ['/reports/details', 'details'],
    ['/reports/stock-summary', 'stock-summary'],
    ['/reports/turnover', 'turnover'],
    ['/reports/aging', 'aging'],
  ] as const) {
    const params = new URLSearchParams(base);
    if (kind === 'aging') params.set('cutoffDay', '2026-03-31');
    await page.goto(`${path}?${params}`);
    const section = page.getByTestId('report-filter-section');
    await expect(section).toBeVisible();
    await expect(page.getByTestId('owner-filter-bar').getByText('合成货主')).toBeVisible();
    await section.getByRole('textbox', { name: /^仓库/ }).fill('RPT-W');
    const request = page.waitForRequest(
      (req) => new URL(req.url()).pathname === `/api/v1/web/reports/${kind}` && req.url().includes('owner='),
    );
    await section.getByRole('button', { name: /查\s*询/ }).click();
    await expect.poll(() => new URL(page.url()).searchParams.get('owner')).toBe(defaultOwnerCode);
    expect((await request).url()).toContain('owner=' + defaultOwnerCode);
    await expect(page.getByTestId('owner-filter-bar').getByText('合成货主')).toBeVisible();
    // Quick-filter reset keeps the independent owner bar as well.
    await section.getByRole('button', { name: /重\s*置/ }).click();
    await expect.poll(() => new URL(page.url()).searchParams.get('owner')).toBe(defaultOwnerCode);
  }

  // Drilldown keeps the owner on the target report.
  await page.goto(`/reports/stock-summary?${base}`);
  const drill = page
    .getByTestId('report-stock-summary-list')
    .locator('tbody tr[data-row-key] a')
    .first();
  await expect(drill).toBeVisible();
  await expect(drill).toHaveAttribute('href', /owner=DEMO-SUPPLIER/);

  // Export uses the same filtered query (owner included), then cancel the disposable job.
  await page.getByRole('button', { name: '导出', exact: true }).click();
  await page.getByRole('radio', { name: /^全部筛选结果/ }).check();
  const created = page.waitForResponse((res) => res.url().endsWith('/web/exports') && res.request().method() === 'POST');
  await page.getByRole('button', { name: '生成 XLSX' }).click();
  const response = await created;
  expect(response.status()).toBe(202);
  expect((response.request().postDataJSON() as { query: Record<string, string> }).query.owner).toBe(defaultOwnerCode);
  const id = (await response.json()).data.id as string;
  await page.request.post(`/api/v1/web/exports/${id}/cancel`, { headers: { Origin: E2E_WEB_ORIGIN } });
});

test('P1_2 出库顶部为日期/状态/出库单号/柜号/客户/货主，车号只在高级筛选', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 960 });
  await page.goto('/outbound');
  const bar = page.getByTestId('list-filters');
  await expect(bar.getByRole('button', { name: /筛选/ })).toBeVisible();
  await expect(page.getByRole('tablist')).toBeVisible();
  await expect(page.getByRole('tab', { name: /全部/ })).toBeVisible();
  await expect(bar.locator('label[title]:visible').filter({ hasText: /\S/ })).toHaveText([
    '建单时间',
    '出库单号',
    '柜号',
    '客户',
    '货主',
  ]);
  await expect(bar.getByLabel('车号')).toHaveCount(0);
  await expect(bar.getByRole('textbox', { name: '搜索柜号' })).toBeVisible();
  await chooseOwner(page, bar);
  await bar.getByRole('button', { name: /查\s*询/ }).click();
  await expect.poll(() => new URL(page.url()).searchParams.get('owner')).toBe(defaultOwnerCode);
  await expect(page.getByRole('group', { name: '已用筛选条件' }).getByText('货主：合成货主')).toBeVisible();
  await bar.getByRole('button', { name: /筛选/ }).click();
  const drawer = page.getByRole('dialog', { name: '高级筛选' });
  await expect(drawer.getByLabel('车号')).toBeVisible();
  // UIC-3：柜号只保留顶部一个入口，高级筛选抽屉不再渲染同名 containerNo。
  await expect(drawer.getByLabel('柜号', { exact: true })).toHaveCount(0);
});

test('P1_2 报表与看板独立货主栏，选择后进入 URL 与请求', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 960 });
  await page.goto('/reports/details?fromDay=2026-11-01&toDay=2026-11-20');
  const ownerBar = page.getByTestId('owner-filter-bar');
  await expect(ownerBar).toBeVisible();
  await expect(ownerBar.getByText(ownerCopy.label, { exact: true })).toBeVisible();
  const request = page.waitForRequest(
    (req) => req.url().includes('/web/reports/details') && req.url().includes('owner='),
  );
  await chooseOwner(page, ownerBar);
  await expect.poll(() => new URL(page.url()).searchParams.get('owner')).toBe(defaultOwnerCode);
  expect((await request).url()).toContain('owner=' + defaultOwnerCode);

  await page.goto('/dashboard?fromDay=2026-11-01&toDay=2026-11-20');
  await chooseOwner(page, page.getByTestId('analysis-filters'));
  await expect.poll(() => new URL(page.url()).searchParams.get('owner')).toBe(defaultOwnerCode);
});

test('P1-3/P11 货主页签显示联系人/电话/地址，不展示货主编码', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 960 });
  await page.goto('/master-data');
  await page.getByRole('tab', { name: '货主', exact: true }).click();
  const table = page.getByRole('table').first();
  for (const name of ['货主', '联系人', '电话', '地址', '状态'])
    await expect(table.getByRole('columnheader', { name, exact: true })).toBeVisible();
  const row = table.getByRole('row').filter({ hasText: '合成货主' }).first();
  await expect(row).toBeVisible();
  // 货主编码仍是内部标识：列表与单元格都不展示/可复制。
  await expect(page.getByText(defaultOwnerCode, { exact: true })).toHaveCount(0);
  for (const width of [1440, 1280]) {
    await page.setViewportSize({ width, height: width === 1440 ? 960 : 800 });
    await page.evaluate(() => window.scrollTo(0, 0));
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
    await page.screenshot({ path: `.local/evidence/p1-3/owner-tab-${width}.png`, animations: 'disabled' });
  }
});

for (const width of [1440, 1280])
  test(`P1_2 货主筛选双宽截图 ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 1440 ? 960 : 800 });
    for (const path of [
      '/inbound?owner=DEMO-SUPPLIER',
      '/outbound',
      '/stock/query?scope=inventory&owner=DEMO-SUPPLIER',
      '/reports/details?owner=DEMO-SUPPLIER',
      '/dashboard?fromDay=2026-11-01&toDay=2026-11-20&owner=DEMO-SUPPLIER',
    ]) {
      await page.goto(path);
      await expect(page.locator('main').getByLabel(ownerCopy.label, { exact: true }).first()).toBeVisible();
      const name = path.includes('inbound')
        ? 'inbound'
        : path.includes('outbound')
          ? 'outbound'
          : path.includes('stock')
            ? 'stock'
            : path.includes('dashboard')
              ? 'dashboard'
              : 'reports';
      await page.screenshot({
        path: `.local/evidence/owner-filter/${name}-${width}.png`,
        fullPage: true,
        animations: 'disabled',
      });
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      expect(overflow).toBeLessThanOrEqual(1);
    }
  });
