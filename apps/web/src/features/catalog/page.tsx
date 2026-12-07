import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from '@umijs/max';
import { Alert, Button, Result, Skeleton, Space, Typography } from 'antd';
import { DatabaseOutlined, ReloadOutlined } from '@ant-design/icons';
import { useIsAdmin } from '../auth/role-gate';
import type { CatalogCopyResult, CatalogUploadResult, CatalogVersion } from '@wms/contracts';
import { ApiError } from '../../api/client';
import { RequestError } from '../../components/RequestError';
import { MasterSelect } from '../master-data/select';
import { useMasterItem } from '../master-data/use-master-item';
import { useOwnerCapabilityEffective } from '../master-data/owner-capability';
import { Card as DesignCard, EmptyState, PageShell, SectionTitle, Toolbar } from '../../components/ui';
import { spacing } from '../../theme/design-tokens';
import { catalogKeys } from './keys';
import { CatalogOverview } from './overview';
import { CatalogUpload } from './upload';
import { CatalogCandidate } from './candidate';
import { VersionHistory } from './version-history';
import { CatalogDirectorySearch } from './directory-search';
import { CatalogSpecSummary } from './spec-summary';
import { CatalogLookup } from './lookup';
import { CatalogLegacyPanel } from './legacy-panel';
import { catalogPageCopy as copy } from './page-copy';
import { HandoffPanel } from './handoff-panel';

/**
 * 条码目录（P5-3）：必须先选货主；目录查询/上传/发布/历史/导出/查码全部带 ownerCode。
 * 旧全局目录只读面板始终可见，不参与新作业查码；不新增路由/侧栏。
 */
