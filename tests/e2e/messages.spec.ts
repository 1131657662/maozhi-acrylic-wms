import { expect } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { MESSAGES, messageCopy, messageListSchema, type SystemMessage } from '@wms/contracts';
import { test } from './list-test';
import { browserMessageSources, duePendingSource } from './messages-fixture';
import { e2eDatabase, screenshotWidths } from './inventory-helpers';
import { notificationFixture } from '../../apps/api/tests/messages-fixture';
import { E2E_CONTROL_ORIGIN } from '../../scripts/e2e-endpoints';

test('B8c六类真实扫描、逐条跳转已读、共享角标即时减少与双宽截图', async ({ page }) => {
  test.setTimeout(120000);
  const c = await browserMessageSources();
  try {
    expect(new Set(c.messages.map((row) => row.type)).size).toBe(6);
    for (const [index, row] of c.messages.entries()) {
      await page.goto('/messages');
      await expect(page.getByRole('heading', { name: '消息中心', exact: true })).toBeVisible();
      await page.getByRole('combobox', { name: '阅读状态' }).click();
      await page.locator('.ant-select-dropdown:visible').getByText('仅未读', { exact: true }).click();
      await expect(page.getByRole('table').locator('tbody tr')).toHaveCount(c.messages.length - index);
      const before = (await (await page.request.get('/api/v1/messages/unread-count')).json()).data.unreadCount;
      await page.locator(`tr[data-row-key="${row.id}"]`).getByRole('link').click();
      await expect(page).toHaveURL(new RegExp(`${String(row.link_path)}$`));
      await expect(page.getByTestId('header-unread-badge')).toHaveAttribute('aria-label', `未读 ${before - 1} 条`);
      expect((await c.db.get('SELECT read_at FROM notifications WHERE id=?', [String(row.id)]))?.read_at).toBeTruthy();
      await expect(page.getByRole('main')).not.toContainText('对象不存在');
    }
    await page.goto('/maintenance');
    await page.getByRole('tab', { name: '健康', exact: true }).click();
    await expect(page.getByTestId('maintenance-health-messages')).toContainText('成功');
    await screenshotWidths(page, 'b8c/scan-health');
  } finally {
    await c.db.close();
  }
});

test('B8c类型/未读筛选、真实分页和全部已读', async ({ page }) => {
  const db = e2eDatabase();
  try {
    for (let i = 0; i < 52; i++)
      await notificationFixture(db, { type: 'backup_failed', createdAt: '2099-01-01 00:00:00' });
    await page.goto('/messages');
    await page.getByRole('combobox', { name: '消息类型' }).click();
    await page.locator('.ant-select-dropdown:visible').getByText('备份失败', { exact: true }).click();
    await expect(page.getByRole('table').locator('tbody tr')).toHaveCount(50);
    await page.locator('.ant-pagination-item-2').click();
    await expect(page.getByRole('table').locator('tbody tr')).not.toHaveCount(50);
    await page.getByRole('combobox', { name: '阅读状态' }).click();
    await page.locator('.ant-select-dropdown:visible').getByText('仅未读', { exact: true }).click();
    await expect(page.getByRole('table').locator('tbody tr')).toHaveCount(50);
    await expect(page.getByText('消息类型', { exact: true }).first()).toBeVisible();
    await expect(page.getByText('阅读状态', { exact: true }).first()).toBeVisible();
    await expect(page.getByText('将所有尚未解除的未读消息标为已读，包括筛选后没显示的消息。')).toBeVisible();
    await page.locator('.ant-pagination-item-2').click();
    const filteredUrl = page.url();
    const params = new URL(filteredUrl).searchParams;
    expect(Object.fromEntries(params)).toEqual({ type: 'backup_failed', unread: 'true', page: '2' });
    await expect(page.getByRole('table').locator('tbody tr')).not.toHaveCount(50);
    await page.getByRole('table').getByRole('link').first().click();
    await expect(page).toHaveURL(/\/outbound\/DEMO-001$/);
    await page.goBack();
    await expect(page).toHaveURL(filteredUrl);
    await expect(page.locator('.ant-pagination-item-active')).toHaveText('2');
    await page.getByRole('button', { name: '全部已读', exact: true }).click();
    await expect(page.getByTestId('header-unread-badge')).toHaveAttribute('aria-label', '未读 0 条');
    await expect(page.getByText('暂无消息', { exact: true })).toBeVisible();
  } finally {
    await db.close();
  }
});

