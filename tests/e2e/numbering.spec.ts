import { expect, type Page } from '@playwright/test';
import { test } from './list-test';
import { e2eDatabase } from './inventory-helpers';
import { randomUUID } from 'node:crypto';
import { newReceipt } from '../../apps/api/tests/numbering-fixture';
import { E2E_WEB_ORIGIN } from '../../scripts/e2e-endpoints';

async function noPageOverflow(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBeTruthy();
}
async function prepareRecentUnknownJournal() {
  const db = e2eDatabase();
  try {
    // The widget intentionally shows only the latest 20 entries. Own this fixture instead of depending on suite order.
    const type = `legacy_${randomUUID().slice(0, 8)}`;
    await db.run(`INSERT INTO stock_journal(warehouse_code,owner_code,product_code,packages_delta,tonnes_delta,created_at,source_business_type,effective_date,effective_date_source)
      VALUES('DEMO-WH',(SELECT code FROM master_owners WHERE is_default=1),'ACR-032',0,'0.0000',UTC_TIMESTAMP(3),?,DATE(UTC_TIMESTAMP() + INTERVAL 8 HOUR),'created_at')`, [type]);
    const row = await db.get('SELECT id FROM stock_journal WHERE source_business_type=?', [type]);
    return String(row!.id);
  } finally {
    await db.close();
  }
}
test('B6a-num 固定三位只读，刷新失败保留预览并可重试', async ({ page }) => {
  await page.goto('/system/document-numbering');
  await expect(page).toHaveURL(/\/configuration\?tab=numbering$/);
  await expect(page.getByText('刷新只预览，不占用号码；已生成单号不变')).toBeVisible();
  await expect(page.getByText(/^RK-\d{8}-\d{3}$/)).toBeVisible();
  // P23-17 B：三类规则一致时共用说明合并展示（日期/格式/流水号/每日容量），不再逐行重复。
  const sharedRules = page.locator('aside[aria-label="三类单据共用规则"]');
  await expect(sharedRules).toBeVisible();
  await expect(sharedRules).toContainText('3 位');
  await expect(sharedRules).toContainText('每类 999 单');
  await expect(page.getByRole('cell', { name: '入库 RK', exact: true })).toBeVisible();
  await expect(page.getByRole('cell', { name: '出库 CK', exact: true })).toBeVisible();
  await expect(page.getByRole('cell', { name: '更正 GZ', exact: true })).toBeVisible();
  await expect(page.getByText(/^GZ-\d{8}-\d{3}$/)).toBeVisible();
  await expect(page.getByRole('spinbutton')).toHaveCount(0);
  await expect(page.getByRole('button', { name: '保存编号规则' })).toHaveCount(0);
  const preview = page.getByText(/^CK-\d{8}-\d{3}$/);
  const original = await preview.innerText();
  await page.route('**/api/v1/document-numbering', (route) =>
    route.fulfill({
      status: 500,
      json: { code: 'TEST_ERROR', message: '系统出错了，已记录', data: null, traceId: 'refresh-test' },
    }),
  );
  await page.getByRole('button', { name: '刷新预览', exact: true }).click();
  // R1/F25：读请求 500 归读取失败（不承诺写结果），保留刷新重试入口。
  await expect(page.getByText('暂时无法读取', { exact: true })).toBeVisible();
  await expect(preview).toHaveText(original);
  await page.unroute('**/api/v1/document-numbering');
  await page.getByRole('button', { name: /重\s*试/ }).click();
  await expect(page.getByText('暂时无法读取', { exact: true })).toHaveCount(0);
  for (const width of [1440, 1280]) {
    await page.setViewportSize({ width, height: 960 });
    await noPageOverflow(page);
    await expect(page.getByTestId('numbering-preview').getByText('未占用').first()).toBeInViewport();
    await page.screenshot({ path: `.local/evidence/layout-d-1/numbering-${width}.png`, fullPage: true });
  }
});

test('编号刷新不占号，创建成功后下一号才推进', async ({ page }) => {
  await page.goto('/system/document-numbering');
  const preview = page.getByTestId('numbering-preview').getByText(/^RK-\d{8}-\d{3}$/);
  const before = await preview.innerText();
  const refresh = () => Promise.all([
    page.waitForResponse(response => response.url().endsWith('/document-numbering') && response.ok()),
    page.getByRole('button', { name: '刷新预览', exact: true }).click(),
  ]);
  await refresh();
  await expect(preview).toHaveText(before);
  const created = await page.request.post('/api/v1/inbound', {
    headers: { Origin: E2E_WEB_ORIGIN, 'Idempotency-Key': randomUUID() }, data: newReceipt(),
  });
  expect(created.ok()).toBeTruthy();
  expect((await created.json()).data.receiptNo).toBe(before);
  await refresh();
  await expect(preview).toHaveText(before.slice(0, -3) + String(Number(before.slice(-3)) + 1).padStart(3, '0'));
});

