import { expect } from '@playwright/test';
import { test } from './list-test';

for (const kind of ['inbound', 'outbound'])
  for (const width of [1440, 1280]) {
    test(kind + ' ' + width + ' 工具栏、条件计数和抽屉几何', async ({ page }) => {
      await page.setViewportSize({ width, height: width === 1440 ? 960 : 800 });
      const params = new URLSearchParams({
        from: '2026-11-10T00:00:00+08:00',
        to: '2026-11-15T23:59:59.999+08:00',
        keyword: 'RK',
        status: kind === 'inbound' ? 'pending' : 'open',
        warehouse: '合成仓',
        productCodes: 'WL-P000001',
        productMode: 'all',
        createdBy: 'owner',
        ...(kind === 'inbound'
          ? {
              vehicleNo: 'LF',
              owner: 'DEMO-SUPPLIER',
              deliveryNo: 'LF-DN',
              postingState: 'pending',
              billType: 'purchase',
            }
          : { vehicle: '合成车', customer: '合成客户', owner: 'DEMO-SUPPLIER' }),
      });
      await page.goto('/' + kind + '?' + params);
      const bar = page.getByTestId('list-filters');
      const trigger = bar.getByRole('button', { name: /筛选/ });
      const tags = page.getByRole('group', { name: '已用筛选条件' }).locator('.ant-tag');
      await expect(trigger).toHaveText('筛选 ' + (kind === 'inbound' ? 11 : 9));
      await expect(tags).toHaveCount(kind === 'inbound' ? 11 : 9);
      const metrics = await bar.evaluate((node) => {
        const fields = [...node.querySelectorAll('.document-toolbar-conditions > .ant-form-item')].map((el) =>
          el.getBoundingClientRect(),
        );
        const buttons = [...node.querySelectorAll('.document-toolbar-actions button')].map((el) =>
          el.getBoundingClientRect(),
        );
        return {
          widths: fields.map((r) => r.width),
          oneFieldRow: fields.every((r) => r.y === fields[0]!.y),
          buttonsAligned: buttons.every((r) => r.y === buttons[0]!.y),
          second: buttons[0]!.top >= fields[0]!.bottom,
          spare: node.getBoundingClientRect().right - buttons.at(-1)!.right,
          overflow: document.documentElement.scrollWidth - innerWidth,
        };
      });
      expect(metrics.widths).toEqual([280, 220, 200, 160]);
      expect(metrics).toMatchObject({ oneFieldRow: true, buttonsAligned: true, second: width === 1280, overflow: 0 });
      expect(metrics.spare).toBeGreaterThanOrEqual(width === 1440 ? 8 : 0);
      await page.screenshot({
        path: '.local/evidence/list-filters/' + kind + '-' + width + '-toolbar.png',
        animations: 'disabled',
      });
      await trigger.click();
      const drawer = page.getByRole('dialog', { name: '高级筛选' });
      await expect(drawer.getByRole('combobox', { name: '匹配方式' })).toBeVisible();
      await expect(drawer.getByRole('combobox', { name: '单据类型' })).toBeVisible();
      await expect(drawer.getByText('全部商品', { exact: true })).toBeVisible();
      await expect(drawer.getByTestId('status-tag')).toBeVisible();
      await expect(drawer.getByRole('heading', { name: '单据' })).toHaveCSS('font-size', '12px');
      await expect(drawer.locator('.document-filter-groups')).toHaveCSS('row-gap', '16px');
      await page.screenshot({
        path: '.local/evidence/list-filters/' + kind + '-' + width + '-drawer.png',
        animations: 'disabled',
      });
      console.log('FILTER_LAYOUT', kind, width, metrics);
    });
  }
