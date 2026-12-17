import { E2E_WEB_ORIGIN } from '../../scripts/e2e-endpoints';
import { expect } from '@playwright/test';
import { test } from './list-test';
import { randomUUID } from 'node:crypto';

/** P12 shell keeps only the current group open; open 资料与配置 before using its sidebar link. */
async function openMasterData(page: import('@playwright/test').Page) {
  const side = page.locator('aside.ant-layout-sider');
  const link = side.getByRole('link', { name: '基础资料', exact: true });
  if (!(await link.isVisible().catch(() => false))) {
    await side.getByRole('menuitem', { name: '资料与配置', exact: true }).click();
  }
  await expect(link).toBeVisible();
  return link;
}

test('B6a-num 三类基础资料系统发号、只读编码、改名、复制与名称优先下拉', async ({ page, context }) => {
  test.setTimeout(120000);
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const results: object[] = [];
  for (const [catalog, tab, pattern, selectLabel, hideCode] of [
    ['customers', '客户', /^C\d{5}$/, '客户', false],
    ['owners', '货主', /^S\d{4}$/, '货主', true],
    ['warehouses', '仓库', /^W\d{2}$/, '仓库', false],
  ] as const) {
    const name = `${tab}编号验收-${randomUUID().slice(0, 8)}`;
    await page.goto('/master-data');
    await page.getByRole('tab', { name: tab, exact: true }).click();
    const panel = page.getByRole('tabpanel', { name: tab, exact: true });
    await panel.getByRole('button', { name: '新增基础资料' }).click();
    const dialog = page.getByRole('dialog');
    if (hideCode) await expect(dialog.getByText('编码由系统生成')).toHaveCount(0);
    else await expect(dialog.getByText('编码由系统生成')).toBeVisible();
    await expect(dialog.getByRole('textbox', { name: '编码', exact: true })).toHaveCount(0);
    await dialog.getByLabel('名称', { exact: true }).fill(name);
    const response = page.waitForResponse(
      (r) => r.url().endsWith(`/master/${catalog}`) && r.request().method() === 'POST',
    );
    await dialog.getByRole('button', { name: /保\s*存/ }).click();
    const created = await response;
    expect(created.status()).toBe(200);
    expect(created.request().postDataJSON()).not.toHaveProperty('code');
    const item = (await created.json()).data;
    expect(item.code).toMatch(pattern);
    await expect(dialog).toHaveCount(0);
    await panel.getByLabel('搜索基础资料').fill(item.code);
    await panel.getByLabel('搜索基础资料').press('Enter');
    const row = panel.getByRole('row').filter({ hasText: name });
    if (hideCode) {
      await expect(row).not.toContainText(item.code);
      await expect(row.getByRole('button', { name: '复制编码' })).toHaveCount(0);
    } else {
      await expect(row).toContainText(item.code);
      await row.getByRole('button', { name: '复制编码' }).click();
      expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(item.code);
    }
    // P23 A：客户/货主行编辑进「更多」；仓库行保留内联编辑；可访问名均带业务名称。
    if (catalog === 'warehouses') {
      await row.getByRole('button', { name: `编辑 ${name}`, exact: true }).click();
    } else {
      await row.getByRole('button', { name: `更多 ${name}`, exact: true }).click();
      await page.getByRole('menuitem', { name: `编辑 ${name}` }).click();
    }
    await expect(dialog.getByRole('textbox', { name: '编码', exact: true })).toHaveCount(0);
    await dialog.getByLabel('名称', { exact: true }).fill(`${name}已改名`);
    await dialog.getByRole('button', { name: /保\s*存/ }).click();
    await expect(dialog).toHaveCount(0);
    await expect(row).toContainText(`${name}已改名`);
    await page.setViewportSize({ width: 1440, height: 960 });
    await page.screenshot({ path: `.local/evidence/b6a-num-${catalog}-1440.png`, fullPage: true });
    await page.goto(catalog === 'customers' ? '/outbound/new' : '/inbound/new');
    // A previous catalog iteration may leave an inbound draft (owner/warehouse selection). Discard it if prompted.
    const restartDraft = page.getByRole('button', { name: '重新开始（清空草稿）' });
    await restartDraft.waitFor({ state: 'visible', timeout: 2000 }).catch(() => undefined);
    if (await restartDraft.count()) await restartDraft.click();
    await page.getByLabel(selectLabel, { exact: true }).fill(item.code);
    const option = page.locator('.ant-select-item-option').filter({ hasText: `${name}已改名` });
    // P1-3 released G0: every active owner (including newly created ones) is a candidate for new documents.
    await expect(option).toBeVisible();
    if (hideCode) await expect(option.getByRole('button', { name: '复制编码' })).toHaveCount(0);
    else {
      await option.getByRole('button', { name: '复制编码' }).click();
      await expect(option).toBeVisible(); // Copy must not select or dismiss the dropdown.
    }
    await option.getByText(`${name}已改名`, { exact: true }).click();
    await expect(
      page.locator('.ant-select').filter({ has: page.getByLabel(selectLabel, { exact: true }) }),
    ).toContainText(`${name}已改名`);
    // New document forms save this selection before returning to the catalog.
    await (await openMasterData(page)).click();
    await expect(page).toHaveURL(/\/master-data$/);
    results.push({ catalog, code: item.code, codeInput: false, renamed: true, copied: !hideCode, dropdown: true });
  }
  console.log('B6A_NUM_UI', JSON.stringify(results));
});

test('B6a-num 历史四位单号从列表可打开', async ({ page }) => {
  const number = 'RK-20260101-0088';
  const result = await page.request.post('/api/v1/inbound', {
    headers: { Origin: E2E_WEB_ORIGIN, 'Idempotency-Key': randomUUID() },
    data: {
      receiptNo: number,
      supplierCode: 'DEMO-SUPPLIER',
      warehouseCode: 'DEMO-WH',
      lines: [{ productCode: 'ACR-032', packages: 1, weightGrams: 302500 }],
    },
  });
  expect(result.status()).toBe(200);
  const item = (await result.json()).data;
  await page.goto(`/inbound?keyword=${number}`);
  await page.getByRole('link', { name: number, exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/inbound/${item.id}$`));
  await expect(page.getByText(number, { exact: true }).first()).toBeVisible();
  console.log('B6A_NUM_OLD_NUMBER_UI', JSON.stringify({ number, detailOpened: true }));
});
