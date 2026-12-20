import { expect, type Page, type Locator } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { test } from './list-test';
import { e2eDatabase, inventoryCell } from './inventory-helpers';
import { actor } from '../../apps/api/tests/fixture';
import { commandFor } from '../../apps/api/tests/lifecycle-fixture';
import { createInbound } from '../../apps/api/src/features/inbound/create';
import { confirmInbound } from '../../apps/api/src/features/inbound/confirm';
import { executeLifecycle } from '../../apps/api/src/features/document-lifecycle/execute';
import { verifyPaint } from './inbound-row-colors';
import { checkFrozenColumns } from './inbound-fixed-columns';
import { showInboundTransport } from './inbound-toolbar-helpers';
import { chooseOwner } from './owner-filter-helpers';

const states = ['pending', 'confirmed', 'reversed', 'voided'] as const;
const postingLabels = {
  pending: '待确认入账',
  confirmed: '已确认入账',
  reversed: '已撤销',
  voided: '未入账',
} as const;
const receipts = new Map<string, string>();
const prefix = `LISTB-${randomUUID().slice(0, 6)}`;

test.beforeAll(async () => {
  const db = e2eDatabase();
  try {
    for (const state of states) {
      const cell = await inventoryCell(db);
      const receipt = await createInbound(
        db,
        {
          supplierCode: 'DEMO-SUPPLIER',
          warehouseCode: cell.warehouseCode,
          receiptNo: `${prefix}-${receipts.size + 1}`,
          deliveryNo: '随货样本-01',
          vehicleNo: '沪A12345',
          lines: [{ productCode: cell.productCode, packages: 2, weightGrams: 800000 }],
        },
        randomUUID(),
        actor,
      );
      if (state === 'confirmed' || state === 'reversed') await confirmInbound(db, receipt.id, randomUUID(), actor);
      if (state === 'reversed' || state === 'voided') {
        await executeLifecycle(
          db,
          await commandFor(db, { kind: 'inbound', id: receipt.id }, state === 'voided' ? 'void' : 'reverse'),
        );
      }
      receipts.set(state, receipt.id);
    }
  } finally {
    await db.close();
  }
});

function rowFor(page: Page, state: string) {
  return page.locator(`tr[data-row-key="${receipts.get(state)}"]`);
}
const listUrl = () => `/inbound?keyword=${prefix}&pageSize=20&sortBy=receiptNo&direction=asc`;

