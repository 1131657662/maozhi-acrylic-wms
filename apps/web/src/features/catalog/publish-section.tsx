import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Alert, App, Button, Radio, Space, Typography } from 'antd';
import { listTime, type CatalogUploadResult, type CatalogVersion } from '@wms/contracts';
import { ApiError } from '../../api/client';
import { RequestError } from '../../components/RequestError';
import { useLockedConfirm } from '../../components/form-protection/use-locked-confirm';
import { Card, EmptyState, SectionTitle, StatusTag } from '../../components/ui';
import { spacing } from '../../theme/design-tokens';
import { useIsAdmin } from '../auth/role-gate';
import { CatalogCandidate } from './candidate';
import { CandidateAbandon } from './candidate-abandon';
import { CandidateRebuild } from './candidate-rebuild';
import { CandidateEvidence } from './candidate-evidence';
import { DiffPreview } from './diff-preview';
import { catalogCandidateBaseState } from './catalog-query-state';
import { catalogP24Keys, publishCatalogVersion, submitCandidate } from './p24-api';
import { useCatalogP24Command } from './p24-command';
import { catalogPublishCopy as copy } from './manage-copy';
import { candidateCopy } from './candidate-copy';
import { catalogQueryCopy } from './query-copy';
import {
  catalogPublishKindLabel,
  catalogStatusPresentation,
  catalogVersionLabel,
  catalogWorkflowStageLabel,
} from './query-display';

function isUncertain(error: unknown): boolean {
  return error instanceof ApiError && (error.status === 0 || error.kind === 'TIMEOUT' || error.kind === 'NETWORK' || error.kind === 'UNAVAILABLE');
}

/**
 * P24 差异与发布章节：候选详情（服务端权威）→ 双发布态与阻塞原因 → 发布确认（基准/范围/删增改/未映射/影响）
 * → 放弃/重建（admin）/ 提交管理员（operator）/ 纠错入口（admin，已发布）。
 * 发布资格取 `GET /catalog/candidates/:versionId` 的 readiness；前端禁用不代替服务端门禁。
 */
