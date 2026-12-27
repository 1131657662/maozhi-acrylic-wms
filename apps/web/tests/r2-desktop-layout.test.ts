import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  computeTableBodyHeight,
  TABLE_AUDIT_MIN_ROWS,
  TABLE_BOTTOM_GAP,
  TABLE_FIT_MIN_ROWS,
  TABLE_INITIAL_BODY_HEIGHT,
  TABLE_MIN_BODY_ROWS,
  TABLE_REPORT_MIN_ROWS,
  TABLE_ROW_HEIGHT_FALLBACK,
  TABLE_STOCK_MIN_ROWS,
  tableMinRowsFor,
  type TableHeightInput,
} from '../src/components/BusinessList/use-table-height';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
const tableSource = read('../src/components/BusinessList/table.tsx');
const styleSource = read('../src/components/BusinessList/style.css');
const hookSource = read('../src/components/BusinessList/use-table-height.ts');

/**
 * R1 合并后（6c74d988 + 共享 worktree 基线）在 W1A 实测的页面几何夹具：
 * 表体顶边（=首行顶边）与表底实际占高（表体底边到分页底边，含合计/间距/分页）。
 * 仅作单元测试输入，不是实现常数。
 */
const inboundAt = (viewportHeight: number): TableHeightInput => ({
  viewportHeight,
  bodyTop: 422,
  footerHeight: 87,
  rowHeight: 44,
  scrollbarHeight: 0,
  loadedRows: 50,
});
const outboundAt = (viewportHeight: number): TableHeightInput => ({
  viewportHeight,
  bodyTop: 424,
  footerHeight: 40,
  rowHeight: 44,
  scrollbarHeight: 0,
  loadedRows: 50,
});
const pagerBottom = (input: TableHeightInput, height: number) => input.bodyTop + height + input.footerHeight;

test('R2/U-10 V01：高屏不再受 480 限制，表体按完整行扩展且分页保留必要底边距', () => {
  for (const [viewportHeight, expectedRows] of [
    [1271, 16],
    [1305, 17],
  ] as const) {
    const input = inboundAt(viewportHeight);
    const result = computeTableBodyHeight(input);
    assert.equal(result.rows, expectedRows, `viewport ${viewportHeight}`);
    assert.ok(result.maxHeight > 480, 'long list must grow beyond the old 480 cap');
    assert.equal(result.maxHeight % input.rowHeight, 0, 'whole rows only');
    assert.ok(
      pagerBottom(input, result.maxHeight) <= viewportHeight - TABLE_BOTTOM_GAP,
      `pager stays inside the viewport with bottom gap at ${viewportHeight}`,
    );
  }
});

test('R2/U-10 V02：1920×911 参考视口与 1920×945 实测内容区下分页/横滚入口首屏完整可见', () => {
  for (const [input, viewportHeight] of [
    [inboundAt(911), 911],
    [outboundAt(911), 911],
    [inboundAt(945), 945],
  ] as const) {
    const result = computeTableBodyHeight(input);
    assert.ok(result.rows >= TABLE_FIT_MIN_ROWS);
    const bottom = pagerBottom(input, result.maxHeight);
    assert.ok(bottom <= viewportHeight - TABLE_BOTTOM_GAP, `pager must keep the bottom gap at ${viewportHeight}`);
    assert.equal(result.maxHeight % input.rowHeight, 0);
  }
  const inbound911 = computeTableBodyHeight(inboundAt(911));
  assert.equal(inbound911.rows, 8, 'inbound 911 keeps 8 complete rows and a real bottom margin');
  assert.equal(pagerBottom(inboundAt(911), inbound911.maxHeight), 861);
  const outbound911 = computeTableBodyHeight(outboundAt(911));
  assert.equal(outbound911.rows, 9);
  assert.equal(pagerBottom(outboundAt(911), outbound911.maxHeight), 860);
  const inbound945 = computeTableBodyHeight(inboundAt(945));
  assert.equal(inbound945.rows, 9);
  assert.equal(pagerBottom(inboundAt(945), inbound945.maxHeight), 905);
});