test('B8c加载、列表错误与未知角标分开，重试恢复', async ({ page }) => {
  const item: SystemMessage = {
    id: randomUUID(), type: 'pending', title: '重试验收出库单', body: '请核对人工实发',
    linkPath: '/outbound/DEMO-001', createdAt: new Date().toISOString(), readAt: null, resolvedAt: null,
  };
  const list = (items: SystemMessage[]) => ({
    code: 'OK', message: '成功', data: { items, total: items.length, unreadCount: items.length, page: 1, pageSize: MESSAGES.pageSize },
  });
  let release!: () => void;
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route('**/api/v1/messages?*', async (route) => {
    await pending;
    await route.fulfill({ json: list([]) });
  });
  await page.goto('/messages');
  await expect(page.getByTestId('messages-loading')).toBeVisible();
  release();
  await expect(page.getByTestId('messages-loading')).toHaveCount(0);
  await expect(page.getByText('暂无消息', { exact: true })).toBeVisible();
  await expect(page.getByRole('table')).toHaveCount(0);
  await page.unroute('**/api/v1/messages?*');
  const failure = { status: 503, json: { code: 'TEST_UNAVAILABLE', message: '合成读取失败', data: null } };
  await page.route('**/api/v1/messages?*', (route) => route.fulfill(failure));
  await page.route('**/api/v1/messages/unread-count', (route) => route.fulfill(failure));
  await page.reload();
  await expect(page.getByText('消息读取失败，请重试', { exact: true })).toBeVisible();
  await expect(page.getByTestId('header-unread-badge')).toHaveAttribute('aria-label', messageCopy.unknown);
  await expect(page.getByTestId('header-unread-badge').locator('.ant-badge-count')).toHaveCount(0);
  await expect(page.getByText('暂无消息', { exact: true })).toHaveCount(0);
  await page.unroute('**/api/v1/messages?*');
  await page.unroute('**/api/v1/messages/unread-count');
  await page.route('**/api/v1/messages?*', (route) => route.fulfill({ json: list([item]) }));
  const retry = page.waitForResponse(response => response.request().method() === 'GET' &&
    new URL(response.url()).pathname === '/api/v1/messages' && response.status() === 200);
  await page.getByRole('button', { name: /重\s*试/ }).click();
  expect(messageListSchema.parse((await (await retry).json()).data).items).toEqual([item]);
  const table = page.getByRole('table');
  await expect(table).toBeVisible();
  await expect(table.locator('tbody tr[data-row-key]')).toHaveCount(1);
  await expect(table.getByRole('link', { name: item.title, exact: true })).toBeVisible();
  await expect(page.getByText('暂无消息', { exact: true })).toHaveCount(0);
});

test('页头轮询，点击先跳转，异步标读失败在目标页提示', async ({ page }) => {
  await page.clock.install();
  await page.goto('/messages');
  const db = e2eDatabase();
  try {
    await expect(page.getByTestId('header-unread-badge')).toHaveAttribute('aria-label', /未读 \d+ 条/);
    const before = (await (await page.request.get('/api/v1/messages/unread-count')).json()).data.unreadCount;
    const id = await notificationFixture(db, { createdAt: '2099-01-02 00:00:00' });
    await page.clock.runFor(60001);
    await expect(page.getByTestId('header-unread-badge')).toHaveAttribute('aria-label', `未读 ${before + 1} 条`);
    await page.reload();
    const blocked = page.waitForEvent('request', request => request.url().endsWith(`/messages/${id}/read`));
    let release!: () => void;
    const gate = new Promise<void>(resolve => { release = resolve; });
    await page.route(`**/api/v1/messages/${id}/read`, async route => {
      await gate;
      await route.fulfill({ status: 503, json: { code: 'TEST_WRITE_FAILED', message: '合成已读失败', data: null } });
    });
    await page.locator(`tr[data-row-key="${id}"]`).getByRole('link').click();
    await blocked;
    try {
      await expect(page).toHaveURL(/\/outbound\/DEMO-001$/);
    } finally {
      release();
    }
    // R1/F25：异步标读是写请求，503 无明确未执行依据 → 结果暂时无法确认（不误报为读取失败/未保存）。
    const readDenied = page.getByRole('alert').filter({ hasText: '操作结果暂时无法确认' }).first();
    await expect(readDenied).toBeVisible();
    await expect(readDenied).toContainText('未收到明确的处理结果；本次操作可能已生效，也可能尚未生效');
    await expect(readDenied).not.toContainText('服务暂时不可用，请稍后重试');
    await expect(page).toHaveURL(/\/outbound\/DEMO-001$/);
    expect((await db.get('SELECT read_at FROM notifications WHERE id=?', [id]))?.read_at).toBeNull();
  } finally {
    await db.close();
  }
});

test('F09 启动器注入扫描回调：调度时钟扫描后未读角标增加', async ({ page }) => {
  test.setTimeout(120000);
  const db = e2eDatabase();
  const control = (path: string) => page.request.post(`${E2E_CONTROL_ORIGIN}${path}`);
  const scanMark = async () =>
    String(
      (
        await db.get(
          "SELECT DATE_FORMAT(last_run_at,'%Y-%m-%d %H:%i:%s.%f') AS mark FROM notification_scan_state WHERE `key`='scan'",
        )
      )?.mark ?? '',
    );
  const unread = async () =>
    (await (await page.request.get('/api/v1/messages/unread-count')).json()).data.unreadCount as number;
  let running = false;
  try {
    await page.clock.install();
    await page.goto('/messages');
    const badge = page.getByTestId('header-unread-badge');
    await expect(badge).toHaveAttribute('aria-label', /未读 \d+ 条/);
    // 第一轮由调度时钟结算既有提醒；夹具不直接调用扫描。
    const settled = await scanMark();
    await control('/notifications/start?intervalMs=500');
    running = true;
    await expect.poll(scanMark, { timeout: 15000 }).not.toBe(settled);
    const baseline = await unread();
    const receipt = await duePendingSource(db);
    await expect
      .poll(async () => Boolean(await db.get('SELECT id FROM notifications WHERE object_id=?', [receipt.id])), {
        timeout: 15000,
      })
      .toBe(true);
    await expect.poll(unread, { timeout: 15000 }).toBe(baseline + 1);
    expect(
      String((await db.get("SELECT last_status FROM notification_scan_state WHERE `key`='scan'"))?.last_status),
    ).toBe('succeeded');
    await control('/notifications/stop');
    running = false;
    await page.clock.runFor(60001);
    await expect(badge).toHaveAttribute('aria-label', `未读 ${baseline + 1} 条`);
  } finally {
    if (running) await control('/notifications/stop').catch(() => {});
    await db.close();
  }
});