for (const width of [1440, 1280]) {
  test(`入库固定列边界与状态提示 ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 1440 ? 960 : 800 });
    await page.goto(listUrl());
    const row = rowFor(page, 'voided');
    const original = row.locator('[data-export-field="status"] [tabindex="0"]');
    const posting = row.locator('[data-export-field="postingState"] [tabindex="0"]');
    for (const [label, short, hint] of [
      [original, '已作废', '入库单在确认入账前已作废。'],
      [posting, '未入账', '单据已作废，入库数量未计入库存。'],
    ] as const) {
      await expect(label).toHaveText(short);
      await label.hover();
      await expect(page.getByRole('tooltip')).toHaveText(hint);
      await page.mouse.move(0, 0);
      await expect(page.getByRole('tooltip')).toHaveCount(0);
      await label.focus();
      await expect(page.getByRole('tooltip')).toHaveText(hint);
      await label.blur();
      await expect(page.getByRole('tooltip')).toHaveCount(0);
    }
    const tags = page.locator('td:is([data-export-field="status"], [data-export-field="postingState"]) .ant-tag');
    await expect(tags).toHaveCount(8);
    for (const tag of await tags.all()) {
      expect(
        await tag.evaluate((el) => {
          const cell = el.closest('td')!.getBoundingClientRect();
          const range = document.createRange();
          range.selectNodeContents(el);
          const rect = range.getBoundingClientRect();
          return (
            cell.width === 120 &&
            rect.left >= cell.left &&
            rect.right <= cell.right &&
            rect.height <= el.clientHeight &&
            el.scrollWidth <= el.clientWidth
          );
        }),
      ).toBe(true);
    }
    await checkFrozenColumns(page, row, width);
  });
}

async function checkMenu(page: Page, state: (typeof states)[number]) {
  const row = rowFor(page, state);
  await expect(row.locator('[data-export-field="postingState"]')).toHaveText(postingLabels[state]);
  await expect(row.getByRole('link', { name: '去确认' })).toHaveCount(state === 'pending' ? 1 : 0);
  await expect(row.getByText('复制为新单')).toHaveCount(0);
  await expect(row.getByText('查看详情')).toHaveCount(0);
  await row.getByRole('button', { name: '更多 ▾' }).click();
  const menu = page.getByRole('menu').filter({ hasText: '复制为新单' });
  await expect(menu.getByRole('link', { name: '复制为新单' })).toHaveAttribute(
    'href',
    `/inbound/new?from=${receipts.get(state)}`,
  );
  await expect(menu.getByRole('menuitem', { name: '数量更正' })).toHaveCount(state === 'confirmed' ? 1 : 0);
  // B9：打印不再放行内占位，统一到页头「打印」（未选单据时为 aria-disabled + 中文原因）。
  await expect(menu.getByRole('button', { name: /打\s*印/ })).toHaveCount(0);
  await expect(page.getByTestId('inbound-list-print')).toHaveAttribute('aria-disabled', 'true');
  await page.getByRole('heading', { name: '入库记录' }).click();
  await expect(menu).toBeHidden();
}

test('四态、运输快照与只导航的去确认', async ({ page }) => {
  const posts: string[] = [];
  page.on('request', (request) => {
    if (request.method() === 'POST') posts.push(request.url());
  });
  await page.goto(listUrl());
  for (const state of states) await checkMenu(page, state);
  const row = rowFor(page, 'pending');
  await showInboundTransport(page);
  await expect(row.locator('[data-export-field="deliveryNo"]')).toHaveText('随货样本-01');
  await expect(row.locator('[data-export-field="vehicleNo"]')).toHaveText('沪A12345');
  await expect(row.locator('[data-export-field="createdBy"]')).toHaveText(actor.username);
  await row.getByRole('checkbox').check();
  await expect(page.getByRole('button', { name: '批量撤销', exact: true })).toBeDisabled();
  await expect(page.getByRole('button', { name: /批量确认/ })).toHaveCount(0);
  await row.getByRole('link', { name: '去确认' }).press('Enter');
  await expect(page.getByRole('region', { name: '入库核对区' })).toBeFocused();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('button', { name: '确认入账', exact: true })).toHaveCount(0);
  await page.getByRole('link', { name: '返回入库记录' }).click();
  await expect(page).toHaveURL(listUrl());
  expect(posts).toEqual([]);
});

async function geometry(row: Locator) {
  return row.evaluate((element) => {
    const box = element.getBoundingClientRect();
    const cells = Array.from(element.querySelectorAll('td'));
    const fixed = cells.slice(-3).map((cell) => cell.getBoundingClientRect());
    return {
      top: box.top,
      height: box.height,
      nowrap: cells.every((cell) => getComputedStyle(cell).whiteSpace === 'nowrap'),
      separated: fixed.slice(1).every((rect, index) => rect.left >= fixed[index]!.right - 1),
      pageOverflow: document.documentElement.scrollWidth - innerWidth,
    };
  });
}

async function firstScreen(row: Locator, width: number) {
    const keys = [
      'receiptNo',
      'packages',
      ...(width === 1440 ? ['weightGrams'] : []),
      'status',
      'postingState',
      'action',
  ];
  return row.evaluate((element, keys) => {
    const root = element.closest('.ant-table-wrapper')!;
    const visible = (cell: Element) => {
      const box = cell.getBoundingClientRect();
      return [box.left + 2, box.right - 2].every((point) =>
        cell.contains(document.elementFromPoint(point, box.top + box.height / 2)),
      );
    };
    return {
      scrollLeft: root.querySelector('.ant-table-body')!.scrollLeft,
      covered: keys.filter((key) => {
        const header = root.querySelector(`thead th[data-column-key="${key}"]`)!;
        const data =
          key === 'action' ? element.lastElementChild! : element.querySelector(`td[data-export-field="${key}"]`)!;
        return !visible(header) || !visible(data);
      }),
    };
  }, keys);
}

for (const width of [1440, 1280])
  test(`入库列表 ${width} 双宽和筛选分区`, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 1440 ? 960 : 800 });
    await page.goto(`/inbound?documentNo=${prefix}`);
    const row = rowFor(page, 'pending');
    await expect(row).toBeVisible();
    const quick = page.locator('form').first();
    await expect(quick.locator('label[title]:visible').filter({ hasText: /\S/ })).toHaveText([
      '登记时间',
      '入库单号',
      '柜号',
      '货主',
      '车号',
    ]);
    const before = await geometry(row);
    await expect.poll(() => firstScreen(row, width)).toEqual({ scrollLeft: 0, covered: [] });
    await expect(rowFor(page, 'voided').getByTestId('status-tag')).toHaveText('已作废');
    const longestStatus = rowFor(page, 'confirmed').locator('td[data-export-field="postingState"]');
    await expect(longestStatus).toHaveText('已确认入账');
    expect(
      await longestStatus.evaluate((cell) => {
        const text = document.createRange();
        text.selectNodeContents(cell);
        const insets = getComputedStyle(cell);
        return (
          text.getBoundingClientRect().width <=
          cell.clientWidth - parseFloat(insets.paddingLeft) - parseFloat(insets.paddingRight)
        );
      }),
    ).toBe(true);
    expect(before).toMatchObject({ height: 44, nowrap: true, separated: true, pageOverflow: 0 });
    await page.screenshot({ path: `.local/evidence/inbound-list-chips/default-${width}.png`, animations: 'disabled' });
    await row.getByRole('checkbox').hover();
    const hoveredContrast = await verifyPaint(row, 4);
    await row.getByRole('checkbox').check();
    expect((await geometry(row)).top).toBe(before.top);
    const selectedContrast = await verifyPaint(row, 8);
    await page.screenshot({
      path: `.local/evidence/inbound-list-chips/default-selected-${width}.png`,
      animations: 'disabled',
    });
    console.log('INBOUND_PAINT', {
      width,
      hoveredContrast,
      selectedContrast,
      displacement: (await geometry(row)).top - before.top,
    });
    await row.getByRole('checkbox').uncheck();
    await page.screenshot({ path: `.local/evidence/inbound-list-b/list-${width}.png`, animations: 'disabled' });
    await chooseOwner(page, quick);
    await page.getByRole('button', { name: /^筛选 / }).click();
    const drawer = page.getByRole('dialog', { name: '高级筛选' });
    await expect(drawer.locator('label[title]:visible')).toHaveText([
      '单据类型',
      '原始状态',
      '入账状态',
      '仓库',
      '商品编码',
      '匹配方式',
      '随货单号',
      '登记人',
    ]);
    await expect(drawer.getByRole('textbox', { name: '货主' })).toHaveCount(0);
    await drawer.getByRole('button', { name: /查\s*询/ }).click();
    await expect(page).toHaveURL(/owner=DEMO-SUPPLIER/);
    await expect(quick.getByRole('searchbox')).toHaveValue(prefix);
    await quick.getByRole('searchbox').fill(`${prefix}-1`);
    await quick.getByRole('searchbox').press('Enter');
    await expect(page).toHaveURL(/owner=DEMO-SUPPLIER/);
    await expect(page.locator('tr[data-row-key]')).toHaveCount(1);
    await expect(page).not.toHaveURL(/sortBy|direction/);
  });
