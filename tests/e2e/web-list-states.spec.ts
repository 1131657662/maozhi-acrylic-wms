import { expect, type Page } from '@playwright/test';
import { test } from './list-test';

type HeaderSignature = { keys: (string | null)[]; widths: number[] };

// Skeleton headers must be the same visible columns, order and widths as the loaded table (F1).
async function headerSignature(page: Page, testId: string): Promise<HeaderSignature> {
  return page.getByTestId(testId).evaluate((root) => {
    const headers = [...root.querySelectorAll('thead th[data-column-key]')];
    return {
      keys: headers.map((header) => header.getAttribute('data-column-key')),
      widths: headers.map((header) => Math.round(header.getBoundingClientRect().width)),
    };
  });
}

for (const [kind, path] of [
  ['inbound', '/inbound'],
  ['outbound', '/outbound'],
  ['stock', '/stock/query'],
  ['audit', '/audit'],
]) {
  test('B1b1 ' + kind + ' 加载/空态/错误重试/无权限不残留数据', async ({ page }) => {
    let mode = 'loading';
    let release: () => void = () => undefined;
    const waiting = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route('**/api/v1/web/lists/' + kind + '?**', async (route) => {
      if (mode === 'loading') await waiting;
      if (mode === 'success') {
        await route.continue();
        return;
      }
      await route.fulfill({
        status: mode === 'forbidden' ? 403 : mode === 'error' ? 500 : 200,
        json: {
          code: 'TEST',
          message: '列表验收响应',
          traceId: 'b1b-states',
          data:
            mode === 'empty'
              ? {
                  items: [],
                  total: 0,
                  page: 1,
                  pageSize: 20,
                  viewToken: 'empty',
                  ...(kind === 'inbound' || kind === 'outbound'
                    ? {
                        summary: null,
                        statusCounts: null,
                        summaryReason: null,
                        ...(kind === 'outbound' ? { unknownStatusCount: 0 } : {}),
                      }
                    : {}),
                  ...(kind === 'stock'
                    ? {
                        source: 'inventory',
                        subtotal: { packages: 0, weightGrams: 0 },
                        bucketSubtotal: { packages: 0, weightGrams: 0 },
                        summary: {
                          onHand: { packages: 0, weightGrams: 0 },
                          pending: { packages: 0, weightGrams: 0 },
                          available: { packages: 0, weightGrams: 0 },
                          productCount: 0,
                          gapRows: 0,
                          gap: { packages: 0, weightGrams: 0 },
                          ownerCount: 0,
                          warehouseCount: 0,
                        },
                        view: 'rows',
                        split: null,
                        warehouseFacets: [],
                        asOf: '2026-11-14T00:00:00.000Z',
                        watermark: '0'.repeat(64),
                      }
                    : {}),
                }
              : null,
        },
      });
    });
    await page.goto(path!);
    await expect(page.getByRole('status', { name: '正在查询列表', exact: true })).toBeVisible();
    await expect(page.getByTestId('list-skeleton')).toHaveAttribute('aria-busy', 'true');
    await expect(page.locator('[data-testid="list-skeleton"] .ant-table-thead th')).not.toHaveCount(0);
    await expect(page.locator('[data-testid="list-skeleton"] .ant-table-tbody tr.ant-table-row')).toHaveCount(6);
    await expect(page.getByTestId('list-results')).toHaveCount(0);
    const skeletonHeader = await headerSignature(page, 'list-skeleton');
    mode = 'error';
    release();
    await expect(page.getByText('暂时无法读取', { exact: true })).toBeVisible();
    await expect(page.getByTestId('list-results')).toHaveCount(0);
    mode = 'success';
    await page.getByRole('button', { name: /重\s*试/ }).click();
    await expect(page.getByTestId('list-results')).toBeVisible();
    const loadedHeader = await headerSignature(page, `${kind}-table-shell`);
    expect(loadedHeader.keys).toEqual(skeletonHeader.keys);
    expect(loadedHeader.widths).toEqual(skeletonHeader.widths);
    mode = 'empty';
    await page.reload();
    await expect(
      page.getByText(
        kind === 'audit'
          ? '该时间范围内没有操作记录'
          : kind === 'inbound'
            ? '暂无匹配单据'
            : kind === 'stock'
              ? '没有符合条件的库存'
              : '没有符合条件的记录，可调整筛选条件或重置后重试',
      ),
    ).toBeVisible();
    if (kind === 'stock') {
      await expect(page.getByRole('button', { name: '清空条件' })).toBeVisible();
      await expect(page.getByRole('button', { name: '查看全部库存' })).toBeVisible();
    }
    mode = 'forbidden';
    await page.reload();
    await expect(page.getByText('没有执行此操作的权限', { exact: true })).toBeVisible();
    await expect(page.getByTestId('list-results')).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
    console.log('B1B1_STATES ' + kind + ' loading/empty/retry/403=verified stale_rows=0');
  });
}
