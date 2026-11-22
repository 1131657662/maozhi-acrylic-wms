import type { ProColumns } from '@ant-design/pro-components';
import { columnText } from './column-settings';

const width = 56;

export function rowNumberColumn<Row>(offset: number): ProColumns<Row> {
  return {
    key: 'rowNumber',
    title: columnText.rowNumber,
    width,
    minWidth: width,
    align: 'right',
    className: 'business-list-row-number',
    // Sorting can move a retained record to a different index.
    shouldCellUpdate: () => true,
    render: (_, _row, index) => offset + index + 1,
  };
}
