import { randomUUID } from 'node:crypto';
import {
  expect,
  test,
  closeCatalogManage,
  loginCatalog,
  openCatalogManage,
  openCatalogSection,
  publishFile,
  uploadFile,
  CATALOG_MANAGE_SECTIONS,
} from './catalog-helpers';
import type { Page } from '@playwright/test';

const API = '/api/v1';
const ORIGIN = { Origin: 'http://127.0.0.1:5175' };

async function postJson(page: Page, path: string, data: unknown) {
  const response = await page.request.post(`${API}${path}`, {
    data,
    headers: { ...ORIGIN, 'Idempotency-Key': randomUUID() },
  });
  return response;
}

async function uploadViaApi(page: Page, ownerCode: string, content: string) {
  const response = await page.request.post(
    `${API}/catalog/uploads?ownerCode=${encodeURIComponent(ownerCode)}&encoding=utf-8&fileName=e2e.txt`,
    {
      data: Buffer.from(content, 'utf8'),
      headers: { ...ORIGIN, 'Content-Type': 'application/octet-stream', 'Idempotency-Key': randomUUID() },
    },
  );
  const text = await response.text();
  expect(response.status(), text).toBe(200);
  return JSON.parse(text).data;
}

async function publishViaApi(page: Page, version: { versionId: number; baseRevision: number; contentSha256: string }) {
  const response = await postJson(page, `/catalog/versions/${version.versionId}/publish`, {
    baseRevision: version.baseRevision,
    contentSha256: version.contentSha256,
  });
  const text = await response.text();
  expect(response.status(), text).toBe(200);
}

function capabilityConfig(productCodeColumn: number | null) {
  return {
    schemaVersion: 1,
    product: {
      fields: [],
      search: { resultFields: ['name', 'model', 'externalCode'] },
    },
    measure: {
      defaultMode: null,
      allowedModes: ['package_tonne', 'piece_weight'],
      productOverrides: [],
    },
    siteWork: { defaultPickMode: 'scan' as const },
    catalog: {
      enabled: true,
      format: 'whitespace_txt_v1' as const,
      columns: { spec: 1, barcode: 2, weight: 3, productCode: productCodeColumn },
      weightUnit: 'kg' as const,
      barcodeMode: 'full_exact' as const,
    },
  };
}

async function saveCapability(page: Page, ownerCode: string, productCodeColumn: number | null, baseRevision: number) {
  const response = await postJson(page, `/master/owners/${encodeURIComponent(ownerCode)}/capability/versions`, {
    config: capabilityConfig(productCodeColumn),
    note: 'P23 M-01 回归',
    baseRevision,
  });
  const text = await response.text();
  expect(response.status(), text).toBe(200);
}