test('R2/U-10 V02 兼容：1280×800/1536×695 保留可见完整行数，页面滚动可达且分页溢出收敛', () => {
  for (const [viewportHeight, bodyTop, footerHeight, expectedRows, baselineOverflow] of [
    [800, 462, 87, 7, 189],
    [695, 422, 87, 6, 254],
  ] as const) {
    const input = { ...inboundAt(viewportHeight), bodyTop, footerHeight };
    const result = computeTableBodyHeight(input);
    assert.equal(result.rows, expectedRows, 'small viewport keeps the stable minimum rows');
    assert.equal(result.maxHeight, expectedRows * input.rowHeight);
    assert.equal(Math.floor((viewportHeight - bodyTop) / input.rowHeight), expectedRows);
    assert.ok(pagerBottom(input, result.maxHeight) > viewportHeight, 'page scroll is allowed on very small viewports');
    assert.ok(
      pagerBottom(input, result.maxHeight) - viewportHeight < baselineOverflow,
      'pagination overflow shrinks versus the legacy fixed-480 baseline',
    );
  }
});

test('R2/U-10 任务分类：入库/出库保底 7 行，库存查询按 P25 保底 5 行，操作记录 4 行，报表保留 9 行容量', () => {
  for (const kind of ['inbound', 'outbound']) assert.equal(tableMinRowsFor(kind), TABLE_FIT_MIN_ROWS);
  // P25（T11 V-04）：仅库存查询降为 5 行保底，使 1280×800 下表底与分页留在首屏；入库/出库仍 7 行。
  assert.equal(tableMinRowsFor('stock'), TABLE_STOCK_MIN_ROWS);
  assert.equal(TABLE_STOCK_MIN_ROWS, 5);
  assert.equal(tableMinRowsFor('audit'), TABLE_AUDIT_MIN_ROWS);
  for (const kind of ['report-details', 'report-stock-summary', 'report-turnover', 'report-aging', 'report-count-variance', 'stock-journal'])
    assert.equal(tableMinRowsFor(kind), TABLE_REPORT_MIN_ROWS);
  assert.equal(TABLE_MIN_BODY_ROWS, TABLE_REPORT_MIN_ROWS);
});

test('R2/U-10 报表容量：1440×960 明细/流水仍 ≥9 行、汇总/库龄/周转 ≥7 行，1280×800 不降原门槛', () => {
  // 汇总（合计 92px + 间距 + 分页）：1440 仍保留 9 行容量（≥7 门槛），1280 保留 5 行（≥4 门槛）。
  const summary1440 = computeTableBodyHeight({
    viewportHeight: 960, bodyTop: 547, footerHeight: 132, rowHeight: 41, scrollbarHeight: 0, loadedRows: 50, minRows: TABLE_REPORT_MIN_ROWS,
  });
  assert.equal(summary1440.rows, 9);
  const summary1280 = computeTableBodyHeight({
    viewportHeight: 800, bodyTop: 585, footerHeight: 162, rowHeight: 41, scrollbarHeight: 0, loadedRows: 50, minRows: TABLE_REPORT_MIN_ROWS,
  });
  assert.equal(summary1280.rows, 5);
  // 流水（无合计）：1440 ≥9、1280 ≥6。
  const ledger1440 = computeTableBodyHeight({
    viewportHeight: 960, bodyTop: 538, footerHeight: 40, rowHeight: 41, scrollbarHeight: 0, loadedRows: 50, minRows: TABLE_REPORT_MIN_ROWS,
  });
  assert.equal(ledger1440.rows, 9);
  const ledger1280 = computeTableBodyHeight({
    viewportHeight: 800, bodyTop: 538, footerHeight: 40, rowHeight: 41, scrollbarHeight: 0, loadedRows: 50, minRows: TABLE_REPORT_MIN_ROWS,
  });
  assert.equal(ledger1280.rows, 6);
});

