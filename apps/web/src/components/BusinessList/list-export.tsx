import type { Key } from 'react';
import type { ListTableProps } from './table-types';
import { ExportPanel } from '../../features/web-exports/panel';
import { stockListFields } from '@wms/contracts';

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
}: ListTableProps<Row> & { onOpen?: () => void }) {
  return (
    <div className="business-list-toolbar-slot">
      <ExportPanel
        onOpen={onOpen}
        refreshing={refreshing}
        context={{
          kind: name,
          query: state.params,
          columns:
            name === 'outbound'
              ? columnPrefs.visible.flatMap((key) => {
                  return outboundWeightFields[key] ? [key, outboundWeightFields[key]!] : [key];
                })
              : name === 'stock'
                ? stockListFields(state.params.layer === 'aggregate' ? 'aggregate' : 'all').map((field) => field.key)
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
        }}
      />
    </div>
  );
}
