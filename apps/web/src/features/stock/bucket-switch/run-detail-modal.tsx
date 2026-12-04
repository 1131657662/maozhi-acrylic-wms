import { Descriptions, Modal, Skeleton, Table, Tag, Typography } from 'antd';
import { listTime, tonnes, type BucketSwitchRun } from '@wms/contracts';
import { RequestError } from '../../../components/RequestError';
import { StatusTag } from '../../../components/ui';
import { spacing } from '../../../theme/design-tokens';
import { switchCopy as t } from './copy';
import { useSwitchRunDetail } from './use-switch';

/** 运行详情：run、影子桶明细与审计事件；不展示任何 UUID。 */
export function RunDetailModal({ run, close }: { run: BucketSwitchRun; close: () => void }) {
  const detail = useSwitchRunDetail(run.id);
  const data = detail.data;
  return (
    <Modal open width={760} title={t.detail.title(run.productName)} onCancel={close} footer={null}>
      <div style={{ display: 'grid', gap: spacing[16] }}>
        {detail.error ? (
          <RequestError error={detail.error} retry={() => void detail.refetch()} />
        ) : !data ? (
          <Skeleton active paragraph={{ rows: 5 }} />
        ) : (
          <>
            <Descriptions
              size="small"
              column={2}
              data-testid="switch-run-detail"
              items={[
                {
                  key: 'status',
                  label: t.detail.status,
                  children: <StatusTag status={t.status[data.run.status]} type={t.runStatusTone[data.run.status]} />,
                },
                { key: 'warehouse', label: t.detail.warehouse, children: data.run.warehouseName },
                { key: 'owner', label: t.detail.owner, children: data.run.ownerName },
                { key: 'product', label: t.cellInfo.product, children: data.run.productName },
                {
                  key: 'expected',
                  label: t.detail.expected,
                  children: `${data.run.expectedPackages} 包 / ${tonnes(data.run.expectedWeightGrams)} 吨`,
                },
                {
                  key: 'shadow',
                  label: t.detail.shadow,
                  children: `${data.run.shadow.pieces} 件 / ${tonnes(data.run.shadow.weightGrams)} 吨`,
                },
                { key: 'watermark', label: t.detail.watermark, children: data.run.watermark },
                { key: 'createdBy', label: t.detail.createdBy, children: data.run.createdBy },
                { key: 'createdAt', label: t.detail.createdAt, children: listTime(data.run.createdAt) },
                {
                  key: 'promotedAt',
                  label: t.detail.promotedAt,
                  children: data.run.promotedAt ? listTime(data.run.promotedAt) : t.dash,
                },
              ]}
            />
            {(data.run.reopenedFromRunId || data.run.supersededByRunId) && (
              <Typography.Text type="secondary">
                {data.run.reopenedFromRunId && t.detail.reopenedNote}
                {data.run.reopenedFromRunId && data.run.supersededByRunId && '；'}
                {data.run.supersededByRunId &&
                  `${t.detail.supersededNote}${
                    data.run.supersededAt ? `（${listTime(data.run.supersededAt)}）` : ''
                  }${data.run.supersededBy ? ` · ${data.run.supersededBy}` : ''}`}
              </Typography.Text>
            )}
            <div>
              <Typography.Text strong>{t.detail.shadowRows}</Typography.Text>
              <Table
                data-testid="switch-run-shadow-rows"
                style={{ marginTop: spacing[8] }}
                rowKey={(row) => `${row.batchId ?? ''}-${row.grade ?? ''}-${row.pieceWeightGrams}`}
                size="small"
                pagination={false}
                dataSource={data.shadowRows}
                locale={{ emptyText: t.detail.noShadowRows }}
                columns={[
                  { title: t.detail.shadowColumns.batchNo, render: (_, row) => row.batchNo ?? t.noBatch },
                  { title: t.detail.shadowColumns.grade, render: (_, row) => row.grade ?? t.noGrade },
                  {
                    title: t.detail.shadowColumns.kilograms,
                    align: 'right',
                    render: (_, row) => (row.pieceWeightGrams / 1000).toFixed(1),
                  },
                  { title: t.detail.shadowColumns.pieces, align: 'right', render: (_, row) => row.pieces },
                  { title: t.detail.shadowColumns.tonnes, align: 'right', render: (_, row) => tonnes(row.weightGrams) },
                ]}
              />
            </div>
            <div>
              <Typography.Text strong>{t.detail.events}</Typography.Text>
              <Table
                data-testid="switch-run-events"
                style={{ marginTop: spacing[8] }}
                rowKey={(row) => `${row.action}-${row.createdAt}-${row.actor}`}
                size="small"
                pagination={false}
                dataSource={data.events}
                locale={{ emptyText: t.detail.noEvents }}
                columns={[
                  { title: '动作', width: 140, render: (_, row) => <Tag>{row.action}</Tag> },
                  { title: '操作人', width: 100, render: (_, row) => row.actor },
                  { title: '时间', width: 170, render: (_, row) => listTime(row.createdAt) },
                  { title: '原因', render: (_, row) => row.reason ?? t.dash },
                ]}
              />
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}
