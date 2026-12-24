import { expect, type Page, type Route } from '@playwright/test';
import { test } from './list-test';

/**
 * t24 / A19: billing settings row toggles are inline Popconfirms whose trigger regains focus
 * after cancel, Esc, outside click and confirm; cancellation writes nothing, confirmation
 * sends exactly one revisioned PUT with the original enabled flag flipped.
 */
const puts: { kind: 'price' | 'surcharge' | 'agreement'; body: Record<string, unknown> }[] = [];
let settingsGets = 0;

async function fulfillPut(route: Route, kind: 'price' | 'surcharge' | 'agreement') {
  if (route.request().method() !== 'PUT') return route.continue();
  puts.push({ kind, body: route.request().postDataJSON() as Record<string, unknown> });
  const id = new URL(route.request().url()).pathname.split('/').filter(Boolean).pop() ?? kind;
  await route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({
      code: 'OK',
      message: '操作成功',
      data: { id, revision: 2, enabled: false },
      traceId: '',
    }),
  });
}

async function pickOwner(page: Page) {
  await page.getByTestId('settings-owner-select').locator('.ant-select').click();
  const option = page.locator('.ant-select-dropdown:visible .ant-select-item-option').first();
  await expect(option).toBeVisible({ timeout: 60_000 });
  await option.click();
  await expect(page).toHaveURL(/ownerCode=/);
  return new URL(page.url()).searchParams.get('ownerCode')!;
}

test('t24 A19: cancel/Esc/outside/confirm return focus to the row toggle trigger; 0 write on cancel, 1 revisioned PUT on confirm', async ({
  page,
}) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1440, height: 960 });
  puts.length = 0;
  await page.route('**/api/v1/billing/price-versions/**', (route) => fulfillPut(route, 'price'));
  await page.route('**/api/v1/billing/surcharge-items/**', (route) => fulfillPut(route, 'surcharge'));
  await page.route('**/api/v1/billing/package-agreements/**', (route) => fulfillPut(route, 'agreement'));
  await page.route('**/api/v1/billing/settings?**', async (route) => {
    settingsGets += 1;
    const response = await route.fetch();
    const json = await response.json();
    const ownerCode =
      json?.data?.ownerCode ?? new URL(route.request().url()).searchParams.get('ownerCode') ?? '';
    const optional = { warehouseCode: null, warehouseName: null, createdBy: null, createdAt: null, updatedBy: null, updatedAt: null };
    json.data.priceVersions = [
      {
        id: 'e2e-o1b-price',
        ownerCode,
        ...optional,
        feeType: 'inbound_handling',
        appliesCategory: null,
        appliesModel: null,
        unit: '吨',
        unitPrice: '10.00',
        effectiveFrom: '2027-01-01',
        effectiveTo: null,
        zeroPriceReason: null,
        enabled: true,
        revision: 1,
      },
    ];
    json.data.surchargeItems = [
      {
        id: 'e2e-o1b-surcharge',
        ownerCode,
        name: '验收附加费',
        method: 'fixed_amount',
        unit: null,
        enabled: true,
        revision: 1,
        prices: [],
        createdAt: null,
        updatedAt: null,
      },
    ];
    json.data.packageAgreements = [
      {
        id: 'e2e-o1b-agreement',
        ownerCode,
        warehouseCode: 'WH-E2E',
        warehouseName: '验收仓',
        startMonth: '2027-01',
        endMonth: '2027-12',
        rentMethod: 'fixed_monthly',
        monthlyRent: '100.00',
        area: null,
        unitPrice: null,
        rentDisposition: 'on_statement',
        checkDate: null,
        enabled: true,
        revision: 1,
        createdBy: null,
        createdAt: null,
        updatedBy: null,
        updatedAt: null,
      },
    ];
    await route.fulfill({ response, json });
  });

  await page.goto('/billing/settings?section=handling');
  await expect(page.getByTestId('billing-settings-page')).toBeVisible({ timeout: 60_000 });
  const ownerCode = await pickOwner(page);

  const sections = [
    { section: 'handling', testid: 'price-table-handling', kind: 'price' as const, id: 'e2e-o1b-price' },
    { section: 'surcharge', testid: 'surcharge-items-table', kind: 'surcharge' as const, id: 'e2e-o1b-surcharge' },
    { section: 'warehouse', testid: 'package-agreements-table', kind: 'agreement' as const, id: 'e2e-o1b-agreement' },
  ];
  for (const item of sections) {
    puts.length = 0;
    await page.goto(`/billing/settings?ownerCode=${ownerCode}&section=${item.section}`);
    const table = page.getByTestId(item.testid);
    await expect(table).toBeVisible({ timeout: 60_000 });
    const trigger = table.getByRole('button', { name: '停用', exact: true }).first();
    await expect(trigger).toBeVisible({ timeout: 60_000 });
    await expect(table).toContainText(item.kind === 'surcharge' ? '验收附加费' : item.kind === 'agreement' ? '验收仓' : '入库装卸费');

    // 取消：0 PUT，回焦触发按钮。
    await trigger.click();
    let pop = page.locator('.ant-popconfirm:visible').filter({ hasText: '停用' });
    await expect(pop).toBeVisible();
    await pop.getByRole('button', { name: /取\s*消/ }).click();
    await expect(pop).toBeHidden();
    await expect(trigger).toBeFocused();
    expect(puts, `${item.section}: cancel must not write`).toHaveLength(0);

    // Esc：0 PUT，回焦。
    await trigger.click();
    pop = page.locator('.ant-popconfirm:visible').filter({ hasText: '停用' });
    await expect(pop).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(pop).toBeHidden();
    await expect(trigger).toBeFocused();
    expect(puts, `${item.section}: Esc must not write`).toHaveLength(0);

    // 点外：0 PUT，回焦。
    await trigger.click();
    pop = page.locator('.ant-popconfirm:visible').filter({ hasText: '停用' });
    await expect(pop).toBeVisible();
    await page.locator('.billing-settings-pane').click({ position: { x: 4, y: 4 } });
    await expect(pop).toBeHidden();
    await expect(trigger).toBeFocused();
    expect(puts, `${item.section}: outside click must not write`).toHaveLength(0);

    // 确认：恰 1 次原写链 PUT，回焦触发按钮。
    await trigger.click();
    pop = page.locator('.ant-popconfirm:visible').filter({ hasText: '停用' });
    await expect(pop).toBeVisible();
    const target = await trigger.elementHandle();
    expect(target).not.toBeNull();
    const getsBeforeConfirm = settingsGets;
    await pop.getByRole('button', { name: /停\s*用/ }).click();
    await expect(pop).toBeHidden();
    await expect.poll(() => puts.length, { message: `${item.section}: confirm writes once` }).toBe(1);
    expect(puts[0]).toEqual({ kind: item.kind, body: { revision: 1, enabled: false } });
    expect(puts[0].kind).toBe(item.kind);
    // A legal success envelope lets the mutation complete and invalidates/refetches settings.
    await expect.poll(() => settingsGets).toBeGreaterThan(getsBeforeConfirm);
    await expect
      .poll(() => target!.evaluate((el) => el === document.activeElement), {
        message: `${item.section}: confirm must return focus to trigger`,
      })
      .toBe(true);
    expect(item.id).toBeTruthy();
  }
});
