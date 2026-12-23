import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createElement, type ReactNode } from 'react';
import { Button, Tag, Typography } from 'antd';
import { viewCopy } from '../src/components/BusinessList/view-copy';
import {
  planRenameView,
  planSaveView,
  validateViewName,
  viewNameErrorMessage,
} from '../src/components/BusinessList/view-rules';
import { hintChildFocusable, hintChildLabel, hintTooltipNeedsWrapper } from '../src/components/hint-tooltip-model';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

const existing = ['常用', '待核对'];

test('OVR-3 保存规则：trim 后空/「全部」拒绝，新名创建，当前视图原地更新，他人视图需点名覆盖确认', () => {
  assert.deepEqual(validateViewName(' 常用 '), { ok: true, name: '常用' });
  assert.deepEqual(planSaveView('', existing), { kind: 'invalid', issue: 'empty', name: '' });
  assert.deepEqual(planSaveView('   ', existing), { kind: 'invalid', issue: 'empty', name: '' });
  assert.deepEqual(planSaveView(' 全部 ', existing), { kind: 'invalid', issue: 'reserved', name: '全部' });
  assert.deepEqual(planSaveView('全部', ['全部']), { kind: 'invalid', issue: 'reserved', name: '全部' });

  assert.deepEqual(planSaveView(' 新视图 ', existing), { kind: 'create', name: '新视图' });
  assert.deepEqual(planSaveView('全新', existing, '常用'), { kind: 'create', name: '全新' });

  // 名称 == 当前选中/正在使用的视图：原地更新，不弹覆盖确认。
  assert.deepEqual(planSaveView(' 常用 ', existing, '常用'), { kind: 'update', name: '常用' });
  assert.deepEqual(planSaveView('待核对', existing, '待核对'), { kind: 'update', name: '待核对' });

  // 命中另一个已有视图：必须先确认覆盖（点名目标视图由 viewCopy.overwriteConfirm 提供）。
  assert.deepEqual(planSaveView(' 待核对 ', existing, '常用'), { kind: 'overwrite', name: '待核对' });
  assert.deepEqual(planSaveView('待核对', existing), { kind: 'overwrite', name: '待核对' });
  // 当前视图指向的值不在已有列表中（失效/重建）时不能当作原地更新，按新名创建。
  assert.deepEqual(planSaveView('当前', existing, '当前'), { kind: 'create', name: '当前' });
});

test('OVR-3 重命名规则：名称不变 noop，空/「全部」非法，重名严格拒绝（不提供覆盖），合法新名 trim 后生效', () => {
  assert.deepEqual(planRenameView(' 常用 ', '常用', existing), { kind: 'noop' });
  assert.deepEqual(planRenameView('', '常用', existing), { kind: 'invalid', issue: 'empty', name: '' });
  assert.deepEqual(planRenameView('  ', '常用', existing), { kind: 'invalid', issue: 'empty', name: '' });
  assert.deepEqual(planRenameView(' 全部', '常用', existing), { kind: 'invalid', issue: 'reserved', name: '全部' });
  assert.deepEqual(planRenameView('待核对', '常用', existing), { kind: 'duplicate', name: '待核对' });
  assert.deepEqual(planRenameView(' 待核对 ', '常用', existing), { kind: 'duplicate', name: '待核对' });
  assert.deepEqual(planRenameView(' 新名称 ', '常用', existing), { kind: 'rename', name: '新名称' });
  assert.deepEqual(planRenameView('新名称', '常用', existing), { kind: 'rename', name: '新名称' });
});

test('OVR-3 共享文案：覆盖确认点名目标视图 + 动作词，重名/非法/删除文案保持既有风格', () => {
  assert.equal(viewCopy.overwriteConfirm('待核对'), '已存在名为「待核对」的视图，是否覆盖？');
  assert.equal(viewCopy.overwriteButton, '覆盖');
  assert.equal(viewCopy.cancel, '取消');
  assert.equal(viewCopy.confirmDelete, '删除此保存视图？');
  assert.equal(viewCopy.remove, '删除');
  assert.equal(viewCopy.duplicate, '此视图名称已存在，请换一个名称。');
  assert.equal(viewCopy.invalid, '请输入非空名称，不能使用「全部」。');
  assert.equal(viewNameErrorMessage('empty'), viewCopy.invalid);
  assert.equal(viewNameErrorMessage('reserved'), viewCopy.invalid);
});

function UnknownWidget(_props: { disabled?: boolean; tabIndex?: number; 'aria-label'?: string; children?: ReactNode }) {
  return null;
}

