import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
const stripComments = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, '');

test('kubai-scrollbars 方案 A：共享 overlay 样式、覆盖清单与隐藏例外（取代 UI-CONSISTENCY 6px 原生条）', () => {
  const styles = read('../src/styles.css');
  const raw = read('../src/styles/scrollbar.css');
  const scrollbar = stripComments(raw);
  const selectors = read('../src/components/scrollbar-overlay/selectors.ts');
  const engine = read('../src/components/scrollbar-overlay/engine.ts');
  const component = read('../src/components/scrollbar-overlay/index.tsx');
  const app = read('../src/app.tsx');

  // 单一共享样式入口 + 单一全站控制器。
  assert.match(styles, /@import '\.\/styles\/scrollbar\.css';/);
  assert.match(app, /import \{ ScrollbarOverlay \} from '\.\/components\/scrollbar-overlay';/);
  assert.match(app, /<ScrollbarOverlay \/>/);
  assert.match(component, /new ScrollbarOverlayController\(window\)/);
  assert.match(component, /controller\.destroy\(\)/);
  assert.match(engine, /root\.setAttribute\('aria-hidden', 'true'\)/);
  assert.match(engine, /el\.setAttribute\('aria-hidden', 'true'\)/);
  assert.match(engine, /el\.tabIndex = -1/);

  // §1：只隐藏原生条，不给 ::-webkit-scrollbar 设宽；几何/动画/墨水值按批准方案。
  assert.match(scrollbar, /scrollbar-width:\s*none !important;/);
  assert.match(scrollbar, /::-webkit-scrollbar[\s\S]*?display:\s*none !important;/);
  assert.equal(/::-webkit-scrollbar[\s\S]{0,120}?(?:\bwidth\s*:|\bheight\s*:)/.test(scrollbar), false, 'no webkit bar sizing');
  assert.match(scrollbar, /--wms-scrollbar-hit-zone:\s*16px;/);
  assert.match(scrollbar, /--wms-scrollbar-thumb-rest:\s*4px;/);
  assert.match(scrollbar, /--wms-scrollbar-thumb-hover:\s*8px;/);
  assert.match(scrollbar, /--wms-scrollbar-edge-inset:\s*3px;/);
  assert.match(scrollbar, /--wms-scrollbar-menu-lane:\s*10px;/);
  assert.match(scrollbar, /--wms-scrollbar-fade:\s*200ms;/);
  assert.match(scrollbar, /--wms-scrollbar-motion:\s*150ms;/);
  assert.match(scrollbar, /--wms-scrollbar-ink:\s*var\(--wms-color-text\);/);
  assert.match(scrollbar, /--wms-scrollbar-stuck:\s*var\(--wms-color-border\);/);
  for (const alpha of ['6%', '30%', '40%', '50%', '60%']) {
    assert.match(scrollbar, new RegExp(`color-mix\\(in srgb, var\\(--wms-scrollbar-ink\\) ${alpha},`), alpha);
  }
  assert.match(scrollbar, /border-radius:\s*var\(--wms-radius-control\);/);
  assert.match(scrollbar, /padding-right:\s*var\(--wms-space-16\) !important;/);
  assert.match(scrollbar, /padding-right:\s*var\(--wms-scrollbar-menu-lane\) !important;/);
  assert.match(scrollbar, /\.wms-scrollbar\[data-visible='true'\]\s*\{\s*opacity:\s*1;/);
  assert.match(scrollbar, /data-stuck='true'[\s\S]*?background-color:\s*var\(--wms-scrollbar-stuck\);/);
  assert.match(scrollbar, /box-shadow:\s*0 0 0 2px var\(--wms-scrollbar-surface\);/);

  // §2/§3/§8 静态规则：发现探针、Always/When scrolling、sticky、forced-colors、reduced-motion。
  const probe = read('../src/components/scrollbar-overlay/probe.ts');
  const geometry = read('../src/components/scrollbar-overlay/geometry.ts');
  assert.match(probe, /overflow:scroll/);
  assert.match(probe, /offsetWidth - probe\.clientWidth/);
  assert.match(probe, /addEventListener\('resize'/);
  assert.match(probe, /addEventListener\('focus'/);
  assert.match(geometry, /thumbMin:\s*32/);
  assert.match(geometry, /thumbCap:\s*0\.4/);
  assert.match(geometry, /hideDelay:\s*800/);
  assert.match(geometry, /fadeDuration:\s*200/);
  assert.match(geometry, /pageRatio:\s*0\.9/);
  assert.match(geometry, /pageDuration:\s*260/);
  assert.match(geometry, /lengthEaseRate:\s*14/);
  assert.match(geometry, /Math\.exp\(-SCROLLBAR\.lengthEaseRate \* dt\)/);
  assert.match(geometry, /position: sticky|stickyHorizontalAnchor/);
  assert.match(scrollbar, /@media \(forced-colors: active\)[\s\S]*?scrollbar-width:\s*auto !important;/);
  assert.match(scrollbar, /@media \(forced-colors: active\)[\s\S]*?\.wms-scrollbar-root\s*\{\s*display:\s*none !important;/);
  assert.match(scrollbar, /@media \(prefers-reduced-motion: reduce\)[\s\S]*?transition:\s*none !important;/);
  assert.match(engine, /prefers-reduced-motion: reduce/);
  assert.match(engine, /pointerType === 'touch'/);

  // 覆盖清单：所有已盘点滚动区域都由共享控制器按明确选择器接入。
  for (const selector of [
    "'.ant-pro-sider .ant-layout-sider-children > div:has(> .ant-pro-sider-menu)'",
    "'.ant-menu-submenu-popup .ant-menu'",
    "'.ant-table-body'",
    "'.ant-table-content'",
    "'.receipt-table-scroll'",
    "'.p51-table-scroll'",
    "'.statement-table-scroll'",
    "'.period-list-body'",
    "'.piece-weight-groups'",
    "'.outbound-trip-list'",
    "'.ant-modal-body'",
    "'.ant-drawer-body'",
    "'.ant-modal-wrap'",
    "'.ant-select-dropdown .rc-virtual-list-holder'",
    "'.custom-field-options'",
    "'.ant-dropdown-menu'",
    "'.ant-picker-dropdown .ant-picker-time-panel-column'",
    "'.ant-pro-table-column-setting-list .ant-tree-list-holder'",
    "'.wms-print-template-list'",
    "'.an-calendar-wrap'",
    "'.stock-warehouse-facets'",
    "\"[data-testid='stock-selection-bar-wrap']\"",
    "'.wms-empty-state'",
    "\"[data-testid='stock-customer-image-canvas']\"",
    "'textarea'",
    "'.wb-vehicle-chips'",
  ]) {
    assert.equal(selectors.includes(selector), true, selector);
  }
  assert.match(selectors, /doc\.documentElement/);
  assert.match(engine, /classifyLane/);
  assert.match(engine, /isChipElement/);
  assert.match(engine, /isTextAreaElement/);
  assert.match(engine, /element\.dataset\.wmsScrollbar = ''/);
  assert.match(engine, /policy: chips \? 'interaction' : 'system'/);

  // 内联 overflow 容器仍使用既有稳定类名/测试标识，未改页面结构。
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

  // 不用 * 全站覆盖、不改变 overflow/滚动语义、不全局 overscroll-behavior、不使用 scrollbar-gutter。
  assert.equal(/(^|[\s,}])\*(?=[\s,{:]|$)/m.test(scrollbar), false);
  assert.equal(/\boverflow(?:-[xy])?\s*:/.test(scrollbar), false);
  assert.equal(/overscroll-behavior/.test(scrollbar), false);
  assert.equal(/scrollbar-gutter/.test(scrollbar), false);
  // 颜色/圆角/内边距只用 token；不出现裸色值或裸圆角/内边距。
  assert.equal(/#[0-9a-f]{3,8}\b/i.test(scrollbar), false);
  assert.equal(/\b(?:transparent|white|black|red|blue)\b/.test(scrollbar), false);
  assert.equal(/border-radius:\s+(?!var\()/.test(scrollbar), false);
  const withoutTokenLanes = scrollbar.replace(/padding-right:\s*var\([^)]+\)\s*!important;/g, '');
  assert.equal(/padding(?:-[a-z-]+)?\s*:/.test(withoutTokenLanes), false);

  // 工作台车辆 chips 保留原生隐藏，并改由控制器显示滚动/悬停/拖动薄条；不叠加第二套原生条。
  const workbench = read('../src/features/workbench/layout.css');
  assert.match(workbench, /\.wb-vehicle-chips\s*\{[\s\S]*?overflow-x:\s*auto;[\s\S]*?scrollbar-width:\s*none;/);
  assert.match(workbench, /\.wb-vehicle-chips::-webkit-scrollbar\s*\{\s*display:\s*none;\s*\}/);
  const sidebar = read('../src/components/sidebar-menu/style.css');
  assert.match(sidebar, /overscroll-behavior:\s*contain;/);
  assert.equal(scrollbar.includes('wb-vehicle-chips'), false);
  assert.equal(scrollbar.includes('ant-pro-sider-scroll'), false);
  assert.equal(scrollbar.includes('::-webkit-scrollbar-thumb'), false);
  assert.equal(scrollbar.includes('scrollbar-width: thin'), false);
  assert.equal(scrollbar.includes('--wms-scrollbar-size'), false);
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
