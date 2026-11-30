import { expect, type Page } from '@playwright/test';
import { E2E_WEB_ORIGIN } from '../../scripts/e2e-endpoints';
import type { CustomFieldItem, CustomFieldObjectType, CustomFieldDataType } from '@wms/contracts';
import { test } from './list-test';
import { post } from './inventory-helpers';

/**
 * P2-4 E2E 共用：字段定义是全局的、主套件共享同一个临时库，
 * 用例结束必须把本轮建的定义停用（停用即不再进入新表单），否则后续 spec 的造数会因必填字段 422、
 * 行结构也会因为多出动态字段单元格而变化。每个用例用唯一 suffix 建字段，清理按该 suffix 匹配。
 */
let cleanupKeyword: string | null = null;

export function trackCustomFieldCleanup(keyword: string) {
  cleanupKeyword = keyword;
}

async function disableByKeyword(page: Page, keyword: string): Promise<number> {
  const list = await page.request.get(
    `/api/v1/master/custom-fields?keyword=${encodeURIComponent(keyword)}&status=all&page=1&pageSize=200`,
    { headers: { Origin: E2E_WEB_ORIGIN } },
  );
  if (!list.ok()) return 0;
  const body = (await list.json()) as { data?: { items?: CustomFieldItem[] } };
  let disabled = 0;
  for (const item of body.data?.items ?? []) {
    if (!item.active) continue;
    const patch = await page.request.patch(`/api/v1/master/custom-fields/${item.id}`, {
      headers: { Origin: E2E_WEB_ORIGIN },
      data: { active: false },
    });
    if (patch.ok()) disabled += 1;
  }
  return disabled;
}

/** 注册清理钩子：用例中途失败也执行，避免脏定义影响同一套件的后续 spec。 */
export function autoDisableCreatedCustomFields() {
  test.beforeEach(async () => {
    cleanupKeyword = null;
  });
  test.afterEach(async ({ page }) => {
    const keyword = cleanupKeyword;
    cleanupKeyword = null;
    if (!keyword) return;
    try {
      await disableByKeyword(page, keyword);
    } catch {
      /* 清理失败不掩盖原用例结论；脏定义仍可在报告里用 suffix 定位。 */
    }
  });
}

export interface TestCustomField {
  objectType: CustomFieldObjectType;
  fieldKey: string;
  label: string;
  dataType: CustomFieldDataType;
  unit?: string;
  decimalPlaces?: number;
  required?: boolean;
  options?: string[];
  sortOrder?: number;
}

export async function createCustomField(page: Page, field: TestCustomField): Promise<CustomFieldItem> {
  const response = await post(page, '/master/custom-fields', field);
  expect(response.status()).toBe(200);
  return ((await response.json()) as { data: CustomFieldItem }).data;
}

/** 按字段键/标签关键字停用（用例中途要验证「停用后历史值只读」时用）。 */
export async function disableCustomFieldsByKeyword(page: Page, keyword: string) {
  const disabled = await disableByKeyword(page, keyword);
  expect(disabled, `停用字段 ${keyword}`).toBeGreaterThan(0);
}

export async function expectNoPageHorizontalScroll(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
}