test('P0-7 hint-tooltip-model（含 t17 F-01）：disabled Button / 无 tabIndex 非交互 span / Tag 等自定义组件需可聚焦外层；已可聚焦控件不重复包装', () => {
  const disabledButton = createElement('button', { disabled: true }, '删除');
  assert.equal(hintChildFocusable(disabledButton), false);
  assert.equal(hintTooltipNeedsWrapper(disabledButton), true);
  assert.equal(hintTooltipNeedsWrapper(createElement('button', null, '确定')), false);

  const plainSpan = createElement('span', null, '统计口径');
  assert.equal(hintTooltipNeedsWrapper(plainSpan), true);
  assert.equal(hintTooltipNeedsWrapper(createElement('span', { tabIndex: 0 }, '可聚焦')), false);
  assert.equal(hintTooltipNeedsWrapper(createElement('span', { tabIndex: -1 }, '不可 Tab')), true);

  assert.equal(hintTooltipNeedsWrapper(createElement('a', { href: '#detail' }, '查看')), false);
  assert.equal(hintTooltipNeedsWrapper(createElement('a', null, '无链接')), true);
  assert.equal(hintTooltipNeedsWrapper(createElement('input', null)), false);

  // F-01（O6）：非原生自定义组件默认需要包装（antd Tag / Typography.Text / 未知组件不再被误判为可聚焦）。
  const tag = createElement(Tag, { color: 'warning' }, '待定价');
  assert.equal(hintChildFocusable(tag), false);
  assert.equal(hintTooltipNeedsWrapper(tag), true);
  assert.equal(hintTooltipNeedsWrapper(createElement(Typography.Text, { ellipsis: true }, '文件名.csv')), true);
  assert.equal(hintTooltipNeedsWrapper(createElement(UnknownWidget, null, '可用')), true);
  assert.equal(hintTooltipNeedsWrapper(createElement(UnknownWidget, { disabled: true }, '禁用')), true);
  assert.equal(hintTooltipNeedsWrapper(createElement(UnknownWidget, { 'aria-label': '刷新' })), true);
  // 显式 tabIndex>=0（如带 tabIndex 的 Tag/自定义组件）视为明确可聚焦，不重复包。
  assert.equal(hintTooltipNeedsWrapper(createElement(UnknownWidget, { tabIndex: 0 }, '显式可聚焦')), false);
  assert.equal(hintTooltipNeedsWrapper(createElement(Tag, { tabIndex: 0 }, '可聚焦标签')), false);
  // 已可聚焦的 antd 交互控件：可用时不包，disabled 时包。
  assert.equal(hintTooltipNeedsWrapper(createElement(Button, null, '确定')), false);
  assert.equal(hintTooltipNeedsWrapper(createElement(Button, { 'aria-label': '刷新' })), false);
  assert.equal(hintTooltipNeedsWrapper(createElement(Button, { disabled: true }, '导出')), true);
  // 链接类自定义组件：带 to（Umi/react-router Link）或 href（Typography.Link 等）明确可聚焦；不带则需包装。
  function RouterLink(_props: { to?: string; children?: ReactNode }) {
    return null;
  }
  assert.equal(hintTooltipNeedsWrapper(createElement(RouterLink, { to: '/statements' }, '查看')), false);
  assert.equal(hintTooltipNeedsWrapper(createElement(RouterLink, null, '无目标')), true);
  assert.equal(hintTooltipNeedsWrapper(createElement(Typography.Link, { href: '/x' }, '链接')), false);
  assert.equal(hintTooltipNeedsWrapper(createElement(Typography.Link, null, '无链接')), true);

  assert.equal(hintTooltipNeedsWrapper('纯文本'), true);
  assert.equal(hintTooltipNeedsWrapper(null), true);

  // 可聚焦外层的可读名称：优先 aria-label，其次可见文本。
  assert.equal(hintChildLabel(disabledButton), '删除');
  assert.equal(
    hintChildLabel(createElement('button', { disabled: true, 'aria-label': '移除第 1 行' }, 'x')),
    '移除第 1 行',
  );
  assert.equal(hintChildLabel(createElement(UnknownWidget, { 'aria-label': '刷新' })), '刷新');
  assert.equal(hintChildLabel(createElement('span', null, '说明文字')), '说明文字');
  // F-01：Tag 文本可读（自动外层 aria-label=待定价）。
  assert.equal(hintChildLabel(tag), '待定价');
  assert.equal(hintChildLabel(createElement(Typography.Text, { ellipsis: true }, '文件名.csv')), '文件名.csv');

  // F-02（O6）：child 为含元素子节点的 span/Tag 时递归提取内部可见文本作为可读 aria-label。
  assert.equal(hintChildLabel(createElement('span', null, createElement(Tag, { color: 'warning' }, '待定价'))), '待定价');
  assert.equal(
    hintChildLabel(
      createElement(
        'span',
        null,
        createElement('span', { 'aria-hidden': true }, 'icon'),
        ' 待',
        createElement('b', null, '定价'),
        ' ',
      ),
    ),
    '待定价',
  );
  // 根元素自身 aria-label 优先；嵌套元素的 aria-label 不替代可见文本（嵌套只收集可见文本）。
  assert.equal(hintChildLabel(createElement(Tag, { 'aria-label': '可读标签' }, '待定价')), '可读标签');
  assert.equal(
    hintChildLabel(createElement('span', null, createElement(Tag, { 'aria-label': '嵌套标签' }, '待定价'))),
    '待定价',
  );
  // 嵌套装饰/图标 aria-label 不与可见文本重复；仅含装饰内容时无文本（由调用方 wrapperLabel 提供）。
  assert.equal(
    hintChildLabel(createElement(Tag, null, createElement('span', { 'aria-label': '图标' }), '待定价')),
    '待定价',
  );
  assert.equal(hintChildLabel(createElement('span', null, createElement('span', { 'aria-hidden': true }, '装饰'))), undefined);
  assert.equal(hintChildLabel(null), undefined);
});

