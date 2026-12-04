import { useState } from 'react';
import { ProTable, type ProColumns } from '@ant-design/pro-components';
import { Button, Input, Popconfirm, Select, Space, Tag } from 'antd';
import { z } from 'zod';
import type { MasterItem, MasterListQuery } from '@wms/contracts';
import { ApiError } from '../../api/client';
import { businessCopy } from '../../business-copy';
import { RequestError } from '../../components/RequestError';
import { OwnerSelect } from '../../components/owner-filter/owner-select';
import { useSubmitLock } from '../../components/form-protection/use-submit-lock';
import { Card, SectionTitle, Toolbar } from '../../components/ui';
import { formatTime } from '../../lib/format-time';
import { spacing } from '../../theme/design-tokens';
import { useIsAdmin } from '../auth/role-gate';
import { masterCopy as t, MASTER_PAGE_SIZE, MASTER_PAGE_SIZES } from './copy';
import { ProductEditor } from './product-editor';
import { importCopy } from './import/copy';
import { ImportDrawer } from './import/import-drawer';
import { useMasterItems } from './use-master-items';
import { useUpdateMasterItem } from './use-update-master-item';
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

/** 商品页签（P2-1）：按货主/关键字/外部编码/分类/状态筛选，抽屉建档，导入与停用。 */
export function ProductTable({ onShowBatches }: { onShowBatches?: (productId: string) => void }) {
  const admin = useIsAdmin();
  const [query, setQuery] = useState<ProductQuery>({ page: 1, pageSize: MASTER_PAGE_SIZE, keyword: '', status: 'all' });
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<MasterItem | null>(null);
  const [importing, setImporting] = useState(false);
  const { data, isLoading, error, refetch } = useMasterItems('products', query);
  const categories = useMasterItems('categories', { page: 1, pageSize: 200, status: 'all' });
  const categoryNames = new Map((categories.data?.items ?? []).map((item) => [item.code, item.name]));
  const update = useUpdateMasterItem();
  const lock = useSubmitLock();
  const references =
    update.error instanceof ApiError
      ? z.object({ references: z.array(z.object({ documentNo: z.string() })) }).safeParse(update.error.data)
      : null;
  const patch = (next: ProductQuery) => setQuery((previous) => ({ ...previous, ...next, page: next.page ?? 1 }));
  // P2-5：自定义字段筛选只改 `cf.*`，不影响既有货主/关键字/分类/状态条件。
  const applyCustomFilters = (next: CustomFieldFilterInput) =>
    setQuery((previous) => ({ ...withCustomFieldFilters(previous, next), page: 1 }));
  const columns: ProColumns<MasterItem>[] = [
    { title: t.owner, width: 140, render: (_, row) => row.ownerName ?? '—' },
    { title: t.productName, dataIndex: 'name', width: 180 },
    { title: t.spec, dataIndex: 'model', width: 160, render: (_, row) => row.model ?? '—' },
    { title: t.externalCode, width: 140, render: (_, row) => row.externalCode ?? '—' },
    {
      title: t.category,
      width: 120,
      render: (_, row) => (row.categoryCode ? (categoryNames.get(row.categoryCode) ?? '—') : '—'),
    },
    {
      title: t.package,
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
    { title: t.updatedAt, width: 170, render: (_, row) => (row.updatedAt ? formatTime(row.updatedAt) : '—') },
    {
      title: '操作',
      key: 'actions',
      valueType: 'option',
      width: 150,
      render: (_, row) => (
        <Space>
          {/* 基础资料写入仅管理员可做；批次子视图是只读查询，仓管员保留入口。 */}
          {admin && (
            <Button type="link" onClick={() => setEditing(row)}>
              {t.edit}
            </Button>
          )}
          {/* 批次子视图（P2-2）：带 productId 过滤，不新增路由。 */}
          {onShowBatches && row.id && (
            <Button type="link" onClick={() => onShowBatches(row.id!)}>
              {t.batchView}
            </Button>
          )}
          {admin && (
            <Popconfirm
              title={`${row.active ? t.disableProduct : t.enableProduct} ${row.name}`}
              okText={lock.text(t.confirm)}
              okButtonProps={lock.button}
              onConfirm={() =>
                lock.run(async () => {
                  try {
                    await update.mutateAsync({ catalog: 'products', code: row.code, active: !row.active });
                  } catch {
                    /* RequestError retains the failure and referencing documents below. */
                  }
                })
              }
            >
              <Button type="link" loading={update.isPending}>
                {row.active ? t.inactive : t.active}
              </Button>
            </Popconfirm>
          )}
        </Space>
      ),
    },
  ];
  return (
    <div style={{ display: 'grid', gap: spacing[16], minWidth: 0 }}>
      <Card>
        <Toolbar wrap>
          <Input.Search
            aria-label={businessCopy.masterDataCatalogTable1}
            placeholder={t.search}
            allowClear
            style={{ width: 260 }}
            onSearch={(keyword) => patch({ keyword })}
          />
          {/* OwnerSelect 是 width:100% 的多选控件，换行布局里给它一个稳定的弹性宽度。 */}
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
            style={{ width: 220 }}
            onSearch={(externalCode) => patch({ externalCode })}
          />
          <Select
            aria-label={t.category}
            placeholder={t.category}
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
        </Toolbar>
      </Card>
      {error && (
        <RequestError type="error" error={error} action={<Button onClick={() => void refetch()}>{t.retry}</Button>} />
      )}
      {update.error && (
        <RequestError
          error={update.error}
          description={
            references?.success ? references.data.references.map((row) => row.documentNo).join('、') : undefined
          }
        />
      )}
      <ProTable<MasterItem>
        rowKey="code"
        columns={columns}
        dataSource={error ? [] : data?.items}
        loading={isLoading}
        search={false}
        options={false}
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
          actions: admin
            ? [
                <Button key="import" onClick={() => setImporting(true)}>
                  {importCopy.entry.products}
                </Button>,
                <Button key="new" type="primary" onClick={() => setCreating(true)}>
                  {t.newProduct}
                </Button>,
              ]
            : [],
        }}
        locale={{ emptyText: t.productEmpty }}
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
