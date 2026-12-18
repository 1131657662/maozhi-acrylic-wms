import { randomUUID } from 'node:crypto';
import { expect } from '@playwright/test';
import { test } from './list-test';
import { auditPageScreenshots } from './audit-page-screenshots';
import { auditPageFixture } from './audit-page-fixture';
import { screenRows, downloadAndCompare } from './export-helpers';
import { e2eDatabase } from './inventory-helpers';
import { shanghaiToday } from '@wms/contracts';

test('B6c-3 audit page statistics, outcomes, lazy raw and XLSX match visible business fields', async ({ page }) => {
  test.setTimeout(120000);
  const f = await auditPageFixture(),
    rawRequests: string[] = [];
  page.on('request', (request) => {
    if (/\/audit\/[^/]+\/raw/.test(request.url())) rawRequests.push(request.url());
  });
  await page.goto(`/audit?keyword=${encodeURIComponent(f.marker)}`);
  // 冷启动作为首个 spec 时 Umi 仍在编译壳：先等 ProLayout 壳出现，避免把 Bundling 当页面失败。
  await expect(page.locator('aside.ant-layout-sider')).toBeVisible({ timeout: 120000 });
  const list = page.getByTestId('audit-list');
  await expect(list.locator('tbody tr[data-row-key]')).toHaveCount(5);
  await expect(page.getByTestId('audit-statistics')).toContainText('当前筛选');
  for (const label of ['失败', '已取消', '结果待核实', '未记录'])
    await expect(list.locator('td[data-export-field="result"]').getByText(label, { exact: true })).toBeVisible();
  await expect(list.locator('.ant-tag').filter({ hasText: '发布条码目录' })).toHaveClass(/ant-tag-warning/);
  expect(await list.innerText()).not.toMatch(/trace|raw|deleted-|SECRET-|TEST_FAILURE/);
  await expect(list.locator('tbody a')).toHaveCount(0);
  expect(rawRequests).toHaveLength(0);
  await auditPageScreenshots(page, 'list');
  const expected = await screenRows(page, 'audit');
  await page.getByRole('button', { name: '导出', exact: true }).click();
  await page.getByRole('radio', { name: '当前页 · 5 条' }).check();
  await page.getByRole('button', { name: '生成 XLSX' }).click();
  await downloadAndCompare(page, { kind: 'audit', scope: 'b6c3-page', expected });
  await page.getByRole('dialog', { name: '导出当前列表' }).getByRole('button', { name: '关闭', exact: true }).click();
  await expect(page.getByRole('dialog', { name: '导出当前列表' })).not.toBeVisible();
  await list.locator(`tr[data-row-key="${f.attempt}"]`).getByRole('button', { name: '查看详情' }).click();
  await expect(
    page
      .getByRole('dialog', { name: '操作日志详情' })
      .locator('.ant-pro-descriptions')
      .getByText('RK-页面验收-1', { exact: true }),
  ).toBeVisible();
  expect(rawRequests).toHaveLength(0);
  await auditPageScreenshots(page, 'detail');
  await page.getByRole('dialog').getByText('原始数据', { exact: true }).click();
  await expect(page.getByTestId('audit-raw')).toContainText('[已隐藏]');
  await expect(page.getByTestId('audit-raw')).toContainText(f.trace);
  expect(rawRequests).toHaveLength(1);
  expect(await page.getByTestId('audit-raw').innerText()).not.toContain('SECRET-TOKEN');
  await page
    .getByRole('dialog')
    .locator('.ant-drawer-body')
    .evaluate((element) => {
      element.scrollTop = element.scrollHeight;
    });
  await auditPageScreenshots(page, 'raw');
  await page.keyboard.press('Escape');
  await page.getByText('时间线', { exact: true }).click();
  await expect(page.getByTestId('audit-timeline').locator('.ant-card')).toHaveCount(4);
  expect(await page.getByTestId('audit-timeline').innerText()).not.toMatch(/deleted-|trace|SECRET-/);
  await auditPageScreenshots(page, 'timeline');
  await page.getByText('列表', { exact: true }).click();
  await page.getByRole('button', { name: '失败数', exact: true }).click();
  await expect(list.locator('tbody tr[data-row-key]')).toHaveCount(1);
  await expect(page).toHaveURL(/result=failed/);
  await list.locator('.ant-table-body').evaluate((element) => {
    element.scrollLeft = element.scrollWidth;
  });
  await auditPageScreenshots(page, 'failed');
  console.log(
    'B6C3_PAGE outcomes=4 dangerous_catalog=orange raw_before=0 raw_after=1 deleted_links=0 screenshots=10 xlsx_cells=30 mismatch=0',
  );
});

