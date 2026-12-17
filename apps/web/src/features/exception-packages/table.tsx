import { useState, type Key, type ReactNode } from 'react';
import { ProTable } from '@ant-design/pro-components';
import type { TableProps } from 'antd';
import type { ExceptionPackageRow } from '@wms/contracts';
import { ColumnSettingButton } from '../../components/BusinessList/accessible-toolbar';
import { exceptionColumns } from './columns';
import { exceptionPageCopy as copy } from './copy';
import { ExceptionExpandedRow } from './expanded-row';
import { LEDGER_PAGE_SIZES, type LedgerSort, type LedgerState } from './ledger-params';

export function LedgerTable(props: {
  rows: ExceptionPackageRow[];
  total: number;
  loading: boolean;
  state: LedgerState;
  canVoid: boolean;
  emptyText: ReactNode;
  onVoid: (row: ExceptionPackageRow, trigger?: HTMLElement | null) => void;
  change: (values: Record<string, string | undefined>) => void;
}) {
  const [expanded, setExpanded] = useState<Key[]>([]);
  const change: NonNullable<TableProps<ExceptionPackageRow>['onChange']> = (pagination, _filters, sorter) => {
    const current = Array.isArray(sorter) ? sorter[0] : sorter;
    const field = current?.field;
    const order = current?.order;
    let sortBy: LedgerSort = 'date';
    let direction: 'asc' | 'desc' = 'desc';
    if (order) {
      sortBy = field === 'packages' ? 'packages' : 'date';
      direction = order === 'ascend' ? 'asc' : 'desc';
    }
    const pageSize = pagination.pageSize ?? props.state.pageSize;
    const page = pageSize !== props.state.pageSize ? 1 : (pagination.current ?? props.state.page);
    props.change({ page: String(page), pageSize: String(pageSize), sortBy, direction });
  };
  return (
    <ProTable<ExceptionPackageRow>
      rowKey="id"
      columns={exceptionColumns(props.state, props.onVoid, props.canVoid)}
      dataSource={props.rows}
      loading={props.loading}
      search={false}
      options={{
        density: false,
        fullScreen: false,
        reload: false,
        // F03-01：列设置触发改为真实 button（中文可访问名、键盘可达）。
        setting: { children: <ColumnSettingButton /> },
      }}
      columnsState={{ persistenceKey: 'p6-2-exception-ledger', persistenceType: 'localStorage' }}
      size="middle"
      tableLayout="fixed"
      rowClassName={(row) => (row.status === 'voided' ? 'exception-voided-row' : '')}
      expandable={{
        expandedRowKeys: expanded,
        onExpand: (next, row) => setExpanded(next ? [row.id] : []),
        expandedRowRender: (row) => <ExceptionExpandedRow row={row} />,
      }}
      pagination={{
        current: props.state.page,
        pageSize: props.state.pageSize,
        total: props.total,
        showSizeChanger: true,
        pageSizeOptions: LEDGER_PAGE_SIZES.map(String),
        showTotal: (total) => copy.total(total),
      }}
      locale={{ emptyText: props.emptyText }}
      onChange={change}
    />
  );
}
