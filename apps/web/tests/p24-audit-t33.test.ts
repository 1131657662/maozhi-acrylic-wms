import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { catalogTemplateCopy } from '../src/features/catalog/manage-copy';

const source = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

test('P-01：1280 及以下管理页用顶部紧凑章节导航，1440 保留左侧导航；概览管理态收紧', () => {
  const manage = source('../src/features/catalog/manage-page.tsx');
  assert.equal(manage.includes("const COMPACT_NAV_QUERY = '(max-width: 1280px)';"), true);
  assert.equal(manage.includes('window.matchMedia(COMPACT_NAV_QUERY)'), true);
  assert.equal(manage.includes("tabPlacement={compact ? 'top' : 'start'}"), true);
  assert.equal(manage.includes('Grid.useBreakpoint'), false);
  assert.equal(manage.includes('{!compact && ('), true);
  assert.equal(manage.includes("size={compact ? 'small' : 'middle'}"), true);
  assert.equal(manage.includes('size={compact ? spacing[8] : spacing[16]}'), true);
  const page = source('../src/features/catalog/page.tsx');
  assert.equal(page.includes('compact={manageOpen}'), true);
  const overview = source('../src/features/catalog/overview.tsx');
  assert.equal(overview.includes('{!current && !compact && ('), true);
  assert.equal(overview.includes('{current?.entryCount === 0 && !compact && ('), true);
});

test('P-01：组表取消固定操作列覆盖，目标列 300 宽完整可见，1280/1440 表格最小宽 880 不强制横滚', () => {
  const groups = source('../src/features/catalog/groups-section.tsx');
  assert.equal(groups.includes("fixed: 'right'"), false);
  assert.equal(groups.includes('scroll={{ x: 880 }}'), true);
  assert.equal(groups.includes('columnWidth: 48'), true);
  // 列宽：选择 48 + 来源 240 + 条码 64 + 状态 132 + 目标 300 + 操作 96 = 880。
  for (const marker of ['width: 240', 'width: 64', 'width: 132', 'width: 300', 'width: 96']) {
    assert.equal(groups.includes(marker), true, marker);
  }
  // 操作列不再 fixed，改为窄列纵向按钮（保留“对应商品/修改对应”“查看详情”可访问名）。
  const actionStart = groups.indexOf("title: copy.action");
  const actionBlock = groups.slice(actionStart, groups.indexOf('  ];', actionStart));
  assert.equal(actionBlock.includes('fixed:'), false);
  assert.equal(actionBlock.includes('copy.remap : copy.map'), true);
  assert.equal(actionBlock.includes('copy.detail'), true);
  // 目标列展示完整品名/规格/系统商品编码（003 可见），不被覆盖。
  const targetStart = groups.indexOf("title: copy.target");
  const targetBlock = groups.slice(targetStart, actionStart);
  assert.equal(targetBlock.includes('productLabel(row.product)'), true);
  assert.equal(targetBlock.includes('productLabel(item)'), true);
  // 重复的说明 Alert 已移除（仅保留顶部 Typography 提示），降低首屏占用。
  assert.equal((groups.match(/<Alert type="info" showIcon title=\{copy\.hint\} \/>/g) ?? []).length, 0);
  // 筛选仍在顶部 wrap 工具条，1280 不缩字号/不隐藏关键字段。
  assert.equal(groups.includes('<Space wrap size={spacing[8]} style={{ width: \'100%\' }}>'), true);
  assert.equal(groups.includes('{copy.hintShort}'), true);
});

test('P-02：模板校验后“应用通过项”为唯一 primary，“预览检查”降为 default，无通过项禁用应用', () => {
  const template = source('../src/features/catalog/template-section.tsx');
  const primaries = template.match(/type="primary"/g) ?? [];
  assert.equal(primaries.length, 1);
  const primaryIndex = template.indexOf('type="primary"');
  const applyIndex = template.indexOf('{copy.templateApply}', primaryIndex);
  assert.ok(primaryIndex > 0);
  assert.ok(applyIndex > primaryIndex);
  assert.ok(applyIndex - primaryIndex < 400);
  const validateIndex = template.indexOf('{copy.templateValidate}');
  const validateBlock = template.slice(template.lastIndexOf('<Button', validateIndex), validateIndex);
  assert.equal(validateBlock.includes('type="primary"'), false);
  assert.equal(template.includes('disabled={!canApply || apply.isPending || stale}'), true);
});

test('P-03：模板上下文只显示货主名称与中文核对状态，不显示 owner code/sha/模板机器版本', () => {
  const template = source('../src/features/catalog/template-section.tsx');
  assert.equal(template.includes('maskDigest'), false);
  assert.equal(template.includes('}`}${ownerCode}`'), false);
  assert.equal(template.includes('：${ownerCode}'), false);
  assert.equal(template.includes('template.templateVersion}'), false);
  assert.equal(template.includes('sourceSnapshotSha256}'), false);
  assert.equal(template.includes('sourceKeyDefSha256}'), false);
  assert.equal(template.includes('ownerName?.trim() || copy.templateOwnerFallback'), true);
  assert.equal(template.includes('`${copy.templateContextSnapshot}：${contextState(snapshotSame)}`'), true);
  assert.equal(template.includes('`${copy.templateContextKeyDef}：${contextState(keyDefSame)}`'), true);
  assert.equal(template.includes('`${copy.templateContextVersion}：${contextState(versionSame)}`'), true);
  assert.equal(template.includes('templateStatePending'), true);
  assert.equal(catalogTemplateCopy.templateStateChecked, '已核对');
  assert.equal(catalogTemplateCopy.templateStateChanged, '已变化');
  assert.equal(catalogTemplateCopy.templateStatePending, '待预览核对');
  assert.equal(catalogTemplateCopy.templateOwnerFallback, '当前货主');
  assert.equal(catalogTemplateCopy.templateContextOwner, '货主');
  const manage = source('../src/features/catalog/manage-page.tsx');
  assert.equal(manage.includes('ownerName={ownerName}'), true);
  // 模板错误/冲突预览仍不渲染哈希/内部键：target 仅业务字段。
  assert.equal(template.includes('row.sourceKeySha256'), false);
  assert.equal(template.includes('row.newKey'), false);
});
