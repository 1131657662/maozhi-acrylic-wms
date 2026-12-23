import { randomUUID } from 'node:crypto';
import type { Server } from 'node:http';
import { mkdirSync } from 'node:fs';
import { expect, type Page, type Route } from '@playwright/test';
import { test } from './list-test';
import { ownerServiceLogin, signInAs } from './session';
import { e2eDatabase } from './inventory-helpers';
import { openCatalogManage, openCatalogSection, selectCatalogEncoding } from './catalog-helpers';
import { E2E_WEB_ORIGIN } from '../../scripts/e2e-endpoints';
import { createApp } from '../../apps/api/src/app';

/**
 * P5-3 Web 验收：货主作业设置版本化（admin 写 / operator 只读）、
 * 分货主条码目录（选择器/导入/发布/历史/查码隔离、不截码）、按货主选品与计量。
 * 测试用合成第三家货主，不写死中新/加成；目录只查资料，不写库存。
 */
const API = '/api/v1';
/** 主套件 API 默认关闭目录发布门禁；本 spec 用同一测试库起一个只用于本地写命令的 API（enabled=true）。 */
const PUBLISH_PORT = 4325;
const PUBLISH_API = `http://127.0.0.1:${PUBLISH_PORT}/api/v1`;
const origin = { Origin: E2E_WEB_ORIGIN };
mkdirSync('.local/evidence', { recursive: true });

let publishServer: Server | undefined;
let publishDb: ReturnType<typeof e2eDatabase> | undefined;

test.beforeAll(async () => {
  publishDb = e2eDatabase();
  publishServer = createApp(publishDb, [E2E_WEB_ORIGIN, `http://127.0.0.1:${PUBLISH_PORT}`], true).listen(
    PUBLISH_PORT,
    '127.0.0.1',
  );
  await new Promise<void>((resolve) => publishServer!.once('listening', resolve));
});

test.afterAll(async () => {
  if (publishServer) await new Promise<void>((resolve) => publishServer!.close(() => resolve()));
  await publishDb?.close();
});

interface Owner { code: string; name: string }
interface Product { code: string; name: string }

async function createOwner(page: Page, label: string): Promise<Owner> {
  const name = `${label}${randomUUID().slice(0, 6)}`;
  const response = await page.request.post(`${API}/master/owners`, { data: { name }, headers: origin });
  expect(response.status()).toBe(200);
  const body = (await response.json()).data;
  return { code: body.code, name };
}

async function createProduct(page: Page, owner: Owner, name: string, externalCode?: string): Promise<Product> {
  const response = await page.request.post(`${API}/master/products`, {
    data: { ownerCode: owner.code, name, model: 'M-1', externalCode },
    headers: origin,
  });
  expect(response.status()).toBe(200);
  const body = (await response.json()).data;
  return { code: body.code, name };
}

function capabilityConfig(options: {
  defaultMode?: 'package_tonne' | 'piece_weight' | null;
  allowedModes?: ('package_tonne' | 'piece_weight')[];
  externalCodeRequired?: boolean;
  requiredFields?: string[];
  hideMemo?: boolean;
  productCodeColumn?: number | null;
  defaultPickMode?: 'scan' | 'manual';
}) {
  const requiredKeys = new Set([
    ...(options.externalCodeRequired ? ['externalCode'] : []),
    ...(options.requiredFields ?? []),
  ]);
  const fields = [
    ...[...requiredKeys].map((fieldKey, index) => ({
      fieldKey,
      visible: true,
      required: true,
      searchable: fieldKey !== 'memo',
      exportable: true,
      sortOrder: 30 + index * 10,
    })),
    ...(options.hideMemo
      ? [{ fieldKey: 'memo', visible: false, required: false, searchable: false, exportable: false, sortOrder: 110 }]
      : []),
  ];
  return {
    schemaVersion: 1,
    product: {
      fields,
      search: { resultFields: ['name', 'model', 'externalCode'] },
    },
    measure: {
      defaultMode: options.defaultMode ?? null,
      allowedModes: options.allowedModes ?? ['package_tonne', 'piece_weight'],
      productOverrides: [],
    },
    siteWork: { defaultPickMode: options.defaultPickMode ?? ('scan' as const) },
    catalog: {
      enabled: true,
      format: 'whitespace_txt_v1' as const,
      columns: { spec: 1, barcode: 2, weight: 3, productCode: options.productCodeColumn ?? null },
      weightUnit: 'kg' as const,
      barcodeMode: 'full_exact' as const,
    },
  };
}