test('P23-03/16 查码状态机、同码重查、81 字符与 1280 首屏几何', async ({ page }) => {
  await loginCatalog(page);
  let lookups = 0;
  page.on('request', (request) => {
    if (request.url().includes('/api/v1/catalog/lookup?')) lookups += 1;
  });
  const lookupInput = page.getByLabel('扫码或输入条码', { exact: true });
  const searchInput = page.getByLabel('搜索条码或规格', { exact: true });
  const lookup = page.getByTestId('catalog-barcode-lookup');
  await uploadFile(page, 'H815B FIBER TRACE-BARCODE-001 300.0\nH815B FIBER TRACE-BARCODE-002 301.0');
  await publishFile(page);
  await closeCatalogManage(page);
  // 重新打开已发布货主页：去掉了目录搜索 autoFocus；完整码输入框获得焦点。
  await page.goto('/catalog?owner=DEMO-SUPPLIER');
  await expect(page.getByTestId('catalog-section-overview')).toContainText('当前版本 v1');
  await expect(lookupInput).toBeFocused();
  await expect(searchInput).not.toBeFocused();
  // 命中与首屏几何（1280×800）：输入框和结果都要在视口内。
  await lookupInput.fill('TRACE-BARCODE-001');
  await lookupInput.press('Enter');
  // P24 §10.2/P24-10/11：兼容上传未映射条码仅资料/参考重量，不能作为有效扫码项。
  await expect(lookup.getByText('未映射商品（仅资料，不能作为有效扫码项）', { exact: true })).toBeVisible();
  await expect(lookup.getByText('不能作为有效扫码项', { exact: true })).toBeVisible();
  await expect(lookup.getByText('300.000 千克', { exact: true })).toBeVisible();
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.evaluate(() => window.scrollTo(0, 0));
  const inputBox = await lookupInput.boundingBox();
  const hitBox = await lookup.getByText('未映射商品（仅资料，不能作为有效扫码项）', { exact: true }).boundingBox();
  const weightBox = await lookup.getByText('300.000 千克', { exact: true }).boundingBox();
  const lookupCardBox = await lookup.boundingBox();
  expect(inputBox).not.toBeNull();
  expect(hitBox).not.toBeNull();
  expect(weightBox).not.toBeNull();
  expect(lookupCardBox).not.toBeNull();
  expect(inputBox!.y + inputBox!.height).toBeLessThanOrEqual(800);
  expect(hitBox!.y + hitBox!.height).toBeLessThanOrEqual(800);
  expect(weightBox!.y + weightBox!.height).toBeLessThanOrEqual(800);
  expect(lookupCardBox!.y + lookupCardBox!.height).toBeLessThanOrEqual(800);
  await page.setViewportSize({ width: 1440, height: 960 });
  // 改码未提交：立即失效旧重量；清空回待查。
  await lookupInput.fill('TRACE-BARCODE-002');
  await expect(lookup.getByText('输入已变更，请重新查询', { exact: true })).toBeVisible();
  await expect(lookup.getByText('300.000 千克', { exact: true })).toHaveCount(0);
  await lookupInput.fill('');
  await expect(lookup.getByText('尚未查询', { exact: true })).toBeVisible();
  await expect(lookup.getByText('300.000 千克', { exact: true })).toHaveCount(0);
  // 同码再次提交显式重新请求（不能只设置相同字符串）。
  await lookupInput.fill('TRACE-BARCODE-001');
  await lookupInput.press('Enter');
  await expect(lookup.getByText('300.000 千克', { exact: true })).toBeVisible();
  const beforeSame = lookups;
  await lookupInput.press('Enter');
  await expect.poll(() => lookups).toBeGreaterThan(beforeSame);
  await expect(lookup.getByText('300.000 千克', { exact: true })).toBeVisible();
  // 慢请求乱序：A 延迟、B 先回；A 晚到不得覆盖 B。
  await page.route(/\/api\/v1\/catalog\/lookup\?/, async (route) => {
    if (new URL(route.request().url()).searchParams.get('barcode') === 'TRACE-BARCODE-001') {
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
    await route.continue();
  });
  const slowResponse = page.waitForResponse(
    (response) =>
      response.url().includes('/api/v1/catalog/lookup?') &&
      response.url().includes('TRACE-BARCODE-001') &&
      response.status() === 200,
  );
  await lookupInput.fill('TRACE-BARCODE-001');
  const slowRequest = page.waitForRequest(
    (request) =>
      request.url().includes('/api/v1/catalog/lookup?') && request.url().includes('TRACE-BARCODE-001'),
  );
  await lookupInput.press('Enter');
  await slowRequest;
  await lookupInput.fill('TRACE-BARCODE-002');
  await lookupInput.press('Enter');
  await expect(lookup.getByText('301.000 千克', { exact: true })).toBeVisible();
  await slowResponse;
  await expect(lookup.getByText('301.000 千克', { exact: true })).toBeVisible();
  await expect(lookup.getByText('300.000 千克', { exact: true })).toHaveCount(0);
  await page.unroute(/\/api\/v1\/catalog\/lookup\?/);
  // 81 字符：保留原文、明确提示上限、不静默截断/不发查询。
  await lookupInput.fill('A'.repeat(81));
  await expect(lookupInput).toHaveValue('A'.repeat(81));
  await expect(lookup.getByText('输入过长，未查询', { exact: true })).toBeVisible();
  await expect(lookup.getByText('完整码最长 80 位，当前 81 位，未查询', { exact: true })).toBeVisible();
  await expect(lookup.getByText('301.000 千克', { exact: true })).toHaveCount(0);
  await expect(lookup.getByText(/不截短或按开头猜商品/)).toBeVisible();
  // 其他货主同码 422：保留业务中文原因，不得吞为“未找到”。
  await page.route(/\/api\/v1\/catalog\/lookup\?/, (route) =>
    route.fulfill({
      status: 422,
      contentType: 'application/json',
      body: JSON.stringify({
        code: 'BARCODE_OTHER_OWNER',
        message: '该条码属于其他货主目录，不能跨货主使用',
        data: null,
        traceId: 'p23-422',
      }),
    }),
  );
  await lookupInput.fill('OTHER-OWNER-CODE');
  await lookupInput.press('Enter');
  await expect(lookup.getByText('该条码属于其他货主目录，不能跨货主使用', { exact: true })).toBeVisible();
  await expect(lookup.getByText('当前目录未找到该条码', { exact: true })).toHaveCount(0);
  await page.unroute(/\/api\/v1\/catalog\/lookup\?/);
});

test('P23-14 轨迹版本可区分、上传/发布时间与关闭回焦', async ({ page }) => {
  await loginCatalog(page);
  const barcode = 'TRACE-P23-001';
  await uploadFile(page, `P23 SPEC ${barcode} 300.0`);
  await publishFile(page);
  await uploadFile(page, `P23 SPEC ${barcode} 302.0`);
  await publishFile(page);
  await closeCatalogManage(page);
  await expect(page.getByTestId('catalog-section-overview')).toContainText('当前版本 v2');
  const search = page.getByLabel('搜索条码或规格', { exact: true });
  await search.fill(barcode);
  await search.press('Enter');
  const searchCard = page.getByTestId('catalog-directory-search');
  await expect(searchCard.getByRole('table').getByText(barcode)).toBeVisible();
  const traceButton = searchCard.getByRole('button', { name: `查看版本轨迹 ${barcode}`, exact: true });
  await traceButton.click();
  const trace = page.getByRole('dialog');
  await expect(trace.getByRole('columnheader', { name: '该货主目录版本', exact: true })).toBeVisible();
  const rows = trace.locator('tbody tr.ant-table-row');
  await expect(rows).toHaveCount(2);
  const versions = await rows.locator('td:first-child').allInnerTexts();
  expect(versions.every((value) => /^v\d+$/.test(value))).toBeTruthy();
  expect(new Set(versions).size).toBe(2);
  await expect(trace.getByText(/首次出现 · v\d+/)).toBeVisible();
  await expect(trace.getByText(/最近出现 · v\d+/)).toBeVisible();
  await expect(trace.getByText(/上传：\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}/).first()).toBeVisible();
  await expect(trace.getByText(/发布：\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}/).first()).toBeVisible();
  await expect(trace.getByText('300.000 千克', { exact: true })).toBeVisible();
  await expect(trace.getByText('302.000 千克', { exact: true })).toBeVisible();
  await expect(trace.getByText('已发布', { exact: true }).first()).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(trace).toBeHidden();
  await expect(traceButton).toBeFocused();
});

