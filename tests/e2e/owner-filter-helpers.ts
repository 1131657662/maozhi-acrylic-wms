import { expect, type Locator, type Page } from '@playwright/test';

export const ownerCopy = {
  label: '货主',
  all: '全部货主',
  unknown: '未识别的货主筛选',
  clear: '清除货主筛选',
  empty: '该货主暂无数据',
  inactiveEmpty: '该货主已停用，历史无记录',
  viewAll: '查看全部货主',
};

/** antd keeps a hidden a11y listbox; the visible candidates live in .ant-select-item-option. */
export function ownerCandidate(page: Page, name: string): Locator {
  return page.locator('.ant-select-item-option').filter({ hasText: name }).first();
}

/** Owner filters are a multi-select, so candidates are picked from the popup instead of typed as free text. */
export async function chooseOwner(page: Page, scope: Locator, name = '合成货主') {
  const input = scope.getByLabel(ownerCopy.label, { exact: true });
  await input.click();
  const option = ownerCandidate(page, name);
  await expect(option).toBeVisible();
  // P3-0 L3 首跑（FL-10）：下拉打开动画期间直接点 option 偶发不落选（元素稳定判定后仍可能被动画位移错过）。
  // 改为输入名称过滤后按 Enter 确定性选中，并等待已选标签出现，避免把「点击未生效」留在 URL 断言里。
  await input.fill(name);
  await page.keyboard.press('Enter');
  await expect(scope.locator('.owner-filter-tag').filter({ hasText: name })).toBeVisible();
  await page.keyboard.press('Escape');
}