async function saveCapability(
  page: Page,
  owner: Owner,
  config: ReturnType<typeof capabilityConfig>,
  baseRevision = 0,
) {
  const response = await page.request.post(`${API}/master/owners/${encodeURIComponent(owner.code)}/capability/versions`, {
    data: { config, note: 'E2E 合成货主作业设置', baseRevision },
    headers: { ...origin, 'Idempotency-Key': randomUUID() },
  });
  expect(response.status()).toBe(200);
  return (await response.json()).data;
}

async function uploadViaApi(page: Page, owner: Owner, content: string) {
  const response = await page.request.post(
    `${API}/catalog/uploads?ownerCode=${encodeURIComponent(owner.code)}&encoding=utf-8&fileName=e2e.txt`,
    {
      data: Buffer.from(content, 'utf8'),
      headers: { ...origin, 'Content-Type': 'application/octet-stream', 'Idempotency-Key': randomUUID() },
    },
  );
  expect(response.status()).toBe(200);
  return (await response.json()).data;
}

async function publishViaApi(page: Page, owner: Owner, version: { versionId: number; baseRevision: number; contentSha256: string }) {
  void owner;
  void page;
  await clearCatalogPublicationGate();
  // 主套件 API 默认关闭目录发布；用同一测试库的 enabled=true 本地 API、服务级会话只发这一条写命令。
  const session = await ownerServiceLogin('web');
  const response = await fetch(`${PUBLISH_API}/catalog/versions/${version.versionId}/publish`, {
    method: 'POST',
    headers: {
      ...origin,
      Cookie: `wms_session=${session.token}`,
      'Content-Type': 'application/json',
      'Idempotency-Key': randomUUID(),
    },
    body: JSON.stringify({ baseRevision: version.baseRevision, contentSha256: version.contentSha256 }),
  });
  const text = await response.text();
  expect(response.status, text).toBe(200);
}

/**
 * 目录发布门禁是共享 E2E 库的全局状态：前序 spec 触发的旧协议请求会遗留“未交接客户端”，
 * 进而阻断本 spec 的发布。这里只清理测试库的门禁活动标记，不放宽 CATALOG_PUBLISH_BLOCKED，
 * 也不触碰扫描事实 / 交接记录。
 */
async function clearCatalogPublicationGate(): Promise<void> {
  const db = publishDb ?? e2eDatabase();
  try {
    // 只清没有交接客户端引用的活动行（避免触发 pda_handoff_clients 外键）；
    // 已有确认交接的行本就不会被算作 outstanding，无需改动。
    await db.run(
      `DELETE a FROM catalog_client_activity a
       LEFT JOIN pda_handoff_clients c ON c.client_key=a.client_key
       WHERE c.client_key IS NULL`,
    );
  } finally {
    if (!publishDb) await db.close();
  }
}

async function ownerOption(page: Page, name: string) {
  const field = page.getByLabel('货主', { exact: true });
  await field.click();
  // L3 全量套件累计大量货主时，货主下拉首屏只取当前选项窗口；先按目标名检索再断言/选择，保留“刚建货主可选”。
  await field.fill(name);
  const option = page.locator('.ant-select-dropdown:visible .ant-select-item-option').filter({ hasText: name }).first();
  await expect(option).toBeVisible();
  await option.click();
  // P8-F：已有商品/批次时切换货主先二次确认，确认后才清空并切换。
  const confirm = page.getByRole('button', { name: '切换并清空' });
  if ((await confirm.count()) > 0) {
    await confirm.click();
    await expect(page.getByRole('dialog', { name: '切换货主？' })).toHaveCount(0);
  }
}

async function openOwnerSetting(page: Page, owner: Owner) {
  await page.goto('/master-data?tab=owners');
  const search = page.getByLabel('搜索基础资料');
  await search.fill(owner.name);
  await search.press('Enter');
  const row = page.getByRole('row').filter({ hasText: owner.name });
  await expect(row).toBeVisible();
  // P23-18：行操作可访问名称带业务名（owner.name 本身以“作业设置”开头，须精确匹配）。
  await row.getByRole('button', { name: `作业设置 ${owner.name}`, exact: true }).click();
  await expect(page.getByTestId('owner-capability-drawer')).toBeVisible();
}

async function shotWidths(page: Page, name: string) {
  for (const width of [1440, 1280]) {
    await page.setViewportSize({ width, height: 960 });
    await page.evaluate(() => window.scrollTo(0, 0));
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
    await page.screenshot({
      path: `.local/evidence/p5-3-${name}-${width}.png`,
      fullPage: true,
      animations: 'disabled',
    });
  }
}