test('P23-04 版本不一致停显旧值/禁用导出；刷新失败显示尚未核实', async ({ page }) => {
  await loginCatalog(page);
  await page.route(/\/api\/v1\/catalog\/spec-summary\?/, async (route) => {
    const response = await route.fetch();
    const body = await response.json();
    if (body.data?.version) {
      body.data.version = {
        ...body.data.version,
        versionId: body.data.version.versionId + 1,
        revision: body.data.version.revision + 1,
      };
    }
    await route.fulfill({ response, json: body });
  });
  await uploadFile(page, 'DEMO SPEC DEMO-032-11 302.5\nDEMO SPEC DEMO-032-12 297.5');
  await publishFile(page);
  await closeCatalogManage(page);
  await expect(page.getByTestId('catalog-section-overview')).toContainText('当前版本 v1');
  const lookup = page.getByTestId('catalog-barcode-lookup');
  const lookupInput = page.getByLabel('扫码或输入条码', { exact: true });
  await page.route(/\/api\/v1\/catalog\/lookup\?/, async (route) => {
    const response = await route.fetch();
    const body = await response.json();
    if (body.data?.found && body.data.version) {
      body.data.version = {
        ...body.data.version,
        versionId: body.data.version.versionId + 1,
        revision: body.data.version.revision + 1,
      };
    }
    await route.fulfill({ response, json: body });
  });
  await lookupInput.fill('DEMO-032-11');
  await lookupInput.press('Enter');
  await expect(lookup.getByText('目录版本已变化，请重新查询', { exact: true })).toBeVisible();
  await expect(lookup.getByText('当前目录有效', { exact: true })).toHaveCount(0);
  await expect(lookup.getByText(/千克/)).toHaveCount(0);
  await page.unroute(/\/api\/v1\/catalog\/lookup\?/);
  const search = page.getByTestId('catalog-directory-search');
  await page.route(/\/api\/v1\/catalog\/search\?/, async (route) => {
    const response = await route.fetch();
    const body = await response.json();
    if (body.data?.version) {
      body.data.version = {
        ...body.data.version,
        versionId: body.data.version.versionId + 1,
        revision: body.data.version.revision + 1,
      };
    }
    await route.fulfill({ response, json: body });
  });
  const searchInput = page.getByLabel('搜索条码或规格', { exact: true });
  await searchInput.fill('DEMO-032');
  await searchInput.press('Enter');
  await expect(search.getByText('目录版本已变化，请重新查询', { exact: true })).toBeVisible();
  await expect(search.getByRole('button', { name: /导出当前视图/ })).toBeDisabled();
  await expect(search.getByRole('table')).toHaveCount(0);
  await page.unroute(/\/api\/v1\/catalog\/search\?/);
  // 规格分组同样受版本守卫：冲突时不显示旧分组/重量。
  const spec = page.getByTestId('catalog-spec-summary');
  await spec.getByText('展开规格分组（条码数 / 总重量 / 最小 / 最大 / 平均）').click();
  await expect(spec.getByText('目录版本已变化，请重新查询', { exact: true })).toBeVisible();
  await expect(spec.getByRole('table')).toHaveCount(0);
  await page.unroute(/\/api\/v1\/catalog\/spec-summary\?/);
  await page.route(/\/api\/v1\/catalog\?ownerCode=DEMO-SUPPLIER$/, (route) =>
    route.fulfill({
      status: 500,
      contentType: 'application/json',
      body: JSON.stringify({ code: 'INTERNAL_ERROR', message: '目录状态暂时不可用', data: null, traceId: 'p23' }),
    }),
  );
  await page.getByRole('button', { name: '刷新状态', exact: true }).click();
  await expect(page.getByText('尚未核实', { exact: true }).first()).toBeVisible();
  await expect(page.getByRole('button', { name: '重试目录状态', exact: true })).toBeVisible();
  await expect(page.getByText('允许发布新版本', { exact: true })).toHaveCount(0);
  await expect(page.getByText('已放行', { exact: true })).toHaveCount(0);
});