test('B6c-3 audit filters persist in URL and saved view, only exact today is labelled today', async ({ page }) => {
  const f = await auditPageFixture(),
    today = shanghaiToday();
  const params = new URLSearchParams({
    keyword: f.marker,
    from: `${today}T00:00:00+08:00`,
    to: `${today}T23:59:59.999+08:00`,
  });
  await page.goto(`/audit?${params}`);
  await expect(page.getByTestId('audit-statistics')).toContainText('今日');
  await page.getByRole('button', { name: '高级筛选', exact: true }).click();
  await page.getByRole('dialog').getByLabel('结果', { exact: true }).click();
  await page.getByTitle('结果待核实', { exact: true }).click();
  await page.getByRole('button', { name: '应用筛选', exact: true }).click();
  await expect(page).toHaveURL(/result=unknown/);
  await expect(page.getByTestId('audit-list').locator('tbody tr[data-row-key]')).toHaveCount(1);
  await page.getByPlaceholder('视图名称').fill('本日待核实');
  await page.getByRole('button', { name: /保存视图/ }).click();
  await page.reload();
  await expect(page.getByTestId('audit-list').getByText('结果待核实', { exact: true })).toBeVisible();
  await expect(page.getByText('高级筛选 · 1', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: /重\s*置/ }).click();
  await expect(page.getByTestId('audit-statistics')).toContainText('当前筛选');
  await page.getByRole('combobox', { name: '已保存视图' }).click();
  await page.getByTitle('本日待核实', { exact: true }).click();
  await expect(page).toHaveURL(/result=unknown/);
  await expect(page.getByTestId('audit-statistics')).toContainText('今日');
  console.log('B6C3_FILTERS url=preserved saved_view=restored today=exact');
});

