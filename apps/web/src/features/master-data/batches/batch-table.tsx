import { useEffect, useState } from 'react';
import { ProTable, type ProColumns } from '@ant-design/pro-components';
import { Button, DatePicker, Input, Popconfirm, Select, Space, Tag, Tooltip } from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import type { BatchItem, BatchListQuery } from '@wms/contracts';
import { RequestError } from '../../../components/RequestError';
import { OwnerSelect } from '../../../components/owner-filter/owner-select';
import { useSubmitLock } from '../../../components/form-protection/use-submit-lock';
import { Card, SectionTitle, Toolbar } from '../../../components/ui';
import { formatTime } from '../../../lib/format-time';
import { spacing } from '../../../theme/design-tokens';
import { masterCopy as t, MASTER_PAGE_SIZE, MASTER_PAGE_SIZES } from '../copy';
import { useIsAdmin } from '../../auth/role-gate';
import { importCopy } from '../import/copy';
import { ImportDrawer } from '../import/import-drawer';
import { useMasterItem } from '../use-master-item';
import { batchCopy } from './copy';
import { BatchEditor } from './batch-editor';
import { useBatches, useUpdateBatch } from './use-batches';
import {
  CustomFieldFilterDrawer,
  customFieldFilterValues,
  withCustomFieldFilters,
  type CustomFieldFilterInput,
  type CustomFieldFilterParams,
} from '../../custom-fields/filters';

const { RangePicker } = DatePicker;
type BatchQuery = Partial<BatchListQuery> & CustomFieldFilterParams;
const STATUS_OPTIONS = [
  { value: 'all', label: t.statusAll },
  { value: 'active', label: t.active },
  { value: 'inactive', label: t.inactive },
];

/**
 * 批次子视图（P2-2，商品页签内）：按货主/商品品名规格/批号/生产日期区间/状态筛选。
 * 只维护批次主数据；等级列只是建议占位（「—」），不写单据行（P3-3）。
 */
