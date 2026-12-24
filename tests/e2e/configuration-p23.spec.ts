import { randomUUID } from 'node:crypto';
import { expect, type Page, type Route } from '@playwright/test';
import { test } from './list-test';
import { signInAs } from './session';
import { E2E_WEB_ORIGIN } from '../../scripts/e2e-endpoints';

/**
 * P23 Wave 3 业务配置 Web 回归（configuration）：
 * 02 存量映射（默认全保留/停用目标/预览失效/指纹/409/1,000 上限）；08 字典（受控搜索、切类型清词、默认排序、停用确认、失败重试）；
 * 17 字段（URL 六参数/清空/非法回退/合列与详情）与编号（dateKey/未占用·不可预览/失败保留日期/去 B10）；
 * 18 配置侧空错权限（operator 只读、加载不闪“共 0 条”）。
 * 纯 UI 状态用 route mock（确定性）；operator 使用真实测试库账号。
 */
const iso = new Date().toISOString();
const origin = { Origin: E2E_WEB_ORIGIN };

async function json(route: Route, data: unknown) {
  await route.fulfill({ json: { code: 'OK', message: '', data } });
}

async function fail(route: Route, status: number, message: string, data: unknown = null) {
  await route.fulfill({ status, json: { code: 'TEST_ERROR', message, data, traceId: 'p23-config' } });
}

function option(
  id: string,
  type: 'unit' | 'package_type' | 'package_color' | 'strap_color',
  name: string,
  displayOrder: number,
  active = true,
  usageCount = 0,
) {
  return { id, type, name, displayOrder, active, memo: null, usageCount, updatedAt: iso };
}

function summary() {
  return {
    generatedAt: iso,
    catalogs: {
      products: { active: 0, inactive: 0 },
      categories: { active: 0, inactive: 0 },
      warehouses: { active: 0, inactive: 0 },
      customers: { active: 0, inactive: 0 },
      owners: { active: 0, inactive: 0 },
      vehicles: { active: 0, inactive: 0 },
    },
    quality: {
      productsMissingCategory: 0,
      customersMissingContact: 0,
      ownersMissingContact: 0,
      duplicateNames: 0,
      duplicateExternalCodes: 0,
    },
  };
}

test.describe.configure({ timeout: 120_000 });

async function readyConfig(page: Page) {
  await expect(page.getByRole('heading', { name: '业务配置', exact: true })).toBeVisible({ timeout: 90_000 });
}

// ---------------------------------------------------------------------------
// 08：受控搜索、切类别清空可见词与状态、默认排序交后端；18：失败重试不显示空态
// ---------------------------------------------------------------------------
test('P23-08/18 字典：受控搜索、切类型清词、筛选后新增不提交 displayOrder、失败重试', async ({ page }) => {
  const unitKg = option('11111111-1111-4111-8111-111111111111', 'unit', 'KG', 10, true, 0);
  const unitPiece = option('22222222-2222-4222-8222-222222222222', 'unit', '件', 20, true, 0);
  const pack = option('33333333-3333-4333-8333-333333333333', 'package_type', '包', 10, true, 0);
  const all = [unitKg, unitPiece, pack];
  const listRequests: URL[] = [];
  let failList = false;
  let emptyList = false;
  let posted: Record<string, unknown> | null = null;

  await page.route('**/api/v1/master/options?**', async (route) => {
    const url = new URL(route.request().url());
    listRequests.push(url);
    if (failList) return fail(route, 500, '系统出错了，已记录');
    const type = url.searchParams.get('type');
    const keyword = (url.searchParams.get('keyword') ?? '').trim();
    const status = url.searchParams.get('status') ?? 'all';
    const items = emptyList
      ? []
      : all.filter(
          (item) =>
            (!type || item.type === type) &&
            (!keyword || item.name.includes(keyword)) &&
            (status === 'all' || (status === 'active') === item.active),
        );
    await json(route, { items, total: items.length });
  });
  await page.route('**/api/v1/master/options', async (route) => {
    if (route.request().method() !== 'POST') return route.fallback();
    posted = route.request().postDataJSON() as Record<string, unknown>;
    await json(route, {
      id: randomUUID(),
      type: posted.type,
      name: posted.name,
      displayOrder: 30,
      active: true,
      memo: null,
      usageCount: 0,
      updatedAt: iso,
    });
  });

  await page.goto('/configuration');
  await readyConfig(page);
  await expect(page.getByRole('cell', { name: 'KG', exact: true })).toBeVisible();
  await expect(page.getByRole('cell', { name: '件', exact: true })).toBeVisible();

  // 受控搜索：回车才生效；筛选 KG 后只显示 KG。
  await page.getByLabel('搜索名称').fill('KG');
  await page.getByLabel('搜索名称').press('Enter');
  await expect(page.getByRole('cell', { name: 'KG', exact: true })).toBeVisible();
  await expect(page.getByRole('cell', { name: '件', exact: true })).toHaveCount(0);
  expect(listRequests.at(-1)?.searchParams.get('keyword')).toBe('KG');

  // 切类别：可见关键词清空、状态回全部状态；请求用新类型且不带旧关键词。
  await page.getByRole('button', { name: /^包装类型/ }).click();
  await expect(page.getByLabel('搜索名称')).toHaveValue('');
  await expect(page.getByRole('cell', { name: '包', exact: true })).toBeVisible();
  const switched = listRequests.at(-1)!;
  expect(switched.searchParams.get('type')).toBe('package_type');
  expect(switched.searchParams.get('keyword') ?? '').toBe('');
  expect(switched.searchParams.get('status')).toBe('all');

  // 筛选 KG 后新增：排序留空，POST 不携带 displayOrder（交后端按整类末位追加）。
  await page.getByRole('button', { name: /^计量单位/ }).click();
  await page.getByLabel('搜索名称').fill('KG');
  await page.getByLabel('搜索名称').press('Enter');
  await page.getByRole('button', { name: '新增字典项', exact: true }).click();
  const editor = page.getByRole('dialog', { name: '新增计量单位项', exact: true });
  await editor.getByLabel('名称', { exact: true }).fill(`吨-${Date.now().toString().slice(-6)}`);
  await expect(editor.getByLabel('排序', { exact: true })).toHaveValue('');
  await expect(editor).toContainText('留空时排在整类末位');
  await editor.getByRole('button', { name: /保\s*存/ }).click();
  await expect(editor).toHaveCount(0);
  expect(posted).not.toBeNull();
  expect(posted).not.toHaveProperty('displayOrder');

  // 加载失败：仅错误 + 重试，不叠加“暂无”空态；重试成功后出现空态引导。
  failList = true;
  await page.getByLabel('搜索名称').fill('不存在的名称');
  await page.getByLabel('搜索名称').press('Enter');
  // R1/F25：读请求失败统一为“暂时无法读取”（不再使用旧的通用系统句）。
  await expect(page.getByText('暂时无法读取', { exact: true }).first()).toBeVisible();
  await expect(page.getByText('暂无计量单位', { exact: true })).toHaveCount(0);
  failList = false;
  await page.getByRole('button', { name: /重\s*试/ }).click();
  await expect(page.getByText('没有匹配的字典项', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: '清除筛选', exact: true })).toBeVisible();
  emptyList = true;
  await page.getByRole('button', { name: '清除筛选', exact: true }).click();
  await expect(page.getByText('暂无计量单位', { exact: true })).toBeVisible();
  await expect(page.getByText('点「新增字典项」添加。', { exact: true })).toBeVisible();
});

