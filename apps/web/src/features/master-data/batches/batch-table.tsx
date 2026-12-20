import { useEffect, useState } from 'react';
import { ProTable, type ProColumns } from '@ant-design/pro-components';
import { Button, DatePicker, Input, Popconfirm, Select, Space, Tag, Tooltip, Typography, theme } from 'antd';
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
import { listStateKind, listTotalText, rowActionLabel } from '../list-state';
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
 * 批次子视图（P2-2 / P23 B）：商品行内抽屉按当前商品筛选；新建批次复用当前货主/商品并锁定；
 * 等级只是建议占位（「—」），随单据行/桶层记录，不写批次档案（P3-3）。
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
  const { token } = theme.useToken();
  const baseQuery = (): BatchQuery => ({
    page: 1,
    pageSize: MASTER_PAGE_SIZE,
    keyword: '',
    batchNo: '',
    status: 'all',
  });
  const [query, setQuery] = useState<BatchQuery>(baseQuery);
  const [keywordDraft, setKeywordDraft] = useState('');
  const [batchNoDraft, setBatchNoDraft] = useState('');
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<BatchItem | null>(null);
  const [importing, setImporting] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const { data, isLoading, error, refetch } = useBatches({ ...query, productId });
  const product = useMasterItem('products', productId);
  const update = useUpdateBatch();
  const lock = useSubmitLock();
  const contextMode = Boolean(productId);
  const productVerified = !contextMode || product.isSuccess;
  // P23 repair F-04：批次筛选与主列表同口径——输入为受控草稿，回车生效、清空立即提交；
  // productId 变化/外部来源重置时同时清空查询与输入。productId 来自 URL（商品行「批次」入口）。
  useEffect(() => {
    setQuery(baseQuery());
    setKeywordDraft('');
    setBatchNoDraft('');
  }, [productId]);
  const patch = (next: BatchQuery) => setQuery((previous) => ({ ...previous, ...next, page: next.page ?? 1 }));
  const applyKeyword = (value: string) => {
    const next = value.trim();
    setKeywordDraft(next);
    setQuery((previous) => ({ ...previous, keyword: next, page: 1 }));
  };
  const applyBatchNo = (value: string) => {
    const next = value.trim();
    setBatchNoDraft(next);
    setQuery((previous) => ({ ...previous, batchNo: next, page: 1 }));
  };
  const clearFilters = () => {
    setQuery(baseQuery());
    setKeywordDraft('');
    setBatchNoDraft('');
  };
  // P2-5：自定义字段筛选只改 `cf.*`，保留商品/货主/批号/日期/状态条件。
  const applyCustomFilters = (next: CustomFieldFilterInput) =>
    setQuery((previous) => ({ ...withCustomFieldFilters(previous, next), page: 1 }));
  const range: [Dayjs | null, Dayjs | null] | null =
    query.productionFrom && query.productionTo ? [dayjs(query.productionFrom), dayjs(query.productionTo)] : null;
  const customFilterCount = Object.keys(customFieldFilterValues(query)).length;
  const stateKind = listStateKind({
    loading: isLoading,
    error: Boolean(error),
    hasData: Boolean(data?.items.length),
    quality: false,
    hasFilters: Boolean(
      query.batchNo?.trim() ||
        query.keyword?.trim() ||
        query.owner?.length ||
        query.status !== 'all' ||
        query.productionFrom ||
        query.productionTo ||
        customFilterCount,
    ),
  });
  const totalText = listTotalText(data?.total, { loading: isLoading, error: Boolean(error) });
  const gradeCell = (
    <Tooltip title={batchCopy.gradeHint}>
      <span tabIndex={0} aria-label={batchCopy.gradeHint}>
        {batchCopy.gradePlaceholder}
      </span>
    </Tooltip>
  );
  const productionCell = (row: BatchItem) =>
    [row.productionDate, row.originPlace].filter(Boolean).join(' · ') || '—';

  const adminActions: ProColumns<BatchItem> = {
    title: '操作',
    key: 'actions',
    valueType: 'option',
    width: 160,
    render: (_, row) => (
      <Space size={4}>
        <Button
          type="link"
          size="small"
          aria-label={rowActionLabel(t.edit, row.batchNo)}
          onClick={() => setEditing(row)}
        >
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
          <Button type="link" size="small" loading={update.isPending} aria-label={rowActionLabel(row.active ? t.inactive : t.active, row.batchNo)}>
            {row.active ? t.inactive : t.active}
          </Button>
        </Popconfirm>
      </Space>
    ),
  };

  const contextColumns: ProColumns<BatchItem>[] = [
    { title: batchCopy.batchNo, dataIndex: 'batchNo', width: 130 },
    { title: batchCopy.productionInfo, width: 190, render: (_, row) => productionCell(row) },
    {
      title: batchCopy.grade,
      width: 80,
      render: () => gradeCell,
    },
    {
      title: t.statusLabel,
      dataIndex: 'active',
      width: 80,
      render: (_, row) => (row.active ? <Tag color="success">{t.active}</Tag> : <Tag>{t.inactive}</Tag>),
    },
  ];

  const genericColumns: ProColumns<BatchItem>[] = [
    { title: t.owner, width: 130, render: (_, row) => row.ownerName ?? '—' },
    {
      title: batchCopy.batchName,
      width: 240,
      render: (_, row) => [row.productName, row.productModel].filter(Boolean).join(' · ') || '—',
    },
    { title: batchCopy.batchNo, dataIndex: 'batchNo', width: 150 },
    { title: batchCopy.productionDate, width: 120, render: (_, row) => row.productionDate ?? '—' },
    { title: batchCopy.originPlace, width: 140, render: (_, row) => row.originPlace ?? '—' },
    { title: batchCopy.grade, width: 100, render: () => gradeCell },
    {
      title: t.statusLabel,
      dataIndex: 'active',
      width: 90,
      render: (_, row) => (row.active ? <Tag color="success">{t.active}</Tag> : <Tag>{t.inactive}</Tag>),
    },
    { title: t.memo, width: 180, render: (_, row) => row.memo ?? '—' },
    { title: t.updatedAt, width: 170, render: (_, row) => formatTime(row.updatedAt) },
  ];

  const columns = [...(contextMode ? contextColumns : genericColumns), ...(admin ? [adminActions] : [])];

  const emptyText =
    stateKind === 'loading' ? (
      <Typography.Text type="secondary">{t.loading}</Typography.Text>
    ) : stateKind === 'error' ? null : (
      stateKind === 'filtered' ? (
        <div style={{ display: 'grid', gap: spacing[4], justifyItems: 'center', paddingBlock: spacing[8] }}>
          <Typography.Text>{t.noMatch}</Typography.Text>
          <Button
            type="link"
            size="small"
            onClick={clearFilters}
          >
            {t.clearFilters}
          </Button>
        </div>
      ) : (
        <div style={{ display: 'grid', gap: spacing[4], justifyItems: 'center', paddingBlock: spacing[8] }}>
          <Typography.Text strong>{contextMode ? batchCopy.empty : batchCopy.emptyOther}</Typography.Text>
          {contextMode && <Typography.Text type="secondary">{batchCopy.emptyHint}</Typography.Text>}
        </div>
      )
    );

  const moreCount = Number(Boolean(query.productionFrom || query.productionTo));

  return (
    <div style={{ display: 'grid', gap: spacing[16], minWidth: 0 }}>
      <Card>
        <Toolbar wrap>
          {!contextMode && (
            <Input.Search
              aria-label={batchCopy.productKeyword}
              placeholder={batchCopy.productKeyword}
              allowClear
              style={{ width: 200 }}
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
          )}
          <Input.Search
            aria-label={batchCopy.batchNo}
            placeholder={batchCopy.batchNo}
            allowClear
            style={{ width: 180 }}
            value={batchNoDraft}
            onChange={(event) => {
              const next = event.target.value;
              setBatchNoDraft(next);
              if (next === '' && (query.batchNo ?? '') !== '') {
                setQuery((previous) => ({ ...previous, batchNo: '', page: 1 }));
              }
            }}
            onSearch={(value) => applyBatchNo(value)}
          />
          {!contextMode && (
            <div style={{ flex: '1 1 200px', minWidth: 180 }}>
              <OwnerSelect
                value={query.owner}
                placeholder={t.allOwners}
                aria-label={t.owner}
                onChange={(owner) => patch({ owner: owner.length ? owner : undefined })}
              />
            </div>
          )}
          <Select
            aria-label={t.statusLabel}
            style={{ width: 130 }}
            value={query.status ?? 'all'}
            options={STATUS_OPTIONS}
            onChange={(status) => patch({ status: status as BatchListQuery['status'] })}
          />
          <Button
            aria-expanded={moreOpen}
            onClick={() => setMoreOpen((open) => !open)}
            data-testid="batch-more-filters"
          >
            {t.moreFilters}
            {moreCount ? ` ${moreCount}` : ''}
          </Button>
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
        {moreOpen && (
          <div
            role="group"
            aria-label={t.moreFilters}
            style={{ display: 'flex', flexWrap: 'wrap', gap: spacing[8], marginTop: spacing[8], alignItems: 'center' }}
          >
            <RangePicker
              aria-label={`${batchCopy.productionFrom} / ${batchCopy.productionTo}`}
              value={range}
              placeholder={[batchCopy.productionFrom, batchCopy.productionTo]}
              onChange={(dates) =>
                patch({
                  productionFrom: dates?.[0]?.format('YYYY-MM-DD'),
                  productionTo: dates?.[1]?.format('YYYY-MM-DD'),
                })
              }
            />
            {moreCount > 0 && (
              <Button type="link" size="small" onClick={() => patch({ productionFrom: undefined, productionTo: undefined })}>
                {t.clearDate}
              </Button>
            )}
          </div>
        )}
      </Card>
      {error && (
        <RequestError type="error" error={error} action={<Button onClick={() => void refetch()}>{t.retry}</Button>} />
      )}
      {update.error && <RequestError error={update.error} />}
      {stateKind !== 'error' && (
        <ProTable<BatchItem>
          rowKey="id"
          columns={columns}
          dataSource={data?.items}
          loading={isLoading}
          search={false}
          options={false}
          scroll={{ x: contextMode ? 640 : 1480 }}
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
            title: <SectionTitle title={batchCopy.batchView} />,
            actions: admin
              ? [
                  <Tooltip key="import" title={batchCopy.contextScopeHint}>
                    <Button onClick={() => setImporting(true)}>{importCopy.entry.batches}</Button>
                  </Tooltip>,
                  <Tooltip key="new" title={productVerified ? undefined : batchCopy.newButtonBlocked}>
                    <span
                      tabIndex={productVerified ? -1 : 0}
                      aria-label={productVerified ? undefined : batchCopy.newButtonBlocked}
                      style={{ display: 'inline-block' }}
                    >
                      <Button
                        type="primary"
                        disabled={!productVerified}
                        onClick={() => setCreating(true)}
                      >
                        {batchCopy.newBatch}
                      </Button>
                    </span>
                  </Tooltip>,
                ]
              : [],
          }}
          locale={{ emptyText }}
        />
      )}
      {embedded && (
        <section
          aria-label={batchCopy.newScopeTitle}
          style={{
            padding: spacing[16],
            background: token.colorFillAlter,
            borderRadius: token.borderRadiusLG,
          }}
        >
          <Typography.Text strong>{batchCopy.newScopeTitle}</Typography.Text>
          <Typography.Paragraph type="secondary" style={{ marginBlock: spacing[4], marginBottom: 0 }}>
            {batchCopy.newScopeHint}
          </Typography.Paragraph>
        </section>
      )}
      {/* R03：商品行新建批次须等商品上下文核实后再挂载，避免锁定上下文晚到导致草稿槽 key 翻转。 */}
      {(creating || editing) && (editing || !productId || product.data) && (
        <BatchEditor
          editing={editing}
          initialOwnerCode={productId ? product.data?.ownerCode : undefined}
          initialProductId={productId}
          lockParties={Boolean(productId && (editing || product.data))}
          lockSource={productId ? 'product' : 'document'}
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
