import { Alert, Button, Space, Typography } from 'antd';
import type { CatalogVersion } from '@wms/contracts';
import { businessCopy } from '../../business-copy';
import { RequestError } from '../../components/RequestError';
import { useLockedConfirm } from '../../components/form-protection/use-locked-confirm';
import { formCopy } from '../../components/form-protection/copy';
import { spacing } from '../../theme/design-tokens';
import { usePublish } from './use-publish';
import { candidateCopy as copy } from './candidate-copy';
import { catalogVersionLabel } from './query-display';

/**
 * P23-13：发布确认补齐货主、原版、目标版、增减与变更，并明示候选不改当前查询。
 * 任务/权限/发布 CAS 与幂等语义不变；基准已变化或停用/关闭/门禁阻断时禁用发布并说明。
 */
export function CandidatePublish({
  version,
  allowed,
  ownerName,
  baseLabel,
  blockedReason,
}: {
  version: CatalogVersion;
  allowed: boolean;
  ownerName: string;
  baseLabel: string;
  blockedReason?: string | null;
}) {
  const modal = useLockedConfirm();
  const { mutateAsync: publish, isPending: publishing, error: publishError } = usePublish(version.uploadId);
  if (version.status === 'published') return <Alert type="success" showIcon title={copy.published} />;
  const targetLabel = catalogVersionLabel(version);
  const counts = version.diffCounts;
  const confirm = () =>
    modal.confirm({
      title: copy.publishTitle(targetLabel),
      content: (
        <Space orientation="vertical" size={spacing[8]} style={{ width: '100%' }}>
          <div>
            <strong>{copy.publishOwner}：</strong>
            {ownerName}
          </div>
          <div>
            <strong>{copy.publishBase}：</strong>
            {baseLabel}
          </div>
          <div>
            <strong>{copy.publishTarget}：</strong>
            {targetLabel}
          </div>
          <div>
            <strong>{copy.publishChanges}：</strong>
            {`${copy.added(counts.added)} / ${copy.removed(counts.removed)} / ${copy.weightChanged(counts.weight)} / ${copy.specChanged(counts.spec)} / ${copy.unchanged} ${counts.unchanged} 条`}
          </div>
          <div>
            {copy.publishCount(version.entryCount)}。{copy.publishNoRecord}
          </div>
          {version.entryCount === 0 && <div>{businessCopy.catalogCandidate1}</div>}
          <Typography.Text type="secondary">{copy.publishNotChangingQuery}</Typography.Text>
        </Space>
      ),
      okText: copy.confirmPublish,
      cancelText: copy.cancel,
      onOk: () => publish(version),
    });
  return (
    <Space orientation="vertical" size={spacing[8]} style={{ width: '100%' }}>
      {publishError && <RequestError type="error" showIcon error={publishError} />}
      {blockedReason && (
        <Alert type="warning" showIcon title={`${copy.publishBlockedPrefix}${blockedReason}`} />
      )}
      <Button
        type={version.status === 'abandoned' ? 'default' : 'primary'}
        loading={publishing}
        disabled={!allowed || modal.busy || version.status === 'abandoned' || Boolean(blockedReason)}
        onClick={confirm}
      >
        {modal.busy ? formCopy.submitting : copy.publish}
      </Button>
    </Space>
  );
}