export function CatalogPublishSection({
  upload,
  allowed,
  ownerName,
  currentVersion,
  overviewRevision,
  writeBlockedReason,
  onCandidate,
  onGoCorrection,
}: {
  upload: CatalogUploadResult;
  allowed: boolean;
  ownerName: string;
  currentVersion?: CatalogVersion | null;
  overviewRevision?: number;
  writeBlockedReason?: string | null;
  onCandidate: (result: CatalogUploadResult) => void;
  onGoCorrection?: () => void;
}) {
  const { message } = App.useApp();
  const admin = useIsAdmin();
  const modal = useLockedConfirm();
  const version = upload.version!;
  const detailQuery = useQuery(catalogP24Keys.candidate(version.versionId));
  const [kind, setKind] = useState<'reference' | 'scan_ready'>('reference');
  const [published, setPublished] = useState<string | null>(null);
  const [publishUncertain, setPublishUncertain] = useState(false);
  const [submitError, setSubmitError] = useState(false);
  const publish = useCatalogP24Command(
    (
      input: {
        versionId: number;
        baseRevision: number;
        contentSha256: string;
        expectedRevision: number;
        publishKind: 'reference' | 'scan_ready';
      },
      key: string,
    ) =>
      publishCatalogVersion(
        input.versionId,
        {
          baseRevision: input.baseRevision,
          contentSha256: input.contentSha256,
          publishKind: input.publishKind,
          expectedRevision: input.expectedRevision,
        },
        key,
      ),
  );
  const submit = useCatalogP24Command(
    (input: { versionId: number; expectedRevision: number }, key: string) =>
      submitCandidate(input.versionId, { expectedRevision: input.expectedRevision }, key),
  );
  if (detailQuery.isError) {
    // 旧候选（P24 之前）没有候选详情：回退既有发布/差异流程，仍按服务端门禁。
    return (
      <CatalogCandidate
        upload={upload}
        allowed={allowed}
        ownerName={ownerName}
        currentVersion={currentVersion}
        overviewRevision={overviewRevision}
        writeBlockedReason={writeBlockedReason}
        onCandidate={onCandidate}
      />
    );
  }
  const detail = detailQuery.data;
  const detailVersion = detail?.version ?? version;
  const status = catalogStatusPresentation(detailVersion.status);
  const baseState = catalogCandidateBaseState({
    baseVersionId: detailVersion.baseVersionId,
    baseRevision: detailVersion.baseRevision,
    currentVersion,
    overviewRevision,
    initialLabel: candidateCopy.publishInitialBase,
    unknownLabel: candidateCopy.publishBaseUnknown,
  });
  const baseMatches = baseState.matches;
  const stale = detail?.workflowStage === 'stale';
  const blockedReason = writeBlockedReason ?? (baseMatches ? null : candidateCopy.publishBaseChanged);
  const kindReadiness = detail
    ? kind === 'reference'
      ? detail.readiness.reference
      : detail.readiness.scanReady
    : null;
  const canPublish = Boolean(
    admin &&
      detail &&
      allowed &&
      baseMatches &&
      !stale &&
      !blockedReason &&
      detailVersion.status !== 'published' &&
      detailVersion.status !== 'abandoned' &&
      kindReadiness?.eligible,
  );
  const scopeText = detail?.importScope ? (detail.importScope === 'full' ? copy.scopeFull : copy.scopeIncremental) : copy.scopeUnknown;
  function refreshAfterUncertain() {
    void detailQuery.refetch().then((result) => {
      if (result.data?.version.status === 'published') {
        setPublished(copy.queriedPublished);
        setPublishUncertain(false);
      } else if (result.data) {
        setPublished(copy.queriedPending);
      } else {
        setPublished(copy.queriedUnavailable);
      }
    });
  }
  function confirmPublish() {
    if (!detail || !kindReadiness?.eligible) return;
    modal.confirm({
      title: copy.publishConfirmTitle(catalogVersionLabel(detailVersion)),
      content: (
        <Space orientation="vertical" size={spacing[8]} style={{ width: '100%' }}>
          <div>{`${copy.publishConfirmOwner}：${ownerName}`}</div>
          <div>{copy.baseLabel(baseState.label)}</div>
          <div>{copy.targetLabel(catalogVersionLabel(detailVersion))}</div>
          <div>{`${copy.publishConfirmKind}：${catalogPublishKindLabel(kind)}`}</div>
          <div>{`${copy.publishConfirmScope}：${scopeText}`}</div>
          <div>
            {`${copy.publishConfirmChanges}：${candidateCopy.added(detailVersion.diffCounts.added)} / ${candidateCopy.removed(detailVersion.diffCounts.removed)} / ${candidateCopy.weightChanged(detailVersion.diffCounts.weight)} / ${candidateCopy.specChanged(detailVersion.diffCounts.spec)}`}
          </div>
          <div>{`${copy.publishConfirmUnmapped}：${detail.counts.unmappedBarcodes} 条 · ${copy.mapped} ${detail.counts.mappedBarcodes} 条`}</div>
          <div>{`${copy.deleteCount}：${detailVersion.diffCounts.removed} 条`}</div>
          <Alert
            type={kind === 'reference' ? 'info' : 'warning'}
            showIcon
            title={kind === 'reference' ? copy.referenceNotice : copy.scanReadyNotice}
            description={kind === 'reference' ? copy.publishConfirmDeleteHint : copy.scanReadyBlocked}
          />
          <Typography.Text type="secondary">{copy.currentQueryStillCurrent}</Typography.Text>
        </Space>
      ),
      okText: copy.publishConfirmOk,
      cancelText: copy.publishConfirmCancel,
      onOk: async () => {
        try {
          const result = await publish.mutateAsync({
            versionId: detailVersion.versionId,
            baseRevision: detail.headRevision,
            contentSha256: detailVersion.contentSha256,
            expectedRevision: detail.candidateRevision,
            publishKind: kind,
          });
          setPublished(copy.publishDone(result.ownerVersionNo ? `v${result.ownerVersionNo}` : '版本号待核实', catalogPublishKindLabel(kind)));
          setPublishUncertain(false);
          setSubmitError(false);
          void message.success(copy.publishDone(result.ownerVersionNo ? `v${result.ownerVersionNo}` : '版本号待核实', catalogPublishKindLabel(kind)));
        } catch (error) {
          if (isUncertain(error)) setPublishUncertain(true);
          else setPublishUncertain(false);
          throw error;
        }
      },
    });
  }
  function confirmSubmit() {
    if (!detail || stale) return;
    modal.confirm({
      title: copy.submitConfirm,
      content: (
        <Space orientation="vertical" size={spacing[8]}>
          <div>{copy.submitHint}</div>
          <Typography.Text type="secondary">{copy.submitOnlyOperator}</Typography.Text>
        </Space>
      ),
      okText: copy.submitConfirm,
      cancelText: copy.publishConfirmCancel,
      onOk: async () => {
        try {
          await submit.mutateAsync({ versionId: detailVersion.versionId, expectedRevision: detail.candidateRevision });
          setSubmitError(false);
          void message.success(copy.submitSuccess);
          void detailQuery.refetch();
        } catch {
          setSubmitError(true);
          throw new Error('submit failed');
        }
      },
    });
  }
  return (
    <Space orientation="vertical" size={spacing[16]} style={{ width: '100%' }}>
      <Card
        title={<SectionTitle title={`${catalogVersionLabel(detailVersion)} ${status.label}`} />}
        extra={<StatusTag status={status.label} type={status.tone} />}
        testId="catalog-candidate"
      >
        <Space orientation="vertical" size={spacing[16]} style={{ width: '100%' }}>
          {detailQuery.isLoading && !detail && <Typography.Text type="secondary">正在读取候选详情…</Typography.Text>}
          <Space wrap size={spacing[8]} data-testid="candidate-mapping-counts">
            <StatusTag status={`整版 ${detailVersion.entryCount} 条`} type="default" />
            <StatusTag status={`已映射商品 ${detail ? `${detail.counts.mappedBarcodes} 条` : '未统计'}`} type="processing" />
            <StatusTag status={`未映射商品 ${detail ? `${detail.counts.unmappedBarcodes} 条` : '未统计'}`} type="warning" />
            {detail && <StatusTag status={copy.revisionLabel(detail.candidateRevision)} type="default" />}
            {detail && (
              <StatusTag
                status={`${copy.stage}：${catalogWorkflowStageLabel(detail.workflowStage)}`}
                type={detail.workflowStage === 'stale' ? 'warning' : 'processing'}
              />
            )}
            {detail && <StatusTag status={`${copy.scope}：${scopeText}`} type="default" />}
          </Space>
          {detail && (
            <Space wrap size={spacing[8]}>
              <strong>{candidateCopy.added(detailVersion.diffCounts.added)}</strong>
              <strong>{candidateCopy.removed(detailVersion.diffCounts.removed)}</strong>
              <strong>{candidateCopy.weightChanged(detailVersion.diffCounts.weight)}</strong>
              <span>{candidateCopy.specChanged(detailVersion.diffCounts.spec)}</span>
              <span>{`${copy.sourceGroupDiff}：新增 ${detail.groupDiffCounts.added} / 删除 ${detail.groupDiffCounts.removed} / 修改 ${detail.groupDiffCounts.changed} / 未变化 ${detail.groupDiffCounts.unchanged} 组`}</span>
            </Space>
          )}
          {detail && detail.removedBarcodeSamples.length > 0 && (
            <Alert
              type="warning"
              showIcon
              title={`${copy.removedSamplesLabel}：${detail.removedBarcodeSamples.join('、')}`}
              description={candidateCopy.publishNoRecord}
            />
          )}
          {detailVersion.abandonment && (
            <Alert
              type="warning"
              title={candidateCopy.abandoned}
              description={`${candidateCopy.reason}：${detailVersion.abandonment.reason} · ${candidateCopy.time}：${listTime(detailVersion.abandonment.createdAt)}`}
            />
          )}
          {stale && (
            <Alert
              data-testid="catalog-stale-notice"
              type="warning"
              showIcon
              title={copy.notPublishableStale}
              description={copy.staleRebuildHint}
            />
          )}
          {detail?.workflowStage === 'submitted' && (
            <Alert
              type="info"
              showIcon
              title={copy.alreadySubmitted}
              description={detailVersion.submittedAt ? `${copy.stage}：${listTime(detailVersion.submittedAt)}` : undefined}
            />
          )}
          {blockedReason && detailVersion.status !== 'published' && (
            <Alert type="warning" showIcon title={`${copy.publishBlocked}：${blockedReason}`} />
          )}
          {!admin && <Alert type="info" showIcon title={copy.publishAdminOnly} description={copy.submitOnlyOperator} />}
          {stale && !admin && <Typography.Text type="danger">{copy.staleOperatorHint}</Typography.Text>}
          {!admin && detailVersion.status !== 'published' && detail?.workflowStage !== 'submitted' && (
            <Button
              type="primary"
              loading={submit.isPending}
              disabled={stale || !detail || submit.isPending}
              onClick={confirmSubmit}
            >
              {copy.submit}
            </Button>
          )}
          {submitError && <RequestError type="error" error={submit.error} description={copy.submitFailed} />}
          {admin && detailVersion.status !== 'published' && detailVersion.status !== 'abandoned' && detail && (
            <Space orientation="vertical" size={spacing[8]} style={{ width: '100%' }}>
              <Typography.Text strong>{`${copy.publishKindTitle}：`}</Typography.Text>
              <Radio.Group
                aria-label={copy.publishKindTitle}
                value={kind}
                onChange={(event) => setKind(event.target.value)}
                options={[
                  { value: 'reference', label: catalogQueryCopy.publishKindReference },
                  { value: 'scan_ready', label: catalogQueryCopy.publishKindScanReady },
                ]}
              />
              <Typography.Text type="secondary">
                {kind === 'reference' ? copy.referenceNotice : copy.scanReadyNotice}
              </Typography.Text>
              <Alert
                type={kindReadiness?.eligible ? 'success' : 'warning'}
                showIcon
                title={`${copy.readinessTitle} · ${catalogPublishKindLabel(kind)}：${kindReadiness?.eligible ? copy.ready : copy.notReady}`}
                description={
                  kindReadiness
                    ? kindReadiness.blockers.length > 0
                      ? (
                          <ul style={{ margin: 0, paddingInlineStart: spacing[16] }}>
                            {kindReadiness.blockers.map((blocker) => (
                              <li key={blocker.code}>{blocker.message}</li>
                            ))}
                          </ul>
                        )
                      : `已映射 ${kindReadiness.mappedBarcodes} 条 · 未映射 ${kindReadiness.unmappedBarcodes} 条 · 无效 ${kindReadiness.invalidBarcodes} 条`
                    : copy.readinessHint
                }
              />
              <Button
                type="primary"
                loading={publish.isPending}
                disabled={!canPublish || publish.isPending}
                onClick={confirmPublish}
              >
                {candidateCopy.publish}
              </Button>
            </Space>
          )}
          {published && <Alert type="success" showIcon title={published} />}
          {publishUncertain && (
            <Alert
              type="warning"
              showIcon
              title={copy.uncertainTitle}
              description={copy.uncertainHint}
              action={<Button onClick={refreshAfterUncertain}>{copy.publishQueryResult}</Button>}
            />
          )}
          {publish.error && !publishUncertain && <RequestError type="error" error={publish.error} />}
          {admin && (
            <Space wrap size={spacing[8]}>
              {detailVersion.status === 'published' && onGoCorrection && (
                <Button onClick={onGoCorrection}>{catalogCorrectionEntry}</Button>
              )}
              {!detailVersion.isLegacy && (
                <CandidateRebuild
                  versionId={detailVersion.versionId}
                  onCandidate={onCandidate}
                  primary={false}
                />
              )}
              {detailVersion.status === 'validated' && <CandidateAbandon versionId={detailVersion.versionId} />}
            </Space>
          )}
          {admin && detailVersion.status === 'published' && <Alert type="success" showIcon title={candidateCopy.published} />}
          {!admin && detailVersion.status === 'published' && <Alert type="success" showIcon title={candidateCopy.published} />}
          <DiffPreview
            key={detailVersion.versionId}
            version={detailVersion}
            againstLabel={detailVersion.baseVersionId === null && baseMatches ? undefined : baseState.label}
          />
        </Space>
      </Card>
      {detail && <CandidateEvidence key={detailVersion.versionId} versionId={detailVersion.versionId} />}
      {!detail && !detailQuery.isLoading && !detailQuery.error && (
        <Card>
          <EmptyState description={copy.candidateEmpty} />
        </Card>
      )}
    </Space>
  );
}

const catalogCorrectionEntry = '纠正商品对应';
