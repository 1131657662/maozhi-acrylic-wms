import { Alert, Button, Descriptions, Modal, Skeleton, Space, Tag, Typography } from 'antd';
import { tonnes, type BucketSwitchRun } from '@wms/contracts';
import { RequestError } from '../../../components/RequestError';
import { spacing } from '../../../theme/design-tokens';
import { switchCopy as t } from './copy';
import { useReconcileRun } from './use-switch';

/** 只读对账：当前聚合库存、水位、影子合计与提升阻断原因；不写库。 */
export function ReconcileModal({ run, close }: { run: BucketSwitchRun; close: () => void }) {
  const reconcile = useReconcileRun(run.id);
  const data = reconcile.data;
  return (
    <Modal
      open
      width={680}
      title={t.reconcile.title(run.productName)}
      onCancel={close}
      footer={
        <Space>
          <Button onClick={close}>关闭</Button>
          <Button onClick={() => void reconcile.refetch()} loading={reconcile.isFetching}>
            {t.reconcile.refresh}
          </Button>
        </Space>
      }
    >
      <div style={{ display: 'grid', gap: spacing[16] }}>
        <Alert type="info" showIcon title={t.reconcile.intro} />
        {reconcile.error ? (
          <RequestError error={reconcile.error} retry={() => void reconcile.refetch()} />
        ) : !data ? (
          <Skeleton active paragraph={{ rows: 4 }} />
        ) : (
          <>
            <Descriptions
              size="small"
              column={2}
              data-testid="switch-reconcile"
              items={[
                {
                  key: 'current',
                  label: t.reconcile.current,
                  children: `${data.current.packages} 包 / ${tonnes(data.current.weightGrams)} 吨`,
                },
                {
                  key: 'expected',
                  label: t.reconcile.expected,
                  children: `${data.run.expectedPackages} 包 / ${tonnes(data.run.expectedWeightGrams)} 吨`,
                },
                { key: 'watermark', label: t.reconcile.watermark, children: data.watermark },
                {
                  key: 'shadow',
                  label: t.reconcile.shadow,
                  children: `${data.shadow.pieces} 件 / ${tonnes(data.shadow.weightGrams)} 吨`,
                },
                {
                  key: 'canPromote',
                  label: t.reconcile.conclusion,
                  children: data.canPromote ? (
                    <Tag color="success">{t.reconcile.canPromote}</Tag>
                  ) : (
                    <Tag color="error">{t.reconcile.blocked}</Tag>
                  ),
                },
              ]}
            />
            {data.blockers.length > 0 && (
              <Alert
                type="error"
                showIcon
                title={t.reconcile.blockers}
                description={
                  <ul style={{ margin: 0, paddingInlineStart: spacing[16] }} data-testid="switch-reconcile-blockers">
                    {data.blockers.map((blocker, index) => (
                      <li key={`${blocker.code}-${index}`}>{blocker.message}</li>
                    ))}
                  </ul>
                }
              />
            )}
            <Typography.Text type="secondary">{t.runsHint}</Typography.Text>
          </>
        )}
      </div>
    </Modal>
  );
}
