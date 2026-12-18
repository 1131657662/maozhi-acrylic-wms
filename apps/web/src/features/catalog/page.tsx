import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useSearchParams } from '@umijs/max';
import { Alert, Button, Result, Space } from 'antd';
import { DatabaseOutlined, ReloadOutlined, SettingOutlined } from '@ant-design/icons';
import { useIsAdmin } from '../auth/role-gate';
import { useSession } from '../auth/use-session';
import type { CatalogUploadResult } from '@wms/contracts';
import { ApiError } from '../../api/client';
import { PageShell, Toolbar } from '../../components/ui';
import { spacing } from '../../theme/design-tokens';
import { useMasterItem } from '../master-data/use-master-item';
import { catalogKeys } from './keys';
import { CatalogOverview } from './overview';
import { CatalogDirectorySearch } from './directory-search';
import { CatalogSpecSummary } from './spec-summary';
import { CatalogLookup } from './lookup';
import { CatalogManagePanel } from './manage-panel';
import { catalogPageCopy as copy } from './page-copy';

/**
 * 条码目录（P11 + P23 B）：货主选择/版本摘要合区 → 查码（输入+结论并排）→ 独立目录搜索/规格分组。
 * 上传/差异/发布/版本历史/设备交接/旧全局目录都收进「管理目录」面板（`?manage=1`，非新路由）。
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
  const client = useQueryClient();
  const manageButtonRef = useRef<HTMLButtonElement>(null);
  const owner = useMasterItem('owners', ownerCode);
  const overview = useQuery({ ...catalogKeys.overview(ownerCode), enabled: Boolean(ownerCode) });
  useEffect(() => {
    setCandidate(null);
  }, [ownerCode]);
  const verified = Boolean(overview.data && !overview.error);
  const ownerName = owner.data?.name ?? copy.ownerFallback;
  const activeCandidate =
    candidate && (!candidate.ownerCode || candidate.ownerCode === ownerCode) ? candidate : null;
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
  function handleCandidate(result: CatalogUploadResult | null) {
    setCandidate(result ? { ...result, ownerCode: result.ownerCode ?? ownerCode } : null);
  }
  async function refreshAll() {
    if (!ownerCode) return;
    // 手动刷新覆盖当前概览与当前货主活跃查询；版本守卫会阻止旧结果被标成新版本。
    await client.invalidateQueries({ queryKey: catalogKeys._def });
  }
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
          <Button
            aria-label={copy.refresh}
            icon={<ReloadOutlined />}
            disabled={!ownerCode}
            loading={Boolean(ownerCode) && overview.isFetching}
            onClick={() => void refreshAll()}
          >
            {copy.refresh}
          </Button>
          {canManage && (
            <Button
              ref={manageButtonRef}
              aria-label={copy.manageButton}
              icon={<SettingOutlined />}
              onClick={() => setManage(true)}
            >
              {copy.manageButton}
            </Button>
          )}
        </Toolbar>
      }
    >
      <Space orientation="vertical" size={spacing[16]} style={{ width: '100%', maxWidth: 1440 }}>
        <CatalogOverview
          ownerCode={ownerCode}
          overview={verified ? overview.data : undefined}
          loading={overview.isLoading}
          error={overview.error}
          onOwnerChange={selectOwner}
          canCreateOwner={admin}
          onRetry={refreshAll}
        />
        {ownerCode && verified && overview.data && (
          <Space
            key={ownerCode}
            orientation="vertical"
            size={spacing[16]}
            style={{ width: '100%' }}
            data-testid="catalog-section-query"
          >
            <CatalogLookup
              ownerCode={ownerCode}
              ownerName={ownerName}
              overview={overview.data!}
              onRefresh={refreshAll}
              refreshing={overview.isFetching}
              autoFocus={!manage}
            />
            <CatalogDirectorySearch
              ownerCode={ownerCode}
              overview={overview.data!}
              onRefresh={refreshAll}
              refreshing={overview.isFetching}
            />
            <CatalogSpecSummary
              ownerCode={ownerCode}
              overview={overview.data!}
              onRefresh={refreshAll}
              refreshing={overview.isFetching}
            />
          </Space>
        )}
        {ownerCode && verified && overview.data && !admin && (
          <Alert type="info" showIcon title={copy.operatorHint} />
        )}
      </Space>
      <CatalogManagePanel
        key={`manage-${ownerCode || 'none'}`}
        open={manage && canManage}
        onClose={() => setManage(false)}
        ownerCode={ownerCode}
        ownerName={owner.data?.name}
        overview={verified ? overview.data : undefined}
        loading={overview.isLoading}
        error={overview.error}
        onRetry={refreshAll}
        candidate={activeCandidate}
        onCandidate={handleCandidate}
        onAfterOpenChange={(open) => {
          if (!open) manageButtonRef.current?.focus();
        }}
      />
    </PageShell>
  );
}
