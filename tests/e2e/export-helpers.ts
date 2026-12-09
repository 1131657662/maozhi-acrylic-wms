import { expect, type Page } from '@playwright/test';
import ExcelJS from 'exceljs';
import { postingText, statusText, type WebInboundRow } from '@wms/contracts';
import { mkdir, writeFile } from 'node:fs/promises';

export async function screenRows(page: Page, kind: string) {
  const screen = await page
    .getByTestId(kind + '-list')
    .locator('tbody tr[data-row-key]')
    .evaluateAll(
      (rows, pageKind) =>
        rows.map((row) => ({
          id: row.getAttribute('data-row-key')!,
          cells: Array.from(row.querySelectorAll<HTMLElement>('td[data-export-field]')).flatMap((cell) => {
            const key = cell.getAttribute('data-export-field')!;
            if (pageKind === 'outbound' && cell.querySelector('.outbound-quantity')) {
              const parts = cell.innerText.trim().split(/\r?\n/);
              return [
                { key, text: parts[0]!.replace(/ 包$/, '') },
                { key: key.replace('Packages', 'WeightGrams'), text: parts[1]!.replace(/ 吨$/, '') },
              ];
            }
            // These two cells display package/tonne values on separate lines; XLSX uses a slash.
            const text =
              pageKind === 'inbound' && key === 'receiptNo'
                ? cell.querySelector('a')!.textContent!.trim()
                : pageKind === 'stock' && ['pending', 'available'].includes(key)
                  ? cell.innerText.trim().replace(/\r?\n/g, ' / ')
                  : (cell.textContent ?? '').trim();
            return { key, text };
          }),
        })),
      kind,
    );
  if (kind === 'inbound') {
    // XLSX retains the full status vocabulary even when the list uses short labels.
    const response = await page.request.get('/api/v1/web/lists/inbound' + new URL(page.url()).search);
    expect(response.ok()).toBe(true);
    const items: WebInboundRow[] = (await response.json()).data.items;
    const byId = new Map(items.map((item) => [item.id, item]));
    for (const row of screen) {
      const item = byId.get(row.id);
      if (!item) throw new Error('导出对照缺少本页单据');
      for (const cell of row.cells) {
        if (cell.key === 'status') cell.text = statusText(item.status, 'inbound');
        if (cell.key === 'postingState') cell.text = postingText[item.postingState];
      }
    }
  }
  return screen;
}
function excelText(cell: ExcelJS.Cell): string {
  if (cell.value instanceof Date) return cell.value.toISOString().slice(0, 19).replace('T', ' ');
  if (cell.numFmt === '0.0000' && typeof cell.value === 'number') return cell.value.toFixed(4);
  return cell.text;
}
// P8-L：屏幕时间列按 YYYY-MM-DD HH:mm，导出保留秒；对照时统一到分钟。
const minute = (text: string) => text.replace(/^(\d{4}-\d{2}-\d{2} \d{2}:\d{2}):\d{2}$/, '$1');
export async function downloadAndCompare(
  page: Page,
  input: { kind: string; scope: string; expected: Awaited<ReturnType<typeof screenRows>> },
) {
  await expect(page.getByRole('link', { name: '下载 XLSX' })).toBeVisible();
  await expect(page.getByRole('link', { name: '下载 XLSX' })).toHaveAttribute('target', '_blank');
  const pending = page.waitForEvent('download');
  await page.getByRole('link', { name: '下载 XLSX' }).click();
  const download = await pending;
  await mkdir('.local/evidence', { recursive: true });
  const filename = `.local/evidence/b1b2-${input.kind}-${input.scope}-verified.xlsx`;
  await download.saveAs(filename);
  const book = new ExcelJS.Workbook();
  await book.xlsx.readFile(filename);
  const sheet = book.worksheets[0]!;
  expect(sheet.rowCount).toBe(input.expected.length + 2);
  const actual = input.expected.map((_row, i) =>
    input.expected[0]!.cells.map((_cell, c) => excelText(sheet.getCell(i + 2, c + 1))),
  );
  const expected = input.expected.map((row) => row.cells.map((c) => minute(c.text)));
  expect(actual.map((row) => row.map(minute))).toEqual(expected);
  const headers = page.getByTestId('export-fields');
  const labels = (sheet.getRow(1).values as string[]).slice(1);
  expect(await headers.textContent()).toBe('导出列顺序：' + labels.join('、'));
  const totals: Record<string, string> = {};
  for (let c = 1; c <= sheet.columnCount; c++)
    if (sheet.getColumn(c).numFmt === '0' || sheet.getColumn(c).numFmt === '0.0000') {
      const key = input.expected[0]!.cells[c - 1]!.key;
      const total = excelText(sheet.getCell(sheet.rowCount, c));
      totals[key] = total;
      await expect(page.getByTestId('export-total-' + key)).toHaveText(total);
      const sum = actual.reduce((n, row) => n + Math.round(Number(row[c - 1]) * 10000), 0) / 10000;
      expect(Number(total)).toBe(sum);
    }
  const report = {
    kind: input.kind,
    scope: input.scope,
    rows: actual.length,
    fields: labels,
    comparedCells: actual.length * labels.length,
    differences: 0,
    totals,
    last: actual.at(-1),
  };
  await writeFile(filename.replace('.xlsx', '.json'), JSON.stringify({ report, expected, actual }, null, 2));
  console.log('B1B2_SCREEN_XLSX', JSON.stringify(report));
}
