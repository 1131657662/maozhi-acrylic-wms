import type { BackupBaseline, OwnerBaseline } from '@wms/contracts';

export type InventoryComparison = [label: string, expected: string | null, actual: string, difference?: string];
type Baseline = BackupBaseline;
type Owner = OwnerBaseline;
type AggregateCell = Owner['inventory']['cells'][number];
type BucketCell = Owner['inventory']['bucketCells'][number];

function aggregateRows(cells: AggregateCell[]): Map<string, AggregateCell> {
  return new Map(cells.map((cell) => [JSON.stringify([cell.warehouse, cell.ownerCode, cell.product, cell.sourceDelFlag]), cell]));
}

function bucketRows(cells: BucketCell[]): Map<string, BucketCell> {
  return new Map(cells.map((cell) => [JSON.stringify([cell.warehouse, cell.ownerCode, cell.product]), cell]));
}

function gramsToTonnes(grams: number): string {
  return (grams / 1_000_000).toFixed(4);
}

const LEGACY_DIFFERENCE =
  '旧备份未记录各库存行的货主及按件重登记明细，无法逐项核对；已改为核对整张表的数据内容作为兜底';

/**
 * F20：新基线按仓库 + 货主 + 商品 + 删除标志逐格比较包数/吨数；
 * 按件重登记的库存按仓库 + 货主 + 商品分别核对件数与重量。
 * v1/v2 没有货主维度，库存明细一律标未核验；整表结构/内容指纹由恢复报告继续比较兜底。
 */
export function* inventoryComparisons(
  expected: Baseline | null,
  actual: Owner,
): Generator<InventoryComparison> {
  if (expected && expected.version !== 3) {
    yield ['库存逐货主及按件重登记明细', null, '未核验', LEGACY_DIFFERENCE];
    return;
  }
  const beforeAggregate = aggregateRows(expected?.version === 3 ? expected.inventory.cells : []),
    afterAggregate = aggregateRows(actual.inventory.cells);
  for (const key of [...new Set([...beforeAggregate.keys(), ...afterAggregate.keys()])].sort()) {
    const left = beforeAggregate.get(key),
      right = afterAggregate.get(key),
      cell = (right ?? left)!;
    const label = `仓库 ${cell.warehouse} / 货主 ${cell.ownerName} / 商品 ${cell.product} / ${
      cell.sourceDelFlag === 0 ? '有效记录' : '已删除记录'
    }`;
    yield [`${label}包数`, expected ? (left?.packages ?? '不存在') : null, right?.packages ?? '不存在'];
    yield [`${label}吨数`, expected ? (left?.tonnes ?? '不存在') : null, right?.tonnes ?? '不存在'];
  }
  const beforeBuckets = bucketRows(expected?.version === 3 ? expected.inventory.bucketCells : []),
    afterBuckets = bucketRows(actual.inventory.bucketCells);
  for (const key of [...new Set([...beforeBuckets.keys(), ...afterBuckets.keys()])].sort()) {
    const left = beforeBuckets.get(key),
      right = afterBuckets.get(key),
      cell = (right ?? left)!;
    const label = `仓库 ${cell.warehouse} / 货主 ${cell.ownerName} / 商品 ${cell.product}`;
    yield [
      `${label} / 按件重登记件数`,
      expected ? (left ? String(left.pieces) : '不存在') : null,
      right ? String(right.pieces) : '不存在',
    ];
    yield [
      `${label} / 按件重登记重量（吨）`,
      expected ? (left ? gramsToTonnes(left.weightGrams) : '不存在') : null,
      right ? gramsToTonnes(right.weightGrams) : '不存在',
    ];
  }
}
