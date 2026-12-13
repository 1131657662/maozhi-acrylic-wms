import { expect, type Page } from '@playwright/test';
import { test } from './list-test';

/**
 * P15-C：单据备注/业务日期收进默认折叠的「补充信息」（P15_SPEC §2.1–2.2）。
 * 填该区字段前必须先展开；已在展开态时不重复点击。
 */
async function openSupplement(page: Page) {
  const header = page.getByRole('button', { name: /^补充信息/ });
  await expect(header).toBeVisible();
  if ((await header.getAttribute('aria-expanded')) !== 'true') await header.click();
  await expect(header).toHaveAttribute('aria-expanded', 'true');
}

for (const kind of ['inbound', 'outbound'] as const) {
  test(kind + ' 两行、备注、日期、合计在列表续填；提交清槽', async ({ page }) => {
    test.setTimeout(90000);
    const inbound = kind === 'inbound';
    const width = inbound ? 1440 : 1280;
    await page.setViewportSize({ width, height: inbound ? 960 : 800 });
    const action = page.getByRole('button', { name: inbound ? '登记入库' : '新建计划', exact: true });
    await page.goto('/' + kind);
    await action.click();
    await expect(page.locator('.receipt-editor h1')).toHaveText(inbound ? '登记入库' : '新建出库计划');
    // P1-3 (Q21): the outbound form requires an explicit owner before the customer.
    const fields: [string, string, string][] = inbound
      ? [
          ['货主', 'DEMO-SUPPLIER', '合成货主'],
          ['仓库', 'DEMO-WH', 'DEMO-WH'],
          ['商品', 'ACR-032', 'ACR-032'],
        ]
      : [
          ['货主', 'DEMO-SUPPLIER', '合成货主'],
          ['客户', 'DEMO-CUST-1', 'DEMO-CUST-1'],
          ['仓库', 'DEMO-WH', 'DEMO-WH'],
          ['商品', 'ACR-032', 'ACR-032'],
        ];
    for (const [label, code, optionText] of fields) {
      await page.getByLabel(label, { exact: true }).fill(code);
      await page
        .locator('.ant-select-dropdown:visible .ant-select-item-option')
        .filter({ hasText: optionText })
        .first()
        .click();
    }
    if (!inbound) await page.getByLabel('车牌', { exact: true }).fill('苏F80807');
    const quantity = page.getByLabel(inbound ? '包数' : '计划包数', { exact: true });
    const weight = page.getByLabel(inbound ? '本次总重量（吨）' : '计划吨数', { exact: true });
    const rowMemo = page.getByLabel('行备注', { exact: true });
    await quantity.fill('3');
    await weight.fill('0.4321');
    await rowMemo.fill('第一行');
    await page.getByRole('button', { name: inbound ? '复制第 1 行' : '复制行', exact: true }).click();
    await quantity.nth(1).fill('5');
    await weight.nth(1).fill('1.2345');
    await rowMemo.nth(1).fill('第二行');
    const memo = page.getByLabel('单据备注（选填）', { exact: true });
    await openSupplement(page);
    await memo.fill('两行草稿');
    const date = await page.getByLabel('业务日期', { exact: true }).inputValue();
    await page.getByRole('link', { name: inbound ? '返回入库记录' : '返回出库列表', exact: true }).click();
    await expect(action).toBeVisible();
    await expect(action.locator('xpath=..').locator('.ant-badge-dot')).toBeVisible();
    await action.click();
    const resume = page.getByRole('button', { name: /继续上次填写（\d{2}:\d{2}）/ });
    await expect(resume).toBeFocused();
    await expect(page.getByText('草稿已保存在本机', { exact: true })).toHaveCount(0);
    await page.screenshot({ path: '.local/evidence/form-drafts/resume-' + width + '.png' });
    await resume.click();
    // P15-C §2.2：草稿恢复的已填值自动展开补充信息，折叠不丢值。
    await expect(page.getByRole('button', { name: /^补充信息/ })).toHaveAttribute('aria-expanded', 'true');
    await expect(memo).toHaveValue('两行草稿');
    await expect(page.getByLabel('业务日期', { exact: true })).toHaveValue(date);
    await expect(quantity).toHaveCount(2);
    await expect(quantity.first()).toHaveValue('3');
    await expect(quantity.last()).toHaveValue('5');
    await expect(weight.first()).toHaveValue('0.4321');
    await expect(weight.last()).toHaveValue('1.2345');
    await expect(rowMemo.first()).toHaveValue('第一行');
    await expect(rowMemo.last()).toHaveValue('第二行');
    await expect(page.locator('.receipt-totals')).toContainText('8 包');
    await expect(page.locator('.receipt-totals')).toContainText('1.6666 吨');
    await expect(page.getByText(/^草稿已保存 \d{2}:\d{2}$/)).toBeVisible();
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.getByRole('heading', { level: 1 }).first().scrollIntoViewIfNeeded();
    await page.screenshot({ path: '.local/evidence/form-drafts/saved-' + width + '.png' });
    await page.getByRole('button', { name: inbound ? '创建待确认入库单' : '创建出库计划', exact: true }).click();
    await expect(page).toHaveURL(new RegExp('/' + kind + '/(?!new)[^/]+$'));
    await page.goto('/' + kind);
    await expect(action.locator('xpath=../..').locator('.ant-badge-dot')).toHaveCount(0);
    await action.click();
    await expect(memo).toHaveValue('');
    await expect(quantity).toHaveCount(1);
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });
}
