import { Button, Space, Table, Typography } from 'antd';
import { listTime, tonnes, type BucketSwitchRun } from '@wms/contracts';
import { EmptyState, StatusTag } from '../../../components/ui';
import { switchCopy as t } from './copy';

export interface RunActions {
  detail: (run: BucketSwitchRun) => void;
  reconcile: (run: BucketSwitchRun) => void;
  promote: (run: BucketSwitchRun) => void;
  abort: (run: BucketSwitchRun) => void;
  retry: (run: BucketSwitchRun) => void;
}

/** 运行列表：状态中文标签、expected/影子合计与按状态开放的操作。 */
export function RunTable({
  runs,
  loading,
  actions,
}: {
  runs: BucketSwitchRun[];
  loading: boolean;
  actions: RunActions;
}) {
  return (
    <Table<BucketSwitchRun>
      data-testid="switch-runs"
      rowKey="id"
      dataSource={runs}
      loading={loading}
      size="small"
      pagination={false}
      tableLayout="fixed"
      scroll={{ x: 1010 }}
      locale={{ emptyText: <EmptyState description={t.emptyRuns} /> }}
      columns={[
        {
          title: t.runsColumns.status,
          width: 90,
          render: (_, row) => <StatusTag status={t.status[row.status]} type={t.runStatusTone[row.status]} />,
        },
        {
          title: t.runsColumns.product,
          width: 150,
          render: (_, row) => (
            <div>
              <div data-testid="switch-run-product">{row.productName}</div>
              <Typography.Text type="secondary">{row.productModel ?? t.dash}</Typography.Text>
            </div>
          ),
        },
        { title: t.runsColumns.warehouse, width: 90, ellipsis: true, render: (_, row) => row.warehouseName },
        { title: t.runsColumns.owner, width: 70, ellipsis: true, render: (_, row) => row.ownerName },
        {
          title: t.runsColumns.expected,
          width: 115,
          align: 'right',
          render: (_, row) => `${row.expectedPackages} 包 / ${tonnes(row.expectedWeightGrams)} 吨`,
        },
        {
          title: t.runsColumns.shadow,
          width: 105,
          align: 'right',
          render: (_, row) => `${row.shadow.pieces} 件 / ${tonnes(row.shadow.weightGrams)} 吨`,
        },
        { title: t.runsColumns.createdBy, width: 75, render: (_, row) => row.createdBy },
        {
          title: t.runsColumns.createdAt,
          width: 115,
          render: (_, row) => <span data-testid="switch-run-created-at">{listTime(row.createdAt)}</span>,
        },
        {
          title: t.runsColumns.actions,
          width: 200,
          render: (_, row) => (
            <Space size={4} wrap>
              <Button type="link" size="small" onClick={() => actions.detail(row)}>
                {t.operations.detail}
              </Button>
              {row.status === 'shadow' && (
                <>
                  <Button type="link" size="small" onClick={() => actions.reconcile(row)}>
                    {t.operations.reconcile}
                  </Button>
                  <Button type="link" size="small" onClick={() => actions.promote(row)}>
                    {t.operations.promote}
                  </Button>
                  <Button type="link" size="small" danger onClick={() => actions.abort(row)}>
                    {t.operations.abort}
                  </Button>
                  <Button type="link" size="small" onClick={() => actions.retry(row)}>
                    {t.operations.retry}
                  </Button>
                </>
              )}
              {row.status === 'aborted' && (
                <Button type="link" size="small" onClick={() => actions.retry(row)}>
                  {t.operations.retry}
                </Button>
              )}
            </Space>
          ),
        },
      ]}
    />
  );
}