test('P23-13 管理目录 B：章节、两范围、发布确认含货主/原版/目标版/变更/不改当前查询', async ({ page }) => {
  await loginCatalog(page);
  await page.route(/\/api\/v1\/catalog\/handoffs$/, (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        code: 'OK',
        message: '成功',
        data: {
          devices: [],
          clients: [
            {
              clientKey: 'legacy-p23',
              requests: 1,
              lastSeen: '2026-12-17T10:00:00.000Z',
            },
          ],
        },
        traceId: 'p23-handoff-time',
      }),
    }),
  );
  await uploadFile(page, 'P23 MANAGE SPEC MANAGE-P23-001 300.0');
  const panel = await openCatalogManage(page);
  await expect(panel.getByTestId('catalog-section-nav')).toBeVisible();
  // P24：全页章节导航（恢复候选 → 导入与文件规则 → 来源商品对应 → 模板 → 差异与发布 → 纠错 → 版本历史 → 设备交接 → 旧全局目录）。
  await expect(panel.getByTestId('catalog-section-nav').getByRole('tab')).toHaveText(
    Object.values(CATALOG_MANAGE_SECTIONS),
  );
  await expect(page.getByTestId('candidate-handoff-evidence')).toContainText('本货主候选交接证据（基准版本）');
  await openCatalogSection(page, 'handoff');
  await expect(panel.getByText('全局设备交接（不按货主隔离）', { exact: true })).toBeVisible();
  // F-01：handoff API ISO（UTC 10:00）在 Asia/Shanghai 显示 18:00，不差 8 小时。
  await expect(panel.getByText(/2026-12-17 18:00:00/)).toBeVisible();
  await openCatalogSection(page, 'legacy');
  await panel.getByText('历史全局目录（只读）', { exact: true }).click();
  await expect(panel.getByText(/不继承旧归属/).first()).toBeVisible();
  await expect(panel.getByText(/不用于新上传/).first()).toBeVisible();
  await openCatalogSection(page, 'publish');
  await page.getByRole('button', { name: '发布整版', exact: true }).click();
  const confirm = page.getByRole('dialog').filter({ hasText: '原版：' });
  await expect(confirm).toContainText('合成货主');
  await expect(confirm).toContainText('原版：');
  await expect(confirm).toContainText('目标版：');
  await expect(confirm).toContainText('变更：');
  await expect(confirm).toContainText('发布态：参考资料目录');
  await expect(confirm).toContainText('未映射条码');
  await expect(confirm).toContainText('候选不会改变当前查询');
  await expect(confirm).toContainText('已有扫码记录保留原重量与版本');
  await page.getByRole('button', { name: '返回核对', exact: true }).click();
  await closeCatalogManage(page);
  // 取消后当前目录仍为发布前版本（候选未改变当前查询）。
  const overview = page.getByTestId('catalog-section-overview');
  await expect(overview).toBeVisible();
});