test('P23-08 字典停用：更多菜单 + 二次确认，取消不写入、确认才停用', async ({ page }) => {
  const unitKg = option('11111111-1111-4111-8111-111111111111', 'unit', 'KG', 10, true, 0);
  let active = true;
  const patchBodies: Record<string, unknown>[] = [];
  await page.route('**/api/v1/master/options?**', async (route) => {
    const url = new URL(route.request().url());
    const items = [{ ...unitKg, active }].filter(
      (item) => !url.searchParams.get('type') || item.type === url.searchParams.get('type'),
    );
    await json(route, { items, total: items.length });
  });
  await page.route('**/api/v1/master/options/*', async (route) => {
    if (route.request().method() !== 'PATCH') return route.fallback();
    const body = route.request().postDataJSON() as Record<string, unknown>;
    patchBodies.push(body);
    active = Boolean(body.active);
    await json(route, { ...unitKg, active });
  });

  await page.goto('/configuration');
  await readyConfig(page);
  const row = page.getByRole('row').filter({ hasText: 'KG' });
  await expect(row).toBeVisible();
  await row.getByRole('button', { name: '更多 KG', exact: true }).click();
  await page.getByRole('menuitem', { name: '停用 KG' }).click();
  // O4b/A23：字典列表停用由命令式 Modal 改为行内锚定 Popconfirm（编辑抽屉内停用确认仍为 Modal，不改）。
  const cancelDialog = page.locator('.ant-popconfirm:visible');
  await expect(cancelDialog).toContainText('确认停用「KG」？');
  await expect(cancelDialog).toContainText('停用后历史商品保留原值');
  await cancelDialog.getByRole('button', { name: /取\s*消/ }).click();
  await expect(page.locator('.ant-popconfirm:visible')).toHaveCount(0);
  expect(patchBodies).toHaveLength(0);
  await expect(row).toContainText('启用');

  await row.getByRole('button', { name: '更多 KG', exact: true }).click();
  await page.getByRole('menuitem', { name: '停用 KG' }).click();
  const confirmDialog = page.locator('.ant-popconfirm:visible');
  await expect(confirmDialog).toContainText('确认停用「KG」？');
  await confirmDialog.getByRole('button', { name: /^停\s*用$/ }).click();
  await expect(row).toContainText('停用');
  expect(patchBodies).toEqual([{ active: false }]);
});

test('P23-08/12 字典编辑：切为停用保存前二次确认；Esc/关闭有草稿保护', async ({ page }) => {
  const unitKg = option('11111111-1111-4111-8111-111111111111', 'unit', 'KG', 10, true, 0);
  let active = true;
  const patchBodies: Record<string, unknown>[] = [];
  await page.route('**/api/v1/master/options?**', async (route) => {
    const url = new URL(route.request().url());
    const items = [{ ...unitKg, active }].filter(
      (item) => !url.searchParams.get('type') || item.type === url.searchParams.get('type'),
    );
    await json(route, { items, total: items.length });
  });
  await page.route('**/api/v1/master/options/*', async (route) => {
    if (route.request().method() !== 'PATCH') return route.fallback();
    const body = route.request().postDataJSON() as Record<string, unknown>;
    patchBodies.push(body);
    active = Boolean(body.active);
    await json(route, { ...unitKg, active, memo: body.memo ?? null });
  });

  await page.goto('/configuration');
  await readyConfig(page);
  const row = page.getByRole('row').filter({ hasText: 'KG' });
  await row.getByRole('button', { name: '编辑 KG', exact: true }).click();
  const edit = page.getByRole('dialog', { name: '编辑计量单位项', exact: true });
  await expect(edit).toBeVisible();

  // 草稿保护：Esc 触发离开确认；取消保留输入，确认放弃才关闭。
  await edit.getByLabel('备注', { exact: true }).fill('未保存的草稿');
  await page.keyboard.press('Escape');
  const leaveDialog = page.locator('.ant-modal-confirm');
  await expect(leaveDialog).toContainText('有未保存的修改');
  await leaveDialog.getByRole('button', { name: '继续编辑', exact: true }).click();
  // 等待离开确认框完成退场，避免下一个停用确认框与旧框同时命中 .ant-modal-confirm。
  await expect(page.locator('.ant-modal-confirm')).toHaveCount(0);
  await expect(edit).toBeVisible();
  await expect(edit.getByLabel('备注', { exact: true })).toHaveValue('未保存的草稿');
  await edit.getByLabel('备注', { exact: true }).fill('停用前的备注');

  // 切为停用保存：先二次确认；取消不产生 PATCH、输入保留。
  await edit.getByRole('switch', { name: '状态' }).click();
  await edit.getByRole('button', { name: /保\s*存/ }).click();
  const stopDialog = page.locator('.ant-modal-confirm:visible');
  await expect(stopDialog).toContainText('确认停用「KG」？');
  await stopDialog.getByRole('button', { name: /取\s*消/ }).click();
  await expect(page.locator('.ant-modal-confirm')).toHaveCount(0);
  await expect(edit).toBeVisible();
  await expect(edit.getByLabel('备注', { exact: true })).toHaveValue('停用前的备注');
  expect(patchBodies).toHaveLength(0);

  await expect(edit.getByRole('button', { name: /保\s*存/ })).toBeEnabled();
  await edit.getByRole('button', { name: /保\s*存/ }).click();
  const stopConfirmed = page.locator('.ant-modal-confirm');
  await stopConfirmed.getByRole('button', { name: /确\s*认/ }).click();
  await expect(edit).toHaveCount(0);
  expect(patchBodies).toHaveLength(1);
  expect(patchBodies[0]).toMatchObject({ active: false, memo: '停用前的备注' });
  await expect(page.getByRole('row').filter({ hasText: 'KG' })).toContainText('停用');
});

