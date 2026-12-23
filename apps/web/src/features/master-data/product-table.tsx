import { useEffect, useState } from 'react';
import { ProTable, type ProColumns } from '@ant-design/pro-components';
import { Alert, Button, Dropdown, Input, Select, Space, Tag, Typography } from 'antd';
import type { MasterItem, MasterListQuery } from '@wms/contracts';
import { businessCopy } from '../../business-copy';
import { HintTooltip } from '../../components/HintTooltip';
import { RequestError } from '../../components/RequestError';
import { OverflowText } from '../../components/OverflowText';
import { OwnerSelect } from '../../components/owner-filter/owner-select';
import { Card, SectionTitle, Toolbar } from '../../components/ui';
import { spacing } from '../../theme/design-tokens';
import { formatTime } from '../../lib/format-time';
import { useIsAdmin } from '../auth/role-gate';
import { masterCopy as t, MASTER_PAGE_SIZE, MASTER_PAGE_SIZES } from './copy';
import { ProductEditor } from './product-editor';
import { DisableMasterItemDialog } from './disable-master-item';
import { MasterSelect } from './select';
import { importCopy } from './import/copy';
import { ImportDrawer } from './import/import-drawer';
import { useMasterItems } from './use-master-items';
import { useCategoryNames } from './use-category-names';
import { useMasterExport } from './use-master-export';
import {
  categoryCellState,
  categoryCodesOf,
  exportLimitReason,
  keywordDraftPending,
  listStateKind,
  listTotalText,
  rowActionLabel,
  visuallyHidden,
} from './list-state';
import {
  CustomFieldFilterDrawer,
  customFieldFilterValues,
  withCustomFieldFilters,
  type CustomFieldFilterInput,
  type CustomFieldFilterParams,
} from '../custom-fields/filters';

type ProductQuery = Partial<MasterListQuery> & CustomFieldFilterParams;
const STATUS_OPTIONS = [
  { value: 'all', label: t.statusAll },
  { value: 'active', label: t.active },
  { value: 'inactive', label: t.inactive },
];
const QUALITY_LABELS: Record<NonNullable<MasterListQuery['quality']>, string> = {
  'missing-category': '缺分类',
  'missing-contact': '缺联系人',
  'duplicate-name': '同名档案',
};
const BASE_QUERY = (keyword?: string, quality?: MasterListQuery['quality']): ProductQuery => ({
  page: 1,
  pageSize: MASTER_PAGE_SIZE,
  keyword: keyword ?? '',
  status: 'all',
  quality,
});

/**
 * 商品页签（P11/P23 A）：默认列 品名/规格/货主/分类/状态/操作；受控搜索 + 外部导航重置；
 * 分类名称按已见编码补查（未分类 ≠ 分类待核实）；导出为「筛选结果/标准列」。
 */