test('B1a 未知状态/流水类型中文回退灰色显示，无异常和伪流程', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/?status=legacy_future_state');
  await expect(page.getByTestId('pro-table').getByTestId('status-tag').filter({ hasText: '未识别' })).toBeVisible();
  await page.goto('/outbound/E2E-UNKNOWN-OUT');
  const tag = page.getByTestId('status-tag');
  await expect(tag).toHaveText('未识别');
  await expect(page.getByTestId('unknown-status-notice')).toContainText('不能据此判断是否已出库');
  await expect(page.getByTestId('unknown-status-notice')).toContainText('请按单号核对原始单据');
  await expect(tag).toHaveClass(/\bant-tag-filled\b/);
  await expect(tag).not.toHaveClass(/\bant-tag-(success|error|warning|processing)\b/);
  await expect(page.getByText('PDA 扫码', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: '开始本次发货', exact: true })).toHaveCount(0);
  await page.screenshot({ path: '.local/evidence/b1a2-unknown-status-1440.png', fullPage: true });
  await page.setViewportSize({ width: 1280, height: 900 });
  await noPageOverflow(page);
  await page.screenshot({ path: '.local/evidence/b1a2-unknown-status-1280.png', fullPage: true });
  await page.goto('/inbound?status=legacy_inbound_state');
  await expect(page.getByTestId('pro-table').getByTestId('status-tag').filter({ hasText: '未识别' })).toBeVisible();
  await page.goto('/inbound/E2E-UNKNOWN-IN');
  await expect(page.getByTestId('status-tag')).toHaveText('未识别');
  await expect(page.locator('.object-header')).toContainText('状态含义尚未确认，请按单号核对原始单据');
  await page.setViewportSize({ width: 1440, height: 960 });
  await page.screenshot({ path: '.local/evidence/b1a2-unknown-inbound-1440.png', fullPage: true });
  const journalId = await prepareRecentUnknownJournal();
  const today = new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10);
  await page.goto(`/reports/stock-ledger?fromDay=${today}&toDay=${today}&pageSize=200`);
  await expect(page.getByRole('tab')).toHaveCount(0);
  const journal = page
    .getByTestId('stock-journal-list')
    .locator(`tr[data-row-key="${journalId}"]`)
    .locator('td[data-export-field="typeLabel"]');
  // P9 流水「业务类型」双行：业务类型 + 方向，单元格合并文本。
  await expect(journal).toHaveText('未分类调整');
  await expect(page.locator('.ant-spin-blur')).toHaveCount(0);
  await page.screenshot({
    path: '.local/evidence/erp-inventory-unknown-journal-1440.png',
    fullPage: true,
    animations: 'disabled',
  });
  expect(errors).toEqual([]);
});

test('B1a 配置空态、可重试错误、无权限及加载态', async ({ page }) => {
  let state = 'loading';
  let release: (() => void) | undefined;
  const waiting = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route('**/api/v1/document-numbering', async (route) => {
    if (state === 'loading') await waiting;
    const status = state === 'error' ? 500 : state === 'forbidden' ? 403 : 200;
    // R1/F25·F26：无权限以稳定业务码 FORBIDDEN 下发；页面不再按 403 状态显示固定泛化标题。
    const forbidden = state === 'forbidden';
    await route.fulfill({
      status,
      json: {
        code: status === 200 ? 'OK' : forbidden ? 'FORBIDDEN' : 'TEST_ERROR',
        message: forbidden ? '无权查看编号规则' : '测试请求失败',
        traceId: 'e2e-state',
        data: forbidden ? null : [],
      },
    });
  });
  await page.goto('/system/document-numbering');
  // Route-level skeletons use antd Skeleton.Input (.ant-skeleton-element); wait for the page's own
  // config skeleton (plain .ant-skeleton root) so this assertion targets the numbering page state.
  await expect(page.locator('.ant-skeleton:not(.ant-skeleton-element)')).toBeVisible();
  state = 'error';
  release?.();
  await expect(page.getByRole('button', { name: /重\s*试/ })).toBeVisible();
  state = 'empty';
  await page.getByRole('button', { name: /重\s*试/ }).click();
  await expect(page.getByText('暂无编号规则，请刷新重试')).toBeVisible();
  state = 'forbidden';
  await page.getByRole('button', { name: '刷新预览', exact: true }).click();
  // 稳定码 FORBIDDEN → 统一业务无权限标题/原因；不再显示固定标题，也不直出服务端说明原文。
  await expect(page.getByText('没有执行此操作的权限', { exact: true })).toBeVisible();
  await expect(
    page.getByText('当前账号或访问方式没有此操作权限，本次操作未执行。如需此权限，请联系管理员。', { exact: true }),
  ).toBeVisible();
  await expect(page.getByText('无权查看编号规则', { exact: true })).toHaveCount(0);
});