test('P23 A-01 停用货主时门禁/入口一致：不显示可发布，上传禁用并说明', async ({ page }) => {
  await loginCatalog(page);
  await page.route(/\/api\/v1\/catalog\?ownerCode=DEMO-SUPPLIER$/, async (route) => {
    const response = await route.fetch();
    const body = await response.json();
    if (body.data) {
      body.data.ownerActive = false;
      body.data.gate = {
        ...body.data.gate,
        allowed: false,
        reasons: [...(body.data.gate?.reasons ?? []), '货主已停用，只能查看历史目录'],
      };
    }
    await route.fulfill({ response, json: body });
  });
  await page.getByRole('button', { name: '刷新状态', exact: true }).click();
  await expect(page.getByText('货主已停用', { exact: true })).toBeVisible();
  await expect(page.getByText('暂不能发布', { exact: true })).toBeVisible();
  await expect(page.getByText('允许发布新版本', { exact: true })).toHaveCount(0);
  await expect(page.getByText('已放行', { exact: true })).toHaveCount(0);
  const panel = await openCatalogManage(page);
  await expect(panel.locator('input[type=file]')).toBeDisabled();
  await expect(panel.getByText(/货主已停用，不能上传、复制或发布目录/).first()).toBeVisible();
  // A-01 复制入口同样守卫（不改变权限/动作，只禁用并显示原因）。
  await openCatalogSection(page, 'legacy');
  await panel.getByText('历史全局目录（只读）', { exact: true }).click();
  await expect(panel.getByRole('button', { name: /复制到/ }).first()).toBeDisabled();
});