export function ProductTable({
  onShowBatches,
  keyword,
  quality,
  navigationKey,
  onClearQuality,
}: {
  onShowBatches?: (productId: string) => void;
  keyword?: string;
  quality?: MasterListQuery['quality'];
  navigationKey?: string;
  onClearQuality: () => void;
}) {
  const admin = useIsAdmin();
  const [query, setQuery] = useState<ProductQuery>(() => BASE_QUERY(keyword, quality));
  const [keywordDraft, setKeywordDraft] = useState(keyword ?? '');
  const [externalDraft, setExternalDraft] = useState('');
  const [moreOpen, setMoreOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<MasterItem | null>(null);
  const [disabling, setDisabling] = useState<MasterItem | null>(null);
  const [importing, setImporting] = useState(false);
  const { data, isLoading, error, refetch } = useMasterItems('products', query);
  const exporter = useMasterExport('products', '商品');
  const categoryResolution = useCategoryNames(categoryCodesOf(data?.items ?? []));
  const patch = (next: ProductQuery) => setQuery((previous) => ({ ...previous, ...next, page: 1 }));
  // P23-07：外部导航（切签/质量跳转/跨资料搜索/返回）视为新视图：重置全部筛选与页码，输入同步为 URL 关键字。
  useEffect(() => {
    setQuery(BASE_QUERY(keyword, quality));
    setKeywordDraft(keyword ?? '');
    setExternalDraft('');
  }, [navigationKey, keyword, quality]);
  const applyKeyword = (value: string) => {
    const next = value.trim();
    setKeywordDraft(next);
    setQuery((previous) => ({ ...previous, keyword: next, page: 1 }));
  };
  const clearFilters = () => {
    setQuery(BASE_QUERY(undefined, undefined));
    setKeywordDraft('');
    setExternalDraft('');
    if (quality) onClearQuality();
  };
  const applyCustomFilters = (next: CustomFieldFilterInput) =>
    setQuery((previous) => ({ ...withCustomFieldFilters(previous, next), page: 1 }));
  // P23 repair F-02：主搜索与「外部编码」草稿都需按回车生效；任一草稿未生效时禁用导出并提示。
  const exportPending =
    keywordDraftPending(keywordDraft, query.keyword ?? '') ||
    keywordDraftPending(externalDraft, query.externalCode ?? '');
  const exportBlocked = exportLimitReason(data?.total);
  const exportReason = exportPending ? t.exportDraftPending : exportBlocked;
  const moreActive = Number(Boolean(query.externalCode || query.categoryCode));
  const customFilterCount = Object.keys(customFieldFilterValues(query)).length;
  const filtered = Boolean(
    (query.keyword ?? '').trim() ||
      query.owner?.length ||
      query.status !== 'all' ||
      query.externalCode ||
      query.categoryCode ||
      customFilterCount ||
      quality,
  );
  const stateKind = listStateKind({
    loading: isLoading,
    error: Boolean(error),
    hasData: Boolean(data?.items.length),
    quality: Boolean(quality),
    hasFilters: filtered,
  });
  const totalText = listTotalText(data?.total, { loading: isLoading, error: Boolean(error) });

  const columns: ProColumns<MasterItem>[] = [
    {
      title: t.productName,
      dataIndex: 'name',
      width: 180,
      render: (_, row) => <OverflowText text={row.name} />,
    },
    {
      title: t.spec,
      dataIndex: 'model',
      width: 160,
      render: (_, row) => (row.model ? <OverflowText text={row.model} /> : '—'),
    },
    {
      title: t.owner,
      width: 140,
      render: (_, row) => (row.ownerName ? <OverflowText text={row.ownerName} /> : '—'),
    },
    {
      title: t.productCategory,
      width: 120,
      render: (_, row) => {
        const cell = categoryCellState(row.categoryCode, categoryResolution.nameByCode.get(row.categoryCode ?? ''));
        if (cell.kind === 'none') return <Tag color="warning">{t.categoryNone}</Tag>;
        if (cell.kind === 'unverified') {
          return (
            <HintTooltip title={t.categoryUnverifiedHint}>
              <span tabIndex={0} aria-label={t.categoryUnverifiedHint}>
                <Tag>{t.categoryUnverified}</Tag>
              </span>
            </HintTooltip>
          );
        }
        return <OverflowText text={cell.label} />;
      },
    },
    { title: t.externalCode, dataIndex: 'externalCode', width: 140, render: (_, row) => row.externalCode ?? '—' },
    {
      title: t.package,
      key: 'package',
      width: 160,
      render: (_, row) => [row.packageType, row.packageColor].filter(Boolean).join(' / ') || '—',
    },
    { title: t.unit, dataIndex: 'unit', width: 80, render: (_, row) => row.unit ?? '—' },
    {
      title: t.statusLabel,
      dataIndex: 'active',
      width: 90,
      render: (_, row) => (row.active ? <Tag color="success">{t.active}</Tag> : <Tag>{t.inactive}</Tag>),
    },
    {
      title: t.updatedAt,
      key: 'updatedAt',
      width: 150,
      render: (_, row) => (row.updatedAt ? formatTime(row.updatedAt) : '—'),
    },
    {
      title: '操作',
      key: 'actions',
      valueType: 'option',
      width: 170,
      fixed: 'right',
      render: (_, row) => (
        <Space size={4}>
          {admin && (
            <Button type="link" size="small" aria-label={rowActionLabel(t.edit, row.name)} onClick={() => setEditing(row)}>
              {t.edit}
            </Button>
          )}
          {onShowBatches && row.id && (
            <Button
              type="link"
              size="small"
              aria-label={rowActionLabel(t.batchView, row.name)}
              onClick={() => onShowBatches(row.id!)}
            >
              {t.batchView}
            </Button>
          )}
          {admin && (
            <Dropdown
              trigger={['click']}
              menu={{
                items: [
                  {
                    key: 'toggle',
                    label: (
                      <span>
                        {row.active ? t.inactive : t.active}
                        <span style={visuallyHidden}>{` ${row.name}`}</span>
                      </span>
                    ),
                    onClick: () => setDisabling(row),
                  },
                ],
              }}
            >
              <Button type="link" size="small" aria-label={rowActionLabel(t.more, row.name)}>
                {t.more}
              </Button>
            </Dropdown>
          )}
        </Space>
      ),
    },
  ];

  const emptyNode =
    stateKind === 'loading' ? (
      <span>{t.loading}</span>
    ) : stateKind === 'quality' ? (
      <div style={{ display: 'grid', gap: spacing[8], justifyItems: 'center', paddingBlock: spacing[8] }}>
        <span>{t.qualityEmpty}</span>
        <Button type="link" size="small" onClick={clearFilters}>
          {t.clearFilters}
        </Button>
      </div>
    ) : stateKind === 'filtered' ? (
      <div style={{ display: 'grid', gap: spacing[8], justifyItems: 'center', paddingBlock: spacing[8] }}>
        <span>{t.productNoMatch}</span>
        <Button type="link" size="small" onClick={clearFilters}>
          {t.clearFilters}
        </Button>
      </div>
    ) : (
      <div style={{ display: 'grid', gap: spacing[4], justifyItems: 'center', paddingBlock: spacing[8] }}>
        <strong>{t.productEmpty}</strong>
        <span>{admin ? t.productEmptyAdminHint : t.operatorEmptyHint}</span>
      </div>
    );

  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: spacing[16], minWidth: 0 }}>
      <Card>
        <Toolbar wrap>
          <Input.Search
            aria-label={businessCopy.masterDataCatalogTable1}
            placeholder={t.search}
            allowClear
            style={{ width: 240 }}
            value={keywordDraft}
            onChange={(event) => {
              const next = event.target.value;
              setKeywordDraft(next);
              if (next === '' && (query.keyword ?? '') !== '') {
                setQuery((previous) => ({ ...previous, keyword: '', page: 1 }));
              }
            }}
            onSearch={(value) => applyKeyword(value)}
          />
          <div style={{ flex: '1 1 200px', minWidth: 180 }}>
            <OwnerSelect
              value={query.owner}
              placeholder={t.allOwners}
              aria-label={t.owner}
              onChange={(owner) => patch({ owner: owner.length ? owner : undefined })}
            />
          </div>
          <Select
            aria-label={t.statusLabel}
            style={{ width: 130 }}
            value={query.status ?? 'all'}
            options={STATUS_OPTIONS}
            onChange={(status) => patch({ status: status as MasterListQuery['status'] })}
          />
          <Button aria-expanded={moreOpen} onClick={() => setMoreOpen((open) => !open)} data-testid="product-more-filters">
            {t.moreFilters}
            {moreActive ? ` ${moreActive}` : ''}
          </Button>
          <CustomFieldFilterDrawer
            objectType="product"
            values={customFieldFilterValues(query)}
            onChange={applyCustomFilters}
          />
          {quality && (
            <Tag closable onClose={onClearQuality}>
              {QUALITY_LABELS[quality]}
            </Tag>
          )}
        </Toolbar>
        {moreOpen && (
          <div
            role="group"
            aria-label={t.moreFilters}
            style={{ display: 'flex', flexWrap: 'wrap', gap: spacing[8], marginTop: spacing[8], alignItems: 'center' }}
          >
            <Input.Search
              aria-label={t.externalCode}
              placeholder={t.externalCode}
              allowClear
              style={{ width: 200 }}
              value={externalDraft}
              onChange={(event) => {
                const next = event.target.value;
                setExternalDraft(next);
                if (next === '' && query.externalCode) setQuery((previous) => ({ ...previous, externalCode: '', page: 1 }));
              }}
              onSearch={(value) => {
                const next = value.trim();
                setExternalDraft(next);
                patch({ externalCode: next || undefined });
              }}
            />
            <div style={{ width: 200 }}>
              <MasterSelect
                catalog="categories"
                status="all"
                canCreate={false}
                value={query.categoryCode}
                placeholder={t.productCategory}
                aria-label={t.productCategory}
                onChange={(categoryCode) => patch({ categoryCode: categoryCode || undefined })}
              />
            </div>
            {moreActive > 0 && (
              <Button
                type="link"
                size="small"
                onClick={() => {
                  setExternalDraft('');
                  patch({ externalCode: undefined, categoryCode: undefined });
                }}
              >
                {t.clearFilters}
              </Button>
            )}
          </div>
        )}
      </Card>
      {error && (
        <RequestError type="error" error={error} action={<Button onClick={() => void refetch()}>{t.retry}</Button>} />
      )}
      {exporter.error && <RequestError error={exporter.error} />}
      {categoryResolution.failedCodes.length > 0 && (
        <Alert
          type="warning"
          showIcon
          title={t.categoryResolveFailed}
          description={t.categoryResolveFailedHint}
          action={
            <Button size="small" onClick={categoryResolution.retryFailed}>
              {t.categoryRetry}
            </Button>
          }
        />
      )}
      {!(error && !data) && (
        <ProTable<MasterItem>
          rowKey="code"
          columns={columns}
          scroll={{ x: 840 }}
          columnsState={{
            persistenceKey: 'p11-master-products',
            persistenceType: 'localStorage',
            defaultValue: {
              externalCode: { show: false },
              package: { show: false },
              unit: { show: false },
              updatedAt: { show: false },
            },
          }}
          dataSource={data?.items}
          loading={isLoading}
          search={false}
          options={{ setting: true, reload: false, density: false, fullScreen: false }}
          pagination={{
            current: query.page,
            pageSize: query.pageSize,
            total: data?.total,
            showSizeChanger: true,
            pageSizeOptions: MASTER_PAGE_SIZES,
            showTotal: () => totalText ?? '',
            onChange: (page, pageSize) =>
              setQuery((previous) => ({ ...previous, page: pageSize === previous.pageSize ? page : 1, pageSize })),
          }}
          toolbar={{
            title: (
              <SectionTitle
                title={
                  <span style={{ display: 'inline-flex', alignItems: 'baseline', gap: spacing[8] }}>
                    {t.productArchive}
                    {totalText && (
                      <Typography.Text type="secondary" style={{ fontSize: 12, fontWeight: 400 }}>
                        {totalText}
                      </Typography.Text>
                    )}
                  </span>
                }
              />
            ),
            actions: [
              ...(admin
                ? [
                    <Button key="import" onClick={() => setImporting(true)}>
                      {importCopy.entry.products}
                    </Button>,
                  ]
                : []),
              <HintTooltip key="export" title={exportReason ?? t.exportHint(data?.total)}>
                <Button
                  loading={exporter.isPending}
                  disabled={Boolean(exportReason)}
                  onClick={() => exporter.mutate(query)}
                >
                  {t.exportCurrentView}
                </Button>
              </HintTooltip>,
              ...(admin
                ? [
                    <Button key="new" type="primary" onClick={() => setCreating(true)}>
                      {t.newProduct}
                    </Button>,
                  ]
                : []),
            ],
          }}
          locale={{ emptyText: emptyNode }}
        />
      )}
      {(creating || editing) && (
        <ProductEditor
          editing={editing}
          onClose={() => {
            setCreating(false);
            setEditing(null);
          }}
          onSaved={() => {
            setCreating(false);
            setEditing(null);
          }}
        />
      )}
      {disabling && (
        <DisableMasterItemDialog catalog="products" item={disabling} open onClose={() => setDisabling(null)} />
      )}
      {importing && <ImportDrawer kind="products" onClose={() => setImporting(false)} />}
    </div>
  );
}
