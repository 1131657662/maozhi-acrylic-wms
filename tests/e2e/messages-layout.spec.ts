import { expect } from '@playwright/test';
import { test } from './list-test';
import { e2eDatabase, screenshotWidths } from './inventory-helpers';
import { notificationFixture } from '../../apps/api/tests/messages-fixture';

test('连续打开消息时，第二次跳转无需等待第一次标读', async ({ page }) => {
  const db = e2eDatabase();
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  try {
    const first = await notificationFixture(db, { createdAt: '2099-12-30 00:00:00' });
    const second = await notificationFixture(db, { createdAt: '2099-12-30 00:00:01' });
    await page.route(`**/api/v1/messages/${first}/read`, async route => {
      await gate;
      await route.continue();
    });
    await page.goto('/messages?type=pending');
    const before = (await (await page.request.get('/api/v1/messages/unread-count')).json()).data.unreadCount;
    const opened = page.waitForEvent('request', req => req.url().endsWith(`/messages/${first}/read`));
    await page.locator(`tr[data-row-key="${first}"]`).getByRole('link').click();
    await opened;
    await page.goBack();
    await page.locator(`tr[data-row-key="${second}"]`).getByRole('link').click();
    await expect(page).toHaveURL(/\/outbound\/DEMO-001$/);
    expect((await db.get('SELECT read_at FROM notifications WHERE id=?', [second]))?.read_at).toBeNull();
    release();
    await expect(page.getByTestId('message-unread-badge')).toHaveAttribute('aria-label', `未读 ${before - 2} 条`);
  } finally {
    release();
    await db.close();
  }
});

test('消息未读与已读标题可辨，Ctrl 打开新标签并保留原列表', async ({ page, context }) => {
  const db = e2eDatabase();
  try {
    const createdAt = '2099-12-31 12:00:00';
    const unread = await notificationFixture(db, { createdAt });
    const read = await notificationFixture(db, { createdAt, readAt: createdAt });
    await page.goto('/messages?type=pending&page=1');
    const unreadLink = page.locator(`tr[data-row-key="${unread}"]`).getByRole('link');
    const readLink = page.locator(`tr[data-row-key="${read}"]`).getByRole('link');
    await expect(unreadLink).toHaveCSS('font-weight', '600');
    await expect(readLink).toHaveCSS('font-weight', '400');
    await screenshotWidths(page, 'layout-d-1/messages');
    const opened = context.waitForEvent('page');
    await unreadLink.click({ modifiers: ['Control'] });
    const tab = await opened;
    try {
      await expect(tab).toHaveURL(/\/outbound\/DEMO-001$/);
      await expect(page).toHaveURL(/\/messages\?type=pending&page=1$/);
      await expect(unreadLink).toHaveCSS('font-weight', '400');
    } finally {
      await tab.close();
    }
  } finally {
    await db.close();
  }
});
