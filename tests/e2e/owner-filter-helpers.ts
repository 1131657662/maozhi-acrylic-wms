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
  await scope.getByLabel(ownerCopy.label, { exact: true }).click();
  const option = ownerCandidate(page, name);
  await expect(option).toBeVisible();
  await option.click();
  await page.keyboard.press('Escape');
}