export function CatalogPage() {
  const [search, setSearch] = useSearchParams();
  const ownerCode = search.get('owner') ?? '';
  const [candidate, setCandidate] = useState<CatalogUploadResult | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const admin = useIsAdmin();
  const owner = useMasterItem('owners', ownerCode);
  const overview = useQuery({ ...catalogKeys.overview(ownerCode), enabled: Boolean(ownerCode) });
  const effective = useOwnerCapabilityEffective(ownerCode);
  useEffect(() => {
    setCandidate(null);
    setHistoryOpen(false);
  }, [ownerCode]);
  function selectOwner(value: string | undefined) {
    const params = new URLSearchParams(search);
    if (value) params.set('owner', value);
    else params.delete('owner');
    setSearch(params);
  }
  const unauthorized = overview.error instanceof ApiError && overview.error.status === 401;
  if (overview.error instanceof ApiError && overview.error.status === 403)
    return (
      <PageShell title={copy.title} icon={<DatabaseOutlined />} description={copy.description}>
        <Result status="403" title={copy.webOnly} />
      </PageShell>
    );
  const copiedCandidate = (version: CatalogVersion, result: CatalogCopyResult) => {
    setCandidate({
      uploadId: version.uploadId,
      duplicate: false,
      matchedVersionId: result.sourceVersionId,
      message: copy.copiedCandidate,
      version,
      ownerCode: version.ownerCode,
      ownerVersionNo: version.ownerVersionNo,
      capabilityVersionId: version.capabilityVersionId,
    });
  };
  return (
    <PageShell
      title={copy.title}
      icon={<DatabaseOutlined />}
      description={copy.description}
      actions={
        <Toolbar>
          <Button aria-label={copy.refresh} icon={<ReloadOutlined />} onClick={() => void overview.refetch()}>
            {copy.refresh}
          </Button>
        </Toolbar>
      }
    >
      <Space orientation="vertical" size={spacing[16]} style={{ width: '100%', maxWidth: 1440 }}>
        <DesignCard title={<SectionTitle title={copy.ownerTitle} />} testId="catalog-owner-picker">
          <Space orientation="vertical" size={spacing[8]} style={{ width: '100%' }}>
            <div style={{ maxWidth: 420 }}>
              <label htmlFor="catalog-owner">{copy.ownerLabel}</label>
              <MasterSelect
                id="catalog-owner"
                catalog="owners"
                value={ownerCode || undefined}
                onChange={selectOwner}
                placeholder={copy.ownerPlaceholder}
                canCreate={admin}
                dropdownCreateLabel={admin ? copy.createOwner : undefined}
              />
            </div>
            <Typography.Text type="secondary">{copy.ownerHint}</Typography.Text>
          </Space>
        </DesignCard>
        {!ownerCode && (
          <DesignCard>
            <EmptyState description={copy.selectOwnerEmpty} />
          </DesignCard>
        )}
        {ownerCode && (
          <>
            {overview.isLoading && <Skeleton active />}
            {overview.error && !unauthorized && (
              <RequestError
                type="error"
                error={overview.error}
                action={<Button onClick={() => void overview.refetch()}>{copy.retryOverview}</Button>}
              />
            )}
            {unauthorized && (
              <RequestError
                type="error"
                error={overview.error}
                action={<Button onClick={() => void overview.refetch()}>{copy.retryOverview}</Button>}
              />
            )}
            {overview.data && (
              <CatalogOverview overview={overview.data} ownerName={owner.data?.name ?? copy.ownerFallback} />
            )}
            {overview.data && (
              <Space
                orientation="vertical"
                size={spacing[16]}
                style={{ width: '100%' }}
                data-testid="catalog-section-query"
              >
                <CatalogDirectorySearch
                  ownerCode={ownerCode}
                  ownerVersionNo={overview.data.ownerVersionNo}
                />
                <CatalogSpecSummary ownerCode={ownerCode} />
                <CatalogLookup ownerCode={ownerCode} />
              </Space>
            )}
            {overview.data && (
              <section data-testid="catalog-section-upload">
                <Space orientation="vertical" size={spacing[8]} style={{ width: '100%' }}>
                  <SectionTitle title={copy.uploadSection} />
                  {!overview.data.ownerCatalogEnabled && (
                    <Alert type="warning" showIcon title={copy.catalogDisabled} description={copy.catalogDisabledHint} />
                  )}
                  <Space orientation="vertical" size={spacing[16]} style={{ width: '100%' }}>
                    {candidate?.version && (
                      <CatalogCandidate
                        key={candidate.uploadId}
                        upload={candidate}
                        allowed={overview.data.gate.allowed && overview.data.ownerCatalogEnabled}
                        onCandidate={setCandidate}
                      />
                    )}
                    <DesignCard title={candidate?.version ? copy.candidateFollowUp : copy.uploadTitle}>
                      <CatalogUpload
                        ownerCode={ownerCode}
                        catalogConfig={effective.data?.catalog}
                        capabilityVersionNo={effective.data?.versionNo}
                        hasCandidate={
                          !!candidate?.version &&
                          candidate.version.versionId !== overview.data.current?.versionId
                        }
                        onCandidate={(result) => setCandidate(result.version ? result : null)}
                      />
                    </DesignCard>
                  </Space>
                </Space>
              </section>
            )}
            {overview.data && (
              <VersionHistory
                open={historyOpen}
                onOpen={() => setHistoryOpen(true)}
                onClose={() => setHistoryOpen(false)}
                ownerCode={ownerCode}
                currentVersion={overview.data.current}
                onSelect={(version) =>
                  setCandidate({
                    uploadId: version.uploadId,
                    duplicate: false,
                    matchedVersionId: null,
                    message: '',
                    version,
                  })
                }
              />
            )}
            {overview.data && <HandoffPanel />}
            {!admin && overview.data && (
              <Alert type="info" showIcon title={copy.operatorHint} />
            )}
          </>
        )}
        <CatalogLegacyPanel
          ownerCode={ownerCode || undefined}
          ownerName={owner.data?.name}
          onCopied={copiedCandidate}
        />
      </Space>
    </PageShell>
  );
}
