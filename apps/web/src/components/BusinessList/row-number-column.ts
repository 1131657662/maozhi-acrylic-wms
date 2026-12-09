import type { ProColumns } from '@ant-design/pro-components';
import { columnText } from './column-settings';

/** P8-L：序号 48px，默认紧跟复选框并左固定，作为现场对单/交接的行锚点。 */
const width = 48;

export function rowNumberColumn<Row>(offset: number): ProColumns<Row> {
  return {
    key: 'rowNumber',
    title: columnText.rowNumber,
    width,
    minWidth: width,
    fixed: 'left',
    align: 'right',
    className: 'business-list-row-number',
    // Sorting can move a retained record to a different index.
    shouldCellUpdate: () => true,
    render: (_, _row, index) => offset + index + 1,
  };
}
