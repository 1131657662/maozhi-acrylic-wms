import { SearchOutlined } from '@ant-design/icons';
import { AutoComplete, Input, Spin, theme } from 'antd';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { MasterCatalog } from '@wms/contracts';
import { MASTER_SEARCH_MAX_LENGTH } from '@wms/contracts';
import { fontSize, spacing } from '../../theme/design-tokens';
import { masterCopy as t, MASTER_SEARCH } from './copy';
import { useMasterGlobalSearch } from './insights';
import { searchGroupTitle, searchHitKeyword } from './list-state';

type SearchCatalog = MasterCatalog | 'vehicles';

const catalogLabels: Record<SearchCatalog, string> = {
  products: '商品',
  categories: '分类',
  warehouses: '仓库',
  customers: '客户',
  owners: '货主',
  suppliers: '货主',
  vehicles: '车辆',
};

function catalogOrder(catalog: SearchCatalog): number {
  return ['products', 'categories', 'warehouses', 'customers', 'owners', 'vehicles'].indexOf(catalog);
}

/**
 * 页头跨资料搜索（P11）：名称 / 编码 / 联系人。
 * 结果按资料类型分组（每类 ≤5），选中后跳到对应页签并带 keyword；货主只显示名称+联系人+地址，不显示编码。
 */
export function MasterGlobalSearch({
  onPick,
}: {
  onPick: (catalog: SearchCatalog, keyword: string) => void;
}) {
  const { token } = theme.useToken();
  const [term, setTerm] = useState('');
  const [delayed, setDelayed] = useState('');
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const updateTerm = (value: string) => {
    const next = value.slice(0, MASTER_SEARCH_MAX_LENGTH);
    setTerm(next);
    clearTimeout(timer.current);
    const trimmed = next.trim();
    if (trimmed.length < MASTER_SEARCH.minLength) {
      setDelayed('');
      return;
    }
    timer.current = setTimeout(() => setDelayed(trimmed), MASTER_SEARCH.debounceMs);
  };
  const query = useMasterGlobalSearch(delayed, delayed.length > 0);
  const hits = useRef(new Map<string, { catalog: SearchCatalog; keyword: string }>());
  const options = useMemo(() => {
    const next: { value: string; label: ReactNode; disabled?: boolean }[] = [];
    hits.current.clear();
    const groups = [...(query.data?.groups ?? [])].sort((a, b) => catalogOrder(a.catalog) - catalogOrder(b.catalog));
    for (const group of groups) {
      if (!group.items.length) continue;
      next.push({
        value: `__group:${group.catalog}`,
        disabled: true,
        label: (
          <span style={{ color: token.colorTextTertiary, fontSize: fontSize.auxiliary }}>
            {searchGroupTitle(catalogLabels[group.catalog] ?? '资料', group.total, group.items.length)}
          </span>
        ),
      });
      group.items.forEach((hit, index) => {
        const value = `${group.catalog}:${index}`;
        // P23-07（K3）：keyword 只用可显示字段（商品优先外部编码、货主只用品名等）；
        // `ref` 仅程序定位，绝不进入选项 value / DOM / URL / 导出 / 提示。
        const keyword = searchHitKeyword(group.catalog, hit);
        hits.current.set(value, { catalog: group.catalog, keyword });
        const secondary = [
          hit.ownerName,
          hit.model,
          hit.externalCode,
          group.catalog !== 'products' && group.catalog !== 'owners' && group.catalog !== 'suppliers'
            ? hit.code
            : undefined,
          hit.contact,
          hit.address,
        ]
          .map((part) => part?.trim())
          .filter((part): part is string => Boolean(part));
        next.push({
          value,
          label: (
            <span style={{ display: 'grid', gap: 2, minWidth: 0 }}>
              <span style={{ display: 'flex', gap: spacing[8], minWidth: 0 }}>
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{hit.name}</span>
                {hit.ownerName && (
                  <span style={{ color: token.colorTextSecondary, fontSize: fontSize.auxiliary }}>
                    {hit.ownerName}
                  </span>
                )}
              </span>
              {secondary.length > 0 && (
                <span
                  style={{
                    color: token.colorTextTertiary,
                    fontSize: fontSize.auxiliary,
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {secondary.join(' · ')}
                </span>
              )}
            </span>
          ),
        });
      });
    }
    return next;
  }, [query.data, token]);
  const hasInput = delayed.length > 0;
  return (
    <AutoComplete
      value={term}
      options={options}
      onSearch={updateTerm}
      onSelect={(value: string) => {
        const hit = hits.current.get(value);
        if (!hit) return;
        setTerm('');
        setDelayed('');
        onPick(hit.catalog, hit.keyword);
      }}
      popupMatchSelectWidth={480}
      filterOption={false}
      notFoundContent={
        !hasInput ? (
          <span style={{ color: token.colorTextTertiary }}>{t.globalSearchHint}</span>
        ) : query.isFetching || query.isPending ? (
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: spacing[8] }}>
            <Spin size="small" /> {t.globalSearchLoading}
          </span>
        ) : query.error ? (
          <span style={{ color: token.colorError }}>{t.globalSearchFailed}</span>
        ) : (
          <span style={{ color: token.colorTextTertiary }}>{t.globalSearchEmpty}</span>
        )
      }
    >
      <Input
        allowClear
        prefix={<SearchOutlined />}
        aria-label={t.searchAll}
        placeholder={t.globalSearchPlaceholder}
        style={{ width: 320 }}
      />
    </AutoComplete>
  );
}
