import { useEffect, useState } from 'react';
import { ProTable, type ProColumns } from '@ant-design/pro-components';
import { Button, Input, Select, Space, Tag } from 'antd';
import type { MasterItem, MasterListQuery } from '@wms/contracts';
import { businessCopy } from '../../business-copy';
import { RequestError } from '../../components/RequestError';
import { OwnerSelect } from '../../components/owner-filter/owner-select';
import { Card, SectionTitle, Toolbar } from '../../components/ui';
import { spacing } from '../../theme/design-tokens';
import { formatTime } from '../../lib/format-time';
import { useIsAdmin } from '../auth/role-gate';
import { masterCopy as t, MASTER_PAGE_SIZE, MASTER_PAGE_SIZES } from './copy';
import { ProductEditor } from './product-editor';
import { DisableMasterItemButton } from './disable-master-item';
import { importCopy } from './import/copy';
import { ImportDrawer } from './import/import-drawer';
import { useMasterItems } from './use-master-items';
import { useMasterExport } from './use-master-export';
import { useMasterConfigReadiness } from './dictionaries/readiness';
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

/** 商品页签（P11）：默认列只保留品名/规格/货主/分类/状态/操作；1280 表内横滚、页面零横滚。 */
export function ProductTable({
  onShowBatches,
  keyword,
  quality,
  onClearQuality,
}: {
  onShowBatches?: (productId: string) => void;
  keyword?: string;
  quality?: MasterListQuery['quality'];
  onClearQuality: () => void;
}) {
  const admin = useIsAdmin();
  const config = useMasterConfigReadiness();
  const [query, setQuery] = useState<ProductQuery>({
    page: 1,
    pageSize: MASTER_PAGE_SIZE,
    keyword: keyword ?? '',
    status: 'all',
    quality,
  });
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<MasterItem | null>(null);
  const [importing, setImporting] = useState(false);
  const { data, isLoading, error, refetch } = useMasterItems('products', query);
  const categories = useMasterItems('categories', { page: 1, pageSize: 200, status: 'all' });
  const categoryNames = new Map((categories.data?.items ?? []).map((item) => [item.code, item.name]));
  const exporter = useMasterExport('products', '商品');
  const patch = (next: ProductQuery) => setQuery((previous) => ({ ...previous, ...next, page: next.page ?? 1 }));
  useEffect(() => {
    if (keyword) setQuery((previous) => ({ ...previous, keyword, page: 1 }));
  }, [keyword]);
  useEffect(() => {
    setQuery((previous) => ({ ...previous, quality, page: 1 }));
  }, [quality]);
  const applyCustomFilters = (next: CustomFieldFilterInput) =>
    setQuery((previous) => ({ ...withCustomFieldFilters(previous, next), page: 1 }));
  const columns: ProColumns<MasterItem>[] = [
    { title: t.productName, dataIndex: 'name', width: 180, ellipsis: true },
    { title: t.spec, dataIndex: 'model', width: 160, render: (_, row) => row.model ?? '—', ellipsis: true },
    { title: t.owner, width: 140, render: (_, row) => row.ownerName ?? '—', ellipsis: true },
    {
      title: t.productCategory,
      width: 120,
      render: (_, row) => (row.categoryCode ? (categoryNames.get(row.categoryCode) ?? '—') : '—'),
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
      width: 170,
      render: (_, row) => (row.updatedAt ? formatTime(row.updatedAt) : '—'),
    },
    {
      title: '操作',
      key: 'actions',
      valueType: 'option',
      width: 150,
      fixed: 'right',
      render: (_, row) => (
        <Space size={4}>
          {admin && (
            <Button type="link" size="small" onClick={() => setEditing(row)}>
              {t.edit}
            </Button>
          )}
          {admin && <DisableMasterItemButton catalog="products" item={row} />}
          {onShowBatches && row.id && (
            <Button type="link" size="small" onClick={() => onShowBatches(row.id!)}>
              {t.batchView}
            </Button>
          )}
        </Space>
      ),
    },
  ];
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: spacing[16], minWidth: 0 }}>
      <Card>
        <Toolbar wrap>
          <Input.Search
            aria-label={businessCopy.masterDataCatalogTable1}
            placeholder={t.search}
            allowClear
            style={{ width: 260 }}
            defaultValue={query.keyword}
            onSearch={(value) => patch({ keyword: value })}
          />
          <div style={{ flex: '1 1 220px', minWidth: 200 }}>
            <OwnerSelect
              value={query.owner}
              placeholder={t.allOwners}
              aria-label={t.owner}
              onChange={(owner) => patch({ owner: owner.length ? owner : undefined })}
            />
          </div>
          <Input.Search
            aria-label={t.externalCode}
            placeholder={t.externalCode}
            allowClear
            style={{ width: 200 }}
            onSearch={(externalCode) => patch({ externalCode })}
          />
          <Select
            aria-label={t.productCategory}
            placeholder={t.productCategory}
            allowClear
            style={{ width: 160 }}
            loading={categories.isFetching}
            value={query.categoryCode}
            options={(categories.data?.items ?? []).map((item) => ({ value: item.code, label: item.name }))}
            onChange={(categoryCode) => patch({ categoryCode: categoryCode ?? undefined })}
          />
          <Select
            aria-label={t.active}
            style={{ width: 130 }}
            value={query.status ?? 'all'}
            options={STATUS_OPTIONS}
            onChange={(status) => patch({ status: status as MasterListQuery['status'] })}
          />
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
      </Card>
      {error && (
        <RequestError type="error" error={error} action={<Button onClick={() => void refetch()}>{t.retry}</Button>} />
      )}
      {exporter.error && <RequestError error={exporter.error} />}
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
        dataSource={error ? [] : data?.items}
        loading={isLoading}
        search={false}
        options={{ setting: true, reload: false, density: false, fullScreen: false }}
        pagination={{
          current: query.page,
          pageSize: query.pageSize,
          total: data?.total ?? 0,
          showSizeChanger: true,
          pageSizeOptions: MASTER_PAGE_SIZES,
          showTotal: (total) => `共 ${total} 条`,
          onChange: (page, pageSize) =>
            setQuery((previous) => ({ ...previous, page: pageSize === previous.pageSize ? page : 1, pageSize })),
        }}
        toolbar={{
          title: <SectionTitle title={t.productName} />,
          actions: [
            ...(admin
              ? [
                  <Button
                    key="import"
                    disabled={!config.ready}
                    title={config.ready ? undefined : config.reason}
                    onClick={() => setImporting(true)}
                  >
                    {importCopy.entry.products}
                  </Button>,
                ]
              : []),
            <Button key="export" loading={exporter.isPending} onClick={() => exporter.mutate(query)}>
              {t.exportCurrentView}
            </Button>,
            ...(admin
              ? [
                  <Button key="new" type="primary" onClick={() => setCreating(true)}>
                    {t.newProduct}
                  </Button>,
                ]
              : []),
          ],
        }}
        locale={{ emptyText: quality ? t.qualityEmpty : t.productEmpty }}
      />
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
      {importing && <ImportDrawer kind="products" onClose={() => setImporting(false)} />}
    </div>
  );
}
