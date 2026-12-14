import { useRef, type Key } from 'react';
import { Button } from 'antd';
import type { ListTableProps } from './table-types';
import { ExportPanel } from '../../features/web-exports/panel';
import { stockExportFields } from '@wms/contracts';

const outboundWeightFields: Record<string, string> = {
  plannedPackages: 'plannedWeightGrams',
  actualPackages: 'actualWeightGrams',
  remainingPackages: 'remainingWeightGrams',
};

export function ListExportPanel<Row extends { id: Key }>({
  data,
  state,
  name,
  columnPrefs,
  selection,
  refreshing,
  onOpen,
  label,
}: ListTableProps<Row> & { onOpen?: () => void; label?: string }) {
  const host = useRef<HTMLSpanElement>(null);
  const context = {
    kind: name,
    query: state.params,
    columns:
      name === 'outbound'
        ? columnPrefs.visible.flatMap((key) => {
            return outboundWeightFields[key] ? [key, outboundWeightFields[key]!] : [key];
          })
        : name === 'stock'
          ? stockExportFields(state.params.layer === 'aggregate' ? 'aggregate' : 'all').map((field) => field.key)
          : columnPrefs.visible,
    viewToken: data.viewToken ?? '',
    selected: selection.keys.map((id) => ({ id: String(id), token: selection.tokens[String(id)] ?? '' })),
    total: data.total,
    pageCount: data.items.length,
    matchedLineTotal: data.matchedTotals?.lineCount,
    matchedLinePageCount: data.items.reduce(
      (sum, row) => sum + Number((row as { matchedLineCount?: number }).matchedLineCount ?? 0),
      0,
    ),
  };
  if (!label)
    return (
      <div className="business-list-toolbar-slot">
        <ExportPanel onOpen={onOpen} refreshing={refreshing} context={context} />
      </div>
    );
  // P8-L：选中后结果条显示「批量导出」；导出抽屉仍复用同一个 ExportPanel，避免复制导出逻辑。
  return (
    <div className="business-list-toolbar-slot">
      <span ref={host} className="business-list-export-proxy" aria-hidden>
        <ExportPanel onOpen={onOpen} refreshing={refreshing} context={context} />
      </span>
      <Button
        aria-label={label}
        disabled={refreshing || !context.viewToken}
        onClick={() => host.current?.querySelector('button')?.click()}
      >
        {label}
      </Button>
    </div>
  );
}
