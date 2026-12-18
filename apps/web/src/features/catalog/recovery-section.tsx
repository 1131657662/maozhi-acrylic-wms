import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Alert, Button, Pagination, Skeleton, Space } from 'antd';
import { listTime, type CatalogUploadResult, type CatalogVersion } from '@wms/contracts';
import { RequestError } from '../../components/RequestError';
import { Card, EmptyState, SectionTitle, StatusTag } from '../../components/ui';
import { spacing } from '../../theme/design-tokens';
import { useIsAdmin } from '../auth/role-gate';
import { catalogKeys } from './keys';
import { catalogStatusPresentation, catalogVersionLabel, catalogWorkflowStageLabel } from './query-display';
import { catalogRecoveryCopy as copy } from './manage-copy';
import { candidateCopy } from './candidate-copy';
import { CandidateAbandon } from './candidate-abandon';
import { UploadTasks } from './upload-tasks';
import { CandidateRebuild } from './candidate-rebuild';

/**
 * P24 恢复候选章节：当前处理中的候选、服务端候选版本（进行中/已提交/已放弃）与继续核对入口。
 * 刷新或重新进入后可从服务端候选版本恢复；放弃（admin + 原因 + 二次确认）保留只读证据。
 * 上传/解析任务列表在导入章节显示（任务按幂等键可查）。
 */
export function CatalogRecoverySection({
  ownerCode,
  candidate,
  currentVersion,
  onResume,
  onRebuilt,
}: {
  ownerCode: string;
  candidate: CatalogUploadResult | null;
  currentVersion?: CatalogVersion | null;
  onResume: (version: CatalogVersion) => void;
  onRebuilt?: (result: CatalogUploadResult) => void;
}) {
  const admin = useIsAdmin();
  const [page, setPage] = useState(1);
  const history = useQuery({
    ...catalogKeys.history(ownerCode, page),
    enabled: Boolean(ownerCode),
  });
  const candidates = (history.data?.items ?? []).filter(
    (version) => version.status !== 'published' || version.versionId === currentVersion?.versionId,
  );
  const resumable = candidates.filter(
    (version) => version.versionId !== candidate?.version?.versionId && version.status !== 'published',
  );
  return (
    <section data-testid="catalog-section-recovery">
      <Space orientation="vertical" size={spacing[16]} style={{ width: '100%' }}>
        <Card title={<SectionTitle title={copy.title} />}>
          <Space orientation="vertical" size={spacing[16]} style={{ width: '100%' }}>
            <Alert type="info" showIcon title={copy.hint} />
            {!ownerCode && <EmptyState description={copy.ownerRequired} />}
            {ownerCode && (
              <>
                <div>
                  <SectionTitle title={copy.currentCandidate} />
                  {candidate?.version ? (
                    <Space wrap size={spacing[8]} style={{ marginTop: spacing[8] }}>
                      <StatusTag
                        status={`${catalogVersionLabel(candidate.version)} ${catalogStatusPresentation(candidate.version.status).label}`}
                        type={candidate.version.status === 'abandoned' ? 'warning' : 'processing'}
                      />
                      {candidate.version.sourceName && (
                        <span>{candidate.version.sourceName}</span>
                      )}
                      <Button onClick={() => onResume(candidate.version!)} size="small">
                        {copy.resume(catalogVersionLabel(candidate.version))}
                      </Button>
                    </Space>
                  ) : (
                    <div style={{ marginTop: spacing[8] }}>
                      <EmptyState description="当前没有正在处理的候选；可从下方服务端候选版本恢复。" />
                    </div>
                  )}
                </div>
                <div>
                  <SectionTitle title={copy.serverCandidates} />
                  {history.isLoading && !history.data && <Skeleton active paragraph={{ rows: 2 }} />}
                  {history.error && (
                    <RequestError
                      type="error"
                      error={history.error}
                      action={<Button onClick={() => void history.refetch()}>{copy.retry}</Button>}
                    />
                  )}
                  {history.data && resumable.length === 0 && !history.isLoading && (
                    <EmptyState description={copy.empty} />
                  )}
                  <Space orientation="vertical" size={spacing[8]} style={{ width: '100%', marginTop: spacing[8] }}>
                    {resumable.map((version) => {
                      const status = catalogStatusPresentation(version.status);
                      return (
                        <Space
                          key={version.versionId}
                          wrap
                          size={spacing[8]}
                          data-testid={`catalog-recovery-item-${version.versionId}`}
                        >
                          <StatusTag
                            status={`${catalogVersionLabel(version)} ${status.label}`}
                            type={status.tone}
                          />
                          {version.workflowStage && version.status !== 'abandoned' && (
                            <StatusTag
                              status={catalogWorkflowStageLabel(version.workflowStage)}
                              type={version.workflowStage === 'stale' ? 'warning' : 'processing'}
                            />
                          )}
                          <span>{version.sourceName}</span>
                          <span>{`上传于 ${listTime(version.createdAt)}`}</span>
                          {version.abandonment && <span>{`放弃原因：${version.abandonment.reason}`}</span>}
                          <Button onClick={() => onResume(version)}>
                            {version.status === 'abandoned'
                              ? candidateCopy.reviewAbandoned(catalogVersionLabel(version))
                              : copy.resume(catalogVersionLabel(version))}
                          </Button>
                          {admin && version.status === 'validated' && (
                            <CandidateAbandon versionId={version.versionId} />
                          )}
                          {admin && onRebuilt && version.workflowStage === 'stale' && version.status === 'validated' && (
                            <CandidateRebuild versionId={version.versionId} onCandidate={onRebuilt} />
                          )}
                        </Space>
                      );
                    })}
                  </Space>
                  {history.data && history.data.total > 20 && (
                    <Pagination
                      style={{ marginTop: spacing[8] }}
                      current={page}
                      pageSize={20}
                      total={history.data.total}
                      onChange={setPage}
                      showSizeChanger={false}
                    />
                  )}
                </div>
              </>
            )}
          </Space>
        </Card>
        {ownerCode && (
          <Card title={<SectionTitle title={copy.uploadTasks} />}>
            <Space orientation="vertical" size={spacing[8]} style={{ width: '100%' }}>
              <Alert type="info" showIcon title={copy.taskEmpty} description={copy.parseErrorsHint} />
              <UploadTasks ownerCode={ownerCode} />
            </Space>
          </Card>
        )}
      </Space>
    </section>
  );
}