export function BatchTable({
  productId,
  onClearProduct,
  embedded = false,
}: {
  productId?: string;
  onClearProduct?: () => void;
  embedded?: boolean;
}) {
  const admin = useIsAdmin();
  const [query, setQuery] = useState<BatchQuery>({
    page: 1,
    pageSize: MASTER_PAGE_SIZE,
    keyword: '',
    batchNo: '',
    status: 'all',
  });
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<BatchItem | null>(null);
  const [importing, setImporting] = useState(false);
  const { data, isLoading, error, refetch } = useBatches({ ...query, productId });
  const product = useMasterItem('products', productId);
  const update = useUpdateBatch();
  const lock = useSubmitLock();
  // productId 来自 URL（商品行「批次」入口）：切换商品时回到第一页。
  useEffect(() => setQuery((previous) => ({ ...previous, page: 1 })), [productId]);
  const patch = (next: BatchQuery) => setQuery((previous) => ({ ...previous, ...next, page: next.page ?? 1 }));
  // P2-5：自定义字段筛选只改 `cf.*`，保留商品/货主/批号/日期/状态条件。
  const applyCustomFilters = (next: CustomFieldFilterInput) =>
    setQuery((previous) => ({ ...withCustomFieldFilters(previous, next), page: 1 }));
  const range: [Dayjs | null, Dayjs | null] | null =
    query.productionFrom && query.productionTo ? [dayjs(query.productionFrom), dayjs(query.productionTo)] : null;
  const columns: ProColumns<BatchItem>[] = [
    { title: t.owner, width: 130, render: (_, row) => row.ownerName ?? '—' },
    {
      title: batchCopy.batchName,
      width: 240,
      render: (_, row) => [row.productName, row.productModel].filter(Boolean).join(' · ') || '—',
    },
    { title: batchCopy.batchNo, dataIndex: 'batchNo', width: 150 },
    { title: batchCopy.productionDate, width: 120, render: (_, row) => row.productionDate ?? '—' },
    { title: batchCopy.originPlace, width: 140, render: (_, row) => row.originPlace ?? '—' },
    {
      // 等级是批次属性但落在单据行/桶层（P3-3）：P2 没有单据行可读，只作建议占位。
      title: batchCopy.grade,
      width: 100,
      render: () => (
        <Tooltip title={batchCopy.gradeHint}>
          <span aria-label={batchCopy.gradeHint}>{batchCopy.gradePlaceholder}</span>
        </Tooltip>
      ),
    },
    {
      title: t.statusLabel,
      dataIndex: 'active',
      width: 90,
      render: (_, row) => (row.active ? <Tag color="success">{t.active}</Tag> : <Tag>{t.inactive}</Tag>),
    },
    { title: t.memo, width: 180, render: (_, row) => row.memo ?? '—' },
    { title: t.updatedAt, width: 170, render: (_, row) => formatTime(row.updatedAt) },
    {
      title: '操作',
      key: 'actions',
      valueType: 'option',
      width: 150,
      render: (_, row) => (
        <Space>
          <Button type="link" onClick={() => setEditing(row)}>
            {t.edit}
          </Button>
          <Popconfirm
            title={row.active ? batchCopy.confirmDisable : batchCopy.confirmEnable}
            okText={lock.text(t.confirm)}
            okButtonProps={lock.button}
            onConfirm={() =>
              lock.run(async () => {
                try {
                  await update.mutateAsync({ id: row.id, active: !row.active });
                } catch {
                  /* RequestError retains the failure below. */
                }
              })
            }
          >
            <Button type="link" loading={update.isPending}>
              {row.active ? t.inactive : t.active}
            </Button>
          </Popconfirm>
        </Space>
      ),
    },
  ];
  return (
    <div style={{ display: 'grid', gap: spacing[16], minWidth: 0 }}>
      <Card>
        <Toolbar wrap>
          <Input.Search
            aria-label={batchCopy.productKeyword}
            placeholder={batchCopy.productKeyword}
            allowClear
            style={{ width: 240 }}
            onSearch={(keyword) => patch({ keyword })}
          />
          <Input.Search
            aria-label={batchCopy.batchNo}
            placeholder={batchCopy.batchNo}
            allowClear
            style={{ width: 180 }}
            onSearch={(batchNo) => patch({ batchNo })}
          />
          <div style={{ flex: '1 1 220px', minWidth: 200 }}>
            <OwnerSelect
              value={query.owner}
              placeholder={t.allOwners}
              aria-label={t.owner}
              onChange={(owner) => patch({ owner: owner.length ? owner : undefined })}
            />
          </div>
          <RangePicker
            value={range}
            placeholder={[batchCopy.productionFrom, batchCopy.productionTo]}
            onChange={(dates) =>
              patch({
                productionFrom: dates?.[0]?.format('YYYY-MM-DD'),
                productionTo: dates?.[1]?.format('YYYY-MM-DD'),
              })
            }
          />
          <Select
            aria-label={t.statusLabel}
            style={{ width: 130 }}
            value={query.status ?? 'all'}
            options={STATUS_OPTIONS}
            onChange={(status) => patch({ status: status as BatchListQuery['status'] })}
          />
          <CustomFieldFilterDrawer
            objectType="batch"
            values={customFieldFilterValues(query)}
            onChange={applyCustomFilters}
          />
          {productId && !embedded && onClearProduct && (
            <Space size={4}>
              <Tag color="processing">
                {batchCopy.filteredProduct}
                {product.data ? [product.data.name, product.data.model].filter(Boolean).join(' · ') : '…'}
              </Tag>
              <Button type="link" size="small" aria-label={batchCopy.clearProductFilter} onClick={onClearProduct}>
                {batchCopy.clearFilter}
              </Button>
            </Space>
          )}
        </Toolbar>
      </Card>
      {error && (
        <RequestError type="error" error={error} action={<Button onClick={() => void refetch()}>{t.retry}</Button>} />
      )}
      {update.error && <RequestError error={update.error} />}
      <ProTable<BatchItem>
        rowKey="id"
        columns={admin ? columns : columns.filter((column) => column.key !== 'actions')}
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
          title: <SectionTitle title={batchCopy.batchView} />,
          actions: admin
            ? [
                <Button key="import" onClick={() => setImporting(true)}>
                  {importCopy.entry.batches}
                </Button>,
                <Button key="new" type="primary" onClick={() => setCreating(true)}>
                  {batchCopy.newBatch}
                </Button>,
              ]
            : [],
        }}
        locale={{ emptyText: batchCopy.empty }}
      />
      {(creating || editing) && (
        <BatchEditor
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
      {importing && <ImportDrawer kind="batches" onClose={() => setImporting(false)} />}
    </div>
  );
}
