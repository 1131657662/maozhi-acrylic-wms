import { stockBalanceCopy, tonnes, type WebStockRow } from '@wms/contracts';
import { stockPageTotals } from './page-totals';
import { stockPageCopy } from './stock-copy';

const display = (value: number | null, weight = false) =>
  value === null ? stockPageCopy.missing : weight ? tonnes(value) : value;

function quantity(total: { packages: number | null; weightGrams: number | null }) {
  if (total.packages === null && total.weightGrams === null) return stockPageCopy.missing;
  return (
    <span style={{ whiteSpace: 'nowrap' }}>
      {display(total.packages)} {stockBalanceCopy.packages}
      <br />
      {display(total.weightGrams, true)} {stockBalanceCopy.tonnes}
    </span>
  );
}

/** 当前页合计：只加当前页返回字段；分行视图按件/吨，待发与可发不按整款推断。 */
export function stockTableSummary(rows: readonly WebStockRow[]) {
  const total = stockPageTotals(rows);
  // P20（S03）：当前页含待发/可发未知时不把占位数值合计成已知数。
  const pendingUnknown = rows.some(
    (row) =>
      (row as WebStockRow & { pendingUnknown?: boolean; pendingAllocation?: string }).pendingUnknown === true ||
      (row as WebStockRow & { pendingAllocation?: string }).pendingAllocation === 'unallocated',
  );
  const availableUnknown =
    pendingUnknown ||
    rows.some(
      (row) =>
        (row as WebStockRow & { availableUnknown?: boolean }).availableUnknown === true,
    );
  return {
    productName: stockPageCopy.pageTotal(rows.length),
    packages: display(total.packages),
    weightGrams: display(total.weightGrams, true),
    pending: pendingUnknown ? stockPageCopy.unknown : quantity(total.pending),
    available: availableUnknown ? stockPageCopy.unknown : quantity(total.available),
  };
}

export function stockTableSummaryFor(split: boolean) {
  return (rows: readonly WebStockRow[]) => {
    if (!split) return stockTableSummary(rows);
    const total = stockPageTotals(rows);
    return {
      productName: stockPageCopy.pageTotal(rows.length),
      packages: `${display(total.packages)} ${stockPageCopy.piecesUnit}`,
      weightGrams: display(total.weightGrams, true),
      pending: stockPageCopy.missing,
      available: stockPageCopy.missing,
    };
  };
}