async function createOutbound(page: Page, owner: Owner, product: Product, measureMode = 'package_tonne') {
  const response = await page.request.post(`${API}/outbound`, {
    data: {
      ownerCode: owner.code,
      warehouseCode: 'DEMO-WH',
      customerCode: 'DEMO-CUST-1',
      vehicleNo: '沪A12345',
      billType: 'sales',
      lines: [{ productCode: product.code, plannedPackages: 2, plannedWeightGrams: 600000, measureMode }],
    },
    headers: { ...origin, 'Idempotency-Key': randomUUID() },
  });
  expect(response.status()).toBe(200);
  return (await response.json()).data as { id: string; orderNo: string };
}

async function stockSnapshot(page: Page, owner: Owner, product: Product) {
  const response = await page.request.get(
    `${API}/web/lists/stock?scope=inventory&owner=${encodeURIComponent(owner.code)}&productCode=${encodeURIComponent(product.code)}&layer=all&page=1&pageSize=20`,
  );
  expect(response.status()).toBe(200);
  const data = (await response.json()).data;
  return {
    rows: data.items.map((row: { packages: number; weightGrams: number; layers: unknown }) => ({
      packages: row.packages,
      weightGrams: row.weightGrams,
      layers: row.layers,
    })),
    subtotal: data.subtotal,
    bucketSubtotal: data.bucketSubtotal,
  };
}

async function createProductCustomField(page: Page) {
  const key = `finish${randomUUID().replaceAll('-', '').slice(0, 6)}`;
  const label = `整理剂${key.slice(-4)}`;
  const response = await page.request.post(`${API}/master/custom-fields`, {
    data: { objectType: 'product', fieldKey: key, label, dataType: 'text', searchable: true, exportable: true },
    headers: origin,
  });
  expect(response.status()).toBe(200);
  return { key, label };
}

async function effectiveFields(page: Page, owner: Owner) {
  const response = await page.request.get(
    `${API}/master/owners/${encodeURIComponent(owner.code)}/capability/effective`,
  );
  expect(response.status()).toBe(200);
  return (await response.json()).data.fields as {
    fieldKey: string;
    visible: boolean;
    searchable: boolean;
    exportable: boolean;
  }[];
}

test('P5-3 作业设置版本化：字段/搜索/计量/现场/目录可编辑，admin 保存生效，operator 只读', async ({ page }) => {
  test.setTimeout(120000);
  await signInAs(page, 'owner');
  const owner = await createOwner(page, '作业设置货主');
  await saveCapability(
    page,
    owner,
    capabilityConfig({
      defaultMode: 'piece_weight',
      allowedModes: ['package_tonne', 'piece_weight'],
      externalCodeRequired: true,
      hideMemo: true,
      productCodeColumn: 4,
    }),
  );
  await openOwnerSetting(page, owner);
  const drawer = page.getByTestId('owner-capability-drawer');
  await expect(page.getByTestId('owner-capability-current')).toContainText('v1');
  await expect(drawer.getByLabel('外部编码 · 必填')).toBeChecked();
  await expect(drawer.getByLabel('备注 · 可见')).not.toBeChecked();
  await expect(drawer.getByText('按件重', { exact: true }).first()).toBeVisible();
  await expect(drawer.getByText('扫码', { exact: true }).first()).toBeVisible();
  await expect(drawer.getByText('kg（千克）', { exact: true }).first()).toBeVisible();
  await expect(drawer.getByLabel('商品编码列', { exact: true })).toHaveValue('4');
  await expect(drawer.getByText('将变更', { exact: false })).toHaveCount(0);
  await shotWidths(page, 'capability-drawer');
  // 修改默认计量后保存并生效。
  await drawer.getByLabel('默认计量').click();
  await page.getByTitle('按包/吨').click();
  await expect(drawer.getByText('将变更：计量与允许', { exact: false })).toBeVisible();
  await drawer.getByRole('button', { name: '保存并生效' }).click();
  await page.getByRole('button', { name: '确认保存并生效' }).click();
  await expect(page.getByText('作业设置 v2 已保存并生效')).toBeVisible();
  await expect(page.getByTestId('owner-capability-drawer')).toHaveCount(0);
  await openOwnerSetting(page, owner);
  await expect(page.getByTestId('owner-capability-current')).toContainText('v2');
  await page.getByTestId('owner-capability-history').getByText('v1', { exact: true }).click();
  await expect(
    page.getByTestId('owner-capability-history').getByRole('button', { name: '载入为新版本 v1' }),
  ).toBeVisible();
  await page.keyboard.press('Escape');

  // operator：入口保留、只读、无保存按钮。
  const username = `cap-op-${randomUUID().slice(0, 6)}`;
  const password = 'Operator-pass-123';
  const account = await page.request.post(`${API}/accounts`, {
    data: { username, displayName: '合成仓管员', password, role: 'operator' },
    headers: origin,
  });
  expect(account.status()).toBe(200);
  await signInAs(page, username, password);
  await openOwnerSetting(page, owner);
  await expect(page.getByText('仓管员只能查看作业设置；保存并生效仅管理员可操作。')).toBeVisible();
  await expect(page.getByRole('button', { name: '保存并生效' })).toHaveCount(0);
  await expect(page.getByLabel('外部编码 · 可见')).toBeDisabled();
  await page.getByRole('button', { name: /关\s*闭/ }).last().click();
});

