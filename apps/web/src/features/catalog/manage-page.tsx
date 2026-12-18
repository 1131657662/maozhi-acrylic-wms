import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Alert, Button, Skeleton, Space, Tabs, Typography } from 'antd';
import { SettingOutlined } from '@ant-design/icons';
import type {
  CatalogCopyResult,
  CatalogOwnerOverview,
  CatalogTemplate,
  CatalogUploadResult,
  CatalogVersion,
} from '@wms/contracts';
import { RequestError } from '../../components/RequestError';
import { EmptyState, StatusTag } from '../../components/ui';
import { spacing } from '../../theme/design-tokens';
import { CatalogLegacyPanel } from './legacy-panel';
import { HandoffPanel } from './handoff-panel';
import { VersionHistorySection } from './history-section';
import { CatalogRecoverySection } from './recovery-section';
import { CatalogImportSection } from './import-section';
import { CatalogGroupsSection } from './groups-section';
import { CatalogTemplateSection } from './template-section';
import { CatalogPublishSection } from './publish-section';
import { CatalogCorrectionSection } from './correction-section';
import { catalogCandidateInProgress, catalogWriteBlockedReason } from './catalog-query-state';
import { catalogKeys } from './keys';
import { catalogStatusPresentation, catalogVersionLabel } from './query-display';
import { catalogPageCopy as copy } from './page-copy';
import { CATALOG_MANAGE_SECTIONS, type CatalogManageSectionKey } from './manage-sections';

/** 1280（含）及以下改用顶部紧凑章节导航，避免左侧章节栏挤压来源组表目标列。 */
const COMPACT_NAV_QUERY = '(max-width: 1280px)';

