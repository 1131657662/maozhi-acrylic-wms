import { expect, type Locator, type Page } from '@playwright/test';

const left = 'rgba(0, 0, 0, 0.15) 10px 0px 8px -8px inset';
const right = 'rgba(0, 0, 0, 0.15) -10px 0px 8px -8px inset';

async function paintedEdges(row: Locator) {
  return row.locator(':scope > :is(td, th)').evaluateAll((cells) =>
    cells.flatMap((cell) => {
      const shadow = getComputedStyle(cell, '::after').boxShadow;
      if (shadow === 'none') return [];
      return [{
        field: cell.getAttribute('data-export-field') ?? cell.getAttribute('data-column-key'),
        shadow,
        overflow: getComputedStyle(cell).overflowX,
      }];
    }),
  );
}

export async function checkFrozenColumns(page: Page, row: Locator, width: number) {
  const table = page.getByTestId('inbound-table-shell');
  const header = table.locator('.ant-table-header thead tr').last();
  const body = table.locator('.ant-table-body');
  const maxScroll = () => body.evaluate((el) => el.scrollWidth - el.clientWidth);
  const max = await maxScroll();
  expect(max).toBeGreaterThan(1);
  const start = { field: 'receiptNo', shadow: left, overflow: 'visible' };
  const end = { field: 'status', shadow: right, overflow: 'visible' };
  for (const [position, edges] of [[0, []], [max / 2, [start, end]], [max, [start]]] as const) {
    await body.evaluate((el, x) => { el.scrollLeft = x; }, position);
    await expect.poll(() => paintedEdges(header)).toEqual(edges);
    await expect.poll(() => paintedEdges(row)).toEqual(edges);
    if (position === max / 2)
      await page.screenshot({ path: `.local/evidence/inbound-status-shadows/middle-${width}.png` });
  }
  // Widen the real viewport until all configured columns fit.
  await page.setViewportSize({ width: width + max + 200, height: 960 });
  await expect.poll(maxScroll).toBe(0);
  await expect.poll(() => paintedEdges(header)).toEqual([]);
  await expect.poll(() => paintedEdges(row)).toEqual([]);
}
