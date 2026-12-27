import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  computeTableBodyHeight,
  TABLE_BOTTOM_GAP,
  TABLE_REPORT_MIN_ROWS,
  TABLE_STOCK_MIN_ROWS,
  tableMinRowsFor,
  type TableHeightInput,
} from '../src/components/BusinessList/use-table-height';

/**
 * R2-T8-F02 回归：表体顶边到首行内容起点存在的 inset（报表实测 8px）与小数行高都必须计入。
 * 断言公式：inset + rows × rowHeight ≤ maxHeight − scrollbar < inset + (rows + 1) × rowHeight。
 */
function assertWholeRows(input: TableHeightInput) {
  const result = computeTableBodyHeight(input);
  const inset = Math.max(0, input.contentInset ?? 0);
  const scrollbar = Math.max(0, input.scrollbarHeight ?? 0);
  const rowHeight = input.rowHeight > 0 ? input.rowHeight : 44;
  const rowArea = result.maxHeight - scrollbar - inset;
  assert.ok(
    rowArea + 1e-9 >= result.rows * rowHeight,
    `rows=${result.rows} 应完整容纳：inset=${inset} rowH=${rowHeight} maxH=${result.maxHeight} scrollbar=${scrollbar}`,
  );
  assert.ok(
    rowArea < (result.rows + 1) * rowHeight,
    `maxHeight 不应多出一个完整行：inset=${inset} rowH=${rowHeight} maxH=${result.maxHeight} rows=${result.rows}`,
  );
  return result;
}

test('R2-T8-F02 报表原生 1920×945：8px inset 计入后 summary/turnover 完整 9 行，aging 7 行，末行不裁', () => {
  const summary = assertWholeRows({
    viewportHeight: 945,
    bodyTop: 547,
    contentInset: 8,
    footerHeight: 132,
    rowHeight: 41,
    scrollbarHeight: 0,
    loadedRows: 50,
    minRows: TABLE_REPORT_MIN_ROWS,
  });
  assert.equal(summary.rows, 9);
  assert.equal(summary.maxHeight, 377, '8 + 9×41 = 377（旧值 369 会裁最后一行 8px）');
  assert.ok(summary.rows * 41 + 8 <= summary.maxHeight);
  // 周转：原生 bodyTop=561、表体 369、行高 41；修复前 369 只容 8 整行 + 残行。
  const turnover = assertWholeRows({
    viewportHeight: 945,
    bodyTop: 561,
    contentInset: 8,
    footerHeight: 80,
    rowHeight: 41,
    scrollbarHeight: 0,
    loadedRows: 50,
    minRows: TABLE_REPORT_MIN_ROWS,
  });
  assert.equal(turnover.rows, 9);
  assert.equal(turnover.maxHeight, 377);
  // 库龄：计入 inset 后视口内能完整容纳的稳定行数由 8 调为 7，不制造半行；maxHeight 7×41+8=295。
  const aging = assertWholeRows({
    viewportHeight: 945,
    bodyTop: 611,
    contentInset: 8,
    footerHeight: 60,
    rowHeight: 41,
    scrollbarHeight: 0,
    loadedRows: 50,
    minRows: TABLE_REPORT_MIN_ROWS,
  });
  assert.equal(aging.rows, 7);
  assert.equal(aging.maxHeight, 295);
});

test('R2-T8-F02 报表兼容 1440×960 / 1280×800：inset 参与容量计算且每档都无半行', () => {
  // 1440×960 summary：旧 369（9×41）缺 8px；修复后 377。
  const summary1440 = assertWholeRows({
    viewportHeight: 960,
    bodyTop: 547,
    contentInset: 8,
    footerHeight: 132,
    rowHeight: 41,
    scrollbarHeight: 0,
    loadedRows: 50,
    minRows: TABLE_REPORT_MIN_ROWS,
  });
  assert.equal(summary1440.rows, 9);
  assert.equal(summary1440.maxHeight, 377);
  // 1280×800 summary：原 5×41=205 裁末行；修复后 5×41+8=213。
  const summary1280 = assertWholeRows({
    viewportHeight: 800,
    bodyTop: 585,
    contentInset: 8,
    footerHeight: 162,
    rowHeight: 41,
    scrollbarHeight: 0,
    loadedRows: 50,
    minRows: TABLE_REPORT_MIN_ROWS,
  });
  assert.equal(summary1280.rows, 5);
  assert.equal(summary1280.maxHeight, 213);
  // 1280×800 流水：旧 6×41=246；修复后 254（8px inset 完整保留）。
  const ledger1280 = assertWholeRows({
    viewportHeight: 800,
    bodyTop: 538,
    contentInset: 8,
    footerHeight: 40,
    rowHeight: 41,
    scrollbarHeight: 0,
    loadedRows: 50,
    minRows: TABLE_REPORT_MIN_ROWS,
  });
  assert.equal(ledger1280.rows, 6);
  assert.equal(ledger1280.maxHeight, 254);
});

