import type { ReactNode } from 'react';
import { ProTable } from '@ant-design/pro-components';
import { useNavigate } from '@umijs/max';
import type { CycleCountRow } from '@wms/contracts';
import { ColumnSettingButton } from '../../components/BusinessList/accessible-toolbar';
import { cycleColumns } from './columns';
import { cyclePageCopy as copy } from './copy';
import { CYCLE_PAGE_SIZES, type CycleListState } from './list-params';

export function CycleTable(props: {
  rows: CycleCountRow[];
  total: number;
  loading: boolean;
  state: CycleListState;
  warehouseActive?: Map<string, boolean>;
  emptyText: ReactNode;
  onVoid: (row: CycleCountRow) => void;
  change: (values: Record<string, string | undefined>) => void;
}) {
  const navigate = useNavigate();
  return (
    <ProTable<CycleCountRow>
      rowKey="id"
      headerTitle={copy.listTitle}
      columns={cycleColumns({ onVoid: props.onVoid, warehouseActive: props.warehouseActive })}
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
      columnsState={{ persistenceKey: 'p6-3-cycle-list', persistenceType: 'localStorage' }}
      size="middle"
      tableLayout="fixed"
      scroll={{ x: 1002 }}
      onRow={(row) => ({
        'data-testid': 'cycle-row',
        tabIndex: 0,
        onClick: (event) => {
          if ((event.target as HTMLElement).closest('a,button,.ant-dropdown')) return;
          navigate(`/cycle-counts/${row.id}`);
        },
        onKeyDown: (event) => {
          if (event.key !== 'Enter' || event.target !== event.currentTarget) return;
          event.preventDefault();
          navigate(`/cycle-counts/${row.id}`);
        },
      })}
      pagination={{
        current: props.state.page,
        pageSize: props.state.pageSize,
        total: props.total,
        showSizeChanger: true,
        pageSizeOptions: CYCLE_PAGE_SIZES.map(String),
        showTotal: (total) => copy.total(total),
        onChange: (page, pageSize) =>
          props.change({
            page: String(pageSize !== props.state.pageSize ? 1 : page),
            pageSize: String(pageSize),
          }),
      }}
      locale={{ emptyText: props.emptyText }}
    />
  );
}
