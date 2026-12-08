import type { ProColumns } from '@ant-design/pro-components';
import { DownOutlined } from '@ant-design/icons';
import { Link } from '@umijs/max';
import { Button, Dropdown, Space, Tag } from 'antd';
import { cycleCountStatusLabels, cycleTypeLabels, listTime, type CycleCountRow } from '@wms/contracts';
import { spacing } from '../../theme/design-tokens';
import { cyclePageCopy as copy } from './copy';

function layerText(row: CycleCountRow): string {
  return row.inventoryLayer === 'bucket' ? copy.layerBucket : copy.layerAggregate;
}

function scopeText(row: CycleCountRow): string {
  if (row.scopeKind === 'area') return copy.scopeArea(row.scopeArea ?? '—');
  if (row.scopeKind === 'sample') return copy.scopeSample(row.samplePercent ?? 0);
  return row.inventoryLayer === 'bucket' ? copy.scopeProductsBucket(row.lineCount) : copy.scopeProducts(row.lineCount);
}

function statusColor(status: CycleCountRow['status']) {
  return status === 'counting' ? 'warning' : status === 'completed' ? 'success' : 'default';
}

export function cycleColumns(props: {
  onVoid: (row: CycleCountRow) => void;
  warehouseActive?: Map<string, boolean>;
}): ProColumns<CycleCountRow>[] {
  return [
    {
      title: copy.columns.number,
      dataIndex: 'number',
      width: 176,
      fixed: 'left',
      ellipsis: true,
      render: (_, row) => (
        <Link to={`/cycle-counts/${row.id}`} data-testid="cycle-number">
          {row.number}
        </Link>
      ),
    },
    {
      title: copy.columns.warehouse,
      dataIndex: 'warehouseName',
      width: 96,
      ellipsis: true,
      render: (_, row) => (
        <span data-testid="cycle-warehouse">
          {row.warehouseName}
          {props.warehouseActive?.get(row.warehouseCode) === false && (
            <Tag style={{ marginInlineStart: spacing[4] }}>{copy.warehouseInactive}</Tag>
          )}
        </span>
      ),
    },
    {
      title: copy.columns.scope,
      dataIndex: 'scopeKind',
      width: 196,
      render: (_, row) => (
        <div>
          <div data-testid="cycle-scope">{scopeText(row)}</div>
          <div data-testid="cycle-scope-meta" className="cycle-secondary">
            {copy.layerCycle(layerText(row), cycleTypeLabels[row.cycleType])}
          </div>
        </div>
      ),
    },
    {
      title: copy.columns.businessDate,
      dataIndex: 'businessDate',
      width: 100,
      render: (_, row) => row.businessDate,
    },
    {
      title: copy.columns.progress,
      dataIndex: 'recordedCount',
      width: 108,
      render: (_, row) => (
        <div data-testid="cycle-progress">
          <div>
            {copy.progress(row.recordedCount, row.lineCount, row.inventoryLayer === 'bucket' ? '桶' : '行')}
          </div>
          <div data-testid="cycle-locked" className="cycle-secondary">
            {copy.lockedLine(row.lockedCellCount)}
          </div>
        </div>
      ),
    },
    {
      title: copy.columns.delta,
      dataIndex: 'changedCount',
      width: 126,
      render: (_, row) => {
        const bucket = row.inventoryLayer === 'bucket';
        const zero = row.changedCount === 0 && row.packagesDelta === 0 && row.weightDeltaGrams === 0;
        return (
          <div data-testid="cycle-delta">
            <div>{bucket ? copy.deltaLine(row.changedCount) : copy.deltaLines(row.changedCount)}</div>
            <div
              data-testid="cycle-delta-detail"
              className={zero ? 'cycle-secondary' : 'cycle-secondary cycle-delta-nonzero'}
            >
              {copy.deltaDetail(row.packagesDelta, row.weightDeltaGrams, bucket ? '件' : '包')}
            </div>
          </div>
        );
      },
    },
    {
      title: copy.columns.status,
      dataIndex: 'status',
      width: 88,
      render: (_, row) => (
        <Tag data-testid="cycle-status" color={statusColor(row.status)}>
          {cycleCountStatusLabels[row.status]}
        </Tag>
      ),
    },
    {
      title: copy.columns.actions,
      key: 'action',
      width: 112,
      fixed: 'right',
      hideInSetting: true,
      render: (_, row) => (
        <span onClick={(event) => event.stopPropagation()}>
          {row.status === 'counting' ? (
            <Space size={spacing[4]}>
              <Link to={`/cycle-counts/${row.id}`} data-testid="cycle-continue">
                {copy.continue}
              </Link>
              <Dropdown
                trigger={['click']}
                menu={{
                  items: [
                    {
                      key: 'void',
                      danger: true,
                      label: copy.void,
                      onClick: () => props.onVoid(row),
                    },
                  ],
                }}
              >
                <Button
                  type="link"
                  size="small"
                  data-testid="cycle-more"
                  style={{ paddingInline: 0 }}
                >
                  {copy.more} <DownOutlined style={{ fontSize: 10 }} />
                </Button>
              </Dropdown>
            </Space>
          ) : (
            <Link to={`/cycle-counts/${row.id}`} data-testid="cycle-view">
              {copy.view}
            </Link>
          )}
        </span>
      ),
    },
    {
      title: copy.columns.createdBy,
      dataIndex: 'createdBy',
      width: 110,
      hideInTable: true,
    },
    {
      title: copy.columns.createdAt,
      dataIndex: 'createdAt',
      width: 160,
      hideInTable: true,
      render: (_, row) => listTime(row.createdAt),
    },
  ];
}