test('P22 分类条、操作人筛选与统计/导出/保存视图/默认视图使用同一服务端条件', async ({ page }) => {
  test.setTimeout(180000);
  const f = await auditPageFixture();
  const statValue = (label: string) =>
    page.getByTestId('audit-statistics').locator('.ant-card').filter({ hasText: label }).locator('strong');
  const rows = () => page.getByTestId('audit-list').locator('tbody tr[data-row-key]');
  // 第一段：22 条匹配记录、每页 20 条（最小合法页大小）；统计与总数仍按完整查询范围（服务端分类，不是本页本地过滤）。
  const cross = `P22-CROSS-${randomUUID().slice(0, 8)}`;
  const trace = randomUUID();
  const db = e2eDatabase();
  try {
    for (let index = 0; index < 22; index += 1) {
      const config = index === 21;
      await db.run(
        `INSERT INTO operation_log(action,target_kind,target_id,target_no,actor,trace_id,created_at,
          channel,result,effect_state,summary,before_json,after_json)
          VALUES(?,?,?,?,?,?,UTC_TIMESTAMP(3),'web','success','applied',?,?,?)`,
        [
          config ? 'catalog.publish' : 'inbound.confirm',
          config ? 'catalog' : 'inbound',
          `deleted-p22-${index}`,
          config ? 'CAT-P22-跨页' : `RK-P22-${index}`,
          cross,
          trace,
          'P22 跨页分类样本',
          JSON.stringify({ packages: 1 }),
          JSON.stringify({ packages: 1 }),
        ],
      );
    }
  } finally {
    await db.close();
  }
  await page.goto(`/audit?keyword=${encodeURIComponent(cross)}&pageSize=20`);
  await expect(rows()).toHaveCount(20);
  await expect(page.getByTestId('audit-list')).toContainText('查询结果 · 22 条');
  await expect(page.getByRole('tablist', { name: '操作分类' })).toBeVisible();
  await expect(page.getByRole('tab', { name: '全部', exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(statValue('记录数')).toHaveText('22');
  await page.getByRole('tab', { name: '配置变更', exact: true }).click();
  await expect(page).toHaveURL(/category=configuration/);
  await expect(rows()).toHaveCount(1);
  await expect(rows()).toContainText('发布条码目录');
  await expect(statValue('记录数')).toHaveText('1');
  expect(await page.locator('body').innerText()).not.toMatch(/\b(business|identity|configuration)\b/);
  await page.getByRole('tab', { name: '业务操作', exact: true }).click();
  await expect(page).toHaveURL(/category=business/);
  await expect(rows()).toHaveCount(20);
  await expect(page.getByTestId('audit-list')).toContainText('查询结果 · 21 条');
  await expect(statValue('记录数')).toHaveText('21');
  await page.getByRole('tab', { name: '账号与安全', exact: true }).click();
  await expect(page).toHaveURL(/category=identity/);
  await expect(rows()).toHaveCount(0);
  await expect(statValue('记录数')).toHaveText('0');
  await expect(
    page.getByTestId('audit-list').getByRole('status').filter({ hasText: '该时间范围内没有操作记录' }),
  ).toBeVisible();

  // 第二段：分类 + 操作人 AND 组合，列表/统计/导出/保存视图/默认视图同源。
  await page.goto(`/audit?keyword=${encodeURIComponent(f.marker)}`);
  await expect(rows()).toHaveCount(5);
  await page.getByRole('tab', { name: '业务操作', exact: true }).click();
  await expect(rows()).toHaveCount(4);
  await page.getByRole('button', { name: '高级筛选', exact: true }).click();
  await page.getByRole('dialog').getByLabel('操作人', { exact: true }).fill(f.marker);
  await page.getByRole('button', { name: '应用筛选', exact: true }).click();
  await expect(rows()).toHaveCount(4);
  await expect(statValue('记录数')).toHaveText('4');
  await expect(page.getByText(`操作人：${f.marker}`, { exact: true })).toBeVisible();
  await expect(page.getByText('高级筛选 · 1', { exact: true })).toBeVisible();
  await expect(page.getByText('分类：业务操作', { exact: true })).toBeVisible();
  expect(new URL(page.url()).searchParams.get('category')).toBe('business');
  expect(new URL(page.url()).searchParams.get('actor')).toBe(f.marker);

  // 时间线 + category/actor：对象选择与统计同源（4 条业务操作记录落在 3 个对象上）。
  await page.getByText('时间线', { exact: true }).click();
  const timeline = page.getByTestId('audit-timeline');
  await expect(timeline).toContainText('共 3 个对象');
  await expect(timeline.locator('.ant-card')).toHaveCount(3);
  await page.getByText('列表', { exact: true }).click();
  await expect(rows()).toHaveCount(4);

  // 导出携带同一 category/actor 条件。
  await page.getByRole('button', { name: '导出', exact: true }).click();
  await expect(page.getByRole('dialog', { name: '导出当前列表' })).toBeVisible();
  await page.getByRole('radio', { name: '当前页 · 4 条' }).check();
  const exportRequest = page.waitForRequest(
    (request) => request.method() === 'POST' && request.url().endsWith('/api/v1/web/exports'),
  );
  await page.getByRole('button', { name: '生成 XLSX', exact: true }).click();
  const sent = (await exportRequest).postDataJSON() as { query?: Record<string, string> };
  expect(sent.query).toMatchObject({ category: 'business', actor: f.marker, keyword: f.marker });
  await expect(page.getByRole('link', { name: '下载 XLSX' })).toBeVisible({ timeout: 60000 });
  await page.getByRole('dialog', { name: '导出当前列表' }).getByRole('button', { name: '关闭', exact: true }).click();
  await expect(page.getByRole('dialog', { name: '导出当前列表' })).not.toBeVisible();

  // 保存视图保存 category/actor；重置后从已保存视图恢复。
  await page.getByPlaceholder('视图名称').fill('业务操作与操作人');
  await page.getByRole('button', { name: /保存视图/ }).click();
  await page.getByRole('button', { name: /高级筛选 · 1/ }).click();
  await page.getByRole('dialog').getByLabel('操作人', { exact: true }).fill('不存在的操作人');
  await page.getByRole('button', { name: '应用筛选', exact: true }).click();
  await expect(rows()).toHaveCount(0);
  await expect(statValue('记录数')).toHaveText('0');
  await expect(page.getByText('操作人：不存在的操作人', { exact: true })).toBeVisible();
  await page
    .locator('.ant-tag')
    .filter({ hasText: '操作人：不存在的操作人' })
    .locator('.anticon-close')
    .click();
  await expect(rows()).toHaveCount(4);
  await expect(statValue('记录数')).toHaveText('4');
  expect(new URL(page.url()).searchParams.get('actor')).toBeNull();

  await page.getByRole('button', { name: /重\s*置/ }).click();
  await expect(page).not.toHaveURL(/category=/);
  await page.reload();
  await expect(rows().first()).toBeVisible();
  await page.getByRole('combobox', { name: '已保存视图' }).click();
  await page.getByTitle('业务操作与操作人', { exact: true }).click();
  await expect(page).toHaveURL(/category=business/);
  expect(new URL(page.url()).searchParams.get('actor')).toBe(f.marker);
  await expect(rows()).toHaveCount(4);
  await expect(statValue('记录数')).toHaveText('4');

  // 设为默认视图后进入 /audit（不带 URL 参数）仍应用 category/actor，且不把参数写回 URL。
  await page.getByRole('button', { name: '设为默认', exact: true }).click();
  await expect(page.getByText('已将「业务操作与操作人」设为默认视图', { exact: true })).toBeVisible();
  await page.goto('/audit');
  await expect(page.getByTestId('default-view-bar')).toBeVisible();
  await expect(page.getByTestId('default-view-name')).toHaveText('业务操作与操作人');
  await expect(rows()).toHaveCount(4);
  await expect(statValue('记录数')).toHaveText('4');
  expect(new URL(page.url()).search).toBe('');
  console.log('P22_AUDIT category=configuration|business|identity actor=marker export_query=aligned saved_view=restored default_view=applied');
});