test('R2/U-10 高频列表分页优先：库存查询与操作记录在 1920×945/1440×960 下合计与分页留在首屏', () => {
  // 库存查询：行高 57、表体顶 386、合计+分页占高 109。
  // P25 V-04：保底改为 5 行后，1440×960 仍按可用高度自然算得 7 行；1280×800 取 5 行且表底/分页留在首屏。
  const stock1920 = { viewportHeight: 945, bodyTop: 386, footerHeight: 109, rowHeight: 57, scrollbarHeight: 0, loadedRows: 50, minRows: TABLE_STOCK_MIN_ROWS };
  const stock945 = computeTableBodyHeight(stock1920);
  assert.equal(stock945.rows, 7);
  assert.ok(pagerBottom(stock1920, stock945.maxHeight) <= 945 - TABLE_BOTTOM_GAP);
  const stock1440 = { ...stock1920, viewportHeight: 960 };
  const stock960 = computeTableBodyHeight(stock1440);
  assert.equal(stock960.rows, 7, '1440 compatibility keeps the ≥7 visible rows threshold');
  assert.ok(pagerBottom(stock1440, stock960.maxHeight) <= 960 - TABLE_BOTTOM_GAP);
  // 1280×800（P25 A02 门槛 ≥5）：保底 5 行；可用高度自然算得 5 行，表底合计/分页留在 800px 首屏内。
  const stock1280 = { ...stock1920, viewportHeight: 800 };
  const stock800 = computeTableBodyHeight(stock1280);
  assert.equal(stock800.rows, 5);
  assert.ok(pagerBottom(stock1280, stock800.maxHeight) <= 800 - TABLE_BOTTOM_GAP);
  // 操作记录：行高 57、首行 657（含 56px 常驻选择提示条）、表底占高 40；4 行时 1440 分页仍在首屏。
  const audit1440 = { viewportHeight: 960, bodyTop: 657, footerHeight: 40, rowHeight: 57, scrollbarHeight: 0, loadedRows: 50, minRows: TABLE_AUDIT_MIN_ROWS };
  const audit = computeTableBodyHeight(audit1440);
  assert.equal(audit.rows, 4);
  assert.ok(pagerBottom(audit1440, audit.maxHeight) <= 960 - TABLE_BOTTOM_GAP);
  // 操作记录 1280×800：视口只露出 2 行时回退到 4 行稳定表体，允许页面滚动。
  const audit1280 = { ...audit1440, viewportHeight: 800 };
  assert.equal(computeTableBodyHeight(audit1280).rows, 4);
});

test('R2/U-10 LAYOUT-01：表体行区域恰为行高整数倍，不留下半行残片', () => {
  for (const viewportHeight of [700, 800, 911, 945, 960, 1080, 1271, 1305, 1440])
    for (const scrollbarHeight of [0, 6, 15]) {
      const input = { ...inboundAt(viewportHeight), scrollbarHeight };
      const result = computeTableBodyHeight(input);
      assert.equal((result.maxHeight - scrollbarHeight) % input.rowHeight, 0, `${viewportHeight}/${scrollbarHeight}`);
      assert.ok(result.rows >= 1);
      assert.ok(result.maxHeight - scrollbarHeight >= result.rows * input.rowHeight);
    }
});

test('R2/U-10 LAYOUT-01：行高以实际渲染测量为准（实测 52/60 不写死 44），无效值回退 44', () => {
  const at52 = computeTableBodyHeight({ ...inboundAt(1271), rowHeight: 52, scrollbarHeight: 15 });
  assert.equal(at52.rows, Math.floor((1271 - 422 - 87 - TABLE_BOTTOM_GAP - 15) / 52));
  assert.equal(at52.maxHeight, at52.rows * 52 + 15);
  const at60 = computeTableBodyHeight({ ...inboundAt(1271), rowHeight: 60, scrollbarHeight: 15 });
  assert.equal(at60.maxHeight, at60.rows * 60 + 15);
  assert.notEqual(at52.rows, at60.rows);
  const fallback = computeTableBodyHeight({ ...inboundAt(1271), rowHeight: 0 });
  assert.equal(fallback.rows, computeTableBodyHeight({ ...inboundAt(1271), rowHeight: TABLE_ROW_HEIGHT_FALLBACK }).rows);
});

test('R2/U-10 LAYOUT-04 V03：1–3 行按真实行数收拢、不裁剪真实行；空结果不计划假数据行', () => {
  for (const loadedRows of [1, 2, 3]) {
    const input = { ...inboundAt(1271), loadedRows };
    const result = computeTableBodyHeight(input);
    assert.equal(result.visibleRows, loadedRows);
    assert.ok(result.maxHeight >= loadedRows * input.rowHeight, 'max-height never clips the real short-list rows');
    assert.ok(result.maxHeight > loadedRows * input.rowHeight, 'max-height stays a cap; natural content height collects short lists');
  }
  const empty = computeTableBodyHeight({ ...inboundAt(1271), loadedRows: 0 });
  assert.equal(empty.visibleRows, empty.rows, 'empty state keeps the natural empty block, no fake rows');
  assert.ok(empty.maxHeight >= TABLE_FIT_MIN_ROWS * 44);
});

