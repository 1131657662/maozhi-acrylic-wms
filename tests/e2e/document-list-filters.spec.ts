import { expect } from '@playwright/test';
import { test } from './list-test';
import { e2eDatabase } from './inventory-helpers';
import { screenRows, downloadAndCompare } from './export-helpers';
import { chooseOwner } from './owner-filter-helpers';

const base = '/inbound?sortBy=receiptNo&direction=asc&pageSize=20';
const sample = 'LF-RK-';
const receipt = (index: number) => sample + String(index).padStart(2, '0');
test.beforeAll(async () => {
  const db = e2eDatabase();
  try {
    for (let i = 0; i < 23; i++) {
      await db.run(
        `INSERT INTO inbound_receipts(id,receipt_no,owner_code,legacy_supplier_code,warehouse_code,created_by,created_at,status,posting_state,delivery_no,vehicle_no)
        VALUES(?,?,'DEMO-SUPPLIER','DEMO-SUPPLIER','DEMO-WH','owner',?,'pending','pending',?,?) ON DUPLICATE KEY UPDATE id=inbound_receipts.id`,
        [
          receipt(i),
          receipt(i),
          i === 22 ? '2026-11-10 15:59:59.999' : '2026-11-10 16:00:00.000',
          i === 21 ? 'OTHER' : 'LF-DN-' + i,
          'LF-VH-' + i,
        ],
      );
    }
  } finally {
    await db.close();
  }
});

test('双区未提交值、单端日期、移除条件与保存视图', async ({ page }) => {
  await page.goto(base);
  const bar = page.getByTestId('list-filters');
  const submit = bar.getByRole('button', { name: /查\s*询/ });
  const trigger = bar.getByRole('button', { name: /筛选/ });
  const drawer = page.getByRole('dialog', { name: '高级筛选' });
  const chips = page.getByRole('group', { name: '已用筛选条件' });
  await chooseOwner(page, bar);
  await bar.getByRole('searchbox').fill(sample);
  await trigger.click();
  await drawer.getByLabel('随货单号').fill('LF-DN-');
  await drawer.getByRole('button', { name: /查\s*询/ }).click();
  await expect(trigger).toHaveText('筛选 3');
  await expect(chips.locator('.ant-tag')).toHaveCount(3);
  await trigger.click();
  await drawer.getByLabel('登记人').fill('owner');
  await page.keyboard.press('Escape');
  await bar.getByLabel('车号').fill('LF-VH-');
  const start = bar.locator('.ant-picker input').first();
  await start.fill('2026-11-11');
  await start.press('Enter');
  await bar.getByRole('searchbox').click();
  await submit.click();
  await expect(trigger).toHaveText('筛选 6');
  expect(new URL(page.url()).searchParams.get('from')).toBe('2026-11-11T00:00:00+08:00');
  expect(new URL(page.url()).searchParams.has('to')).toBe(false);
  await expect(page.getByText('查询结果 · 21 条', { exact: true })).toBeVisible();
  await bar.getByRole('button', { name: /视图/ }).click();
  await page.getByRole('menuitem', { name: '保存当前视图…' }).click();
  await page.getByRole('textbox', { name: '视图名称' }).fill('运输核对');
  await page.getByRole('textbox', { name: '视图名称' }).press('Enter');
  await chips.getByLabel('移除登记时间').click();
  await expect(trigger).toHaveText('筛选 5');
  await expect(page.getByText('查询结果 · 22 条', { exact: true })).toBeVisible();
  await bar.getByRole('button', { name: /重\s*置/ }).click();
  await expect(trigger).toHaveText('筛选 0');
  await bar.getByRole('button', { name: /视图/ }).click();
  await page.getByRole('menuitem', { name: '运输核对' }).click();
  await expect(trigger).toHaveText('筛选 6');
  await expect(start).toHaveValue('2026-11-11');
  expect(Object.fromEntries(new URL(page.url()).searchParams)).toMatchObject({
    documentNo: sample,
    deliveryNo: 'LF-DN-',
    vehicleNo: 'LF-VH-',
    createdBy: 'owner',
  });
});

test('随货单号、车号、登记人独立查询和仅结束日', async ({ page }) => {
  const bar = page.getByTestId('list-filters');
  const dialog = page.getByRole('dialog', { name: '高级筛选' });
  const tags = page.getByRole('group', { name: '已用筛选条件' }).locator('.ant-tag');
  const rows = page.getByTestId('inbound-list').locator('tbody tr[data-row-key]');
  await page.goto('/inbound');
  for (const [label, key, value] of [
    ['随货单号', 'deliveryNo', 'LF-DN-20'],
    ['车号', 'vehicleNo', 'LF-VH-20'],
    ['登记人', 'createdBy', 'owner'],
  ] as const) {
    const advanced = key !== 'vehicleNo';
    if (advanced) await bar.getByRole('button', { name: /筛选/ }).click();
    const panel = advanced ? dialog : bar;
    await panel.getByLabel(label).fill(value);
    await panel.getByRole('button', { name: /查\s*询/ }).click();
    await expect(tags).toHaveCount(1);
    expect(new URL(page.url()).searchParams.get(key)).toBe(value);
    if (key !== 'createdBy') {
      await expect(rows).toHaveCount(1);
      await expect(rows.first()).toContainText(receipt(20));
    } else {
      const data = await (await page.request.get('/api/v1/web/lists/inbound' + new URL(page.url()).search)).json();
      expect(data.data.items.length).toBeGreaterThan(0);
      expect(data.data.items.every((row: { createdBy: string }) => row.createdBy === value)).toBe(true);
    }
    await bar.getByRole('button', { name: /重\s*置/ }).click();
    await expect(tags).toHaveCount(0);
  }
  await bar.getByRole('searchbox').fill(sample);
  const end = bar.getByPlaceholder('结束日期');
  await end.fill('2026-11-10');
  await end.press('Enter');
  await bar.getByRole('button', { name: /查\s*询/ }).click();
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText(receipt(22));
  expect(new URL(page.url()).searchParams.get('to')).toBe('2026-11-10T23:59:59.999+08:00');
  expect(new URL(page.url()).searchParams.has('from')).toBe(false);
});

test('筛选结果、本页和跨页选中逐行核对 XLSX', async ({ page }) => {
  test.setTimeout(90000);
  await page.goto(base + '&deliveryNo=LF-DN-&vehicleNo=LF-VH-&createdBy=owner&from=2026-11-11T00%3A00%3A00%2B08%3A00');
  const list = page.getByTestId('inbound-list');
  const rows = list.locator('tbody tr[data-row-key]');
  await expect(rows).toHaveCount(20);
  const first = await screenRows(page, 'inbound');
  await rows.first().getByRole('checkbox').check();
  await list.locator('li[title="2"]').click();
  await expect(rows).toHaveCount(1);
  const second = await screenRows(page, 'inbound');
  await rows.first().getByRole('checkbox').check();
  for (const [scope, label, expected] of [
    ['all', '全部筛选结果 · 21 条', [...first, ...second]],
    ['page', '当前页 · 1 条', second],
    ['selected', '选中记录 · 2 单', [first[0]!, second[0]!]],
  ] as const) {
    await list.getByRole('button', { name: /(批量)?导\s*出/ }).click();
    await page.getByRole('radio', { name: label }).check();
    await page.getByRole('button', { name: '生成 XLSX' }).click();
    await downloadAndCompare(page, { kind: 'inbound', scope: 'list-filters-' + scope, expected: [...expected] });
    await page.keyboard.press('Escape');
  }
});
