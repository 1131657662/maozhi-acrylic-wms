import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { stockPageCopy } from '../src/features/stock/stock-copy';

const read = (relative: string) => readFileSync(new URL(relative, import.meta.url), 'utf8');

function densityBlock(): string {
  const source = read('../src/features/stock/workspace.tsx');
  const start = source.indexOf('function StockDensitySummary');
  const end = source.indexOf('function SummaryText', start);
  assert.ok(start > 0 && end > start, 'StockDensitySummary 源码块可定位');
  return source.slice(start, end);
}

test('P25 T19：覆盖摘要文案保留在统计方式 Tooltip（货主/仓库/商品数），格式不丢值', () => {
  assert.equal(stockPageCopy.coverage(2, 18, 399), '覆盖 2 货主 · 18 仓 · 399 款');
  assert.equal(stockPageCopy.coverage(1, 3, 7), '覆盖 1 货主 · 3 仓 · 7 款');
  assert.equal(stockPageCopy.coverage(0, 0, 0), '覆盖 0 货主 · 0 仓 · 0 款');
});

test('P25 T19：主摘要行不再渲染「覆盖」次要项，只留 当前筛选合计/在库/待发/可发/计划缺口/统计方式', () => {
  const block = densityBlock();
  assert.equal(block.includes('label="覆盖"'), false, '主摘要行不再输出覆盖项（避免 1280 多仓多货主时折到第二行）');
  // 主行必备项与其 data-testid/文案仍完整保留。
  assert.ok(block.includes('data-testid="stock-filter-total"'));
  assert.ok(block.includes('{copy.filterTotal(total)}'));
  for (const label of ['在库', '待发', '可发', '计划缺口']) {
    assert.ok(block.includes(`label="${label}"`), `${label}仍在主摘要行`);
  }
  assert.ok(block.includes('data-testid="stock-summary-scope"'));
  assert.ok(block.includes('统计方式'));
  // 覆盖数不再作为 SummaryText 出现在 Tooltip 之前的 flex 主行。
  const tooltipStart = block.indexOf('<Tooltip');
  const tooltipEnd = block.indexOf('</Tooltip>', tooltipStart);
  assert.ok(tooltipStart > 0 && tooltipEnd > tooltipStart);
  assert.equal(block.slice(0, tooltipStart).includes('ownerCount'), false, '主摘要行不引用覆盖计数');
});

test('P25 T19：覆盖计数作为统计方式 Tooltip 内一行保留（ownerCount/warehouseCount/productCount 完整可读）', () => {
  const block = densityBlock();
  const tooltipStart = block.indexOf('<Tooltip');
  const tooltipEnd = block.indexOf('</Tooltip>', tooltipStart);
  const tooltip = block.slice(tooltipStart, tooltipEnd);
  assert.ok(tooltip.includes('trigger={[\'hover\', \'focus\']}'), '统计方式仍可悬停/聚焦读取（只读、可聚焦）');
  assert.ok(tooltip.includes('data-testid="stock-summary-coverage"'));
  assert.ok(tooltip.includes('copy.coverage(summary.ownerCount, summary.warehouseCount, summary.productCount)'));
  // 原有统计口径/范围/当前筛选 vs 当前页说明不因移动覆盖项而删减。
  for (const kept of [
    '按包数和吨数登记',
    '按件重登记',
    '两种计量方式的已入账库存合计，1 件按 1 包计。',
    '本栏为当前筛选合计（覆盖当前筛选的全部结果，不受分页影响）；表底“当前页合计”只累加本页返回行，不重算可发。',
    '{copy.statScope}',
  ]) {
    assert.ok(tooltip.includes(kept), `Tooltip 说明保留：${kept}`);
  }
  // 覆盖项位于 Tooltip 内、统计方式触发按钮之前（antd Tooltip title 内容）。
  const coverageAt = tooltip.indexOf('stock-summary-coverage');
  const triggerAt = tooltip.indexOf('data-testid="stock-summary-scope"');
  assert.ok(coverageAt > 0 && triggerAt > coverageAt, '覆盖文本在 Tooltip title 中、触发按钮之前');
});

test('P25 T19：主摘要行没有额外新增字号/列宽/数据裁剪；data-testid 锚点保留', () => {
  const block = densityBlock();
  assert.equal(/fontSize\s*:/.test(block), false, '摘要组件不新增/缩小字号（SummaryText 另沿用既有 token）');
  assert.ok(block.includes('data-testid="stock-density-summary"'));
  // 主行三个核心汇总值仍全部来自同一响应 summary，不前端重算。
  assert.ok(block.includes('summary.onHand.weightGrams'));
  assert.ok(block.includes('summary.pendingUnknown'));
  assert.ok(block.includes('summary.availableUnknown'));
  assert.ok(block.includes('summary.gapRows'));
});