test('R2/U-10 LAYOUT-01：横向滚动条占高计入 max-height；极小视口保底最小完整行', () => {
  const withoutBar = computeTableBodyHeight({ ...inboundAt(1000), scrollbarHeight: 0 });
  const withBar = computeTableBodyHeight({ ...inboundAt(1000), scrollbarHeight: 15 });
  assert.equal(withBar.maxHeight - 15, withoutBar.maxHeight);
  assert.equal(withBar.rows, withoutBar.rows);
  const tiny = computeTableBodyHeight({ ...inboundAt(200), scrollbarHeight: 15 });
  assert.equal(tiny.available, 0);
  assert.equal(tiny.rows, TABLE_FIT_MIN_ROWS);
  assert.equal(tiny.maxHeight, TABLE_FIT_MIN_ROWS * 44 + 15);
  assert.equal(TABLE_INITIAL_BODY_HEIGHT, TABLE_FIT_MIN_ROWS * 44);
});

test('R2/U-10 实现约束：公共表格用动态 max-height 取代固定 scroll.y=480，且不使用屏幕专用常数', () => {
  assert.equal(/y:\s*480\b/.test(tableSource), false, 'fixed 480 must not remain the long-term cap');
  assert.equal(tableSource.includes('useTableBodyHeight(layout.root'), true);
  assert.equal(tableSource.includes('tableMinRowsFor(name)'), true);
  assert.equal(tableSource.includes('scroll={{ x: layout.width, y: bodyHeight, scrollToFirstRowOnChange: false }}'), true);
  assert.equal(tableSource.includes('data-table-body-height={bodyHeight}'), true);
  for (const screenConstant of ['911', '1271', '1305', '1536', '695', '169', '135', '1920', '2560', '1440', '1280'])
    assert.equal(hookSource.includes(screenConstant), false, `no screen-specific constant ${screenConstant} in hook`);
  for (const marker of ['ResizeObserver', 'requestAnimationFrame', 'visualViewport', 'document.fonts', 'window.innerHeight', 'window.scrollY'])
    assert.equal(hookSource.includes(marker), true, marker);
  assert.equal(hookSource.includes('node !== document.body'), true, 'observes list ancestors (filter wrap/alert/sidebar)');
  assert.equal(hookSource.includes('observer.observe(node)'), true);
  assert.equal(hookSource.includes(".ant-table-body', '.ant-table-wrapper', '.ant-pagination', '.ant-table-summary'"), true);
});

test('R2 F19：非 resultBar 列表常驻选择提示条（0 条也占位），resultBar 列表保持结果栏承载', () => {
  assert.equal(tableSource.includes('alwaysShowAlert: !resultBar && !props.hideEmptySelectionAlert'), true);
  assert.equal((tableSource.match(/alwaysShowAlert/g) ?? []).length, 1, 'alwaysShowAlert is only set inside rowSelection');
  const selectionBlock = tableSource.slice(tableSource.indexOf('rowSelection={'), tableSource.indexOf('{...(resultBar || props.hideEmptySelectionAlert'));
  assert.equal(selectionBlock.includes('alwaysShowAlert: !resultBar && !props.hideEmptySelectionAlert'), true);
  assert.equal(selectionBlock.includes('preserveSelectedRowKeys: true'), true);
  assert.equal(tableSource.includes('role="status"'), true);
  assert.equal(tableSource.includes('清空选择'), true);
  assert.equal(tableSource.includes('tableAlertRender: false'), true, 'resultBar branches still disable the alert');
  assert.equal(styleSource.includes(".business-list .ant-pro-table-alert-info-content > [role='status']"), true);
});

test('R2 能力不回退：合计/分页/横滚/固定布局/列设置/批量栏/键盘与原测试锚点保持', () => {
  for (const marker of [
    'tableLayout="fixed"',
    'size="middle"',
    'summary={',
    'renderTableSummary({',
    'pagination={',
    'showSizeChanger: true',
    'pageSizeOptions: WEB_LIST_PAGE_SIZES.map(String)',
    'columnsState={skeleton',
    'components={{ header: { cell: ResizeHeader } }}',
    '<BatchReverseActions',
    'reload: false',
    'setting: {',
    'draggable: true',
    'children: <ColumnSettingButton',
    '<ReloadButton',
    'onKeyDown={handleEnter}',
    'data-table-resize-root',
    'scrollToFirstRowOnChange: false',
    'props.tableSummary!(rows)',
    'preserveSelectedRowKeys: true',
  ])
    assert.equal(tableSource.includes(marker), true, marker);
  assert.equal(tableSource.includes('clearSelection'), false);
  // 原 P20 静态锚点保持（工具栏列设置/刷新按钮/焦点陷阱）。
  assert.equal(tableSource.includes('setting: {'), true);
  assert.equal(tableSource.includes('<ReloadButton'), true);
  // 不新增依赖/字体/颜色：style.css 仅增加 F19 提示条单行规则。
  assert.equal(/font-size\s*:/.test(hookSource), false);
});
