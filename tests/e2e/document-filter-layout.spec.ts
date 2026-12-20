import { expect } from '@playwright/test';
import { test } from './list-test';

for (const kind of ['inbound', 'outbound'])
  for (const width of [1440, 1280]) {
    test(kind + ' ' + width + ' 工具栏、条件计数和抽屉几何', async ({ page }) => {
      await page.setViewportSize({ width, height: width === 1440 ? 960 : 800 });
      const params = new URLSearchParams({
        from: '2026-11-10T00:00:00+08:00',
        to: '2026-11-15T23:59:59.999+08:00',
        documentNo: kind === 'inbound' ? 'RK' : 'CK',
        containerNo: 'CAB',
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
      // UIC-3：顶部快捷拆为单号/柜号独立输入（取代旧合并 keyword 框），入库/出库均为五项。
      await expect(bar.getByRole('searchbox')).toHaveCount(1);
      await expect(bar.getByRole('searchbox')).toHaveAccessibleName(
        kind === 'inbound' ? '搜索入库单号' : '搜索出库单号',
      );
      await expect(bar.getByRole('textbox', { name: '搜索柜号' })).toBeVisible();
      await expect(bar.getByPlaceholder(/支持部分单号或柜号/)).toHaveCount(0);
      // 条件计数含旧的 from/to 合一项以及新增独立 documentNo、containerNo。
      await expect(trigger).toHaveText('筛选 ' + (kind === 'inbound' ? 12 : 10));
      await expect(tags).toHaveCount(kind === 'inbound' ? 12 : 10);
      await expect(tags.filter({ hasText: kind === 'inbound' ? '入库单号：RK' : '出库单号：CK' })).toHaveCount(1);
      await expect(tags.filter({ hasText: '柜号：CAB' })).toHaveCount(1);
      await expect(tags.filter({ hasText: '单号 / 柜号' })).toHaveCount(0);
      const metrics = await bar.evaluate((node) => {
        const items = [...node.querySelectorAll('.document-toolbar-conditions > .ant-form-item')];
        const fields = items.map((el) => el.getBoundingClientRect());
        const buttons = [...node.querySelectorAll('.document-toolbar-actions button')].map((el) =>
          el.getBoundingClientRect(),
        );
        return {
          labels: items.map((el) => el.querySelector('.ant-form-item-label label')?.textContent?.trim() ?? ''),
          widths: fields.map((r) => r.width),
          buttonCount: buttons.length,
          oneFieldRow: fields.every((r) => r.y === fields[0]!.y),
          buttonsAligned: buttons.every((r) => r.y === buttons[0]!.y),
          second: buttons[0]!.top >= fields[0]!.bottom,
          spare: node.getBoundingClientRect().right - buttons.at(-1)!.right,
          overflow: document.documentElement.scrollWidth - innerWidth,
        };
      });
      // UIC-3 验收（UI_CONSISTENCY_ACCEPTANCE D-10/D-11）：日期/单号/柜号/货主或客户/车号或货主五项宽度。
      expect(metrics.labels).toEqual(
        kind === 'inbound'
          ? ['登记时间', '入库单号', '柜号', '货主', '车号']
          : ['建单时间', '出库单号', '柜号', '客户', '货主'],
      );
      expect(metrics.widths).toEqual([280, 176, 128, 140, 124]);
      expect(metrics.buttonCount).toBe(4);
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
      // UIC-3：高级筛选抽屉不再放重复的柜号入口（仅顶部一个入口）。
      await expect(drawer.getByLabel('柜号', { exact: true })).toHaveCount(0);
      await page.screenshot({
        path: '.local/evidence/list-filters/' + kind + '-' + width + '-drawer.png',
        animations: 'disabled',
      });
      console.log('FILTER_LAYOUT', kind, width, metrics);
    });
  }
