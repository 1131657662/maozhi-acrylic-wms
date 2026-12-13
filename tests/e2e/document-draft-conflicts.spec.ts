import { expect, type Page } from '@playwright/test';
import { test } from './list-test';
import { shipmentOrder } from './shipment-ui-helpers';

const key = 'wms-form-draft:owner:v1:inbound-new';
const legacy = 'wms-form-draft:owner:inbound:new';
const memo = (page: Page) => page.getByLabel('单据备注（选填）', { exact: true });
const resume = (page: Page) => page.getByRole('button', { name: /^继续上次填写/ });
const read = (page: Page, slot: string) => page.evaluate((k) => localStorage.getItem(k), slot);

/**
 * P15_SPEC §2.1/§2.2（DECISION_LOG P15-2/P15-3）：单据备注收进默认折叠的「补充信息」。
 * 填值/断言前先展开；已展开（例如草稿恢复带入备注）时不重复点击。
 */
async function openSupplement(page: Page) {
  const header = page.getByRole('button', { name: /^补充信息/ });
  await expect(header).toBeVisible();
  if ((await header.getAttribute('aria-expanded')) !== 'true') await header.click();
  await expect(header).toHaveAttribute('aria-expanded', 'true');
}

test('两标签后写覆盖；失焦和离开不重写旧表，载入最新替换整单', async ({ page, context }) => {
  const other = await context.newPage();
  await page.goto('/inbound/new');
  await other.goto('/inbound/new');
  // 两个标签页都要先展开补充信息，才能操作单据备注。
  await openSupplement(page);
  await openSupplement(other);
  await expect(memo(other)).toBeEnabled();
  await memo(page).fill('甲标签');
  await memo(page).blur();
  await expect(other.getByText('草稿已在其他标签页更新')).toBeVisible();
  await expect(memo(other)).toHaveValue('');
  await memo(other).fill('乙标签');
  await memo(other).blur();
  await expect(page.getByText('草稿已在其他标签页更新')).toBeVisible();
  await expect(memo(page)).toHaveValue('甲标签');
  await memo(page).fill('仍未保存的输入');
  await page.getByRole('button', { name: '载入最新' }).click();
  await expect(memo(page)).toHaveValue('乙标签');
  await page.getByRole('button', { name: '放弃草稿', exact: true }).click();
  await page.locator('.ant-popconfirm').getByRole('button', { name: '放弃草稿' }).click();
  await expect(memo(page)).toHaveValue('');
  await expect(other.getByText('草稿已在其他标签页清空')).toBeVisible();
  await other.close();
  expect(await read(page, key)).toBeNull();
});

test('31 天草稿只提示；重新开始清槽并保留其他身份与旧复制键', async ({ page }) => {
  await page.goto('/inbound');
  const data = {
    values: JSON.stringify({ memo: '31天以前', lines: [{}] }),
    updatedAt: Date.now() - 31 * 86400000,
    source: 'new',
  };
  const copyKey = 'wms-form-draft:owner:inbound:copy-test';
  const otherKey = key.replace(':owner:', ':someone:');
  await page.evaluate(([record, keys]) => keys.forEach((k) => localStorage.setItem(k, record)), [
    JSON.stringify(data),
    [key, copyKey, otherKey],
  ] as const);
  await page.getByRole('button', { name: '登记入库' }).click();
  await expect(page.getByText(/超过 30 天未更新/)).toBeVisible();
  expect(await read(page, key)).toBe(JSON.stringify(data));
  await resume(page).click();
  await expect(memo(page)).toHaveValue('31天以前');
  await page.reload();
  await expect(page.getByText(/超过 30 天未更新/)).toBeVisible();
  await page.getByRole('button', { name: '重新开始（清空草稿）' }).click();
  await expect(memo(page)).toHaveValue('');
  expect(await read(page, key)).toBeNull();
  expect(await read(page, otherKey)).toBe(JSON.stringify(data));
  expect(await read(page, copyKey)).toBe(JSON.stringify(data));
});

test('旧普通草稿安全升级；写失败保留原生离开确认，成功后刷新无确认', async ({ page }) => {
  await page.goto('/inbound');
  await page.evaluate(
    (k) =>
      localStorage.setItem(
        k,
        JSON.stringify({
          time: new Date().toLocaleString('zh-CN'),
          values: JSON.stringify({ memo: '旧草稿', lines: [{}] }),
        }),
      ),
    legacy,
  );
  await page.getByRole('button', { name: '登记入库' }).click();
  await resume(page).click();
  await openSupplement(page);
  await expect(memo(page)).toHaveValue('旧草稿');
  expect(await read(page, legacy)).toBeTruthy();
  await page.evaluate((slot) => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k, v) {
      if (k === slot && sessionStorage.getItem('拒绝写入'))
        throw new DOMException('storage unavailable', 'QuotaExceededError');
      return original.call(this, k, v);
    };
    sessionStorage.setItem('拒绝写入', '1');
  }, key);
  await memo(page).fill('失败时保留');
  await memo(page).blur();
  await expect(page.getByText('本机草稿暂时无法保存，请勿关闭页面')).toBeVisible();
  expect(await read(page, key)).toBeNull();
  expect(await read(page, legacy)).toBeTruthy();
  await page.getByRole('link', { name: '返回入库记录' }).click();
  await expect(memo(page)).toHaveValue('失败时保留');
  const showing = page.waitForEvent('dialog');
  await page.evaluate(() => {
    setTimeout(() => location.reload(), 0);
  });
  const dialog = await showing;
  expect(dialog.type()).toBe('beforeunload');
  await dialog.dismiss();
  await page.evaluate(() => sessionStorage.removeItem('拒绝写入'));
  await memo(page).fill('成功升级');
  await expect.poll(() => read(page, key)).toContain('成功升级');
  expect(await read(page, legacy)).toBeNull();
  let blocked = false;
  page.once('dialog', async (d) => {
    blocked = true;
    await d.accept();
  });
  await memo(page).fill('刷新前的最后输入');
  await page.reload();
  await resume(page).click();
  await openSupplement(page);
  await expect(memo(page)).toHaveValue('刷新前的最后输入');
  expect(blocked).toBe(false);
});

test('已有出库计划编辑仍需离开确认', async ({ page }) => {
  const order = await shipmentOrder(page);
  await page.goto('/outbound/' + order.id + '/edit');
  await openSupplement(page);
  await memo(page).fill('编辑已有计划');
  await page.getByRole('link', { name: '返回计划详情' }).click();
  await expect(page.locator('.ant-modal-confirm-title')).toHaveText('有未保存的修改');
  await page.getByRole('button', { name: '继续编辑' }).click();
  await expect(memo(page)).toHaveValue('编辑已有计划');
});
