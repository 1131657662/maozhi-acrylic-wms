import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  computeTableBodyHeight,
  TABLE_BOTTOM_GAP,
  TABLE_STOCK_MIN_ROWS,
  tableMinRowsFor,
} from '../src/components/BusinessList/use-table-height';

const read = (relative: string) => readFileSync(new URL(relative, import.meta.url), 'utf8');

function summaryFooterRule(): string {
  const css = read('../src/components/BusinessList/style.css');
  const marker = 'P25 T23 V-05';
  const start = css.indexOf(marker);
  assert.ok(start > 0, '页脚紧凑化规则带 P25 T23 V-05 标记');
  const ruleStart = css.indexOf('.stock-query-page', start);
  const end = css.indexOf('}', ruleStart);
  assert.ok(ruleStart > start && end > ruleStart);
  return css.slice(ruleStart, end + 1);
}

test('P25 T23 V-05：库存查询专用页脚合计行仅收紧 padding/行高，不缩字号、不全局影响其它列表', () => {
  const rule = summaryFooterRule();
  assert.ok(rule.startsWith(".stock-query-page [data-testid='stock-table-shell'] .ant-table-summary .ant-table-cell"), '规则限定库存查询主表页脚');
  assert.ok(rule.includes('padding-block: var(--wms-space-4) !important;'));
  assert.ok(rule.includes('padding-inline: var(--wms-space-8) !important;'));
  assert.ok(rule.includes('line-height: 16px !important;'));
  assert.equal(rule.includes('font-size'), false, '不缩 14px 字号（仅改 padding/行高）');
  assert.equal(rule.includes('display: none'), false);
  // 业务/统计口径、覆盖 Tooltip 与 T19 单行摘要未被本次改动触碰。
  const workspace = read('../src/features/stock/workspace.tsx');
  assert.ok(workspace.includes('data-testid="stock-summary-coverage"'));
  assert.ok(workspace.includes('copy.coverage(summary.ownerCount, summary.warehouseCount, summary.productCount)'));
  assert.ok(workspace.includes('data-testid="stock-summary-scope"'));
});

test('P25 T23 V-05：页脚紧凑后带 chip 的 1280×800（bodyTop 412~414）仍保底 5 行且 pager bottom≤785', () => {
  assert.equal(TABLE_STOCK_MIN_ROWS, 5, '1280 保底仍为 5 行，不降为 4');
  assert.equal(tableMinRowsFor('stock'), 5);
  // 实测页脚紧凑化后：footer row 41px + 16px gap + pager 24px = 81px（bodyBottom→pagerBottom）。
  for (const bodyTop of [412, 414]) {
    for (const footerHeight of [77, 81]) {
      const input = {
        viewportHeight: 800,
        bodyTop,
        footerHeight,
        rowHeight: 57,
        scrollbarHeight: 0,
        loadedRows: 50,
        minRows: tableMinRowsFor('stock'),
      };
      const result = computeTableBodyHeight(input);
      assert.equal(result.rows, 5, `bodyTop=${bodyTop} footerHeight=${footerHeight} 仍 5 完整行`);
      assert.equal(result.maxHeight, 285);
      const pagerBottom = bodyTop + result.maxHeight + footerHeight;
      assert.ok(pagerBottom <= 800 - 15, `pager bottom ${pagerBottom} ≤ innerHeight-15 (785)`);
      assert.ok(pagerBottom <= 800 - TABLE_BOTTOM_GAP);
      assert.ok(800 - pagerBottom >= 15);
    }
  }
});

test('P25 T23 V-05：旧 69px 页脚（footerHeight109）正是 chip 态超出的根因，紧凑页脚留出余量', () => {
  const old = computeTableBodyHeight({
    viewportHeight: 800,
    bodyTop: 414,
    footerHeight: 109,
    rowHeight: 57,
    scrollbarHeight: 0,
    loadedRows: 50,
    minRows: TABLE_STOCK_MIN_ROWS,
  });
  assert.equal(old.rows, 5);
  assert.equal(414 + old.maxHeight + 109, 808, '旧页脚 chip 态 pager bottom=808（超 8px，T21 V-05）');
  const compact = computeTableBodyHeight({
    viewportHeight: 800,
    bodyTop: 414,
    footerHeight: 81,
    rowHeight: 57,
    scrollbarHeight: 0,
    loadedRows: 50,
    minRows: TABLE_STOCK_MIN_ROWS,
  });
  assert.equal(414 + compact.maxHeight + 81, 780, '紧凑页脚 chip 态 pager bottom=780≤785（实测）');
});

test('P25 T23 V-05：无 chip / 1440×960 仍在收严门槛内（≥5 / ≥7 行，分页首屏）', () => {
  const narrowNoChip = computeTableBodyHeight({
    viewportHeight: 800,
    bodyTop: 388,
    footerHeight: 81,
    rowHeight: 57,
    scrollbarHeight: 0,
    loadedRows: 50,
    minRows: tableMinRowsFor('stock'),
  });
  assert.equal(narrowNoChip.rows, 5);
  assert.ok(388 + narrowNoChip.maxHeight + 81 <= 800 - 15);
  const wideChip = computeTableBodyHeight({
    viewportHeight: 960,
    bodyTop: 414,
    footerHeight: 81,
    rowHeight: 57,
    scrollbarHeight: 0,
    loadedRows: 50,
    minRows: tableMinRowsFor('stock'),
  });
  assert.equal(wideChip.rows, 7);
  assert.ok(414 + wideChip.maxHeight + 81 <= 960 - 15);
  const wideNoChip = computeTableBodyHeight({
    viewportHeight: 960,
    bodyTop: 388,
    footerHeight: 81,
    rowHeight: 57,
    scrollbarHeight: 0,
    loadedRows: 50,
    minRows: tableMinRowsFor('stock'),
  });
  // 页脚紧凑释放的高度让 1440 无 chip 可自然多容纳 1 行（≥7 门槛不放宽；仍全部首屏）。
  assert.equal(wideNoChip.rows, 8);
  assert.ok(wideNoChip.rows >= 7);
  assert.ok(388 + wideNoChip.maxHeight + 81 <= 960 - 15);
});