test('R2-T8-F02 stock/报表小数行高 + inset：向上取整容纳最后一行，不因 floor 裁切或虚增多行', () => {
  const cases: TableHeightInput[] = [
    // 库存查询原生：小数行高 + 表体 inset，7 行应占满分像素盒高，不再出现第 7 行只露一部分。
    { viewportHeight: 945, bodyTop: 386, contentInset: 0.5, footerHeight: 109, rowHeight: 57.25, scrollbarHeight: 0, loadedRows: 50, minRows: 7 },
    // 报表带 8px inset + 亚像素行高。
    { viewportHeight: 960, bodyTop: 547, contentInset: 8.25, footerHeight: 132, rowHeight: 41.3, scrollbarHeight: 0, loadedRows: 50, minRows: TABLE_REPORT_MIN_ROWS },
    { viewportHeight: 800, bodyTop: 585, contentInset: 8.5, footerHeight: 162, rowHeight: 40.8, scrollbarHeight: 6, loadedRows: 50, minRows: TABLE_REPORT_MIN_ROWS },
    // 横向滚动条同时存在。
    { viewportHeight: 945, bodyTop: 386, contentInset: 1.25, footerHeight: 109, rowHeight: 56.6, scrollbarHeight: 6, loadedRows: 50, minRows: 7 },
  ];
  for (const input of cases) {
    const result = assertWholeRows(input);
    assert.ok(result.rows >= 1);
    const contentBottom = (input.contentInset ?? 0) + result.rows * input.rowHeight + (input.scrollbarHeight ?? 0);
    assert.ok(result.maxHeight + 1e-9 >= contentBottom, 'maxHeight 不小于 inset+整行+滚动条实际占高');
    assert.ok(result.maxHeight - contentBottom < 1, '向上取整不应浪费超过 1px');
  }
  const stock = computeTableBodyHeight(cases[0]);
  assert.equal(stock.rows, 7);
  assert.equal(stock.maxHeight, 402, 'ceil(0.5 + 7×57.25) = 402（旧 floor(7×57.25)=400 会裁 1.25px）');
  assert.ok((stock.maxHeight - 0.5) >= 7 * 57.25);
});

test('R2-T8-F02 measurement wiring：inset 取内容坐标首行起点（含 scrollTop），不是滚动位置相关值', () => {
  const source = readFileSync(new URL('../src/components/BusinessList/use-table-height.ts', import.meta.url), 'utf8');
  assert.ok(source.includes('firstRowRect.top - bodyRect.top + body.scrollTop'), 'inset 必须加回 scrollTop，表体滚动后仍稳定');
  assert.ok(source.includes('contentInset,'));
  assert.ok(source.includes('Math.ceil(rows * rowHeight + contentInset + scrollbarHeight - FLOAT_EPSILON)'));
  for (const kind of ['report-stock-summary', 'report-aging', 'report-turnover']) {
    assert.ok(tableMinRowsFor(kind) >= 7, `${kind} 最小行数门槛不下调`);
  }
  // P25（T11 V-04）：仅库存查询按 P25 调整保底为 5 行（14px 不可归龄两行后行高 57px，1280×800 需保表底/分页首屏可见）。
  assert.equal(tableMinRowsFor('stock'), TABLE_STOCK_MIN_ROWS);
  for (const kind of ['inbound', 'outbound']) assert.equal(tableMinRowsFor(kind), 7, `${kind} 仍保底 7 行`);
  assert.equal(TABLE_BOTTOM_GAP, 16);
});

test('P25-14 库存库龄列与 StockAgingCell：140px 列内以 14px 完整显示不可归龄状态与吨数（取代 R2-T8-F01 的 ≥160px 旧期望）', () => {
  const columns = readFileSync(new URL('../src/features/stock/list-columns.tsx', import.meta.url), 'utf8');
  const aging = readFileSync(new URL('../src/features/stock/aging-cell.tsx', import.meta.url), 'utf8');
  const layout = readFileSync(new URL('../src/features/stock/stock-column-layout.ts', import.meta.url), 'utf8');
  const block = columns.slice(columns.indexOf('title: stockPageCopy.aging'), columns.indexOf('title: \'最近变动\''));
  // P25-14：列宽保持推荐预算 140px（总宽 1084 不破），由单元格内两行布局保证 14px 完整可读。
  assert.ok(block.includes('width: STOCK_RECOMMENDED_WIDTH.agingBuckets'), '库龄列使用推荐预算宽度');
  assert.match(layout, /agingBuckets:\s*140/);
  assert.equal(block.includes('ellipsis: false'), true, '列级不启用 antd ellipsis 截断');
  assert.equal(aging.includes('textOverflow'), false, '不可归龄状态/吨数不得再用省略号截断');
  assert.equal(aging.includes('fontSizeSM'), false, '不可归龄不得降为 12px（P25-14）');
  assert.ok(aging.includes('fontSize: token.fontSize'), '主状态字号保持 14px');
  assert.equal(aging.includes("whiteSpace: 'nowrap'"), false, '不可归龄文本不得强制单行裁切（可状态/吨数分两行完整显示）');
  assert.ok(aging.includes("whiteSpace: 'normal'") && aging.includes("overflowWrap: 'anywhere'"), '超长吨数时可在列内换行完整显示');
  assert.ok(aging.includes('stockPageCopy.unaging') && aging.includes('tonnes(props.unagingGrams)'), '状态与吨数仍完整渲染');
});