test('P23 F-02 管理目录顶部候选状态随发布/放弃/重复上传同步', async ({ page }) => {
  await loginCatalog(page);
  await uploadFile(page, 'P23 STATE SPEC STATE-BAR-001 300.0');
  const panel = await openCatalogManage(page);
  await expect(panel.getByText(/候选进行中/)).toBeVisible();
  await publishFile(page);
  await expect(page.getByText('发布成功：v1（参考资料目录）', { exact: true }).first()).toBeVisible();
  await expect(panel.getByText(/候选进行中/)).toHaveCount(0);
  // 重复上传已发布内容：不得显示“候选进行中”。
  await uploadFile(page, 'P23 STATE SPEC STATE-BAR-001 300.0');
  await expect(page.getByText('与 v1 内容一致，未重复生成候选。', { exact: true }).first()).toBeVisible();
  await expect(panel.getByText(/候选进行中/)).toHaveCount(0);
  // 新候选后放弃：顶部候选标签同步消失。
  await uploadFile(page, 'P23 STATE SPEC STATE-BAR-002 301.0');
  await expect(panel.getByText(/候选进行中/)).toBeVisible();
  const card = page.getByTestId('catalog-candidate');
  await card.getByRole('button', { name: '放弃整版候选', exact: true }).click();
  await page.getByLabel('放弃原因', { exact: true }).fill('P23 F-02 合成验收');
  await page.getByRole('button', { name: '确认放弃整版', exact: true }).click();
  await expect(card.getByText(/已放弃/).first()).toBeVisible();
  await expect(panel.getByText(/候选进行中/)).toHaveCount(0);
});

test('P23 F-03 无版本不显示规格分组假 0', async ({ page }) => {
  await loginCatalog(page);
  const spec = page.getByTestId('catalog-spec-summary');
  await expect(spec).toBeVisible();
  await expect(spec.getByText('当前目录尚未发布', { exact: true })).toBeVisible();
  await expect(spec.getByText(/当前目录全部 0 种规格/)).toHaveCount(0);
  await spec.getByText('展开规格分组（条码数 / 总重量 / 最小 / 最大 / 平均）').click();
  await expect(spec.getByText('当前目录尚未发布，发布后才能查看规格分组。', { exact: true })).toBeVisible();
});

test('P23-04 换货主清空草稿/搜索与缓存回切', async ({ page }) => {
  await loginCatalog(page);
  await uploadFile(page, 'P23 SWITCH SPEC SWITCH-P23-001 300.0');
  await publishFile(page);
  await closeCatalogManage(page);
  await page.goto('/catalog?owner=DEMO-SUPPLIER');
  await expect(page.getByTestId('catalog-section-overview')).toContainText('当前版本 v1');
  const lookupInput = page.getByLabel('扫码或输入条码', { exact: true });
  const searchInput = page.getByLabel('搜索条码或规格', { exact: true });
  const lookup = page.getByTestId('catalog-barcode-lookup');
  const searchCard = page.getByTestId('catalog-directory-search');
  await lookupInput.fill('SWITCH-P23-001');
  await lookupInput.press('Enter');
  await expect(lookup.getByText('未映射商品（仅资料，不能作为有效扫码项）', { exact: true })).toBeVisible();
  await searchInput.fill('SWITCH-P23-001');
  await searchInput.press('Enter');
  await expect(searchCard.getByRole('table').getByText('SWITCH-P23-001')).toBeVisible();
  const ownerName = `P23切换${randomUUID().slice(0, 6)}`;
  const ownerResponse = await postJson(page, '/master/owners', { name: ownerName });
  expect(ownerResponse.status()).toBe(200);
  const ownerCode = (await ownerResponse.json()).data.code as string;
  await page.getByLabel('货主', { exact: true }).click();
  await page.locator('.ant-select-dropdown:visible .ant-select-item-option').filter({ hasText: ownerName }).first().click();
  await expect(page).toHaveURL(new RegExp(`owner=${ownerCode}`));
  await expect(lookupInput).toHaveValue('');
  await expect(searchInput).toHaveValue('');
  await expect(lookup.getByText('未映射商品（仅资料，不能作为有效扫码项）', { exact: true })).toHaveCount(0);
  await expect(searchCard.getByRole('table')).toHaveCount(0);
  // 回切已缓存货主：同样从干净状态开始，不恢复旧草稿/搜索/结果。
  await page.getByLabel('货主', { exact: true }).click();
  await page.locator('.ant-select-dropdown:visible .ant-select-item-option').filter({ hasText: '合成货主' }).first().click();
  await expect(page).toHaveURL(/owner=DEMO-SUPPLIER/);
  await expect(page.getByTestId('catalog-section-overview')).toContainText('当前版本 v1');
  await expect(lookupInput).toHaveValue('');
  await expect(searchInput).toHaveValue('');
  await expect(lookup.getByText('未映射商品（仅资料，不能作为有效扫码项）', { exact: true })).toHaveCount(0);
});

