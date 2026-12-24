import { useState } from 'react';
import { Alert, Button, Input, Space, Table, Tag, Typography } from 'antd';
import { tonnes, type BucketSwitchCell } from '@wms/contracts';
import { EmptyState, StatusTag } from '../../../components/ui';
import { HintTooltip } from '../../../components/HintTooltip';
import { RequestError } from '../../../components/RequestError';
import { spacing } from '../../../theme/design-tokens';
import { CreateSwitchDrawer } from './create-drawer';
import { BUCKET_SWITCH_UI, switchCopy as t } from './copy';
import { switchUnsupported } from './error-text';
import { useSwitchCells } from './use-switch';

/** 可切换的 live 聚合库存：筛选、候选来源提示、进行中/盘点暂停状态与「发起切换」入口。 */
export function SwitchCellSection() {
  const [filter, setFilter] = useState('');
  const [cursor, setCursor] = useState<string | undefined>();
  const [history, setHistory] = useState<string[]>([]);
  const [creating, setCreating] = useState<BucketSwitchCell>();
  const cells = useSwitchCells({ productKeyword: filter, limit: BUCKET_SWITCH_UI.cellLimit, cursor });
  const retry = () => void cells.refetch();
  return (
    <section style={{ display: 'grid', gap: spacing[8] }}>
      <Space style={{ justifyContent: 'space-between', width: '100%' }}>
        <div>
          <Typography.Title level={5} style={{ margin: 0 }}>
            {t.cellsTitle}
          </Typography.Title>
          <Typography.Text type="secondary">{t.cellsHint(BUCKET_SWITCH_UI.cellLimit)}</Typography.Text>
        </div>
        <Button onClick={retry} loading={cells.isFetching}>
          {t.refresh}
        </Button>
      </Space>
      <Space wrap>
        <Input.Search
          aria-label={t.searchPlaceholder}
          placeholder={t.searchPlaceholder}
          defaultValue={filter}
          allowClear
          enterButton={t.search}
          style={{ width: 320 }}
          onSearch={(value) => {
            setFilter(value.trim());
            setCursor(undefined);
            setHistory([]);
          }}
        />
      </Space>
      {cells.error && switchUnsupported(cells.error) ? (
        <Alert
          type="warning"
          showIcon
          title={t.unsupported}
          action={
            <Button onClick={retry} loading={cells.isFetching}>
              {t.refresh}
            </Button>
          }
        />
      ) : cells.error ? (
        <RequestError error={cells.error} retry={retry} />
      ) : (
        <CellTable cells={cells.data?.items ?? []} loading={cells.isLoading} create={setCreating} />
      )}
      <Space>
        <Button
          disabled={!history.length || cells.isFetching}
          onClick={() => {
            const previous = history.at(-1) ?? '';
            setHistory(history.slice(0, -1));
            setCursor(previous || undefined);
          }}
        >
          {t.prev}
        </Button>
        <Button
          disabled={!cells.data?.nextCursor || cells.isFetching}
          onClick={() => {
            if (!cells.data?.nextCursor) return;
            setHistory([...history, cursor ?? '']);
            setCursor(cells.data.nextCursor);
          }}
        >
          {t.next}
        </Button>
      </Space>
      {creating && (
        <CreateSwitchDrawer
          key={`${creating.warehouseCode}:${creating.ownerCode}:${creating.productCode}`}
          cell={creating}
          onCreated={() => setCreating(undefined)}
          onClose={() => setCreating(undefined)}
        />
      )}
    </section>
  );
}

function CellTable({
  cells,
  loading,
  create,
}: {
  cells: BucketSwitchCell[];
  loading: boolean;
  create: (cell: BucketSwitchCell) => void;
}) {
  return (
    <Table<BucketSwitchCell>
      data-testid="switch-cells"
      rowKey={(row) => `${row.warehouseCode}:${row.ownerCode}:${row.productCode}`}
      dataSource={cells}
      loading={loading}
      size="small"
      pagination={false}
      tableLayout="fixed"
      scroll={{ x: 980 }}
      locale={{ emptyText: <EmptyState description={t.emptyCells} /> }}
      columns={[
        { title: t.cellsColumns.warehouse, width: 100, ellipsis: true, render: (_, row) => row.warehouseName },
        { title: t.cellsColumns.owner, width: 90, ellipsis: true, render: (_, row) => row.ownerName },
        {
          title: t.cellsColumns.product,
          width: 190,
          render: (_, row) => (
            <div>
              <div>{row.productName}</div>
              <Typography.Text type="secondary">{row.productModel ?? t.dash}</Typography.Text>
            </div>
          ),
        },
        {
          title: t.cellsColumns.packages,
          width: 90,
          align: 'right',
          render: (_, row) => <span data-testid="switch-cell-packages">{row.packages}</span>,
        },
        {
          title: t.cellsColumns.tonnes,
          width: 100,
          align: 'right',
          render: (_, row) => <span data-testid="switch-cell-tonnes">{tonnes(row.weightGrams)}</span>,
        },
        {
          title: t.cellsColumns.rebuild,
          width: 120,
          render: (_, row) =>
            row.canRebuild ? (
              <HintTooltip title={t.rebuildHint} focusable wrapperLabel={t.rebuild}>
                <Tag color="success" data-testid="switch-cell-rebuild">
                  {t.rebuild}
                </Tag>
              </HintTooltip>
            ) : (
              <HintTooltip
                title={
                  <ul style={{ margin: 0, paddingInlineStart: spacing[16] }}>
                    {row.rebuildBlockers.map((blocker) => (
                      <li key={blocker}>{blocker}</li>
                    ))}
                  </ul>
                }
                focusable
                wrapperLabel={t.count}
              >
                <Tag data-testid="switch-cell-rebuild">{t.count}</Tag>
              </HintTooltip>
            ),
        },
        {
          title: t.cellsColumns.run,
          width: 100,
          render: (_, row) =>
            row.run ? (
              <span data-testid="switch-cell-run">
                <StatusTag status={t.status[row.run.status]} type={t.runStatusTone[row.run.status]} />
              </span>
            ) : (
              t.dash
            ),
        },
        {
          title: t.cellsColumns.stocktake,
          width: 100,
          render: (_, row) =>
            row.stocktakePaused ? (
              <Tag color="warning" data-testid="switch-cell-stocktake">
                {t.paused}
              </Tag>
            ) : (
              <Typography.Text type="secondary">{t.stocktakeClear}</Typography.Text>
            ),
        },
        {
          title: t.cellsColumns.actions,
          width: 110,
          render: (_, row) => (
            <HintTooltip
              title={row.run ? t.createDisabled : row.stocktakePaused ? t.pausedDisabled : undefined}
              wrapperLabel={t.create}
            >
              <Button
                type="link"
                size="small"
                disabled={Boolean(row.run) || row.stocktakePaused}
                onClick={() => create(row)}
              >
                {t.create}
              </Button>
            </HintTooltip>
          ),
        },
      ]}
    />
  );
}
