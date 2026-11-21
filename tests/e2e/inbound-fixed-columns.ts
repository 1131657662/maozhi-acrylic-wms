import { expect, type Locator, type Page } from '@playwright/test';

type Position = 'left' | 'middle' | 'right' | 'fit';

async function boundaries(header: Locator) {
  return header.locator('th').evaluateAll(cells => ({
    left: cells.findLastIndex(cell => cell.classList.contains('ant-table-cell-fix-start')),
    right: cells.findIndex(cell => cell.classList.contains('ant-table-cell-fix-end')),
  }));
}

function paintedEdges(row: Locator) {
  return row.locator(':scope > :is(td, th)').evaluateAll(cells =>
    cells.flatMap((cell, index) => {
      const shadow = getComputedStyle(cell, '::after').boxShadow;
      return shadow === 'none' ? [] : [{ index, shadow, overflow: getComputedStyle(cell).overflowX }];
    }),
  );
}

async function checkPosition(page: Page, row: Locator, width: number, position: Position) {
  const table = page.getByTestId('inbound-table-shell').locator('.ant-table');
  const header = table.locator('.ant-table-header thead tr').last();
  const body = table.locator('.ant-table-body');
  const max = await body.evaluate(el => el.scrollWidth - el.clientWidth);
  if (position === 'fit') expect(max).toBe(0);
  else expect(max).toBeGreaterThan(1);
  const x = position === 'right' ? max : position === 'middle' ? Math.round(max / 2) : 0;
  await body.evaluate((el, x) => { el.scrollLeft = x; }, x);
  await expect.poll(() => body.evaluate(el => el.scrollLeft)).toBe(x);

  const start = x > 0;
  const end = x < max;
  await expect.poll(() => table.evaluate(el => [
    el.classList.contains('ant-table-fix-start-shadow-show'),
    el.classList.contains('ant-table-fix-end-shadow-show'),
  ])).toEqual([start, end]);
  const edge = await boundaries(header);
  expect(edge.left).toBeGreaterThanOrEqual(0);
  expect(edge.right).toBeGreaterThan(edge.left);
  const expected = [
    ...(start ? [{ index: edge.left, shadow: expect.stringMatching(/ 10px 0px 8px -8px inset$/), overflow: 'visible' }] : []),
    ...(end ? [{ index: edge.right, shadow: expect.stringMatching(/ -10px 0px 8px -8px inset$/), overflow: 'visible' }] : []),
  ];
  await expect.poll(() => paintedEdges(header)).toEqual(expected);
  await expect.poll(() => paintedEdges(row)).toEqual(expected);
  const headerEdges = await paintedEdges(header);
  await expect.poll(() => paintedEdges(row)).toEqual(headerEdges);
  const keys = await header.locator('th').evaluateAll(cells => cells.map(cell => cell.getAttribute('data-column-key')));
  console.log('NATIVE_SHADOWS', { width, position, x, max, visibleEdges: headerEdges.map(cell => keys[cell.index]) });
  await page.screenshot({ path: `.local/evidence/inbound-native-shadows/${width}-${position}.png`, animations: 'disabled' });
}

export async function checkFrozenColumns(page: Page, row: Locator, width: number) {
  const gear = page.getByTestId('inbound-list').getByRole('img', { name: 'setting', exact: true });
  const closeSettings = () => page.getByRole('heading', { name: '入库记录' }).click();
  if (width === 1280) {
    // Exercise another user's pinning layout with only the action column fixed on the right.
    await gear.click();
    for (const label of ['原始状态', '入账状态']) {
      const item = page.getByRole('treeitem').filter({ hasText: label });
      await item.getByText(label, { exact: true }).hover();
      await item.locator('.anticon-vertical-align-middle').click();
    }
    await closeSettings();
  }
  for (const position of ['left', 'middle', 'right'] as const)
    await checkPosition(page, row, width, position);
  if (width === 1440) {
    await gear.click();
    const all = page.getByRole('checkbox', { name: '列展示', exact: true });
    await all.check();
    await all.uncheck();
    await page.getByRole('treeitem').filter({ hasText: /^包数$/ }).locator('.ant-tree-checkbox').click();
    await closeSettings();
    await checkPosition(page, row, width, 'fit');
  }
}
