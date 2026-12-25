import { strict as assert } from 'node:assert';
import test from 'node:test';
import {
  computeTableBodyHeight,
  TABLE_BOTTOM_GAP,
  TABLE_FIT_MIN_ROWS,
  TABLE_STOCK_MIN_ROWS,
  tableMinRowsFor,
} from '../src/components/BusinessList/use-table-height';

/** P25 T11 V-04：库存查询 1280×800 需 ≥5 完整数据行 + 表底合计 + 分页均在首屏；1440×960 仍 ≥7 行。 */
test('P25-11 V-04：仅 stock 保底降为 5 行；inbound/outbound 仍保底 7 行', () => {
  assert.equal(TABLE_STOCK_MIN_ROWS, 5);
  assert.equal(TABLE_FIT_MIN_ROWS, 7);
  assert.equal(tableMinRowsFor('stock'), 5);
  assert.equal(tableMinRowsFor('inbound'), 7);
  assert.equal(tableMinRowsFor('outbound'), 7);
  // 入库/出库 1280×800 旧行为不变：仍按表体可视行数保底 7 行（允许页面纵向滚动）。
  const inbound = computeTableBodyHeight({
    viewportHeight: 800,
    bodyTop: 462,
    footerHeight: 87,
    rowHeight: 44,
    scrollbarHeight: 0,
    loadedRows: 50,
    minRows: tableMinRowsFor('inbound'),
  });
  assert.equal(inbound.rows, 7);
});

test('P25-11 V-04：stock 1280×800 实测几何（行高57/表体顶386/表底109）→ 5 行且合计/分页在 800px 首屏内', () => {
  const input = {
    viewportHeight: 800,
    bodyTop: 386,
    footerHeight: 109,
    rowHeight: 57,
    scrollbarHeight: 0,
    loadedRows: 50,
    minRows: tableMinRowsFor('stock'),
  };
  const result = computeTableBodyHeight(input);
  assert.equal(result.rows, 5);
  assert.equal(result.maxHeight, 285);
  assert.equal(result.visibleRows, 5);
  assert.equal(result.available, 800 - 386 - 109 - TABLE_BOTTOM_GAP);
  const pagerBottom = input.bodyTop + result.maxHeight + input.footerHeight;
  assert.equal(pagerBottom, 780);
  assert.ok(pagerBottom <= input.viewportHeight - TABLE_BOTTOM_GAP, '分页/表底底边在首屏且保留 16px 底边距');
});

test('P25-11 V-04：stock 1440×960 同几何自然算得 7 行（≥7 保持），表底/分页仍在首屏', () => {
  const input = {
    viewportHeight: 960,
    bodyTop: 386,
    footerHeight: 109,
    rowHeight: 57,
    scrollbarHeight: 0,
    loadedRows: 50,
    minRows: tableMinRowsFor('stock'),
  };
  const result = computeTableBodyHeight(input);
  assert.equal(result.rows, 7);
  assert.equal(result.maxHeight, 399);
  assert.equal(result.visibleRows, 7);
  const pagerBottom = input.bodyTop + result.maxHeight + input.footerHeight;
  assert.equal(pagerBottom, 894);
  assert.ok(pagerBottom <= input.viewportHeight - TABLE_BOTTOM_GAP);
});

test('P25-11 V-04：stock 1920×945 仍 7 行、表底在首屏；亚像素行高 57.25 @1280 仍 5 行且不溢出', () => {
  const wide = computeTableBodyHeight({
    viewportHeight: 945,
    bodyTop: 386,
    footerHeight: 109,
    rowHeight: 57,
    scrollbarHeight: 0,
    loadedRows: 50,
    minRows: tableMinRowsFor('stock'),
  });
  assert.equal(wide.rows, 7);
  assert.equal(wide.maxHeight, 399);
  assert.ok(386 + wide.maxHeight + 109 <= 945 - TABLE_BOTTOM_GAP);
  const fractional = computeTableBodyHeight({
    viewportHeight: 800,
    bodyTop: 386,
    footerHeight: 109,
    rowHeight: 57.25,
    scrollbarHeight: 0,
    loadedRows: 50,
    minRows: tableMinRowsFor('stock'),
  });
  assert.equal(fractional.rows, 5);
  assert.equal(fractional.maxHeight, 287);
  assert.ok(386 + fractional.maxHeight + 109 <= 800 - TABLE_BOTTOM_GAP);
});

test('P25-11 V-04：stock 保底行数随可用高度/行高重算（不写死视口像素）', () => {
  const tall = computeTableBodyHeight({
    viewportHeight: 1200,
    bodyTop: 386,
    footerHeight: 109,
    rowHeight: 57,
    scrollbarHeight: 0,
    loadedRows: 50,
    minRows: tableMinRowsFor('stock'),
  });
  assert.equal(tall.rows, 12);
  // 极小视口仍保底 5 行（页面纵向滚动可达），不降到 1 行。
  const tiny = computeTableBodyHeight({
    viewportHeight: 500,
    bodyTop: 386,
    footerHeight: 109,
    rowHeight: 57,
    scrollbarHeight: 0,
    loadedRows: 50,
    minRows: tableMinRowsFor('stock'),
  });
  assert.equal(tiny.rows, 5);
});
