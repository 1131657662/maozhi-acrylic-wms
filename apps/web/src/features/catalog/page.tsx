import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from '@umijs/max';
import { Alert, Button, Result, Skeleton, Space, Typography } from 'antd';
import { DatabaseOutlined, ReloadOutlined, SettingOutlined } from '@ant-design/icons';
import { useIsAdmin } from '../auth/role-gate';
import { useSession } from '../auth/use-session';
import type { CatalogUploadResult } from '@wms/contracts';
import { ApiError } from '../../api/client';
import { RequestError } from '../../components/RequestError';
import { MasterSelect } from '../master-data/select';
import { useMasterItem } from '../master-data/use-master-item';
import { Card as DesignCard, EmptyState, PageShell, SectionTitle, Toolbar } from '../../components/ui';
import { spacing } from '../../theme/design-tokens';
import { catalogKeys } from './keys';
import { CatalogOverview } from './overview';
import { CatalogDirectorySearch } from './directory-search';
import { CatalogSpecSummary } from './spec-summary';
import { CatalogLookup } from './lookup';
import { CatalogManagePanel } from './manage-panel';
import { catalogPageCopy as copy } from './page-copy';

/**
 * 条码目录（P11）：先选货主 → 版本摘要 → 扫码查重量 → 条码/规格搜索与规格分组。
 * 上传/差异/发布/版本历史/设备交接/旧全局目录全部收进「管理目录」面板（`?manage=1`，非新路由）。
 * 目录只用于扫码查重量，不写库存、不写扫码事实、不改变单据；整版发布语义沿用 P5-3。
 */
export function CatalogPage() {
  const [search, setSearch] = useSearchParams();
  const ownerCode = search.get('owner') ?? '';
  const manage = search.get('manage') === '1';
  const [candidate, setCandidate] = useState<CatalogUploadResult | null>(null);
  const admin = useIsAdmin();
  const role = useSession().data?.role;
  const canManage = role === 'admin' || role === 'operator';
  const owner = useMasterItem('owners', ownerCode);
  const overview = useQuery({ ...catalogKeys.overview(ownerCode), enabled: Boolean(ownerCode) });
  useEffect(() => {
    setCandidate(null);
  }, [ownerCode]);
  function selectOwner(value: string | undefined) {
    const params = new URLSearchParams(search);
    if (value) params.set('owner', value);
    else params.delete('owner');
    setSearch(params);
  }
  function setManage(open: boolean) {
    const params = new URLSearchParams(search);
    if (open) params.set('manage', '1');
    else params.delete('manage');
    setSearch(params);
  }
  const unauthorized = overview.error instanceof ApiError && overview.error.status === 401;
  if (overview.error instanceof ApiError && overview.error.status === 403)
    return (
      <PageShell title={copy.title} icon={<DatabaseOutlined />} description={copy.description}>
        <Result status="403" title={copy.webOnly} />
      </PageShell>
    );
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
          {canManage && (
            <Button aria-label={copy.manageButton} icon={<SettingOutlined />} onClick={() => setManage(true)}>
              {copy.manageButton}
            </Button>
          )}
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
            {(overview.error || unauthorized) && (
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
                <CatalogLookup ownerCode={ownerCode} ownerVersionNo={overview.data.ownerVersionNo} />
                <CatalogDirectorySearch
                  ownerCode={ownerCode}
                  ownerVersionNo={overview.data.ownerVersionNo}
                />
                <CatalogSpecSummary ownerCode={ownerCode} />
              </Space>
            )}
            {!admin && overview.data && <Alert type="info" showIcon title={copy.operatorHint} />}
          </>
        )}
      </Space>
      <CatalogManagePanel
        open={manage && canManage}
        onClose={() => setManage(false)}
        ownerCode={ownerCode}
        ownerName={owner.data?.name}
        overview={overview.data}
        loading={overview.isLoading}
        error={overview.error}
        onRetry={() => void overview.refetch()}
        candidate={candidate}
        onCandidate={setCandidate}
      />
    </PageShell>
  );
}