test('P5-3 分货主目录：同码不同货主并存、完整码精确、不截前三码、历史全局目录只读', async ({ page }) => {
  test.setTimeout(120000);
  await signInAs(page, 'owner');
  const ownerA = await createOwner(page, '目录货主甲');
  const ownerB = await createOwner(page, '目录货主乙');
  await saveCapability(
    page,
    ownerA,
    capabilityConfig({ defaultMode: 'package_tonne', productCodeColumn: 4 }),
  );
  await saveCapability(page, ownerB, capabilityConfig({ defaultMode: 'package_tonne', productCodeColumn: null }));
  const productA = await createProduct(page, ownerA, '腈纶目录商品甲', 'EXT-A');
  const uploadedA = await uploadViaApi(
    page,
    ownerA,
    `SPEC-A 001A 305.5 EXT-A\nSPEC-A ONLY-A 300.0 EXT-A\nSPEC-A 001B 299.0 EXT-A`,
  );
  expect(uploadedA.mappedCount).toBe(3);
  expect(uploadedA.unmappedCount).toBe(0);
  await publishViaApi(page, ownerA, uploadedA.version);
  const uploadedB = await uploadViaApi(page, ownerB, 'SPEC-B 001A 612.0\nSPEC-B ONLY-B 100.0');
  await publishViaApi(page, ownerB, uploadedB.version);

  await page.goto(`/catalog?owner=${ownerA.code}`);
  const section = page.getByTestId('catalog-section-overview');
  await expect(section).toContainText('v1');
  await expect(section).toContainText('3 条');
  const lookup = page.getByLabel('扫码或输入条码');
  await lookup.fill('001A');
  await lookup.press('Enter');
  const lookupCard = page.getByTestId('catalog-barcode-lookup');
  await expect(lookupCard.getByText('当前目录有效', { exact: true })).toBeVisible();
  await expect(lookupCard.getByText('305.500 千克', { exact: true })).toBeVisible();
  // F-02/P24-20：目标展示统一为“品名 · 规格 · 商品编码 · 外部编码”；内部 UUID 商品编码不展示。
  await expect(lookupCard.getByText('腈纶目录商品甲 · 外部编码 EXT-A', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: '查看版本轨迹 001A' }).click();
  const trace = page.getByRole('dialog');
  await expect(trace.getByText('该货主目录版本', { exact: true }).first()).toBeVisible();
  await expect(trace.getByText(/^第 \d+ 版$/)).toHaveCount(0);
  await page.keyboard.press('Escape');
  await shotWidths(page, 'catalog-owner');
  for (const barcode of ['001', '001a']) {
    await lookup.fill(barcode);
    await lookup.press('Enter');
    await expect(lookupCard.getByText('当前目录未找到该条码', { exact: true })).toBeVisible();
  }
  // 看他货主同码：提示中文且不返回他货主商品详情。
  await lookup.fill('ONLY-B');
  await lookup.press('Enter');
  await expect(page.getByText('该条码属于其他货主目录，不能跨货主使用', { exact: false })).toBeVisible();
  // 切到 B：同码 001A 命中 B 自己的重量，A 的目录不被覆盖。
  await ownerOption(page, ownerB.name);
  await expect(page).toHaveURL(new RegExp(`owner=${ownerB.code}`));
  await lookup.fill('001A');
  await lookup.press('Enter');
  await expect(lookupCard.getByText('612.000 千克', { exact: true })).toBeVisible();
  await page.goto(`/catalog?owner=${ownerA.code}`);
  await expect(lookupCard.getByText('当前目录有效', { exact: true })).toHaveCount(0);
  await lookup.fill('001A');
  await lookup.press('Enter');
  await expect(lookupCard.getByText('305.500 千克', { exact: true })).toBeVisible();
  expect(productA.name).toBe('腈纶目录商品甲');

  // 无选择货主：空态 + 旧全局目录只读，不预选默认货主。
  await page.goto('/catalog');
  await expect(page.getByText('请先选货主', { exact: false }).first()).toBeVisible();
  await openCatalogManage(page);
  await openCatalogSection(page, 'legacy');
  await page.getByText('历史全局目录（只读）', { exact: true }).click();
  await expect(page.getByText('未归属任何货主', { exact: true }).first()).toBeVisible();
  await expect(page.getByText('不用于新作业查码', { exact: false }).first()).toBeVisible();
  await expect(page.getByRole('button', { name: /复制到/ }).first()).toBeDisabled();
});

