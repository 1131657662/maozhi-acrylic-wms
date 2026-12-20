import { expect } from '@playwright/test';
import { test } from './list-test';
import { fillReceipt, expectRetained } from './web-ux-b-helpers';

test('B 错误：服务不可用可重试，请求路径和追踪编号不出现在业务页面', async ({ page }) => {
  await page.route('**/api/v1/web/lists/inbound?**', (route) =>
    route.fulfill({ status: 502, headers: { 'x-request-id': 'af063-read' }, body: 'ECONNREFUSED SQL stack' }),
  );
  await page.goto('/inbound');
  // R1/F25：读请求失败是“读取失败”，标题与原因同源，不再显示旧的按状态兜底句。
  await expect(page.getByText('服务暂时不可用', { exact: true })).toBeVisible();
  await expect(page.getByText(/服务暂时不可用，请稍后重试；已显示内容可能不是最新。/)).toBeVisible();
  await expect(page.getByText('502', { exact: true })).not.toBeVisible();
  await expect(
    page.getByText(/ECONNREFUSED|SQL|stack|af063-read|查看诊断信息|请求位置|追踪编号|\/web\/lists\/inbound/),
  ).toHaveCount(0);
  await page.screenshot({ path: '.local/evidence/web-ux-b/error-1440.png', fullPage: true });
  await page.unroute('**/api/v1/web/lists/inbound?**');
  await page.getByRole('button', { name: /重\s*试/ }).click();
  await expect(page.getByTestId('list-results')).toBeVisible();
});
test('B 错误：断网提交保留输入，同类提示不刷屏', async ({ page, context }) => {
  await fillReceipt(page);
  await context.setOffline(true);
  await page.getByRole('button', { name: '创建待确认入库单', exact: true }).click();
  // R1/F25：写请求断网=结果暂时无法确认；全局通知与页内提示同一结论，不承诺未保存/不会重复。
  await expect(page.getByText('操作结果暂时无法确认', { exact: true }).first()).toBeVisible();
  await expect(page.locator('.ant-notification-notice').first()).toContainText('可能已生效，也可能尚未生效');
  await expect(page.locator('.ant-notification-notice').first()).not.toContainText('未提交成功');
  await expectRetained(page);
  const retry = page.getByRole('button', { name: /创建待确认入库单$/ });
  await expect(retry).toBeEnabled();
  await expect(retry).not.toHaveClass(/ant-btn-loading/);
  await retry.click();
  await expect(page.locator('.ant-notification-notice')).toHaveCount(1);
  await context.setOffline(false);
});
test('B 错误：422 定位商品重量并高亮', async ({ page }) => {
  await fillReceipt(page);
  await page.route('**/api/v1/inbound', (route) =>
    route.fulfill({
      status: 422,
      json: {
        code: 'VALIDATION_ERROR',
        message: '填写有误，请检查标红的内容',
        traceId: 'b-validation',
        data: { fields: [{ path: ['lines', 0, 'weightGrams'], message: '重量必须大于零' }] },
      },
    }),
  );
  await page.getByRole('button', { name: '创建待确认入库单', exact: true }).click();
  await expect(page.locator('.ant-form-item-has-error').filter({ hasText: '本次总重量' })).toContainText(
    '重量必须大于零',
  );
  await expect(page.locator('.ant-notification-notice')).toContainText('填写内容需要检查');
  await expect(page.locator('body')).not.toContainText(/查看诊断信息|请求位置|追踪编号|b-validation|\/inbound/);
  await expectRetained(page);
});
test('B 错误：409 显示刷新动作且不暴露服务异常', async ({ page }) => {
  await page.route('**/api/v1/web/lists/inbound?**', (route) =>
    route.fulfill({
      status: 409,
      json: { code: 'STALE', message: 'SQL stack conflict', traceId: 'b-conflict', data: null },
    }),
  );
  await page.goto('/inbound');
  // R1/F26：未登记 409 用中性兜底（不再说“该单据已被修改”），保留刷新核对动作。
  await expect(page.getByText('本次操作未执行', { exact: true })).toBeVisible();
  await expect(page.getByText(/当前数据状态已变化或暂不允许此操作/)).toBeVisible();
  await expect(page.getByText('该单据已被修改，请刷新后重试', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /刷新核对/ })).toBeVisible();
  await expect(page.getByText(/SQL|stack|b-conflict/)).toHaveCount(0);
  await page.unroute('**/api/v1/web/lists/inbound?**');
  await page.getByRole('button', { name: /刷新核对/ }).click();
  await expect(page.getByTestId('list-results')).toBeVisible();
});
