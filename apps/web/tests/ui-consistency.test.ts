import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
const stripComments = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, '');

test('UI-CONSISTENCY S：共享 6px/token 细滚动条覆盖约定容器且不破坏隐藏例外', () => {
  const styles = read('../src/styles.css');
  const raw = read('../src/styles/scrollbar.css');
  const scrollbar = stripComments(raw);

  // 单一共享入口：styles.css 引入，6px 与颜色/圆角只在入口以变量维护。
  assert.match(styles, /@import '\.\/styles\/scrollbar\.css';/);
  assert.match(scrollbar, /--wms-scrollbar-size:\s*6px;/);
  assert.match(scrollbar, /--wms-scrollbar-thumb:\s*var\(--wms-color-border\);/);
  assert.match(scrollbar, /--wms-scrollbar-thumb-hover:\s*var\(--wms-color-text-secondary\);/);
  assert.match(scrollbar, /width:\s*var\(--wms-scrollbar-size\);/);
  assert.match(scrollbar, /height:\s*var\(--wms-scrollbar-size\);/);
  assert.match(scrollbar, /background:\s*none;/);
  assert.match(scrollbar, /background-color:\s*var\(--wms-scrollbar-thumb\);/);
  assert.match(scrollbar, /border-radius:\s*var\(--wms-radius-control\);/);
  assert.match(scrollbar, /background-color:\s*var\(--wms-scrollbar-thumb-hover\);/);

  // 作用范围：页面主体、表格内部、侧栏真实滚动容器、Modal/Drawer 内容区、有独立滚动的浮层与页内内联滚动容器。
  for (const selector of [
    'html::-webkit-scrollbar',
    '.ant-table-body::-webkit-scrollbar',
    '.ant-table-content::-webkit-scrollbar',
    '.ant-pro-sider .ant-layout-sider-children > div:has(> .ant-pro-sider-menu)::-webkit-scrollbar',
    '.ant-modal-body::-webkit-scrollbar',
    '.ant-drawer-body::-webkit-scrollbar',
    '.ant-select-dropdown .rc-virtual-list-holder::-webkit-scrollbar',
    '.ant-picker-time-panel-column::-webkit-scrollbar',
    '.ant-dropdown-menu::-webkit-scrollbar',
    '.stock-warehouse-facets::-webkit-scrollbar',
    "[data-testid='stock-selection-bar-wrap']::-webkit-scrollbar",
    '.custom-field-options::-webkit-scrollbar',
    '.wms-empty-state::-webkit-scrollbar',
    "[data-testid='stock-customer-image-canvas']::-webkit-scrollbar",
  ]) {
    assert.equal(scrollbar.includes(selector), true, selector);
  }
  // 内联 overflow 容器使用既有稳定类名/测试标识纳入（无 * 通配）。
  const inlineContainers = read('../src/features/stock/query-warehouse-bar.tsx');
  assert.match(inlineContainers, /className="stock-warehouse-facets"/);
  const customFieldEditor = read('../src/features/master-data/custom-fields/custom-field-editor.tsx');
  assert.match(customFieldEditor, /className="custom-field-options"/);
  const emptyState = read('../src/components/ui/EmptyState.tsx');
  assert.match(emptyState, /className="wms-empty-state"/);
  const selectionBar = read('../src/features/stock/workspace.tsx');
  assert.match(selectionBar, /data-testid="stock-selection-bar-wrap"/);
  const customerImage = read('../src/features/stock/customer-image.tsx');
  assert.match(customerImage, /data-testid="stock-customer-image-canvas"/);

  // Chromium 121+ 的标准 scrollbar-color 会压过 ::-webkit-scrollbar；共享入口在 Chromium 作用域复位 antd 的继承/直设值。
  assert.match(scrollbar, /@supports selector\(::-webkit-scrollbar\)\s*\{/);
  // 切片边界使用 stripComments 后仍存在的下一个选择器标记，避免依赖被删除的注释。
  const resetStart = scrollbar.indexOf('@supports selector(::-webkit-scrollbar)');
  const resetEnd = scrollbar.indexOf('html::-webkit-scrollbar,', resetStart);
  assert.equal(resetStart >= 0 && resetEnd > resetStart, true, 'chromium reset block slice');
  const chromiumReset = scrollbar.slice(resetStart, resetEnd);
  for (const selector of [
    'html .ant-table-wrapper .ant-table',
    'html .ant-table-wrapper .ant-table-body',
    'html .ant-table-wrapper .ant-table-content',
    'html .ant-picker-dropdown .ant-picker-time-panel-column',
  ]) {
    assert.equal(chromiumReset.includes(selector), true, selector);
  }
  assert.match(chromiumReset, /scrollbar-color:\s*auto;/);
  assert.match(chromiumReset, /scrollbar-width:\s*auto;/);
  // Firefox 降级使用标准属性，但不覆盖 Chromium 的 6px webkit 规则；侧栏真实滚动容器同样获得细滚动条。
  assert.match(scrollbar, /@supports not selector\(::-webkit-scrollbar\)\s*\{/);
  assert.match(scrollbar, /scrollbar-width:\s*thin;/);
  assert.match(scrollbar, /scrollbar-color:\s*var\(--wms-scrollbar-thumb\) var\(--wms-scrollbar-track\);/);
  const firefoxFallback = scrollbar.slice(scrollbar.indexOf('@supports not selector(::-webkit-scrollbar)'));
  for (const selector of [
    '.ant-pro-sider .ant-layout-sider-children > div:has(> .ant-pro-sider-menu)',
    'html .ant-picker-dropdown .ant-picker-time-panel-column',
    '.stock-warehouse-facets',
    "[data-testid='stock-selection-bar-wrap']",
    '.custom-field-options',
    '.wms-empty-state',
    "[data-testid='stock-customer-image-canvas']",
  ]) {
    assert.equal(firefoxFallback.includes(selector), true, selector);
  }

  // 不用 * 全站覆盖、不改变 overflow/滚动语义、不全局 overscroll-behavior、不新增全局 scrollbar-gutter。
  assert.equal(/(^|[\s,}])\*(?=[\s,{:]|$)/m.test(scrollbar), false);
  assert.equal(/\boverflow(?:-[xy])?\s*:/.test(scrollbar), false);
  assert.equal(/overscroll-behavior/.test(scrollbar), false);
  assert.equal(/scrollbar-gutter/.test(scrollbar), false);
  // 颜色/圆角只用 token；不出现裸色值或裸圆角/内边距。
  assert.equal(/#[0-9a-f]{3,8}\b/i.test(scrollbar), false);
  assert.equal(/\b(?:transparent|white|black|red|blue)\b/.test(scrollbar), false);
  assert.equal(/border-radius:\s+(?!var\()/.test(scrollbar), false);
  assert.equal(/padding(?:-[a-z-]+)?\s*:/.test(scrollbar), false);

  // 刻意隐藏例外与侧栏既有规则保持：共享入口不覆盖它们。
  const workbench = read('../src/features/workbench/layout.css');
  assert.match(workbench, /\.wb-vehicle-chips\s*\{[\s\S]*?overflow-x:\s*auto;[\s\S]*?scrollbar-width:\s*none;/);
  assert.match(workbench, /\.wb-vehicle-chips::-webkit-scrollbar\s*\{\s*display:\s*none;\s*\}/);
  const sidebar = read('../src/components/sidebar-menu/style.css');
  assert.match(sidebar, /overscroll-behavior:\s*contain;/);
  assert.equal(scrollbar.includes('wb-vehicle-chips'), false);
  // 只给 .ant-pro-sider-menu 的真实父级滚动容器应用共享规则，不重复引入 ProComponents 自己的 .ant-pro-sider-scroll 规则。
  assert.equal(scrollbar.includes('ant-pro-sider-scroll'), false);
  const widthRule = scrollbar.slice(
    scrollbar.indexOf('html::-webkit-scrollbar,'),
    scrollbar.indexOf('width: var(--wms-scrollbar-size);'),
  );
  assert.equal(
    widthRule.includes('.ant-pro-sider .ant-layout-sider-children > div:has(> .ant-pro-sider-menu)::-webkit-scrollbar'),
    true,
  );
});

test('UI-CONSISTENCY T：纯文本仅真实截断提示；默认视图与纯图标按钮按场景提示', () => {
  const overflow = read('../src/components/OverflowText.tsx');
  // 截断测量、ResizeObserver 复核、hover/focus 与 Esc 关闭保持。
  assert.match(overflow, /element\.scrollWidth > width/);
  assert.match(overflow, /new ResizeObserver/);
  assert.match(overflow, /onMouseEnter/);
  assert.match(overflow, /onFocus/);
  assert.match(overflow, /event\.key === 'Escape'/);

  const bar = read('../src/components/BusinessList/default-view-bar.tsx');
  // 名称与提示条改为测量式：不再对名称/提示条始终弹 Tooltip，不使用原生 title。
  assert.equal(bar.includes('<Tooltip title={name}>'), false);
  assert.equal(bar.includes('<Tooltip title={text}>'), false);
  assert.equal(/<span[^>]*data-testid="default-view-name"/.test(bar), false);
  assert.match(bar, /<OverflowText text=\{name\} testId="default-view-name"/);
  assert.match(bar, /<OverflowText text=\{text\}/);
  assert.match(bar, /data-testid="default-view-bar"/);
  assert.match(bar, /data-testid="default-view-notice"/);
  assert.match(bar, /role="status"/);
  // 清除按钮 Tooltip 与 aria-label 一致，保留「查看全部」；hover + focus 触发（F-02）。
  assert.match(bar, /<Tooltip title=\{viewCopy\.clearFilter\} trigger=\{\['hover', 'focus'\]\}>/);
  assert.match(bar, /aria-label=\{viewCopy\.clearFilter\}/);
  assert.match(bar, /\{viewCopy\.viewAll\}/);

  // F-01：报表工具条「当前：…/默认：…」名称改为测量式 OverflowText，移除始终提示的 Tooltip 包裹。
  const reportViewMenu = read('../src/features/reports/report-view-menu.tsx');
  assert.equal(reportViewMenu.includes('Tooltip'), false);
  assert.equal(reportViewMenu.includes(`当前视图：`), false);
  assert.equal(reportViewMenu.includes('默认视图：'), false);
  assert.match(reportViewMenu, /data-testid="report-view-current"/);
  assert.match(reportViewMenu, /data-testid="report-view-default"/);
  assert.match(reportViewMenu, /<OverflowText[\s\S]*?text=\{`当前：\$\{currentName \?\? text\.all\}`\}/);
  assert.match(reportViewMenu, /<OverflowText[\s\S]*?text=\{`默认：\$\{defaultName\}`\}/);
  assert.match(reportViewMenu, /className="report-view-state-name"/);

  // F-02：owner-capability 上移/下移按钮改 HintIconButton（禁用时可聚焦外层、文案取 aria-label）。
  const sections = read('../src/features/master-data/owner-capability/sections.tsx');
  assert.equal(sections.includes('<Tooltip title={copy.moveUp}'), false);
  assert.equal(sections.includes('<Tooltip title={copy.moveDown}'), false);
  assert.equal(sections.includes('Tooltip'), false);
  assert.match(sections, /<HintIconButton[\s\S]*?aria-label=\{`\$\{field\.label\} · \$\{copy\.moveUp\}`\}/);
  assert.match(sections, /<HintIconButton[\s\S]*?aria-label=\{`\$\{field\.label\} · \$\{copy\.moveDown\}`\}/);

  // 已知缺口：库存概览/商品/仓库详情刷新按钮改为 HintIconButton（Tooltip 文案取 aria-label）。
  for (const [file, label] of [
    ['../src/features/stock/overview-page.tsx', 'overviewCopy.refresh'],
    ['../src/features/stock/product-detail-page.tsx', 'stockDetailCopy.refresh'],
    ['../src/features/stock/warehouse-detail-page.tsx', 'stockDetailCopy.refresh'],
  ] as const) {
    const source = read(file);
    assert.equal(source.includes('HintIconButton'), true, file);
    assert.equal(source.includes(`aria-label={${label}}`), true, file);
    assert.equal(new RegExp(`<HintIconButton[\\s\\S]*?aria-label=\\{${label.replace('.', '\\.')}\\}`).test(source), true, file);
    assert.equal(/<Button[^>]*aria-label=\{.*refresh\}/.test(source), false, file);
  }
  // 仓库详情商品搜索按钮：Input.Search 克隆 antd Button，Tooltip 挂在按钮图标上，文案与 aria-label 一致。
  const filters = read('../src/features/stock/warehouse-detail-filters.tsx');
  assert.equal((filters.match(/productSearchAction/g) ?? []).length, 2);
  assert.match(filters, /title=\{stockDetailCopy\.productSearchAction\}/);
  assert.match(filters, /aria-label=\{stockDetailCopy\.productSearchAction\}/);
  assert.match(filters, /onFocus=\{\(\) => setSearchHint\(true\)\}/);
  assert.match(filters, /event\.key === 'Escape'/);

  // 其余纯图标按钮（更多/保存视图/删除/分页/清除默认）补 Tooltip 且不改可访问名。
  const stockColumns = read('../src/features/stock/list-columns.tsx');
  assert.match(stockColumns, /<Tooltip title=\{stockPageCopy\.actionMore\}/);
  assert.match(stockColumns, /aria-label=\{stockPageCopy\.actionMore\}/);
  const workspace = read('../src/features/stock/workspace.tsx');
  assert.match(workspace, /<Tooltip title="保存视图"/);
  assert.match(workspace, /aria-label="保存视图"/);
  for (const [file, marker] of [
    ['../src/features/document-lines/piece-weights-field.tsx', 'aria-label={copy.removeGroup('],
    ['../src/features/master-data/custom-fields/custom-field-editor.tsx', 'aria-label={`${copy.removeOption}'],
    ['../src/features/master-data/owner-capability/sections.tsx', 'aria-label={copy.removeOverride}'],
    ['../src/features/master-data/select-footer.tsx', 'aria-label={text.previous}'],
    ['../src/features/reports/report-view-menu.tsx', 'aria-label={text.clearFilter}'],
    ['../src/features/stock/bucket-switch/candidate-editor.tsx', 'aria-label={t.removeCandidate}'],
  ] as const) {
    const source = read(file);
    assert.equal(source.includes('HintIconButton'), true, file);
    const index = source.indexOf(marker);
    assert.equal(index >= 0, true, `${file} ${marker}`);
    assert.equal(source.slice(Math.max(0, index - 400), index).includes('<HintIconButton'), true, `${file} ${marker}`);
  }

  // 自定义/保留纯文本列：仅对纯文本截断复用 OverflowText，不改列定义与列宽。
  const inboundColumns = read('../src/features/inbound/list-columns.tsx');
  assert.match(inboundColumns, /render: \(_, row\) => <OverflowText text=\{listMinute\(row\.createdAt\)\} \/>/);
  const outboundColumns = read('../src/features/outbound/list-columns.tsx');
  assert.match(outboundColumns, /render: \(_, row\) => <OverflowText text=\{listMinute\(row\.createdAt\)\} \/>/);
  assert.match(outboundColumns, /<OverflowText text=\{matchedSummary\(row\.matchedLines\)\} \/>/);
  const reportColumns = read('../src/features/reports/columns.tsx');
  assert.match(reportColumns, /<OverflowText text=\{row\.countDate\} \/>/);
  assert.match(reportColumns, /<OverflowText text=\{value\('countKindLabel', row\)\} \/>/);
  assert.match(reportColumns, /<OverflowText text=\{value\('createdAt', row\)\} \/>/);
  // 状态/业务说明列不被误改为纯文本截断提示（保留组件与说明 Tooltip）。
  assert.match(inboundColumns, /render: \(_, row\) => <InboundOriginalStatus status=\{row\.status\} \/>/);
  assert.match(inboundColumns, /render: \(_, row\) => <InboundPostingStatus postingState=\{row\.postingState\} \/>/);
  assert.match(outboundColumns, /render: \(_, row\) => <OutboundStatusCell row=\{row\} hint=\{tripHints\.get\(row\.id\)\} \/>/);
});