test('P5-3 按货主选品：切货主清空商品，计量默认/允许按当前能力，商品筛选按货主隔离', async ({ page }) => {
  test.setTimeout(120000);
  await signInAs(page, 'owner');
  const ownerA = await createOwner(page, '选品货主甲');
  const ownerB = await createOwner(page, '选品货主乙');
  await saveCapability(page, ownerA, capabilityConfig({ defaultMode: 'piece_weight', externalCodeRequired: true }));
  await saveCapability(page, ownerB, capabilityConfig({ defaultMode: 'piece_weight' }));
  const productA = await createProduct(page, ownerA, '腈纶选品甲', 'EXT-SEL-A');
  const productB = await createProduct(page, ownerB, '腈纶选品乙', 'EXT-SEL-B');

  await page.goto('/inbound/new');
  await ownerOption(page, ownerA.name);
  await page.getByLabel('商品', { exact: true }).fill(productA.name);
  await page.locator('.ant-select-dropdown:visible .ant-select-item-option').filter({ hasText: productA.name }).first().click();
  const measure = page.locator('.receipt-line-measure').first();
  await expect(measure.locator('.ant-segmented-item-selected')).toHaveText('按件重');
  // 切货主：已选商品清空，计量回落新货主默认。
  await ownerOption(page, ownerB.name);
  await expect(page.getByLabel('商品', { exact: true })).toHaveValue('');
  await expect(measure.locator('.ant-segmented-item-selected')).toHaveText('按件重');
  // B 的商品候选看不到 A 的商品。
  await page.getByLabel('商品', { exact: true }).fill(productA.name);
  await expect(page.getByText('暂无匹配商品', { exact: true })).toBeVisible();
  await page.getByLabel('商品', { exact: true }).fill(productB.name);
  await page.locator('.ant-select-dropdown:visible .ant-select-item-option').filter({ hasText: productB.name }).first().click();
  expect(productB.name).toBe('腈纶选品乙');

  // 当前能力只允许按件重、且默认不预选：仍回退到 allowed 内（件重），不能预选包吨。
  await saveCapability(
    page,
    ownerA,
    capabilityConfig({ defaultMode: null, allowedModes: ['piece_weight'], externalCodeRequired: true }),
    1,
  );
  // 新开独立上下文（仅复制登录会话）避免上一个未提交草稿的提示；同一测试库、不同编辑面。
  const storage = await page.context().storageState();
  const restrictedContext = await page.context().browser()!.newContext({
    storageState: { cookies: storage.cookies, origins: [] },
  });
  const restricted = await restrictedContext.newPage();
  await restricted.goto('/inbound/new');
  await ownerOption(restricted, ownerA.name);
  await restricted.getByLabel('商品', { exact: true }).fill(productA.name);
  await restricted
    .locator('.ant-select-dropdown:visible .ant-select-item-option')
    .filter({ hasText: productA.name })
    .first()
    .click();
  await expect(
    restricted.locator('.receipt-line-measure').first().locator('.ant-segmented-item').filter({ hasText: '按包/吨' }),
  ).toHaveClass(/ant-segmented-item-disabled/);
  await expect(
    restricted.locator('.receipt-line-measure').first().locator('.ant-segmented-item-selected'),
  ).toHaveText('按件重');
  await expect(restricted.getByText('该货主当前只允许按件重', { exact: true })).toBeVisible();
  await restrictedContext.close();
});

