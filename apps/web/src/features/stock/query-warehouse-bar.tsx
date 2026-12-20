import { Button, Dropdown, Tag, theme } from 'antd';
import { tonnes, type WebStockWarehouseFacet } from '@wms/contracts';
import type { ListParams } from '../web-lists/keys';
import { spacing } from '../../theme/design-tokens';
import { ListDetailLink } from '../../components/BusinessList/navigation';

const INLINE_LIMIT = 5;

/** 仓库条：全部 + 当前筛选下有量的仓库；点选 = warehouseCodes 单仓筛选。 */
export function StockWarehouseBar({
  facets,
  params,
  change,
}: {
  facets: WebStockWarehouseFacet[];
  params: ListParams;
  change: (patch: ListParams) => void;
}) {
  const { token } = theme.useToken();
  const selected = selectedCodes(params);
  const visible = facets.filter(
    (facet) => facet.packages !== 0 || facet.weightGrams !== 0 || selected.includes(facet.warehouseCode),
  );
  const inline = visible.slice(0, INLINE_LIMIT);
  const more = visible.slice(INLINE_LIMIT);
  const pick = (code: string) => change({ warehouse: '', warehouseCodes: code, page: '1' });
  return (
    <div data-testid="stock-warehouse-bar" style={{ alignItems: 'center', display: 'flex', gap: spacing[8], minWidth: 0 }}>
      <Tag
        color={selected.length ? undefined : token.colorPrimary}
        style={{ cursor: 'pointer' }}
        onClick={() => change({ warehouse: '', warehouseCodes: '', page: '1' })}
      >
        全部
      </Tag>
      <div
        className="stock-warehouse-facets"
        style={{ display: 'flex', gap: spacing[8], minWidth: 0, overflowX: 'auto', whiteSpace: 'nowrap' }}
      >
        {inline.map((facet) => (
          <Tag
            key={facet.warehouseCode}
            data-testid="stock-warehouse-facet"
            color={selected.includes(facet.warehouseCode) ? token.colorPrimary : undefined}
            style={{ cursor: 'pointer' }}
            onClick={() => pick(facet.warehouseCode)}
          >
            {facet.warehouseName} · {tonnes(facet.weightGrams)} 吨 · {facet.packages} 包
          </Tag>
        ))}
      </div>
      {more.length > 0 && (
        <Dropdown
          menu={{
            items: more.map((facet) => ({
              key: facet.warehouseCode,
              label: `${facet.warehouseName} · ${tonnes(facet.weightGrams)} 吨 · ${facet.packages} 包`,
            })),
            onClick: ({ key }) => pick(key),
          }}
        >
          <Button size="small" type="link">
            更多仓库（{more.length}）
          </Button>
        </Dropdown>
      )}
      {selected.length === 1 && (
        <ListDetailLink to={warehouseDetailLink(selected[0]!, params)}>
          <Button size="small" type="link" data-testid="stock-warehouse-detail-link">
            仓库详情 →
          </Button>
        </ListDetailLink>
      )}
    </div>
  );
}

/** 只保留业务条件：当前货主与商品文本；不写内部 ID。 */
function warehouseDetailLink(code: string, params: ListParams): string {
  const search = new URLSearchParams();
  if (params.owner) search.set('owner', params.owner);
  if (params.product) search.set('product', params.product);
  const query = search.toString();
  return `/stock/warehouses/${encodeURIComponent(code)}${query ? `?${query}` : ''}`;
}

function selectedCodes(params: ListParams): string[] {
  return (params.warehouseCodes ?? '')
    .split(',')
    .map((code) => code.trim())
    .filter(Boolean);
}
