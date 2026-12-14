import { expect, type Page } from '@playwright/test';
import ExcelJS from 'exceljs';
import { writeFile } from 'node:fs/promises';
import { publicReportText } from '@wms/contracts';
import { REPORT_HEADER_ROW } from '../../apps/api/src/features/web-exports/report-header';

export const reportQuery =
  'source=erp-product&fromDay=2026-01-01&toDay=2026-03-31&product=RPT-P&direction=asc&pageSize=20';
export const recordRows = (page: Page, kind: string) =>
  page.getByTestId('report-' + kind + '-list').locator('tbody tr[data-row-key]:has(td[data-export-field])');

/** P18 首屏容量量测：克隆同一条真实行到指定行数，只用于布局容量断言（不改业务口径/不写库）。 */
export async function padReportRows(
  page: Page,
  pattern: string,
  count: number,
  patch?: (payload: { data: Record<string, unknown> }) => void,
) {
  await page.route(pattern, async (route) => {
    const response = await route.fetch();
    const payload = (await response.json()) as { data?: Record<string, unknown> };
    const items = payload.data?.items;
    if (payload.data && Array.isArray(items) && items.length > 0) {
      const template = items[0] as Record<string, unknown>;
      payload.data.items = Array.from({ length: count }, (_, index) => ({
        ...template,
        id: `layout-${index}`,
      }));
      payload.data.total = count;
    }
    if (payload.data && patch) patch(payload as { data: Record<string, unknown> });
    await route.fulfill({ response, json: payload });
  });
}

/** 当前视口内完整可见的数据行数（不含被视口底边裁切的行）。 */
export async function fullyVisibleRows(page: Page, kind: string, height: number) {
  const listTestId = kind === 'stock-journal' ? 'stock-journal-list' : `report-${kind}-list`;
  return page.getByTestId(listTestId).locator('tbody tr[data-row-key]:has(td[data-export-field])').evaluateAll(
    (rows, viewportHeight) =>
      rows.filter((row) => {
        const box = row.getBoundingClientRect();
        return box.top >= 0 && box.bottom <= viewportHeight;
      }).length,
    height,
  );
}
export async function reportScreen(page: Page, kind: string) {
  const raw = await recordRows(page, kind).evaluateAll((rows) =>
    rows.map((r) => {
      const cells = Array.from(r.querySelectorAll('td[data-export-field]'));
      return {
        id: r.getAttribute('data-row-key')!,
        fields: cells.map((c) => c.getAttribute('data-export-field') ?? ''),
        cells: cells.map((c) => {
          // P9 双行单元格（如仓库/货主、包/吨）在屏幕上一格两行，导出仍按字段拆分；
          // 逐格对比取第一行主字段，第二行另由页面断言覆盖。
          const lines = c.querySelectorAll(':scope > span > span');
          const primary = (lines.length >= 2 ? lines[0]!.textContent : c.textContent ?? '').trim();
          // P18 §4.7/task-11：导出 productName 为「名称（规格）」（无规格仅名称），屏幕仍是名称+规格两行。
          // 无规格占位「规格未记录」只存在于屏幕，导出不拼接。
          if (c.getAttribute('data-export-field') === 'productName' && lines.length >= 2) {
            const spec = (lines[1]!.textContent ?? '').trim();
            if (spec && spec !== '规格未记录') return `${primary}（${spec}）`;
          }
          return primary;
        }),
      };
    }),
  );
  return raw.map((row) => ({
    id: row.id,
    cells: row.cells.map((cell, index) =>
      row.fields[index] === 'productName' ? publicReportText(cell) : cell,
    ),
  }));
}
export async function compareReportDownload(
  page: Page,
  kind: string,
  scope: string,
  expected: Awaited<ReturnType<typeof reportScreen>>,
) {
  const pending = page.waitForEvent('download');
  await page.getByRole('link', { name: '下载 XLSX' }).click();
  const file = `.local/evidence/b3b-${kind}-${scope}.xlsx`;
  await (await pending).saveAs(file);
  const book = new ExcelJS.Workbook();
  await book.xlsx.readFile(file);
  const sheet = book.worksheets[0]!;
  expect(sheet.rowCount).toBe(expected.length + REPORT_HEADER_ROW + 1);
  const keys = await recordRows(page, kind)
    .first()
    .locator('td[data-export-field]')
    .evaluateAll((cells) => cells.map((cell) => cell.getAttribute('data-export-field')!));
  for (const [index, key] of keys.entries()) {
    const header = page.getByTestId('report-' + kind + '-list').locator(`thead th[data-column-key="${key}"]`);
    expect(sheet.getCell(REPORT_HEADER_ROW, index + 1).text).toBe(await header.getAttribute('aria-label'));
  }
  const actual = expected.map((r, i) =>
    r.cells.map((_, j) => {
      const cell = sheet.getCell(i + REPORT_HEADER_ROW + 1, j + 1),
        value = cell.value;
      return value instanceof Date
        ? value.toISOString().slice(0, 19).replace('T', ' ')
        : cell.numFmt === '0.0000' && typeof value === 'number'
          ? value.toFixed(4)
          : cell.text;
    }),
  );
  expect(actual).toEqual(expected.map((r) => r.cells));
  const reconciliationSection = page.getByTestId('report-reconciliation');
  if ((await reconciliationSection.locator('table').count()) === 0)
    await reconciliationSection.evaluate((section) => {
      const details = section.querySelector('details');
      if (details && !details.open) details.open = true;
    });
  await expect(reconciliationSection.locator('table')).toBeVisible();
  const screenBalance = await reconciliationSection
    .locator('tbody tr')
    .evaluateAll((rows) =>
      rows.map((r) =>
        Array.from(r.querySelectorAll('td'))
          .slice(1)
          .map((c) => c.textContent),
      ),
    );
  const reconciliation = book.getWorksheet('收发存对账')!;
  const exportedBalance = [2, 3].map((column) =>
    Array.from({ length: screenBalance[0]!.length }, (_, i) => {
      const v = reconciliation.getCell(i + 3, column).value;
      return typeof v === 'number' ? (column === 3 ? v.toFixed(4) : String(v)) : '—';
    }),
  );
  expect(exportedBalance).toEqual(screenBalance);
  const evidence = {
    kind,
    scope,
    rows: expected.length,
    fields: expected[0]?.cells.length,
    differences: 0,
    reconciliationDifferences: 0,
    last: expected.at(-1)?.id,
  };
  await writeFile(
    file.replace('.xlsx', '.json'),
    JSON.stringify({ evidence, expected, actual, screenBalance, exportedBalance }, null, 2),
  );
  console.log('B3B_SCREEN_XLSX', JSON.stringify(evidence));
}