test('P5-3 商品建档按货主能力：必填与隐藏项生效，operator 仅能上传候选不能发布', async ({ page }) => {
  test.setTimeout(120000);
  await signInAs(page, 'owner');
  const owner = await createOwner(page, '商品能力货主');
  await saveCapability(
    page,
    owner,
    capabilityConfig({
      requiredFields: ['externalCode', 'unit'],
      hideMemo: true,
      productCodeColumn: null,
    }),
  );
  await page.goto('/master-data?tab=products');
  await page.getByRole('button', { name: '新增商品' }).click();
  const drawer = page.getByRole('dialog');
  const ownerField = drawer.getByLabel('货主', { exact: true });
  await ownerField.click();
  // L3 全量套件累计大量货主时先按目标名检索；仍断言刚建货主可见且可选（不改能力/必填/权限断言）。
  await ownerField.fill(owner.name);
  const ownerChoice = page.locator('.ant-select-dropdown:visible .ant-select-item-option').filter({ hasText: owner.name }).first();
  await expect(ownerChoice).toBeVisible();
  await ownerChoice.click();
  await expect(drawer.getByLabel('备注', { exact: true })).toHaveCount(0);
  await drawer.getByLabel('品名', { exact: true }).fill('能力商品');
  await drawer.getByLabel('规格', { exact: true }).fill('M-CAP');
  await page.getByRole('button', { name: /保\s*存/ }).click();
  await expect(drawer.getByText('请填写外部编码', { exact: true })).toBeVisible();
  await drawer.getByLabel('外部编码', { exact: true }).fill('EXT-CAP');
  await page.getByRole('button', { name: /保\s*存/ }).click();
  await expect(drawer.getByText('请选择单位', { exact: true })).toBeVisible();
  await drawer.getByLabel('单位', { exact: true }).click();
  await page.getByTitle('KG', { exact: true }).click();
  await page.getByRole('button', { name: /保\s*存/ }).click();
  await expect(page.getByText('商品已保存')).toBeVisible();

  // operator：目录可上传候选（只建候选），不出现发布/复制/放弃/重建。
  const username = `cat-op-${randomUUID().slice(0, 6)}`;
  const password = 'Operator-pass-123';
  const account = await page.request.post(`${API}/accounts`, {
    data: { username, displayName: '合成仓管员', password, role: 'operator' },
    headers: origin,
  });
  expect(account.status()).toBe(200);
  await signInAs(page, username, password);
  // P23 A-01：主套件 API 默认关闭目录发布（gate.allowed=false → 上传/复制/发布入口禁用）。
  // 本用例要验证 operator 可上传候选（只建候选、不发布）：把页面的 /catalog/** 请求临时转发到
  // 本 spec 已启动的 enabled=true 本地 API（同一测试库/同一会话），不改产品门禁/权限/动作。
  await clearCatalogPublicationGate();
  await page.route(/\/api\/v1\/catalog(?:\/|\?|$)/, async (route: Route) => {
    const response = await route.fetch({
      url: route.request().url().replace(/^http:\/\/127\.0\.0\.1:\d+\/api\/v1/, PUBLISH_API),
    });
    await route.fulfill({ response });
  });
  await page.goto(`/catalog?owner=${owner.code}`);
  await expect(page.getByTestId('catalog-section-overview')).toBeVisible();
  // operator 不显示新建货主入口（页签选择器与下拉都不给）。
  await page.getByLabel('货主', { exact: true }).click();
  await expect(page.getByText('新建货主', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: '新建基础资料', exact: true })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await openCatalogManage(page);
  await selectCatalogEncoding(page);
  await page.getByTestId('catalog-section-upload').locator('input[type=file]').setInputFiles({
    name: 'operator.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('OP-SPEC OP-BAR 900.0', 'utf8'),
  });
  await page.getByRole('button', { name: '上传并解析' }).click();
  await expect(page.getByTestId('catalog-candidate')).toContainText('v1 待发布');
  await expect(page.getByRole('button', { name: '发布整版', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: '放弃整版候选', exact: true })).toHaveCount(0);
  await expect(page.getByText('发布、放弃、重建仅管理员可操作', { exact: true })).toBeVisible();
  await expect(page.getByText('保存并提交管理员', { exact: true })).toBeVisible();
  // 重复上传：operator 只看到“未创建新版本”，不提供“仍需重建”（重建仍属管理员候选操作）。
  await selectCatalogEncoding(page);
  await page.getByTestId('catalog-section-upload').locator('input[type=file]').setInputFiles({
    name: 'operator.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('OP-SPEC OP-BAR 900.0', 'utf8'),
  });
  await page.getByRole('button', { name: '上传并解析' }).click();
  await expect(page.getByText('与 v1 内容一致，未重复生成候选。', { exact: true }).first()).toBeVisible();
  await expect(page.getByRole('button', { name: '仍需重建', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: '重建候选', exact: true })).toHaveCount(0);
  // 管理员发布：运营员候选已被保留，可继续核对后发布。
  await signInAs(page, 'owner');
  await page.goto(`/catalog?owner=${owner.code}`);
  await openCatalogManage(page);
  await openCatalogSection(page, 'history');
  await page.getByRole('button', { name: '继续核对 v1' }).click();
  await expect(page.getByRole('button', { name: '发布整版', exact: true })).toBeVisible();
  // P24：候选详情由服务端返回权威映射计数（从版本历史恢复也重新读取，不沿用旧上传响应）。
  await expect(page.getByTestId('candidate-mapping-counts')).toContainText('已映射商品 0 条');
  await expect(page.getByTestId('candidate-mapping-counts')).toContainText('未映射商品 1 条');
  const db = e2eDatabase();
  const candidate = await db.get(
    'SELECT version_id,base_revision,content_sha256 FROM catalog_versions WHERE owner_code=? ORDER BY version_id DESC LIMIT 1',
    [owner.code],
  );
  await db.close();
  await publishViaApi(page, owner, {
    versionId: Number(candidate!.version_id),
    baseRevision: Number(candidate!.base_revision),
    contentSha256: String(candidate!.content_sha256),
  });
  await page.goto(`/catalog?owner=${owner.code}`);
  await expect(page.getByTestId('catalog-section-overview')).toContainText('v1');
});

