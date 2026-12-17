import { useQuery } from '@tanstack/react-query';
import { Alert, Button, Space } from 'antd';
import { listTime, type CatalogUploadResult, type CatalogVersion } from '@wms/contracts';
import { RequestError } from '../../components/RequestError';
import { Card, SectionTitle, StatusTag } from '../../components/ui';
import { spacing } from '../../theme/design-tokens';
import { useIsAdmin } from '../auth/role-gate';
import { DiffPreview } from './diff-preview';
import { catalogKeys } from './keys';
import { catalogCandidateBaseState } from './catalog-query-state';
import { catalogStatusPresentation, catalogVersionLabel } from './query-display';
import { CandidateAbandon } from './candidate-abandon';
import { CandidateRebuild } from './candidate-rebuild';
import { CandidateEvidence } from './candidate-evidence';
import { CandidatePublish } from './candidate-publish';
import { candidateCopy as copy } from './candidate-copy';

export function CatalogCandidate({
  upload,
  allowed,
  ownerName,
  currentVersion,
  overviewRevision,
  writeBlockedReason,
  onCandidate,
}: {
  upload: CatalogUploadResult;
  allowed: boolean;
  ownerName: string;
  currentVersion?: CatalogVersion | null;
  overviewRevision?: number;
  writeBlockedReason?: string | null;
  onCandidate: (result: CatalogUploadResult) => void;
}) {
  const { data: detail, error: detailError, refetch } = useQuery(catalogKeys.version(upload.version!.versionId));
  const admin = useIsAdmin();
  const version = detail ?? upload.version!;
  const status = catalogStatusPresentation(version.status);
  const baseState = catalogCandidateBaseState({
    baseVersionId: version.baseVersionId,
    baseRevision: version.baseRevision,
    currentVersion,
    overviewRevision,
    initialLabel: copy.publishInitialBase,
    unknownLabel: copy.publishBaseUnknown,
  });
  const baseMatches = baseState.matches;
  const publishBlockedReason = writeBlockedReason ?? (baseMatches ? null : copy.publishBaseChanged);
  return (
    <Space orientation="vertical" size={spacing[16]} style={{ width: '100%' }}>
      <Card
        title={<SectionTitle title={copy.candidateTitle(catalogVersionLabel(version), status.label)} />}
        extra={<StatusTag status={status.label} type={status.tone} />}
        testId="catalog-candidate"
      >
        <Space orientation="vertical" size={spacing[16]} style={{ width: '100%' }}>
          <CandidateSummary version={version} upload={upload} />
          {detailError && (
            <RequestError
              type="error"
              error={detailError}
              action={<Button onClick={() => void refetch()}>{copy.retry}</Button>}
            />
          )}
          {/* 发布 / 放弃 / 重建整版目录仅管理员可做；仓管员只能上传形成候选。 */}
          {admin && (
            <CandidatePublish
              version={version}
              allowed={allowed && !detailError && !!detail && baseMatches}
              ownerName={ownerName}
              baseLabel={baseState.label}
              blockedReason={publishBlockedReason}
            />
          )}
          {admin && <CandidateActions version={version} onCandidate={onCandidate} />}
          <DiffPreview
            key={version.versionId}
            version={version}
            againstLabel={
              version.baseVersionId === null && baseMatches ? undefined : baseState.label
            }
          />
        </Space>
      </Card>
      <CandidateEvidence key={version.versionId} versionId={version.versionId} />
    </Space>
  );
}
function CandidateActions({
  version,
  onCandidate,
}: {
  version: CatalogVersion;
  onCandidate: (result: CatalogUploadResult) => void;
}) {
  if (version.status === 'published') return null;
  return (
    <Space orientation="vertical" size={spacing[16]}>
      <CandidateRebuild
        versionId={version.versionId}
        onCandidate={onCandidate}
        primary={version.status === 'abandoned'}
      />
      {version.status === 'validated' && (
        <div>
          <CandidateAbandon versionId={version.versionId} />
        </div>
      )}
    </Space>
  );
}
function CandidateSummary({ version, upload }: { version: CatalogVersion; upload: CatalogUploadResult }) {
  return (
    <>
      <Space wrap>
        <strong>{copy.added(version.diffCounts.added)}</strong>
        <strong>{copy.removed(version.diffCounts.removed)}</strong>
        <strong>{copy.weightChanged(version.diffCounts.weight)}</strong>
        <span>{copy.specChanged(version.diffCounts.spec)}</span>
      </Space>
      <Space wrap data-testid="candidate-mapping-counts">
        <StatusTag status={`整版 ${version.entryCount} 条`} type="default" />
        <StatusTag status={`已映射商品 ${mappingCount(upload.mappedCount)}`} type="processing" />
        <StatusTag status={`未映射商品 ${mappingCount(upload.unmappedCount)}`} type="warning" />
      </Space>
      {(upload.unmappedCount ?? 0) > 0 && (
        <Alert
          type="info"
          title={copy.mappedTitle}
          description={copy.mappedHint}
        />
      )}
      <Alert type="info" title={copy.historyTitle} description={copy.historyHint} />
      {version.abandonment && <AbandonmentEvidence evidence={version.abandonment} />}
    </>
  );
}
/** 历史候选（版本历史恢复/旧目录复制）没有上传时的映射计数：显示“未统计”，不能伪装成 0。 */
function mappingCount(value: number | undefined): string {
  return value === undefined ? '未统计' : `${value} 条`;
}
function AbandonmentEvidence({ evidence }: { evidence: NonNullable<CatalogVersion['abandonment']> }) {
  return (
    <Alert
      type="warning"
      title={copy.abandoned}
      description={
        <>
          <div>
            {copy.reason}：{evidence.reason}
          </div>
          <div>
            {copy.time}：{listTime(evidence.createdAt)}
          </div>
          <div>
            {copy.actor}：{evidence.actor}
          </div>
        </>
      }
    />
  );
}