test('P23-08/18 PG-1 字典表：长名称+500字备注下表头水平、操作列固定可达、省略可看全文', async ({ page }) => {
  const longName = '超长计量单位名称用于验证业务字典表格固定布局与操作列可达性验证项';
  const longMemo = '备注'.repeat(250);
  const unitId = '11111111-1111-4111-8111-111111111111';
  const kg = option('22222222-2222-4222-8222-222222222222', 'unit', '千克', 10, true, 12);
  const options = [
    { ...option(unitId, 'unit', longName, 1, true, 3), memo: longMemo },
    kg,
    { ...option('33333333-3333-4333-8333-333333333333', 'unit', '吨', 20, true, 2), memo: '常用吨单位' },
  ];
  await page.route('**/api/v1/master/options?**', (route) => json(route, { items: options, total: options.length }));

  await page.goto('/configuration');
  await readyConfig(page);
  const row = page.locator('tr.ant-table-row').filter({ hasText: longName });
  await expect(row).toBeVisible();
  const opHeader = page.locator('.ant-table-thead th').filter({ hasText: '操作' });
  await expect(opHeader).toHaveClass(/ant-table-cell-fix-end/);

  for (const size of [
    { width: 1440, height: 960 },
    { width: 1280, height: 800 },
  ]) {
    await page.setViewportSize(size);
    const geo = await page.evaluate(() => {
      const content = document.querySelector('.ant-table-content') as HTMLElement | null;
      const table = content?.querySelector('table') as HTMLTableElement | null;
      const ths = Array.from(document.querySelectorAll('.ant-table-thead th')).map((th) => {
        const rect = th.getBoundingClientRect();
        return { text: (th.textContent || '').replace(/\s+/g, ' ').trim(), width: rect.width, height: rect.height };
      });
      return {
        pageOverflow: document.documentElement.scrollWidth - innerWidth,
        contentOverflow: content ? content.scrollWidth - content.clientWidth : -1,
        contentWidth: content?.clientWidth ?? 0,
        tableWidth: table?.getBoundingClientRect().width ?? 0,
        layout: table ? getComputedStyle(table).tableLayout : '',
        headerHeight: Math.max(...ths.map((th) => th.height)),
        orderWidth: ths.find((th) => th.text === '排序')?.width ?? 0,
        usageWidth: ths.find((th) => th.text === '使用次数')?.width ?? 0,
      };
    });
    expect(geo.pageOverflow).toBeLessThanOrEqual(1);
    expect(geo.contentOverflow).toBeLessThanOrEqual(1);
    expect(geo.tableWidth).toBeLessThanOrEqual(geo.contentWidth + 1);
    expect(geo.layout).toBe('fixed');
    // 表头单行（原 113px 竖排 → 现 47px），排序/使用次数有足够宽度。
    expect(geo.headerHeight).toBeLessThanOrEqual(60);
    expect(geo.orderWidth).toBeGreaterThanOrEqual(70);
    expect(geo.usageWidth).toBeGreaterThanOrEqual(88);
    await expect(opHeader).toHaveClass(/ant-table-cell-fix-end/);
    await expect(opHeader).toHaveCSS('position', 'sticky');
    const edit = page.getByRole('button', { name: `编辑 ${longName}`, exact: true });
    const more = page.getByRole('button', { name: `更多 ${longName}`, exact: true });
    for (const button of [edit, more]) {
      const box = await button.boundingBox();
      expect(box).not.toBeNull();
      expect(box!.x).toBeGreaterThanOrEqual(0);
      expect(box!.x + box!.width).toBeLessThanOrEqual(size.width);
    }
  }

  // 长名称/长备注在单元格内省略，聚焦可看完整 500 字（信息不丢）。
  const ellipsis = row.locator('.ellipsis');
  expect(await ellipsis.first().evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
  expect(await ellipsis.nth(1).evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
  await ellipsis.nth(1).focus();
  const tooltip = page.getByRole('tooltip');
  await expect(tooltip).toBeVisible();
  expect(await tooltip.innerText()).toBe(longMemo);
  await page.keyboard.press('Escape');
  // 长名称行的“更多 → 停用”仍可达（仅打开菜单，不写入）。
  const more = page.getByRole('button', { name: `更多 ${longName}`, exact: true });
  await more.click();
  await expect(page.getByRole('menuitem', { name: `停用 ${longName}`, exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
});

// ---------------------------------------------------------------------------
// 02：默认全保留、停用目标、预览失效、指纹应用与计数文案
// ---------------------------------------------------------------------------
test('P23-02 映射：默认全保留/停用目标不可选/改选清预览/指纹应用/处数文案', async ({ page }) => {
  const unitId = '11111111-1111-4111-8111-111111111111';
  const unitOffId = '22222222-2222-4222-8222-222222222222';
  const options = [
    option(unitId, 'unit', '千克', 10, true, 1),
    option(unitOffId, 'unit', '件', 20, false, 0),
    option('33333333-3333-4333-8333-333333333333', 'package_color', '本白', 10, true, 1),
  ];
  const legacyItems = [
    { type: 'unit', value: '千克', usageCount: 1, optionId: unitId, optionActive: true },
    { type: 'package_color', value: '白', usageCount: 1, optionId: null, optionActive: null },
  ];
  const previewBodies: Record<string, unknown>[] = [];
  const applyBodies: Record<string, unknown>[] = [];

  await page.route('**/api/v1/master/options/legacy', (route) =>
    json(route, { generatedAt: iso, items: legacyItems, totalRows: 2, totalItems: 2 }),
  );
  await page.route('**/api/v1/master/options/legacy/preview', async (route) => {
    const body = route.request().postDataJSON() as {
      actions: { type: string; value: string; action: string; newName?: string }[];
    };
    previewBodies.push(body as unknown as Record<string, unknown>);
    const items = body.actions.map((action) => ({
      type: action.type,
      value: action.value,
      action: action.action,
      targetName: action.action === 'create' ? (action.newName ?? action.value) : '千克',
      affectedRows: 1,
      valid: true,
    }));
    await json(route, {
      items,
      totalAffected: items.length,
      invalid: 0,
      affectedProductCount: 1,
      newOptionCount: body.actions.filter((action) => action.action === 'create').length,
      planFingerprint: 'fp-1',
    });
  });
  await page.route('**/api/v1/master/options/legacy/apply', async (route) => {
    const body = route.request().postDataJSON() as Record<string, unknown>;
    applyBodies.push(body);
    await json(route, {
      appliedRows: 2,
      createdOptions: 1,
      mappedRows: 2,
      keptRows: 0,
      before: { mappedRows: 0, legacyRows: 2 },
      after: { mappedRows: 2, legacyRows: 0 },
      appliedAt: iso,
      affectedProductCount: 1,
    });
  });
  await page.route('**/api/v1/master/options?**', (route) => json(route, { items: options, total: options.length }));

  await page.goto('/configuration');
  await readyConfig(page);
  await page.getByRole('button', { name: '整理已有资料的旧名称', exact: true }).click();
  const drawer = page.getByRole('dialog', { name: '整理已有资料的旧名称' });
  await expect(drawer).toBeVisible();
  await expect(drawer.getByRole('cell', { name: '千克', exact: true })).toBeVisible();

  // 初始全部保留；无改动禁用应用。
  await expect(drawer.getByText('保留历史值', { exact: true })).toHaveCount(2);
  await expect(drawer.getByText('当前选择不会修改任何商品', { exact: true })).toBeVisible();
  const applyButton = drawer.getByRole('button', { name: '核对后应用', exact: true });
  await expect(applyButton).toBeDisabled();

  // 选择映射：已有同名启用项可预选；停用目标不可选。
  await drawer.getByLabel('千克 处理方式').click();
  await page
    .locator('.ant-select-dropdown:visible .ant-select-item-option')
    .filter({ hasText: '替换为已有选项' })
    .click();
  await expect(drawer.getByLabel('千克 映射到')).toBeVisible();
  await drawer.getByLabel('千克 映射到').click();
  const disabledTarget = page
    .locator('.ant-select-dropdown:visible .ant-select-item-option-disabled')
    .filter({ hasText: '件（停用，不可选）' });
  await expect(disabledTarget).toHaveCount(1);
  await page.keyboard.press('Escape');
  // 等禁用项所属的“映射到”下拉完全退场，再开下一行的处理方式下拉，避免多个 Select 退场动画竞态。
  await expect(page.locator('.ant-select-dropdown:visible')).toHaveCount(0);

  // 新建并映射；预览：只提交非保留动作，不带 expectedFingerprint。
  await drawer.getByLabel('白 处理方式').click();
  await page
    .locator('.ant-select-dropdown:visible .ant-select-item-option')
    .filter({ hasText: '新建字典项并替换' })
    .click();
  await drawer.getByLabel('白 新名称').fill('本白');
  await drawer.getByRole('button', { name: '预览影响', exact: true }).click();
  await expect(drawer.getByText('涉及 2 处商品资料值', { exact: true })).toBeVisible();
  await expect(drawer.getByText('涉及 1 个商品（去重）', { exact: true })).toBeVisible();
  await expect(drawer.getByText('预计新建 1 个字典项', { exact: true })).toBeVisible();
  await expect(
    drawer.getByText('同一商品的单位与包装颜色各计 1 处，不能据此推断商品数。', { exact: true }),
  ).toBeVisible();
  expect(previewBodies).toHaveLength(1);
  expect(previewBodies[0]).toMatchObject({
    actions: [
      { type: 'unit', value: '千克', action: 'map', optionId: unitId },
      { type: 'package_color', value: '白', action: 'create', newName: '本白' },
    ],
  });
  expect(previewBodies[0]).not.toHaveProperty('expectedFingerprint');
  await expect(applyButton).toBeEnabled();

  // 改动任一选项 → 预览立即失效、应用禁用，需重新预览。
  await drawer.getByLabel('千克 处理方式').click();
  await page.locator('.ant-select-dropdown:visible .ant-select-item-option').filter({ hasText: '保留历史值' }).click();
  await expect(drawer.getByText('涉及 2 处商品资料值', { exact: true })).toHaveCount(0);
  await expect(applyButton).toBeDisabled();
  await expect(drawer.getByText('修改任一选项后需重新预览。', { exact: true })).toBeVisible();

  // 恢复映射并重新预览；确认框保留；应用带 expectedFingerprint。
  await drawer.getByLabel('千克 处理方式').click();
  await page
    .locator('.ant-select-dropdown:visible .ant-select-item-option')
    .filter({ hasText: '替换为已有选项' })
    .click();
  await drawer.getByRole('button', { name: '预览影响', exact: true }).click();
  await expect(drawer.getByText('涉及 2 处商品资料值', { exact: true })).toBeVisible();
  await expect(applyButton).toBeEnabled();
  await applyButton.click();
  const modal = page.locator('.ant-modal-confirm');
  await expect(modal).toContainText('涉及 2 处商品资料值（涉及 1 个商品），预计新建 1 个字典项。是否继续？');
  await modal.getByRole('button', { name: '核对后应用', exact: true }).click();
  await expect(
    drawer.getByText('已处理 2 处资料值（涉及 1 个商品），新建字典项 1 个。', { exact: true }),
  ).toBeVisible();
  expect(applyBodies).toHaveLength(1);
  expect(applyBodies[0]).toMatchObject({ expectedFingerprint: 'fp-1' });
  expect(applyBodies[0]).not.toHaveProperty('actions.0.action', 'keep');
});

test('P23-02/12 映射：409 指纹冲突保留选择并重看；1,001 项用 totalItems 提前阻断', async ({ page }) => {
  const unitId = '11111111-1111-4111-8111-111111111111';
  const options = [option(unitId, 'unit', '千克', 10, true, 1)];
  const legacyItems = [{ type: 'unit', value: '千克', usageCount: 1, optionId: unitId, optionActive: true }];
  let totalItems = 1;
  await page.route('**/api/v1/master/options/legacy', (route) =>
    json(route, { generatedAt: iso, items: legacyItems, totalRows: 1, totalItems }),
  );
  await page.route('**/api/v1/master/options/legacy/preview', (route) =>
    json(route, {
      items: [{ type: 'unit', value: '千克', action: 'map', targetName: '千克', affectedRows: 1, valid: true }],
      totalAffected: 1,
      invalid: 0,
      affectedProductCount: 1,
      newOptionCount: 0,
      planFingerprint: 'fp-old',
    }),
  );
  await page.route('**/api/v1/master/options/legacy/apply', (route) =>
    route.fulfill({
      status: 409,
      // R1/F25·F26：指纹冲突使用稳定业务码；Web 按码显示“影响范围已变化…重新预览”及重看说明，不再按 409 状态猜。
      json: {
        code: 'MASTER_OPTION_PLAN_CHANGED',
        message: '映射方案或影响范围已变化，请重新预览后再应用',
        data: { expectedFingerprint: 'fp-old' },
        traceId: 'p23-config',
      },
    }),
  );
  await page.route('**/api/v1/master/options?**', (route) => json(route, { items: options, total: options.length }));

  await page.goto('/configuration');
  await readyConfig(page);
  await page.getByRole('button', { name: '整理已有资料的旧名称', exact: true }).click();
  let drawer = page.getByRole('dialog', { name: '整理已有资料的旧名称' });
  await expect(drawer.getByRole('cell', { name: '千克', exact: true })).toBeVisible();
  await drawer.getByLabel('千克 处理方式').click();
  await page
    .locator('.ant-select-dropdown:visible .ant-select-item-option')
    .filter({ hasText: '替换为已有选项' })
    .click();
  await drawer.getByRole('button', { name: '预览影响', exact: true }).click();
  await expect(drawer.getByText('涉及 1 处商品资料值', { exact: true })).toBeVisible();
  await drawer.getByRole('button', { name: '核对后应用', exact: true }).click();
  await page.locator('.ant-modal-confirm').getByRole('button', { name: '核对后应用', exact: true }).click();
  await expect(
    drawer.getByText('影响范围已变化，请重新预览后再应用（本次未写入任何数据）。', { exact: true }),
  ).toBeVisible();
  await expect(drawer.getByText('请重新预览并核对后再应用；不会自动沿用上次确认。', { exact: true })).toBeVisible();
  // 旧预览丢弃、应用禁用；用户选择保留，可重新预览。
  const applyButton = drawer.getByRole('button', { name: '核对后应用', exact: true });
  await expect(applyButton).toBeDisabled();
  await expect(applyButton).not.toHaveAttribute('aria-busy', 'true');
  const previewButton = drawer.getByRole('button', { name: '预览影响', exact: true });
  await expect(previewButton).toBeEnabled();
  await expect(previewButton).not.toHaveAttribute('aria-busy', 'true');
  await expect(drawer.getByText('涉及 1 处商品资料值', { exact: true })).toHaveCount(0);
  await expect(drawer.getByText('替换为已有选项', { exact: true })).toHaveCount(1);
  // dirty 关闭确认：取消留在编辑，确认放弃才关闭（不写入）。
  await drawer.getByRole('button', { name: /取\s*消/ }).click();
  const discardDialog = page.locator('.ant-modal-confirm');
  await expect(discardDialog).toContainText('放弃未应用的映射选择？');
  await discardDialog.getByRole('button', { name: '继续编辑', exact: true }).click();
  await expect(page.locator('.ant-modal-confirm')).toHaveCount(0);
  await expect(drawer).toBeVisible();
  await drawer.getByRole('button', { name: /取\s*消/ }).click();
  const discardAgain = page.locator('.ant-modal-confirm');
  await discardAgain.getByRole('button', { name: '放弃修改', exact: true }).click();
  await expect(drawer).toHaveCount(0);

  // 总量 1,001：用 totalItems 提前阻断，显示处理范围，不自动分批。
  totalItems = 1001;
  await page.getByRole('button', { name: '整理已有资料的旧名称', exact: true }).click();
  drawer = page.getByRole('dialog', { name: '整理已有资料的旧名称' });
  await expect(drawer.getByTestId('legacy-limit-blocked')).toContainText('共 1001 项存量值');
  await expect(drawer.getByTestId('legacy-limit-blocked')).toContainText('不会自动分批写入');
  await expect(drawer.getByText('本次将处理 0 项 / 共 1001 项历史值', { exact: true })).toBeVisible();
  await expect(drawer.getByRole('button', { name: '核对后应用', exact: true })).toBeDisabled();
  await expect(drawer.getByRole('button', { name: '预览影响', exact: true })).toBeDisabled();
});

test('P23-02/12 映射：21 项跨页出错自动跳到问题行并逐行给原因', async ({ page }) => {
  const unitId = '11111111-1111-4111-8111-111111111111';
  const legacyItems = Array.from({ length: 21 }, (_, index) => ({
    type: 'unit',
    value: `v${index}`,
    usageCount: 1,
    optionId: null,
    optionActive: null,
  }));
  const options = [option(unitId, 'unit', '目标单位', 10, true, 0)];
  await page.route('**/api/v1/master/options/legacy', (route) =>
    json(route, { generatedAt: iso, items: legacyItems, totalRows: 21, totalItems: 21 }),
  );
  await page.route('**/api/v1/master/options/legacy/preview', (route) =>
    json(route, {
      items: [
        {
          type: 'unit',
          value: 'v20',
          action: 'map',
          targetName: '目标单位',
          affectedRows: 1,
          valid: false,
          message: '目标字典项已停用，请先在字典页启用或改为新建',
        },
      ],
      totalAffected: 0,
      invalid: 1,
      affectedProductCount: 0,
      newOptionCount: 0,
      planFingerprint: 'fp-bad',
    }),
  );
  await page.route('**/api/v1/master/options?**', (route) => json(route, { items: options, total: options.length }));

  await page.goto('/configuration');
  await readyConfig(page);
  await page.getByRole('button', { name: '整理已有资料的旧名称', exact: true }).click();
  const drawer = page.getByRole('dialog', { name: '整理已有资料的旧名称' });
  await expect(drawer.getByRole('row').filter({ hasText: 'v0' })).toBeVisible();
  // 第 2 页改选 v20，再回第 1 页触发预览：问题行在第 2 页，应自动跳转并显示行内原因。
  await drawer.locator('.ant-pagination-item-2').click();
  await expect(drawer.getByRole('row').filter({ hasText: 'v20' })).toBeVisible();
  await drawer.getByLabel('v20 处理方式').click();
  await page
    .locator('.ant-select-dropdown:visible .ant-select-item-option')
    .filter({ hasText: '替换为已有选项' })
    .click();
  await drawer.locator('.ant-pagination-item-1').click();
  await expect(drawer.getByRole('row').filter({ hasText: 'v0' })).toBeVisible();
  await drawer.getByRole('button', { name: '预览影响', exact: true }).click();
  await expect(drawer.locator('.ant-pagination-item-active')).toHaveText('2');
  const problemRow = drawer.getByRole('row').filter({ hasText: 'v20' });
  await expect(problemRow).toBeVisible();
  await expect(problemRow.getByRole('alert')).toContainText('目标字典项已停用，请先在字典页启用或改为新建');
  await expect(drawer.getByText('1 行需要修正后才能应用', { exact: true })).toBeVisible();
  await expect(drawer.getByRole('button', { name: '核对后应用', exact: true })).toBeDisabled();
});

test('P23-12/18 映射页脚：加载/失败时不显示“共 0 项”', async ({ page }) => {
  let releaseLegacy!: () => void;
  const legacyGate = new Promise<void>((resolve) => {
    releaseLegacy = resolve;
  });
  let legacyRequests = 0;
  await page.route('**/api/v1/master/options/legacy', async (route) => {
    legacyRequests += 1;
    await legacyGate;
    await fail(route, 500, '系统出错了，已记录');
  });
  await page.route('**/api/v1/master/options?**', (route) => json(route, { items: [], total: 0 }));

  await page.goto('/configuration');
  await readyConfig(page);
  await page.getByRole('button', { name: '整理已有资料的旧名称', exact: true }).click();
  const drawer = page.getByRole('dialog', { name: '整理已有资料的旧名称' });
  await expect.poll(() => legacyRequests).toBeGreaterThan(0);
  // 加载中显示既有“正在加载”文案，不显示“共 0 项历史值”（t23 F-06）。
  await expect(drawer.getByText('正在加载', { exact: true })).toBeVisible();
  await expect(drawer.getByText(/共 0 项/)).toHaveCount(0);
  releaseLegacy();
  // 加载失败：错误块 + 页脚“存量值加载失败，请重试”，仍不显示假 0。
  await expect(drawer.getByText('存量值加载失败，请重试').first()).toBeVisible();
  await expect(drawer.getByText(/共 0 项/)).toHaveCount(0);
  await drawer.getByRole('button', { name: /取\s*消/ }).click();
  await expect(drawer).toHaveCount(0);
});

// ---------------------------------------------------------------------------
// 17：字段 URL 六参数、清空、非法回退、分组列与详情
// ---------------------------------------------------------------------------
test('P23-17 字段：URL 六参数回填/消费、清空清 URL、非法参数与越界页回退、合列与详情', async ({ page }) => {
  const longKey = 'a'.repeat(40);
  const numberField = {
    id: '11111111-1111-4111-8111-111111111111',
    objectType: 'product',
    fieldKey: longKey,
    label: '旦数测试',
    dataType: 'number',
    unit: 'dtex',
    decimalPlaces: 0,
    required: true,
    searchable: false,
    exportable: true,
    options: [],
    sortOrder: 10,
    active: true,
    description: '说明文本',
    updatedAt: iso,
  };
  const textField = {
    id: '22222222-2222-4222-8222-222222222222',
    objectType: 'owner',
    fieldKey: 'text_field',
    label: '文本字段',
    dataType: 'text',
    unit: null,
    decimalPlaces: null,
    required: false,
    searchable: false,
    exportable: false,
    options: [],
    sortOrder: 0,
    active: true,
    description: null,
    updatedAt: iso,
  };
  const requests: URL[] = [];
  await page.route('**/api/v1/master/custom-fields?**', async (route) => {
    const url = new URL(route.request().url());
    requests.push(url);
    const keyword = url.searchParams.get('keyword') ?? '';
    const pageNo = Number(url.searchParams.get('page') ?? '1');
    const size = Number(url.searchParams.get('pageSize') ?? '20');
    if (keyword === 'zzz') return json(route, { items: [], total: 0, page: pageNo, pageSize: size });
    if (pageNo === 2) return json(route, { items: [numberField], total: 61, page: 2, pageSize: size });
    return json(route, { items: [numberField, textField], total: 2, page: pageNo, pageSize: size });
  });

  await page.goto(
    '/master-data?tab=custom-fields&objectType=product&dataType=number&status=active&keyword=abc&page=2&pageSize=50',
  );
  await expect(page).toHaveURL(
    /\/configuration\?tab=fields&objectType=product&dataType=number&status=active&keyword=abc&page=2&pageSize=50$/,
  );
  await readyConfig(page);
  const first = requests[0]!;
  expect(first.searchParams.get('objectType')).toBe('product');
  expect(first.searchParams.get('dataType')).toBe('number');
  expect(first.searchParams.get('status')).toBe('active');
  expect(first.searchParams.get('keyword')).toBe('abc');
  expect(first.searchParams.get('page')).toBe('2');
  expect(first.searchParams.get('pageSize')).toBe('50');

  // 用 tr.ant-table-row 只匹配数据行：详情展开后的 tr.ant-table-expanded-row 也含 longKey，
  // 避免 strict mode 同时命中数据行与展开行（t23 F-02）。
  const row = page.locator('tr.ant-table-row').filter({ hasText: longKey });
  await expect(row).toBeVisible();
  await expect(row).toContainText('商品');
  await expect(row).toContainText('数字 · dtex · 0 位小数');
  await expect(row).toContainText('必填');
  await expect(row).toContainText('不可搜索');
  await expect(row).toContainText('可导出');
  // 详情：完整 40 字符键、0 位（整数）、更新时间。
  await row.getByRole('button', { name: '详情 旦数测试', exact: true }).click();
  const detail = page.getByRole('region', { name: '旦数测试 详情' });
  await expect(detail).toBeVisible();
  await expect(detail).toContainText(longKey);
  await expect(detail).toContainText('0 位（整数）');
  await expect(detail).toContainText('更新时间');
  await expect(detail).toContainText('必填 · 不可搜索 · 可导出');

  // 有筛选空结果 → “没有匹配的字段”+ 清除筛选；清空后 URL 只保留 tab 与 pageSize。
  await page.getByLabel('字段标签或字段键').fill('zzz');
  await page.getByLabel('字段标签或字段键').press('Enter');
  await expect(page.getByText('没有匹配的字段', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: '清除筛选', exact: true }).click();
  await expect(page).toHaveURL(/\/configuration\?tab=fields&pageSize=50$/);
  await expect(page.locator('tr.ant-table-row').filter({ hasText: longKey })).toBeVisible();

  // 非法六参数：回退默认并清理 URL；请求不携带非法值（后端为 strict schema）。
  requests.length = 0;
  await page.goto(
    `/configuration?tab=fields&objectType=bad&dataType=nope&status=x&page=abc&pageSize=999&keyword=${'x'.repeat(201)}`,
  );
  await expect(page).toHaveURL(/\/configuration\?tab=fields$/);
  await expect(page.locator('tr.ant-table-row').filter({ hasText: longKey })).toBeVisible();
  const sent = requests[0]!;
  expect(sent.searchParams.get('objectType')).toBeNull();
  expect(sent.searchParams.get('dataType')).toBeNull();
  expect(sent.searchParams.get('status')).toBe('all');
  expect(sent.searchParams.get('keyword')).toBeNull();
  expect(sent.searchParams.get('page')).toBe('1');
  expect(sent.searchParams.get('pageSize')).toBe('20');

  // 合法但越界的页码：回退第 1 页并清理 URL。
  await page.goto('/configuration?tab=fields&page=9');
  await expect(page).toHaveURL(/\/configuration\?tab=fields$/);
  await expect(page.locator('tr.ant-table-row').filter({ hasText: longKey })).toBeVisible();
});

// ---------------------------------------------------------------------------
// 17：编号 dateKey、未占用/不可预览、失败保留上次有效值与日期、去 B10
// ---------------------------------------------------------------------------
test('P23-17 编号：dateKey、不可预览、刷新失败保留旧值与日期、无 B10', async ({ page }) => {
  const rules = (dateKey: string) => [
    {
      kind: 'inbound',
      prefix: 'RK',
      width: 3,
      version: 0,
      dateKey,
      timeZone: 'Asia/Shanghai',
      preview: `RK-${dateKey}-001`,
      previewError: null,
    },
    {
      kind: 'outbound',
      prefix: 'CK',
      width: 3,
      version: 0,
      dateKey,
      timeZone: 'Asia/Shanghai',
      preview: null,
      previewError: '编号容量已用尽，需计划重编',
    },
    {
      kind: 'correction',
      prefix: 'GZ',
      width: 3,
      version: 0,
      dateKey,
      timeZone: 'Asia/Shanghai',
      preview: `GZ-${dateKey}-001`,
      previewError: null,
    },
  ];
  let state: 'd16' | 'error' | 'd17' = 'd16';
  await page.route('**/api/v1/document-numbering', async (route) => {
    if (state === 'error') return fail(route, 500, '系统出错了，已记录');
    await json(route, rules(state === 'd16' ? '20261216' : '20261217'));
  });

  await page.goto('/system/document-numbering');
  await expect(page).toHaveURL(/\/configuration\?tab=numbering$/);
  await readyConfig(page);
  await expect(page.getByText('2026 年 12 月 16 日', { exact: true })).toBeVisible();
  const sharedRules = page.locator('aside[aria-label="三类单据共用规则"]');
  await expect(sharedRules).toBeVisible();
  await expect(sharedRules).toContainText('3 位');
  await expect(sharedRules).toContainText('每类 999 单');
  await expect(page.getByText('未占用', { exact: true })).toHaveCount(2);
  await expect(page.getByText('不可预览', { exact: true })).toHaveCount(1);
  await expect(page.getByText('编号容量已用尽，需计划重编', { exact: true })).toBeVisible();
  await expect(page.getByText('盘点单独立编号；基础资料编码由系统生成，不在本页维护。', { exact: true })).toBeVisible();
  await expect(page.locator('body')).not.toContainText('B10');
  await expect(page.getByRole('button', { name: '保存编号规则' })).toHaveCount(0);

  // 刷新失败：保留上次成功规则与业务日期，并就地说明；不出现空态。
  state = 'error';
  await page.getByRole('button', { name: '刷新预览', exact: true }).click();
  await expect(page.getByText('暂时无法读取', { exact: true }).first()).toBeVisible();
  await expect(page.getByText(/最近一次有效预览（2026 年 12 月 16 日）/)).toBeVisible();
  await expect(page.getByText('2026 年 12 月 16 日', { exact: true })).toBeVisible();
  await expect(page.getByText('RK-20261216-001', { exact: true })).toBeVisible();
  await expect(page.getByText('暂无编号规则，请刷新重试', { exact: true })).toHaveCount(0);

  // 重试成功且跨日：日期与下一号都更新。
  state = 'd17';
  await page.getByRole('button', { name: /重\s*试/ }).click();
  await expect(page.getByText('2026 年 12 月 17 日', { exact: true })).toBeVisible();
  await expect(page.getByText('RK-20261217-001', { exact: true })).toBeVisible();
  await expect(page.getByText('暂时无法读取', { exact: true })).toHaveCount(0);
});

test('P23-17 编号：三类规则 dateKey 不一致时逐行显示实际日期且不合并规则', async ({ page }) => {
  await page.route('**/api/v1/document-numbering', (route) =>
    json(route, [
      {
        kind: 'inbound',
        prefix: 'RK',
        width: 3,
        version: 0,
        dateKey: '20261216',
        timeZone: 'Asia/Shanghai',
        preview: 'RK-20261216-001',
        previewError: null,
      },
      {
        kind: 'outbound',
        prefix: 'CK',
        width: 3,
        version: 0,
        dateKey: '20261217',
        timeZone: 'Asia/Shanghai',
        preview: 'CK-20261217-003',
        previewError: null,
      },
      {
        kind: 'correction',
        prefix: 'GZ',
        width: 3,
        version: 0,
        dateKey: '20261217',
        timeZone: 'Asia/Shanghai',
        preview: 'GZ-20261217-002',
        previewError: null,
      },
    ]),
  );
  await page.goto('/configuration?tab=numbering');
  await readyConfig(page);
  // 标题不猜日期；逐行显示各行响应 dateKey（t23 F-03），不合并共用规则栏。
  await expect(page.getByText('业务日期待核实', { exact: true })).toBeVisible();
  await expect(page.locator('aside[aria-label="三类单据共用规则"]')).toHaveCount(0);
  await expect(page.getByText('2026 年 12 月 16 日', { exact: true })).toBeVisible();
  await expect(page.getByText('2026 年 12 月 17 日', { exact: true })).toHaveCount(2);
  await expect(page.getByText('RK-20261216-001', { exact: true })).toBeVisible();
  await expect(page.getByText('CK-20261217-003', { exact: true })).toBeVisible();
  await expect(page.getByText('GZ-20261217-002', { exact: true })).toBeVisible();
});

// ---------------------------------------------------------------------------
// 18：operator 只读（不引导新增）、加载不闪“共 0 条”
// ---------------------------------------------------------------------------
test('P23-18 配置侧：仓管员只读说明且无新增引导；字段加载不显示假 0', async ({ page }) => {
  const username = `p23-cfg-op-${randomUUID().slice(0, 6)}`;
  const password = 'Operator-pass-123';
  const account = await page.request.post('/api/v1/accounts', {
    headers: origin,
    data: { username, displayName: '合成仓管员', password, role: 'operator' },
  });
  expect(account.status()).toBe(200);
  await signInAs(page, username, password);
  let releaseFields!: () => void;
  const fieldsGate = new Promise<void>((resolve) => {
    releaseFields = resolve;
  });
  let fieldsHasRow = false;
  const operatorField = {
    id: '11111111-1111-4111-8111-111111111111',
    objectType: 'product',
    fieldKey: 'op_field',
    label: '仓管字段',
    dataType: 'text',
    unit: null,
    decimalPlaces: null,
    required: false,
    searchable: false,
    exportable: false,
    options: [],
    sortOrder: 0,
    active: true,
    description: null,
    updatedAt: iso,
  };
  await page.route('**/api/v1/master/options?**', (route) => json(route, { items: [], total: 0 }));
  await page.route('**/api/v1/master/custom-fields?**', async (route) => {
    await fieldsGate;
    const items = fieldsHasRow ? [operatorField] : [];
    await json(route, { items, total: items.length, page: 1, pageSize: 20 });
  });

  await page.goto('/configuration');
  await readyConfig(page);
  await expect(
    page.getByText('仓管员只能查看业务字典；新增、编辑、停用与整理已有资料的旧名称仅管理员可操作。', { exact: true }),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: '新增字典项', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: '整理已有资料的旧名称', exact: true })).toHaveCount(0);
  await expect(page.getByText('暂无计量单位', { exact: true })).toBeVisible();
  await expect(page.getByText('当前没有可查看的字典项。', { exact: true })).toBeVisible();
  await expect(page.getByText('点「新增字典项」添加。', { exact: true })).toHaveCount(0);

  await page.getByRole('tab', { name: '字段配置', exact: true }).click();
  await expect(
    page.getByText('仓管员可查看并导出字段清单；新增、编辑与停用仅管理员可操作。', { exact: true }),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: '新增字段', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: '导出字段清单', exact: true })).toBeVisible();
  // 加载中不显示“共 0 条”假 0。
  await expect(page.getByText('共 0 条')).toHaveCount(0);
  releaseFields();
  await expect(page.getByText('尚未配置自定义字段', { exact: true })).toBeVisible();
  await expect(page.getByText('请联系管理员新增或调整字段。', { exact: true })).toBeVisible();

  // 有数据行：operator 只有「详情」，不渲染「编辑」「停用」（t23 F-01），且不能打开编辑器。
  fieldsHasRow = true;
  await page.reload();
  await readyConfig(page);
  const fieldRow = page.locator('tr.ant-table-row').filter({ hasText: 'op_field' });
  await expect(fieldRow).toBeVisible();
  await expect(fieldRow).toContainText('仓管字段');
  await expect(fieldRow.getByRole('button', { name: '详情 仓管字段', exact: true })).toBeVisible();
  await expect(fieldRow.getByRole('button', { name: '编辑 仓管字段', exact: true })).toHaveCount(0);
  await expect(fieldRow.getByRole('button', { name: '停用 仓管字段', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: '新增字段', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: '导出字段清单', exact: true })).toBeVisible();
  await expect(
    page.getByText('仓管员可查看并导出字段清单；新增、编辑与停用仅管理员可操作。', { exact: true }),
  ).toBeVisible();
  await fieldRow.getByRole('button', { name: '详情 仓管字段', exact: true }).click();
  await expect(page.getByRole('region', { name: '仓管字段 详情' })).toBeVisible();
});

// ---------------------------------------------------------------------------
// 08：商品表单字典下拉加载/失败/重试分开（不把 loading 显示成加载失败）
// ---------------------------------------------------------------------------
test('P23-08 商品字典下拉：加载占位、失败原因与重试恢复', async ({ page }) => {
  let releaseOptions!: () => void;
  const optionsGate = new Promise<void>((resolve) => {
    releaseOptions = resolve;
  });
  let failOptions = true;
  let optionRequests = 0;
  await page.route('**/api/v1/master/summary', (route) => json(route, summary()));
  await page.route('**/api/v1/master/products?**', (route) =>
    json(route, { items: [], total: 0, page: 1, pageSize: 20 }),
  );
  await page.route('**/api/v1/master/custom-fields?**', (route) =>
    json(route, { items: [], total: 0, page: 1, pageSize: 200 }),
  );
  await page.route('**/api/v1/master/options?**', async (route) => {
    optionRequests += 1;
    await optionsGate;
    if (failOptions) return fail(route, 500, '系统出错了，已记录');
    const url = new URL(route.request().url());
    const items =
      url.searchParams.get('type') === 'unit'
        ? [option('11111111-1111-4111-8111-111111111111', 'unit', '千克', 10, true, 0)]
        : [];
    await json(route, { items, total: items.length });
  });

  await page.goto('/master-data');
  await expect(page.getByRole('heading', { name: '基础资料', exact: true })).toBeVisible({ timeout: 90_000 });
  await page.getByRole('button', { name: '新增商品', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByLabel('单位', { exact: true })).toBeVisible();
  await expect.poll(() => optionRequests).toBeGreaterThan(0);
  // 加载中显示“正在加载”，不误报“加载失败”。
  await expect(dialog.getByText('正在加载').first()).toBeVisible();
  await expect(dialog.getByText('业务字典加载失败')).toHaveCount(0);

  releaseOptions();
  await expect(dialog.getByText('业务字典加载失败').first()).toBeVisible();
  await dialog.getByLabel('单位', { exact: true }).click();
  const dropdown = page.locator('.ant-select-dropdown:visible');
  await expect(dropdown.getByText('业务字典加载失败')).toBeVisible();
  failOptions = false;
  await dropdown.getByRole('button', { name: /重\s*试/ }).click();
  await expect(dropdown.locator('.ant-select-item-option').filter({ hasText: '千克' })).toBeVisible();
});
