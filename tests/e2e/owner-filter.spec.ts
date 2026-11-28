import { expect } from '@playwright/test';
import { test } from './list-test';
import { e2eDatabase } from './inventory-helpers';
import { chooseOwner, ownerCandidate, ownerCopy } from './owner-filter-helpers';

const defaultOwnerCode = 'DEMO-SUPPLIER';
const contactName = '陈敏';
const contactAddress = '上海市合成路 1 号';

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
  const stored = await page.evaluate(() => Object.keys(localStorage).filter((key) => /owner/i.test(key)));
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
  await expect(page.getByText(ownerCopy.unknown)).toBeVisible();
  await expect(page.getByTestId('inbound-list').locator('tbody tr[data-row-key]')).toHaveCount(0);
  await page.getByRole('button', { name: ownerCopy.clear }).click();
  await expect.poll(() => new URL(page.url()).searchParams.has('owner')).toBe(false);
  await expect(page.getByTestId('inbound-list').locator('tbody tr[data-row-key]').first()).toBeVisible();
});

test('P1_2 出库顶部为日期/状态/关键字/客户/货主，车牌只在高级筛选', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 960 });
  await page.goto('/outbound');
  const bar = page.getByTestId('list-filters');
  await expect(bar.getByRole('button', { name: /筛选/ })).toBeVisible();
  await expect(page.getByRole('group', { name: '出库状态快捷筛选' })).toBeVisible();
  await expect(bar.locator('label[title]:visible').filter({ hasText: /\S/ })).toHaveText([
    '建单时间',
    '关键字',
    '客户',
    '货主',
  ]);
  await expect(bar.getByLabel('车牌')).toHaveCount(0);
  await chooseOwner(page, bar);
  await bar.getByRole('button', { name: /查\s*询/ }).click();
  await expect.poll(() => new URL(page.url()).searchParams.get('owner')).toBe(defaultOwnerCode);
  await expect(page.getByRole('group', { name: '已用筛选条件' }).getByText('货主：合成货主')).toBeVisible();
  await bar.getByRole('button', { name: /筛选/ }).click();
  const drawer = page.getByRole('dialog', { name: '高级筛选' });
  await expect(drawer.getByLabel('车号')).toBeVisible();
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

for (const width of [1440, 1280])
  test(`P1_2 货主筛选双宽截图 ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 1440 ? 960 : 800 });
    for (const path of [
      '/inbound?owner=DEMO-SUPPLIER',
      '/outbound',
      '/stock?scope=inventory&owner=DEMO-SUPPLIER',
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
