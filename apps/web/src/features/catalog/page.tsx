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
import { CatalogManagePage } from './manage-page';
import {
  catalogManageSearch,
  resolveCatalogManageSection,
  type CatalogManageSectionKey,
} from './manage-sections';
import { catalogPageCopy as copy } from './page-copy';

/**
 * 条码目录（P11 + P23 B + P24 全页）：货主选择/版本摘要合区 → 查码（输入+结论并排）→ 独立目录搜索/规格分组。
 * 管理目录沿用 `/catalog?manage=1`，从 960 抽屉改为应用主内容区全页（不新增路由/侧栏）；
 * 章节写 `?section=` 可分享、可后退恢复；返回查码保留货主与搜索条件并把焦点还给「管理目录」。
 * 目录只用于扫码查重量，不写库存、不写扫码事实、不改变单据；整版发布语义沿用 P5-3/P24。
 */
export function CatalogPage() {
  const [search, setSearch] = useSearchParams();
  const ownerCode = search.get('owner') ?? '';
  const manage = search.get('manage') === '1';
  const section = resolveCatalogManageSection(search.get('section'));
  const [candidate, setCandidate] = useState<CatalogUploadResult | null>(null);
  const admin = useIsAdmin();
  const role = useSession().data?.role;
  const canManage = role === 'admin' || role === 'operator';
  const manageOpen = manage && canManage;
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
    const params = catalogManageSearch(search, {
      open,
      section: open
        ? activeCandidate?.version
          ? 'publish'
          : undefined
        : undefined,
    });
    if (open && activeCandidate?.version) params.set('section', 'publish');
    setSearch(params);
    if (!open) {
      // 返回查码：回焦触发按钮（P23 焦点回归口径）。
      window.setTimeout(() => manageButtonRef.current?.focus({ preventScroll: true }), 0);
    }
  }
  function changeSection(next: CatalogManageSectionKey) {
    setSearch(catalogManageSearch(search, { open: true, section: next }));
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
          {manageOpen ? (
            <Button
              aria-label={copy.manageBackAria}
              icon={<DatabaseOutlined />}
              onClick={() => setManage(false)}
            >
              {copy.manageBack}
            </Button>
          ) : (
            canManage && (
              <Button
                ref={manageButtonRef}
                aria-label={copy.manageButton}
                icon={<SettingOutlined />}
                onClick={() => setManage(true)}
              >
                {copy.manageButton}
              </Button>
            )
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
          compact={manageOpen}
        />
        {/* 返回查码保留货主与搜索条件：查询区保持挂载，管理全页打开时隐藏而不卸载。 */}
        <div hidden={manageOpen}>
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
                autoFocus={!manageOpen}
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
        </div>
        {manageOpen && (
          <CatalogManagePage
            key={`manage-${ownerCode || 'none'}`}
            ownerCode={ownerCode}
            ownerName={owner?.data?.name}
            overview={verified ? overview.data : undefined}
            loading={overview.isLoading}
            error={overview.error}
            onRetry={refreshAll}
            candidate={activeCandidate}
            onCandidate={handleCandidate}
            section={section}
            onSection={changeSection}
          />
        )}
      </Space>
    </PageShell>
  );
}