test('OVR-3 三处视图入口共用同一规则/覆盖确认 helper；删除统一 Popconfirm，重命名仍 Dialog', () => {
  const toolbar = read('../src/components/BusinessList/list-view-toolbar.tsx');
  const documentMenu = read('../src/components/BusinessList/document-view-menu.tsx');
  const reportMenu = read('../src/features/reports/report-view-menu.tsx');
  for (const [file, source] of [
    ['list-view-toolbar', toolbar],
    ['document-view-menu', documentMenu],
    ['report-view-menu', reportMenu],
  ] as const) {
    assert.equal(source.includes('planSaveView('), true, `${file} planSaveView`);
    assert.equal(source.includes('planRenameView('), true, `${file} planRenameView`);
    assert.equal(source.includes('confirmViewOverwrite('), true, `${file} confirmViewOverwrite`);
    assert.equal(source.includes('viewNameErrorMessage('), true, `${file} viewNameErrorMessage`);
    assert.equal(source.includes('<Popconfirm'), true, `${file} Popconfirm`);
    assert.equal(source.includes('okText={text.remove}'), true, `${file} 删除动作词`);
    assert.equal(source.includes('okButtonProps={{ danger: true }}'), true, `${file} 删除危险样式`);
    assert.equal(source.includes('description='), true, `${file} 删除确认显示视图名`);
    assert.equal(source.includes('onConfirm={'), true, `${file} 删除确认回调`);
    // 删除不再走 Modal 的 delete 分支；重命名仍是 Dialog。
    assert.equal(source.includes("dialog === 'delete'"), false, `${file} 无 delete Modal 分支`);
    assert.equal(source.includes('text.rename'), true, `${file} 重命名 Dialog 标题`);
  }
  // 重命名对话框仍使用 Modal + 严格重名提示（不提供覆盖）。
  assert.equal(toolbar.includes('<Modal'), true);
  assert.equal(documentMenu.includes('<Modal'), true);
  assert.equal(reportMenu.includes('<Modal'), true);
  assert.equal(documentMenu.includes("type Dialog = 'save' | 'copy' | 'rename'"), true);
  assert.equal(reportMenu.includes("type Dialog = 'save' | 'rename'"), true);
  // report-view-menu 补齐原本缺失的重名校验。
  assert.equal(reportMenu.includes("plan.kind === 'duplicate'"), true);
  assert.equal(reportMenu.includes('text.duplicate'), true);
  // 三处都从共享文案读取覆盖确认按钮/标题（不各自硬编码）。
  for (const [file, source] of [
    ['list-view-toolbar', toolbar],
    ['document-view-menu', documentMenu],
    ['report-view-menu', reportMenu],
  ] as const) {
    assert.equal(source.includes('已存在名为'), false, `${file} 覆盖文案集中在 view-copy`);
  }
  const overwrite = read('../src/components/BusinessList/view-overwrite.ts');
  assert.equal(overwrite.includes('viewCopy.overwriteConfirm(name)'), true);
  assert.equal(overwrite.includes('okText: viewCopy.overwriteButton'), true);
  assert.equal(overwrite.includes('modal.confirm('), true);
  assert.equal(overwrite.includes('onOk: onOverwrite'), true);
});

test('P0-7 共享包装：HintIconButton 委托 HintTooltip；默认 hover+focus、可聚焦外层无 role=button', () => {
  const wrapper = read('../src/components/HintTooltip.tsx');
  const icon = read('../src/components/HintIconButton.tsx');
  assert.equal(wrapper.includes("trigger = ['hover', 'focus']"), true);
  assert.equal(wrapper.includes('tabIndex: 0'), true);
  assert.equal(wrapper.includes('role="button"'), false);
  assert.equal(wrapper.includes("data-hint-focusable"), true);
  assert.equal(wrapper.includes('hintTooltipNeedsWrapper(children)'), true);
  assert.equal(wrapper.includes("'aria-label': wrapperLabel ?? hintChildLabel(children)"), true);
  assert.equal(icon.includes('HintTooltip'), true);
  assert.equal(icon.includes('trigger={'), false);
  assert.equal(icon.includes('tabIndex={'), false);
  // 纯文本/装饰性 Tooltip 不机械改：默认视图名称仍为测量式 OverflowText（非 Tooltip）。
  const bar = read('../src/components/BusinessList/default-view-bar.tsx');
  assert.equal(bar.includes('<OverflowText text={name} testId="default-view-name"'), true);
  assert.equal(bar.includes('<Tooltip title={name}>'), false);
});
