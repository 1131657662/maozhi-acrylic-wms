import { useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { SettingOutlined } from '@ant-design/icons';
import { Alert, Button, Drawer, Grid, Skeleton, Space, Typography, theme } from 'antd';
import type { CatalogCopyResult, CatalogOwnerOverview, CatalogUploadResult, CatalogVersion } from '@wms/contracts';
import { RequestError } from '../../components/RequestError';
import { Card as DesignCard, EmptyState, SectionTitle, StatusTag } from '../../components/ui';
import { fontWeight, spacing } from '../../theme/design-tokens';
import { useOwnerCapabilityEffective } from '../master-data/owner-capability';
import { CatalogCandidate } from './candidate';
import { CatalogLegacyPanel } from './legacy-panel';
import { CatalogUpload } from './upload';
import { HandoffPanel } from './handoff-panel';
import { VersionHistory } from './version-history';
import { catalogCandidateInProgress, catalogWriteBlockedReason } from './catalog-query-state';
import { catalogKeys } from './keys';
import { catalogStatusPresentation, catalogVersionLabel } from './query-display';
import { catalogPageCopy as copy } from './page-copy';

const MANAGE_DRAWER_SIZE = 'min(960px,100%)';

type SectionKey = 'upload' | 'candidate' | 'history' | 'handoff' | 'legacy';

const SECTIONS: { key: SectionKey; label: string; testId: string }[] = [
  { key: 'upload', label: copy.sectionUpload, testId: 'catalog-section-upload' },
  { key: 'candidate', label: copy.sectionCandidate, testId: 'catalog-section-candidate' },
  { key: 'history', label: copy.sectionHistory, testId: 'catalog-section-history' },
  { key: 'handoff', label: copy.sectionHandoff, testId: 'catalog-section-handoff' },
  { key: 'legacy', label: copy.sectionLegacy, testId: 'catalog-section-legacy' },
];

/**
 * 「管理目录」面板（P11 + P23 B）：上传/候选差异/版本历史/设备交接/旧全局目录。
 * B 布局：960px 抽屉 + 左侧固定章节导航；本货主候选证据与全局设备交接范围明示。
 * 查询态仍在 /catalog 首屏；本面板只通过 `?manage=1` 打开，不新增路由。
 * 动作按现有权限逐个渲染：上传=仓管员/管理员；发布/复制/放弃/重建=管理员；交接动作按现状保留。
 */
export function CatalogManagePanel({
  open,
  onClose,
  ownerCode,
  ownerName,
  overview,
  loading,
  error,
  onRetry,
  candidate,
  onCandidate,
  onAfterOpenChange,
}: {
  open: boolean;
  onClose: () => void;
  ownerCode: string;
  ownerName?: string;
  overview?: CatalogOwnerOverview;
  loading: boolean;
  error: unknown;
  onRetry: () => void | Promise<void>;
  candidate: CatalogUploadResult | null;
  onCandidate: (candidate: CatalogUploadResult | null) => void;
  onAfterOpenChange?: (open: boolean) => void;
}) {
  const { token } = theme.useToken();
  const screens = Grid.useBreakpoint();
  const [activeSection, setActiveSection] = useState<SectionKey>('upload');
  const [historyOpen, setHistoryOpen] = useState(false);
  const [navCollapsed, setNavCollapsed] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const effective = useOwnerCapabilityEffective(ownerCode || undefined);
  const writeBlockedReason = catalogWriteBlockedReason(overview, Boolean(overview && !error));
  const writeAllowed = writeBlockedReason === null;
  // 窄屏或存在候选差异（宽表）时收起固定章节栏为横排，把宽度让给差异表。
  const autoCompact = !screens.lg || Boolean(candidate?.version);
  const compactNav = autoCompact || navCollapsed;
  const currentLabel = overview?.current ? catalogVersionLabel(overview.current) : null;
  const candidateSnapshot = candidate?.version ?? null;
  const candidateDetail = useQuery({
    ...catalogKeys.version(candidateSnapshot?.versionId ?? 0),
    enabled: open && Boolean(candidateSnapshot),
  });
  const candidateCurrent = candidateDetail.isError
    ? null
    : candidateDetail.data ?? candidateSnapshot;
  const candidateInProgress = catalogCandidateInProgress(
    candidateCurrent,
    overview?.current?.versionId,
  );
  const candidateStatus = candidateCurrent
    ? catalogStatusPresentation(candidateCurrent.status)
    : null;
  const copiedCandidate = (version: CatalogVersion, result: CatalogCopyResult) =>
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
  function scrollToSection(section: { key: SectionKey; testId: string }) {
    setActiveSection(section.key);
    const target = root.current?.querySelector<HTMLElement>(`[data-testid="${section.testId}"]`);
    target?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  const legacyPanel = (
    <CatalogLegacyPanel
      ownerCode={ownerCode || undefined}
      ownerName={ownerName}
      onCopied={(version, result) => copiedCandidate(version, result)}
      copyAllowed={Boolean(ownerCode) && writeAllowed}
      copyBlockedReason={ownerCode ? writeBlockedReason : '请先选择货主'}
    />
  );
  return (
    <Drawer
      title={
        <Space>
          <SettingOutlined />
          <span>{copy.manageTitle}</span>
          {ownerName && <Typography.Text type="secondary">· {ownerName}</Typography.Text>}
        </Space>
      }
      open={open}
      onClose={onClose}
      size={MANAGE_DRAWER_SIZE}
      destroyOnHidden
      afterOpenChange={onAfterOpenChange}
      extra={
        <Button aria-label={copy.manageCloseAria} onClick={onClose}>
          {copy.manageClose}
        </Button>
      }
    >
      <div data-testid="catalog-manage-panel" ref={root}>
        <Space orientation="vertical" size={spacing[16]} style={{ width: '100%' }}>
          <Alert type="info" showIcon title={copy.manageNotice} description={copy.manageDescription} />
          {!ownerCode && <EmptyState description={copy.manageOwnerEmpty} />}
          {ownerCode && loading && !overview && <Skeleton active />}
          {ownerCode && Boolean(error) && !overview && (
            <RequestError
              type="error"
              error={error}
              action={<Button onClick={() => void onRetry()}>{copy.retryOverview}</Button>}
            />
          )}
          {ownerCode && overview && (
            <>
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
              <div
                style={{
                  alignItems: 'flex-start',
                  display: 'flex',
                  flexDirection: compactNav ? 'column' : 'row',
                  gap: spacing[16],
                }}
              >
                <nav
                  aria-label={copy.sectionNavLabel}
                  data-testid="catalog-section-nav"
                  style={
                    compactNav
                      ? { width: '100%' }
                      : { flex: '0 0 176px', position: 'sticky', top: 0, width: 176 }
                  }
                >
                  <Space
                    orientation={compactNav ? 'horizontal' : 'vertical'}
                    wrap={compactNav}
                    size={spacing[4]}
                    style={{ width: '100%' }}
                  >
                    {SECTIONS.map((section) => {
                      const active = activeSection === section.key;
                      return (
                        <Button
                          key={section.key}
                          type="text"
                          block={!compactNav}
                          aria-label={copy.jumpToSection(section.label)}
                          onClick={() => scrollToSection(section)}
                          style={{
                            background: active ? token.colorFillSecondary : undefined,
                            fontWeight: active ? fontWeight.semibold : fontWeight.regular,
                            justifyContent: 'flex-start',
                            textAlign: 'left',
                          }}
                        >
                          {section.label}
                        </Button>
                      );
                    })}
                  </Space>
                  {screens.lg && !autoCompact && (
                    <Button
                      type="link"
                      size="small"
                      onClick={() => setNavCollapsed((current) => !current)}
                      style={{ paddingInline: 0 }}
                    >
                      {navCollapsed ? copy.expandSections : copy.collapseSections}
                    </Button>
                  )}
                </nav>
                <div style={{ flex: 1, minWidth: 0, width: '100%' }}>
                  <Space orientation="vertical" size={spacing[16]} style={{ width: '100%' }}>
                    <section data-testid="catalog-section-upload">
                      <Space orientation="vertical" size={spacing[16]} style={{ width: '100%' }}>
                        {!overview.ownerCatalogEnabled && (
                          <Alert
                            type="warning"
                            showIcon
                            title={copy.catalogDisabled}
                            description={copy.catalogDisabledHint}
                          />
                        )}
                        <DesignCard title={candidate?.version ? copy.candidateFollowUp : copy.uploadTitle}>
                          <CatalogUpload
                            ownerCode={ownerCode}
                            catalogConfig={effective.data?.catalog}
                            capabilityVersionNo={effective.data?.versionNo}
                            hasCandidate={
                              !!candidate?.version && candidate.version.versionId !== overview.current?.versionId
                            }
                            disabled={!writeAllowed}
                            disabledReason={writeBlockedReason}
                            onCandidate={(result) => onCandidate(result.version ? result : null)}
                          />
                        </DesignCard>
                      </Space>
                    </section>
                    <section data-testid="catalog-section-candidate">
                      <Space orientation="vertical" size={spacing[16]} style={{ width: '100%' }}>
                        <SectionTitle title={copy.candidateSection} />
                        {candidate?.version ? (
                          <CatalogCandidate
                            key={candidate.uploadId}
                            upload={candidate}
                            allowed={writeAllowed}
                            ownerName={ownerName ?? copy.ownerFallback}
                            currentVersion={overview.current}
                            overviewRevision={overview.revision}
                            writeBlockedReason={writeBlockedReason}
                            onCandidate={onCandidate}
                          />
                        ) : (
                          <DesignCard>
                            <EmptyState description={copy.candidateEmpty} />
                          </DesignCard>
                        )}
                      </Space>
                    </section>
                    <VersionHistory
                      open={historyOpen}
                      onOpen={() => setHistoryOpen(true)}
                      onClose={() => setHistoryOpen(false)}
                      ownerCode={ownerCode}
                      currentVersion={overview.current}
                      onSelect={(version) =>
                        onCandidate({
                          uploadId: version.uploadId,
                          duplicate: false,
                          matchedVersionId: null,
                          message: '',
                          version,
                        })
                      }
                    />
                    <HandoffPanel />
                    {legacyPanel}
                  </Space>
                </div>
              </div>
            </>
          )}
          {!overview && legacyPanel}
        </Space>
      </div>
    </Drawer>
  );
}