test('P23 M-01 多货主映射口径：同码各自映射、前缀 003 不推断、legacy 复制不继承旧归属', async ({
  page,
  catalogDb: db,
}) => {
  await loginCatalog(page);
  const suffix = randomUUID().slice(0, 6);
  const createOwner = async (label: string) => {
    const response = await postJson(page, '/master/owners', { name: `${label}${suffix}` });
    expect(response.status()).toBe(200);
    const body = (await response.json()).data;
    return { code: body.code as string, name: `${label}${suffix}` };
  };
  const createProduct = async (ownerCode: string, name: string, externalCode: string) => {
    const response = await postJson(page, '/master/products', {
      ownerCode,
      name,
      model: 'P23-M1',
      externalCode,
    });
    expect(response.status()).toBe(200);
    return (await response.json()).data;
  };
  const ownerA = await createOwner('P23映射甲');
  const ownerB = await createOwner('P23映射乙');
  const productA1 = await createProduct(ownerA.code, '甲商品A-EXT', 'A-EXT');
  const productA2 = await createProduct(ownerA.code, '甲商品003', '003');
  const productB = await createProduct(ownerB.code, '乙商品B-EXT', 'B-EXT');
  void productA2;
  await saveCapability(page, ownerA.code, 4, 0);
  await saveCapability(page, ownerB.code, 4, 0);
  const barcode = '003A0001598';
  // 同一完整码，两家货主按各自“商品编码列”映射到各自商品。
  const uploadA = await uploadViaApi(page, ownerA.code, `P23SPEC ${barcode} 300.0 A-EXT`);
  await publishViaApi(page, uploadA.version);
  const uploadB = await uploadViaApi(page, ownerB.code, `P23SPEC ${barcode} 400.0 B-EXT`);
  await publishViaApi(page, uploadB.version);
  const lookup = async (ownerCode: string) => {
    const response = await page.request.get(
      `${API}/catalog/lookup?ownerCode=${encodeURIComponent(ownerCode)}&barcode=${encodeURIComponent(barcode)}`,
    );
    expect(response.status()).toBe(200);
    return (await response.json()).data;
  };
  const mappedA = await lookup(ownerA.code);
  const mappedB = await lookup(ownerB.code);
  expect(mappedA.found).toBe(true);
  expect(mappedA.attribution).toBe('catalog');
  expect(mappedA.product?.name).toBe(productA1.name);
  expect(mappedB.found).toBe(true);
  expect(mappedB.attribution).toBe('catalog');
  expect(mappedB.product?.name).toBe(productB.name);
  // 缺商品编码列：即使存在 external_code=003 的同货主商品，也不按条码前缀 003 推断。
  await saveCapability(page, ownerA.code, null, 1);
  const uploadUnmapped = await uploadViaApi(page, ownerA.code, `P23SPEC ${barcode} 301.0`);
  await publishViaApi(page, uploadUnmapped.version);
  const unmappedA = await lookup(ownerA.code);
  expect(unmappedA.found).toBe(true);
  expect(unmappedA.attribution).toBe('unmapped');
  expect(unmappedA.product).toBeNull();
  // 旧全局目录只读；复制为货主候选不继承旧归属、不自动重映射。
  const copied = await postJson(page, '/catalog/legacy/versions/1/copy', { ownerCode: ownerA.code });
  const copiedText = await copied.text();
  expect(copied.status(), copiedText).toBe(200);
  const copiedVersionId = Number(JSON.parse(copiedText).data.version.versionId);
  const inherited = await db.get(
    `SELECT COUNT(*) AS n FROM catalog_entries
     WHERE version_id=? AND (product_id IS NOT NULL OR source_product_code IS NOT NULL)`,
    [copiedVersionId],
  );
  expect(Number(inherited?.n)).toBe(0);
  const copiedEntries = await db.get('SELECT COUNT(*) AS n FROM catalog_entries WHERE version_id=?', [
    copiedVersionId,
  ]);
  expect(Number(copiedEntries?.n)).toBeGreaterThan(0);
});
