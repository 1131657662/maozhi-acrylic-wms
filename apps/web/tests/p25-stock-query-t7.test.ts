import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { mergeColumns } from '../src/components/BusinessList/column-config';
import { stockRecommendedColumns } from '../src/features/stock/stock-column-layout';

const read = (relative: string) => readFileSync(new URL(relative, import.meta.url), 'utf8');

test('P25-11 R-01：split 行恢复为不可展开（disabled 含 Boolean(split)），行抽屉入口不受影响', () => {
  const workspace = read('../src/features/stock/workspace.tsx');
  const expandable = workspace.slice(
    workspace.indexOf('const expandable = useStockPeek'),
    workspace.indexOf('const listQuery'),
  );
  assert.ok(expandable.includes('disabled:'), 'expandable 仍有 disabled 条件');
  const disabled = expandable.slice(expandable.indexOf('disabled:'), expandable.indexOf('open: setJournalRow'));
  assert.match(disabled, /Boolean\(split\)/, 'split 行展开必须禁用，避免 /stock/peek 重复 pair 422 与错层展开');
  // 分行行的「核对」与「更多 → 查看件重明细」入口仍保留（行抽屉，不依赖展开）。
  assert.match(workspace, /openRowDetail\(row,\s*'buckets'/);
  assert.match(workspace, /openRowDetail\(row,\s*'gap'/);
  const listColumns = read('../src/features/stock/list-columns.tsx');
  assert.ok(listColumns.includes('showRough && !splitRow && onRoughLocation !== undefined'));
  assert.ok(listColumns.includes("key: 'bucket'"));
});

test('P25-11 R-02：split 行在全开层显示粗位置列时也不出现「更新粗位置→聚合层」入口', () => {
  const listColumns = read('../src/features/stock/list-columns.tsx');
  // 全开层开启粗位置列（show.has('rough')）仍可展示列，但行操作按 split 隐藏。
  assert.ok(listColumns.includes("show.has('rough')"));
  assert.ok(listColumns.includes('const showRoughLocation = view === \'rows\' && showRough && !splitRow && onRoughLocation !== undefined;'));
  assert.ok(listColumns.includes("label: roughLocationCopy.update"));
  // 菜单项仅在 showRoughLocation 为真时加入。
  const roughMenu = listColumns.slice(
    listColumns.indexOf('if (showRoughLocation)'),
    listColumns.indexOf('if (showDetail)'),
  );
  assert.ok(roughMenu.includes('roughLocationCopy.update'));
});

test('P25-11 R-02：workspace 对任何 split 上下文守卫聚合层粗位置目标', () => {
  const workspace = read('../src/features/stock/workspace.tsx');
  const rowRoughStart = workspace.indexOf('onRoughLocation: (row) => {');
  assert.ok(rowRoughStart > 0, '行内粗位置回调存在');
  const rowRough = workspace.slice(rowRoughStart, workspace.indexOf('headerExtra:', rowRoughStart));
  assert.match(rowRough, /if \(split\) return;/);
  assert.doesNotMatch(rowRough, /layer: 'bucket'/);
  assert.ok(rowRough.includes("layer: 'aggregate'"));
  const peekStart = workspace.indexOf('const expandable = useStockPeek');
  const peekBlock = workspace.slice(peekStart, workspace.indexOf('const listQuery'));
  assert.match(peekBlock, /onRoughLocation: \(target\) => \{\s*if \(split\) return;/);
});

test('P25-11：桶级粗位置维护保留在全量桶层视图与行抽屉（不被 split 守卫误伤）', () => {
  const workspace = read('../src/features/stock/workspace.tsx');
  const bucketPanelStart = workspace.indexOf('<StockBucketPanel');
  const bucketPanel = workspace.slice(bucketPanelStart, workspace.indexOf('tableSummary=', bucketPanelStart));
  assert.ok(bucketPanel.includes('onRoughLocation={(row: StockBucketRow) =>'));
  assert.ok(bucketPanel.includes("layer: 'bucket'"));
  const bucketColumns = read('../src/features/stock/bucket-columns.tsx');
  assert.ok(bucketColumns.includes('export function rowBucketColumns'));
  assert.ok(bucketColumns.includes('stock-row-bucket-rough'));
  const rowBuckets = read('../src/features/stock/stock-row-buckets.tsx');
  assert.ok(rowBuckets.includes('useIsAdmin()'));
  assert.ok(rowBuckets.includes('rowBucketColumns('));
  assert.ok(rowBuckets.includes('RoughLocationDrawer'));
  assert.ok(rowBuckets.includes("layer: 'bucket'"));
});

test('P25-12：推荐布局显式写入 fixed，经 mergeColumns 后老用户自定义固定列被重置、商品左/操作右保持', () => {
  const columns = [
    {
      title: '商品名称',
      key: 'productName',
      dataIndex: ['productName'],
      fixed: 'left',
      hideInSetting: true,
      width: 180,
    },
    { title: '货主', dataIndex: 'ownerName', width: 100 },
    { title: '操作', key: 'action', valueType: 'option', fixed: 'right', hideInSetting: true, width: 92 },
  ] as never;
  const current = {
    productName: { show: true, order: 0, fixed: 'left' as const, width: 180 },
    ownerName: { show: true, order: 2, fixed: 'left' as const, width: 100 },
    action: { show: true, order: 5, fixed: 'right' as const, width: 92 },
  };
  const recommended = stockRecommendedColumns(current);
  assert.equal(recommended.ownerName!.fixed, null, '生成配置显式取消自定义固定');
  assert.equal(recommended.productName!.fixed, 'left');
  assert.equal(recommended.action!.fixed, 'right');
  const merged = mergeColumns('stock', columns, recommended);
  assert.equal(merged.ownerName!.fixed, null, '合并后货主列不再固定');
  assert.equal(merged.productName!.fixed, 'left');
  assert.equal(merged.action!.fixed, 'right');
  // 老用户未被主动应用前仍保留自己的 fixed（本次只验证生成/合并，不改自动加载逻辑）。
  assert.equal(current.ownerName.fixed, 'left');
});

test('P25-14：不可归龄警示保持 14px（无 fontSizeSM），140px 列内允许状态与吨数分两行完整可读', () => {
  const aging = read('../src/features/stock/aging-cell.tsx');
  assert.equal(aging.includes('fontSizeSM'), false, '不得把不可归龄降为 12px');
  assert.ok(aging.includes('fontSize: token.fontSize'), '显式保持 14px 主体字号');
  assert.ok(aging.includes("lineHeight: '18px'"));
  assert.ok(aging.includes('stockPageCopy.unaging'));
  assert.ok(aging.includes('tonnes(props.unagingGrams)'), '吨数仍完整展示，不省略/不隐藏');
  assert.ok(aging.includes('props.agingBuckets.map'), '库龄五档分布保持不变');
  assert.ok(aging.includes('stockPageCopy.agingBands[index]'), '五档标签保持不变');
  assert.ok(aging.includes('overflowWrap'), '超长吨数仍可换行，不裁掉信息');
});