test('P5-3 已建计划行：v1 件重→v2 仅包吨后编辑保存，不被当前能力改写或禁用', async ({ page }) => {
  test.setTimeout(120000);
  await signInAs(page, 'owner');
  const owner = await createOwner(page, '已建计划货主');
  await saveCapability(page, owner, capabilityConfig({ defaultMode: 'piece_weight' }));
  const product = await createProduct(page, owner, '已建计划商品');
  const order = await createOutbound(page, owner, product, 'piece_weight');
  await saveCapability(
    page,
    owner,
    capabilityConfig({ defaultMode: 'package_tonne', allowedModes: ['package_tonne'] }),
    1,
  );

  await page.goto(`/outbound/${order.id}/edit`);
  const measure = page.locator('.receipt-line-measure').first();
  await expect(measure.locator('.ant-segmented-item-selected')).toHaveText('按件重');
  await expect(measure.getByText('已建单据按建单时作业设置', { exact: false })).toBeVisible();
  // 已建行不按当前能力禁用原模式或另一模式。
  await expect(measure.locator('.ant-segmented-item-disabled')).toHaveCount(0);
  await page.getByLabel('行备注', { exact: true }).fill('仅改备注');
  await page.getByRole('button', { name: '保存修改', exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/outbound/${order.id}$`));
  const detail = (await (await page.request.get(`${API}/outbound/${order.id}`)).json()).data;
  expect(detail.lines[0].measureMode).toBe('piece_weight');
});

test('P5-3 B5 现场入口：按货主默认为扫码/手工，可切换且库存零变化；作业清单查码区分错误', async ({ page }) => {
  test.setTimeout(120000);
  await signInAs(page, 'owner');
  const owner = await createOwner(page, '现场入口货主');
  await saveCapability(page, owner, capabilityConfig({ defaultMode: 'package_tonne', defaultPickMode: 'scan' }));
  const product = await createProduct(page, owner, '现场入口商品');
  const uploaded = await uploadViaApi(page, owner, '现场规格 LOCAL-BAR 500.0');
  await publishViaApi(page, owner, uploaded.version);
  const order = await createOutbound(page, owner, product);
  const before = await stockSnapshot(page, owner, product);

  await page.goto(`/outbound/${order.id}`);
  await page.getByRole('button', { name: '清点工作台', exact: true }).click();
  const drawer = page.getByRole('dialog').filter({ hasText: '清点工作台' });
  await expect(drawer).toBeVisible();
  await expect(drawer.locator('.ant-select-content').filter({ hasText: '扫码枪' }).first()).toBeVisible();
  await expect(drawer.getByLabel('条码或片段', { exact: true })).toBeFocused();
  await shotWidths(page, 'scan-workbench');
  // 两种入口始终可切换，无服务端阻断。
  await drawer.getByLabel('录入方式', { exact: true }).click();
  await page.getByTitle('手工输入', { exact: true }).click();
  await expect(drawer.locator('.ant-select-content').filter({ hasText: '手工输入' }).first()).toBeVisible();
  await drawer.getByLabel('录入方式', { exact: true }).click();
  await page.getByTitle('扫码枪', { exact: true }).click();
  // scan 工作台同样按服务端中文原因提示未知条码；失败登记不写库存。
  await drawer.getByLabel('条码或片段', { exact: true }).fill('NO-SUCH-SCAN');
  await drawer.getByLabel('条码或片段', { exact: true }).press('Enter');
  await expect(drawer.getByText('目录无此条码', { exact: false })).toBeVisible();
  await drawer.getByRole('button', { name: /关\s*闭/ }).last().click();
  await expect(drawer).toBeHidden();
  expect(await stockSnapshot(page, owner, product)).toEqual(before);

  // 作业清单按单据货主查码：他货主/未知/网络失败给出不同中文原因。
  await page.getByRole('button', { name: /加入本次作业/ }).first().click();
  const dialog = page.getByRole('dialog').filter({ hasText: '加入本次作业' });
  const barcode = dialog.getByLabel('包装条码', { exact: true });
  await barcode.fill('DEMO-032-11');
  await barcode.press('Enter');
  await expect(dialog.getByText('该条码属于其他货主目录，不能跨货主使用', { exact: true })).toBeVisible({
    timeout: 15000,
  });
  await barcode.fill('NO-SUCH-BARCODE');
  await barcode.press('Enter');
  await expect(dialog.getByText('目录无此条码，请核对标签后重试', { exact: true })).toBeVisible({ timeout: 15000 });
  await page.route('**/catalog/lookup**', (route) => route.abort('failed'));
  await barcode.fill('NETWORK-DOWN');
  await barcode.press('Enter');
  await expect(dialog.getByText('网络异常，未能查询目录；请检查网络后重试', { exact: true })).toBeVisible({
    timeout: 15000,
  });
  await page.unroute('**/catalog/lookup**');
});

test('P5-3 作业设置草稿：未列出自定义字段默认 true，显式 false 保留且导出列不丢', async ({ page }) => {
  test.setTimeout(120000);
  await signInAs(page, 'owner');
  const field = await createProductCustomField(page);
  const owner = await createOwner(page, '自定义字段货主');
  // v1 不列自定义字段（服务端 effective 默认 true）；v2 制造历史，供“载入为新版本”走 draftFromConfig。
  await saveCapability(page, owner, capabilityConfig({ defaultMode: 'package_tonne' }));
  await saveCapability(page, owner, capabilityConfig({ defaultMode: 'piece_weight' }), 1);
  await openOwnerSetting(page, owner);
  const drawer = page.getByTestId('owner-capability-drawer');
  await expect(page.getByTestId('owner-capability-current')).toContainText('v2');
  await page.getByTestId('owner-capability-history').getByText('v1', { exact: true }).click();
  await page.getByTestId('owner-capability-history').getByRole('button', { name: '载入为新版本 v1' }).click();
  // 未列出 ≠ false：与后端 effective 一致，默认可见/可搜索/可导出。
  await expect(drawer.getByLabel(`${field.label} · 可见`)).toBeChecked();
  await expect(drawer.getByLabel(`${field.label} · 可搜索`)).toBeChecked();
  await expect(drawer.getByLabel(`${field.label} · 可导出`)).toBeChecked();
  await drawer.getByRole('button', { name: '保存并生效' }).click();
  await page.getByRole('button', { name: '确认保存并生效' }).click();
  await expect(page.getByText('作业设置 v3 已保存并生效')).toBeVisible();

  const effective = await effectiveFields(page, owner);
  const custom = effective.find((item) => item.fieldKey === `cf:${field.key}`);
  expect(custom).toMatchObject({ visible: true, searchable: true, exportable: true });
  const csv = await page.request.get(`${API}/master/exports/products?ownerCode=${encodeURIComponent(owner.code)}`);
  expect(csv.status()).toBe(200);
  expect(await csv.text()).toContain(field.label);

  // 显式 false 必须保留：再存一版只关闭该字段，载入历史草稿后仍为 false。
  const explicitOff = capabilityConfig({ defaultMode: 'package_tonne' });
  explicitOff.product.fields = [
    { fieldKey: `cf:${field.key}`, visible: true, required: false, searchable: false, exportable: false, sortOrder: 120 },
  ];
  await saveCapability(page, owner, explicitOff, 3);
  await openOwnerSetting(page, owner);
  await expect(page.getByTestId('owner-capability-current')).toContainText('v4');
  await page.getByTestId('owner-capability-history').getByText('v4', { exact: true }).click();
  await page.getByTestId('owner-capability-history').getByRole('button', { name: '载入为新版本 v4' }).click();
  await expect(drawer.getByLabel(`${field.label} · 可搜索`)).not.toBeChecked();
  await expect(drawer.getByLabel(`${field.label} · 可导出`)).not.toBeChecked();
});
