import { DatabaseOutlined } from '@ant-design/icons';
import { Tabs, theme } from 'antd';
import { useSearchParams } from '@umijs/max';
import { VehicleTable } from './vehicle-table';
import { masterCopy as t } from './copy';
import { masterCatalogs } from './catalogs';
import { CatalogTable } from './catalog-table';
import { ProductsView } from './products-view';
import { CustomFieldTable } from './custom-fields/custom-field-table';
import { PageShell } from '../../components/ui';
import { color, fontSize } from '../../theme/design-tokens';

const defaultTab = 'products';
const tabKeys = [...masterCatalogs.map(({ key }) => key), 'vehicles', 'custom-fields'] as const;
type MasterTab = (typeof tabKeys)[number];

function resolveTab(value: string | null): MasterTab {
  return tabKeys.includes(value as MasterTab) ? (value as MasterTab) : defaultTab;
}

/**
 * 基础资料：商品/分类/仓库/客户/货主/车辆 + 第 7 页签「字段配置」（P2-3）。
 * 页签状态记在 `?tab=`（默认商品不写参），不新增侧栏与路由；`?tab=custom-fields` 可直达。
 */
export function MasterDataPage() {
  const { token } = theme.useToken();
  const [search, setSearch] = useSearchParams();
  const activeTab = resolveTab(search.get('tab'));
  function changeTab(key: string) {
    const params = new URLSearchParams(search);
    if (key === defaultTab) params.delete('tab');
    else params.set('tab', key);
    // 离开商品页签时清掉商品内子视图参数，避免返回商品页签时落到旧批次过滤。
    if (key !== defaultTab) {
      params.delete('view');
      params.delete('productId');
    }
    setSearch(params);
  }
  return (
    <PageShell
      title={t.title}
      icon={<DatabaseOutlined />}
      description={t.description}
      actions={<span style={{ color: color(token).textSecondary, fontSize: fontSize.auxiliary }}>{t.environment}</span>}
    >
      <Tabs
        activeKey={activeTab}
        onChange={changeTab}
        items={[
          ...masterCatalogs.map(({ key, label }) => ({
            key,
            label,
            children: key === 'products' ? <ProductsView /> : <CatalogTable catalog={key} />,
          })),
          { key: 'vehicles', label: t.vehicles, children: <VehicleTable /> },
          { key: 'custom-fields', label: t.customFields, children: <CustomFieldTable /> },
        ]}
      />
    </PageShell>
  );
}