function useCompactManageNav(): boolean {
  const [compact, setCompact] = useState(
    () => typeof window !== 'undefined' && window.matchMedia(COMPACT_NAV_QUERY).matches,
  );
  useEffect(() => {
    const media = window.matchMedia(COMPACT_NAV_QUERY);
    const update = () => setCompact(media.matches);
    update();
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);
  return compact;
}

/**
 * P24 `?manage=1` 应用主内容区全页（替代 960 抽屉，不新增路由/侧栏）。
 * 左侧固定章节导航（1280 以下转顶部紧凑导航）；章节写 `?section=`，浏览器后退可恢复上一章节。
 * 章节可只读浏览；发布资格由服务端检查决定，步骤导航不把未检查的步骤涂成已完成。
 * 动作按角色逐个渲染：operator 上传/准备候选/候选内映射草稿/模板应用/提交管理员；
 * admin 规则确认/清空映射/发布（参考/扫码可用）/纠错/放弃/重建/复制旧全局。
 */
export function CatalogManagePage({
  ownerCode,
  ownerName,
  overview,
  loading,
  error,
  onRetry,
  candidate,
  onCandidate,
  section,
  onSection,
}: {
  ownerCode: string;
  ownerName?: string;
  overview?: CatalogOwnerOverview;
  loading: boolean;
  error: unknown;
  onRetry: () => void | Promise<void>;
  candidate: CatalogUploadResult | null;
  onCandidate: (candidate: CatalogUploadResult | null) => void;
  section: CatalogManageSectionKey;
  onSection: (section: CatalogManageSectionKey) => void;
}) {
  const compact = useCompactManageNav();
  const writeBlockedReason = catalogWriteBlockedReason(overview, Boolean(overview && !error));
  const writeAllowed = writeBlockedReason === null;
  const currentLabel = overview?.current ? catalogVersionLabel(overview.current) : null;
  const candidateSnapshot = candidate?.version ?? null;
  const candidateDetail = useQuery({
    ...catalogKeys.version(candidateSnapshot?.versionId ?? 0),
    enabled: Boolean(candidateSnapshot),
  });
  const candidateCurrent = candidateDetail.isError
    ? null
    : (candidateDetail.data ?? candidateSnapshot);
  const candidateInProgress = catalogCandidateInProgress(
    candidateCurrent,
    overview?.current?.versionId,
  );
  const candidateStatus = candidateCurrent
    ? catalogStatusPresentation(candidateCurrent.status)
    : null;
  const candidateVersionId =
    candidate?.version && candidate.version.status !== 'published' ? candidate.version.versionId : null;
  const [template, setTemplate] = useState<CatalogTemplate | null>(null);
  useEffect(() => {
    setTemplate(null);
  }, [candidateVersionId]);
  function copiedCandidate(version: CatalogVersion, result: CatalogCopyResult) {
    onCandidate({
      uploadId: version.uploadId,
      duplicate: false,
      matchedVersionId: result.sourceVersionId,
      message: copy.copiedCandidate,
      version,
      ownerCode: version.ownerCode,
      ownerVersionNo: version.ownerVersionNo,
      capabilityVersionId: version.capabilityVersionId,
    });
  }
  function resumeCandidate(version: CatalogVersion) {
    onCandidate({
      uploadId: version.uploadId,
      duplicate: false,
      matchedVersionId: null,
      message: '',
      version,
    });
    onSection('publish');
  }
  function handleUpload(result: CatalogUploadResult) {
    onCandidate(result);
    if (result.version && result.version.status !== 'published') onSection('publish');
  }
  /** 重建成功后把新候选交给页面并切到差异与发布（旧候选保留在服务端历史）。 */
  function handleRebuilt(result: CatalogUploadResult) {
    onCandidate(result);
    onSection('publish');
  }
  const labels = new Map(CATALOG_MANAGE_SECTIONS.map((item) => [item.key, item.label]));
  const legacyPanel = (
    <CatalogLegacyPanel
      ownerCode={ownerCode || undefined}
      ownerName={ownerName}
      onCopied={(version, result) => copiedCandidate(version, result)}
      copyAllowed={Boolean(ownerCode) && writeAllowed}
      copyBlockedReason={ownerCode ? writeBlockedReason : '请先选择货主'}
    />
  );
  const tabs = [
    {
      key: 'recovery',
      label: labels.get('recovery'),
      children: (
        <CatalogRecoverySection
          ownerCode={ownerCode}
          candidate={candidate}
          currentVersion={overview?.current}
          onResume={resumeCandidate}
          onRebuilt={handleRebuilt}
        />
      ),
    },
    {
      key: 'import',
      label: labels.get('import'),
      children: (
        <CatalogImportSection
          ownerCode={ownerCode}
          ownerName={ownerName}
          overview={overview}
          candidateVersionId={candidate?.version?.versionId ?? null}
          writeAllowed={writeAllowed}
          writeBlockedReason={writeBlockedReason}
          onCandidate={handleUpload}
        />
      ),
    },
    {
      key: 'groups',
      label: labels.get('groups'),
      children: (
        <CatalogGroupsSection
          key={candidateVersionId ?? 'none'}
          ownerCode={ownerCode}
          versionId={candidateVersionId}
          onTemplateCreated={(next) => setTemplate(next)}
          onRebuilt={handleRebuilt}
        />
      ),
    },
    {
      key: 'template',
      label: labels.get('template'),
      children: (
        <CatalogTemplateSection
          key={`${candidateVersionId ?? 'none'}-template`}
          ownerCode={ownerCode}
          ownerName={ownerName}
          versionId={candidateVersionId}
          template={template}
          onTemplate={setTemplate}
          onRebuilt={handleRebuilt}
        />
      ),
    },
    {
      key: 'publish',
      label: labels.get('publish'),
      children: (
        <div data-testid="catalog-section-publish">
          <section data-testid="catalog-section-candidate">
            {candidate?.version ? (
              <CatalogPublishSection
                key={candidate.uploadId}
                upload={candidate}
                allowed={writeAllowed}
                ownerName={ownerName ?? copy.ownerFallback}
                currentVersion={overview?.current}
                overviewRevision={overview?.revision}
                writeBlockedReason={writeBlockedReason}
                onCandidate={onCandidate}
                onGoCorrection={() => onSection('correction')}
              />
            ) : (
              <Alert type="info" showIcon title={copy.candidateEmpty} />
            )}
          </section>
        </div>
      ),
    },
    {
      key: 'correction',
      label: labels.get('correction'),
      children: <CatalogCorrectionSection ownerCode={ownerCode} overview={overview} />,
    },
    {
      key: 'history',
      label: labels.get('history'),
      children: (
        <VersionHistorySection
          ownerCode={ownerCode}
          currentVersion={overview?.current}
          onSelect={resumeCandidate}
          onCorrect={() => onSection('correction')}
          onCandidate={(result) => {
            onCandidate(result);
            onSection('publish');
          }}
        />
      ),
    },
    {
      key: 'handoff',
      label: labels.get('handoff'),
      children: <HandoffPanel />,
    },
    {
      key: 'legacy',
      label: labels.get('legacy'),
      children: legacyPanel,
    },
  ];
  return (
    <div data-testid="catalog-manage-panel">
      <Space orientation="vertical" size={compact ? spacing[8] : spacing[16]} style={{ width: '100%' }}>
        <div
          style={{
            alignItems: 'center',
            display: 'flex',
            flexWrap: 'wrap',
            gap: spacing[8],
            justifyContent: 'space-between',
            width: '100%',
          }}
        >
          <Space wrap size={spacing[8]}>
            <SettingOutlined />
            <strong>{copy.manageTitle}</strong>
            {ownerName && <Typography.Text type="secondary">· {ownerName}</Typography.Text>}
          </Space>
          <Space wrap size={spacing[8]}>
            <StatusTag
              status={copy.currentStatus(currentLabel)}
              type={currentLabel ? 'processing' : 'default'}
            />
            {candidateInProgress && candidateCurrent && candidateStatus && (
              <StatusTag
                status={`${copy.candidateInProgress} · ${catalogVersionLabel(candidateCurrent)} ${candidateStatus.label}`}
                type="warning"
              />
            )}
          </Space>
        </div>
        {!compact && (
          <Alert type="info" showIcon title={copy.manageNotice} description={copy.manageDescription} />
        )}
        {!ownerCode && <EmptyState description={copy.manageOwnerEmpty} />}
        {ownerCode && loading && !overview && <Skeleton active />}
        {ownerCode && Boolean(error) && !overview && (
          <RequestError
            type="error"
            error={error}
            action={<Button onClick={() => void onRetry()}>{copy.retryOverview}</Button>}
          />
        )}
        <Tabs
          data-testid="catalog-section-nav"
          aria-label={copy.sectionNavLabel}
          activeKey={section}
          onChange={(key) => onSection(key as CatalogManageSectionKey)}
          tabPlacement={compact ? 'top' : 'start'}
          size={compact ? 'small' : 'middle'}
          styles={{
            header: compact
              ? { marginBottom: spacing[8] }
              : { position: 'sticky', top: 0, alignSelf: 'flex-start', minWidth: 168 },
            body: { minWidth: 0, width: '100%' },
          }}
          items={tabs}
        />
        <Typography.Text type="secondary">{copy.stageOnlyServer}</Typography.Text>
      </Space>
    </div>
  );
}
