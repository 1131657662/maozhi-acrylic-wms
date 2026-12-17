import { DatabaseOutlined } from '@ant-design/icons';
import { Tabs, theme } from 'antd';
import { Navigate, useLocation, useSearchParams } from '@umijs/max';
import type { ReactNode } from 'react';
import { VehicleTable } from './vehicle-table';
import { masterCopy as t } from './copy';
import { masterCatalogs } from './catalogs';
import { CatalogTable } from './catalog-table';
import { ProductsView } from './products-view';
import { PageShell } from '../../components/ui';
import { spacing } from '../../theme/design-tokens';
import { fontSize } from '../../theme/design-tokens';
import { useMasterSummary } from './insights';
import { MasterGlobalSearch } from './master-global-search';
import { MasterTabLabel } from './master-tab-label';
import { QualityBar } from './quality-bar';
import { masterQualityFilterSchema, type MasterListQuery } from '@wms/contracts';

const defaultTab = 'products';
const tabKeys = [...masterCatalogs.map(({ key }) => key), 'vehicles'] as const;
type MasterTab = (typeof tabKeys)[number];
/** 旧字段配置页可识别参数：透传筛选/分页，未知参数丢弃；hash 一并保留。 */
const FIELD_REDIRECT_PARAMS = ['objectType', 'dataType', 'status', 'keyword', 'page', 'pageSize'] as const;

function resolveTab(value: string | null): MasterTab {
  return tabKeys.includes(value as MasterTab) ? (value as MasterTab) : defaultTab;
}

function resolveQuality(value: string | null): MasterListQuery['quality'] {
  const parsed = masterQualityFilterSchema.safeParse(value);
  return parsed.success ? parsed.data : undefined;
}

/**
 * 基础资料（P11）：固定 6 个业务页签 + 页头跨资料搜索 + 启用数 + 数据质量提示。
 * 字段配置已迁出到 `/configuration?tab=fields`；旧 `?tab=custom-fields` 直接重定向，不 404、不保留第二入口。
 */
export function MasterDataPage() {
  const [search, setSearch] = useSearchParams();
  const { hash } = useLocation();
  // P23 repair F-01：外部导航签名剔除 productId/view（批次抽屉开合不重置商品列表筛选/页码）；
  // tab/keyword/quality/其它查询参数或 hash 变化才视为新视图。
  const navigationParams = new URLSearchParams(search);
  navigationParams.delete('productId');
  navigationParams.delete('view');
  const navigationKey = `${navigationParams.toString()}#${hash}`;
  const { token } = theme.useToken();
  const tabParam = search.get('tab');
  if (tabParam === 'custom-fields') {
    const params = new URLSearchParams({ tab: 'fields' });
    for (const key of FIELD_REDIRECT_PARAMS) {
      const value = search.get(key);
      if (value !== null) params.set(key, value);
    }
    return <Navigate to={`/configuration?${params.toString()}${hash}`} replace />;
  }
  const activeTab = resolveTab(tabParam);
  const keyword = search.get('keyword') ?? undefined;
  const quality = resolveQuality(search.get('quality'));
  const batchOpen = search.get('view') === 'batches';
  const productId = search.get('productId') ?? undefined;
  const summary = useMasterSummary();
  const counts = summary.data?.catalogs;
  const countOf = (key: MasterTab) => (summary.error ? null : summary.data ? counts?.[key].active : undefined);

  function changeTab(key: string) {
    const params = new URLSearchParams(search);
    if (key === defaultTab) params.delete('tab');
    else params.set('tab', key);
    // 手动切页签不继承上一个页签的搜索/质量条件；跨资料搜索与质量条会显式带参。
    params.delete('keyword');
    params.delete('quality');
    params.delete('view');
    params.delete('productId');
    setSearch(params);
  }
  function pickSearch(catalog: string, nextKeyword: string) {
    const params = new URLSearchParams();
    if (catalog !== defaultTab) params.set('tab', catalog);
    if (nextKeyword) params.set('keyword', nextKeyword);
    setSearch(params);
  }
  function setParam(name: string, value?: string) {
    const params = new URLSearchParams(search);
    if (value) params.set(name, value);
    else params.delete(name);
    setSearch(params);
  }
  function clearQuality() {
    setParam('quality');
  }
  const body = (content: ReactNode) => (
    <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: spacing[16], minWidth: 0 }}>
      <QualityBar summary={summary.data} unavailable={Boolean(summary.error)} />
      {content}
    </div>
  );
  return (
    <PageShell
      title={t.title}
      icon={<DatabaseOutlined />}
      description={t.description}
      actions={<MasterGlobalSearch onPick={pickSearch} />}
    >
      <Tabs
        activeKey={activeTab}
        onChange={changeTab}
        tabBarExtraContent={
          <span style={{ color: token.colorTextSecondary, fontSize: fontSize.auxiliary }}>{t.tabCountScopeHint}</span>
        }
        items={[
          ...masterCatalogs.map(({ key, label }) => ({
            key,
            label: <MasterTabLabel name={label} count={countOf(key)} />,
            children: body(
              key === 'products' ? (
                <ProductsView
                  productId={productId}
                  batchOpen={batchOpen}
                  keyword={keyword}
                  quality={quality}
                  navigationKey={navigationKey}
                  onOpenBatches={(id) => setParam('productId', id)}
                  onCloseBatches={() => {
                    const params = new URLSearchParams(search);
                    params.delete('productId');
                    params.delete('view');
                    setSearch(params);
                  }}
                  onClearQuality={clearQuality}
                />
              ) : (
                <CatalogTable
                  catalog={key}
                  keyword={keyword}
                  quality={quality}
                  navigationKey={navigationKey}
                  onClearQuality={clearQuality}
                />
              ),
            ),
          })),
          {
            key: 'vehicles',
            label: <MasterTabLabel name={t.vehicles} count={countOf('vehicles')} />,
            children: body(<VehicleTable keyword={keyword} navigationKey={navigationKey} />),
          },
        ]}
      />
    </PageShell>
  );
}
