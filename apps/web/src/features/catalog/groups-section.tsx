import { useEffect, useMemo, useState, type HTMLAttributes } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Alert,
  App,
  Button,
  Input,
  Modal,
  Select,
  Space,
  Table,
  Tag,
  Typography,
  type TableColumnsType,
} from 'antd';
import { DownloadOutlined, ReloadOutlined, SearchOutlined } from '@ant-design/icons';
import {
  CATALOG_CANDIDATE_GROUP_DEFAULT_PAGE_SIZE,
  CATALOG_CANDIDATE_GROUP_PAGE_SIZES,
  CATALOG_GROUP_STATUSES,
  type CatalogCandidateGroupItem,
  type CatalogGroupFilter,
  type CatalogProductSummary,
  type CatalogTemplate,
  type CatalogUploadResult,
} from '@wms/contracts';
import { RequestError } from '../../components/RequestError';
import { HintTooltip } from '../../components/HintTooltip';
import { Card, EmptyState, SectionTitle, StatusTag, Toolbar } from '../../components/ui';
import { spacing } from '../../theme/design-tokens';
import { useIsAdmin } from '../auth/role-gate';
import { MasterSelect } from '../master-data/select';
import { catalogGroupStatusLabel, catalogGroupStatusTone } from './query-display';
import { catalogGroupsCopy as copy } from './manage-copy';
import {
  catalogP24Keys,
  clearCandidateMappings,
  createTemplate,
  saveCandidateMappings,
} from './p24-api';
import { useCatalogP24Command } from './p24-command';
import { downloadCatalogFile, templateDownloadName } from './p24-download';
import { catalogProductDisplayText } from './product-display';
import { CandidateRebuild } from './candidate-rebuild';

type GroupSelection = Pick<
  CatalogCandidateGroupItem,
  'sourceKeySha256' | 'barcodeCount' | 'status' | 'candidates' | 'sampleBarcodes' | 'sourceFields' | 'product'
>;

interface GroupQuery {
  status: CatalogGroupFilter;
  q: string;
  page: number;
  pageSize: number;
}

const STATUS_OPTIONS = [
  { value: 'all', label: copy.filterAll },
  ...CATALOG_GROUP_STATUSES.map((status) => ({ value: status, label: catalogGroupStatusLabel(status) })),
];

function snapshot(item: CatalogCandidateGroupItem): GroupSelection {
  return {
    sourceKeySha256: item.sourceKeySha256,
    barcodeCount: item.barcodeCount,
    status: item.status,
    candidates: item.candidates,
    sampleBarcodes: item.sampleBarcodes,
    sourceFields: item.sourceFields,
    product: item.product,
  };
}

function sourceLabel(fields: CatalogCandidateGroupItem['sourceFields']): string {
  const text = fields
    .map((field) => `${field.label}：${field.value ?? '—'}`)
    .filter(Boolean)
    .join(' · ');
  return text || copy.insufficientInfo;
}

function productLabel(product: CatalogProductSummary): string {
  return catalogProductDisplayText(product);
}

export function CatalogGroupsSection({
  ownerCode,
  versionId,
  onTemplateCreated,
  onRebuilt,
}: {
  ownerCode: string;
  versionId: number | null;
  onTemplateCreated: (template: CatalogTemplate) => void;
  onRebuilt?: (result: CatalogUploadResult) => void;
}) {
  const admin = useIsAdmin();
  const { message } = App.useApp();
  const candidate = useQuery({
    ...catalogP24Keys.candidate(versionId ?? 0),
    enabled: Boolean(versionId),
  });
  const [query, setQuery] = useState<GroupQuery>({
    status: 'all',
    q: '',
    page: 1,
    pageSize: CATALOG_CANDIDATE_GROUP_DEFAULT_PAGE_SIZE,
  });
  const [draft, setDraft] = useState('');
  const groups = useQuery({
    ...catalogP24Keys.groups(versionId ?? 0, query),
    enabled: Boolean(versionId),
  });
  const [selected, setSelected] = useState<Map<string, GroupSelection>>(new Map());
  const [picker, setPicker] = useState<{ mode: 'single' | 'batch'; group?: GroupSelection } | null>(null);
  const [pickedProductId, setPickedProductId] = useState<string | undefined>();
  const [confirmUnique, setConfirmUnique] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [detailGroup, setDetailGroup] = useState<GroupSelection | null>(null);
  const [templateFormat, setTemplateFormat] = useState<'xlsx' | 'csv'>('xlsx');
  const page = groups.data;
  const stale = candidate.data?.workflowStage === 'stale';
  const items = page?.items ?? [];
  const pageKeys = useMemo(() => new Set(items.map((item) => item.sourceKeySha256)), [items]);
  const hiddenSelected = [...selected.keys()].filter((key) => !pageKeys.has(key));
  const selectedList = [...selected.values()];
  const selectedBarcodes = selectedList.reduce((sum, item) => sum + item.barcodeCount, 0);
  const uniqueMissing = selectedList.filter(
    (item) => !(item.status === 'unique_candidate' && item.candidates.length === 1),
  ).length;
  const mappedSelected = selectedList.filter((item) => item.status === 'mapped' || item.product !== null);
  const expectedRevision = candidate.data?.candidateRevision ?? page?.candidateRevision;

  const save = useCatalogP24Command(
    (
      input: { items: { sourceKeySha256: string; productId: string }[]; expectedRevision: number },
      key: string,
    ) => saveCandidateMappings(versionId!, input, key),
  );
  const clear = useCatalogP24Command(
    (
      input: { expectedRevision: number; sourceKeySha256: string[] | null },
      key: string,
    ) => clearCandidateMappings(versionId!, input, key),
  );
  const template = useCatalogP24Command(
    (
      input: {
        scope: 'pending' | 'selected' | 'all';
        format: 'xlsx' | 'csv';
        sourceKeySha256?: string[];
      },
      key: string,
    ) => createTemplate(versionId!, input, key),
    { invalidate: true },
  );

  // 选中项在当前页重新出现时刷新快照（状态/候选/目标可能已被保存或他人修改）。
  useEffect(() => {
    if (!items.length) return;
    setSelected((previous) => {
      let changed = false;
      const next = new Map(previous);
      for (const item of items) {
        const existing = next.get(item.sourceKeySha256);
        if (!existing) continue;
        if (
          existing.status !== item.status ||
          existing.barcodeCount !== item.barcodeCount ||
          existing.product?.id !== item.product?.id ||
          JSON.stringify(existing.candidates) !== JSON.stringify(item.candidates)
        ) {
          next.set(item.sourceKeySha256, snapshot(item));
          changed = true;
        }
      }
      return changed ? next : previous;
    });
  }, [items]);

  if (!versionId) {
    return (
      <section data-testid="catalog-section-groups">
        <Card title={<SectionTitle title={copy.title} />}>
          <EmptyState description={ownerCode ? copy.noCandidate : copy.ownerRequired} />
          {copy.hint && <Alert style={{ marginTop: spacing[16] }} type="info" showIcon title={copy.hint} />}
        </Card>
      </section>
    );
  }

  function changeFilter(next: Partial<GroupQuery>) {
    setQuery((current) => ({ ...current, ...next }));
  }
  function submitSearch(value: string) {
    const q = value.trim();
    setDraft(q);
    changeFilter({ q, page: 1 });
  }
  function handleSelectChange(keys: React.Key[]) {
    const keySet = new Set(keys.map(String));
    setSelected((previous) => {
      const next = new Map(previous);
      for (const key of keySet) {
        if (next.has(key)) continue;
        const item = items.find((entry) => entry.sourceKeySha256 === key);
        if (item) next.set(key, snapshot(item));
      }
      for (const key of Array.from(next.keys())) if (!keySet.has(key)) next.delete(key);
      return next;
    });
  }
  function openSingle(item: CatalogCandidateGroupItem) {
    save.reset();
    setPickedProductId(undefined);
    setPicker({ mode: 'single', group: snapshot(item) });
    setDetailGroup(null);
  }
  function openBatch() {
    if (!selected.size) return;
    save.reset();
    setPickedProductId(undefined);
    setPicker({ mode: 'batch' });
  }
  async function persistMapping(itemsToSave: { sourceKeySha256: string; productId: string }[], clearKeys: string[]) {
    if (stale || expectedRevision === undefined || !itemsToSave.length) return;
    try {
      const result = await save.mutateAsync({ items: itemsToSave, expectedRevision });
      setSelected((previous) => {
        const next = new Map(previous);
        for (const key of clearKeys) next.delete(key);
        return next;
      });
      void message.success(copy.savedMapping(result.updatedGroups, result.updatedBarcodes));
      setPicker(null);
      setConfirmUnique(false);
    } catch {
      /* 保留弹窗与已选，错误在弹窗内显示；服务端 409 为最终权威。 */
      void candidate.refetch();
      void groups.refetch();
    }
  }
  function pickProduct(productId: string) {
    if (!picker || stale) return;
    if (picker.mode === 'single' && picker.group) {
      void persistMapping([{ sourceKeySha256: picker.group.sourceKeySha256, productId }], [
        picker.group.sourceKeySha256,
      ]);
      return;
    }
    const itemsToSave = selectedList.map((item) => ({
      sourceKeySha256: item.sourceKeySha256,
      productId,
    }));
    void persistMapping(itemsToSave, selectedList.map((item) => item.sourceKeySha256));
  }
  async function confirmUniqueMapping() {
    if (stale) return;
    const itemsToSave = selectedList.map((item) => ({
      sourceKeySha256: item.sourceKeySha256,
      productId: item.candidates[0]!.id,
    }));
    await persistMapping(itemsToSave, selectedList.map((item) => item.sourceKeySha256));
  }
  async function clearSelectedMapping() {
    if (stale || expectedRevision === undefined) return;
    try {
      const result = await clear.mutateAsync({
        expectedRevision,
        sourceKeySha256: mappedSelected.map((item) => item.sourceKeySha256),
      });
      void message.success(copy.clearedMapping(result.clearedGroups, result.clearedBarcodes));
      setSelected(new Map());
      setConfirmClear(false);
    } catch {
      /* 错误保留在弹窗内。 */
      void candidate.refetch();
      void groups.refetch();
    }
  }
  async function downloadTemplate(base: 'pending' | 'selected', format: 'xlsx' | 'csv') {
    if (!versionId) return;
    if (base === 'selected' && !selected.size) {
      void message.warning(copy.templateSelectedRequired);
      return;
    }
    try {
      const input = {
        scope: base,
        format,
        ...(base === 'selected' ? { sourceKeySha256: selectedList.map((item) => item.sourceKeySha256) } : {}),
      };
      const result = await template.mutateAsync(input);
      onTemplateCreated(result.template);
      await downloadCatalogFile(result.downloadPath, templateDownloadName(result.template.templateId, format));
      void message.success(copy.templateCreated);
    } catch {
      /* template.error 由下方区域展示。 */
    }
  }

  const columns: TableColumnsType<CatalogCandidateGroupItem> = [
    {
      title: copy.sourceName,
      key: 'source',
      width: 240,
      render: (_, row) => (
        <Space orientation="vertical" size={spacing[4]} style={{ minWidth: 0 }}>
          <span style={{ overflowWrap: 'anywhere' }}>{sourceLabel(row.sourceFields)}</span>
          <Typography.Text type="secondary" style={{ overflowWrap: 'anywhere' }}>
            {copy.barcodeSamples}：{row.sampleBarcodes.join('、') || '—'}
          </Typography.Text>
        </Space>
      ),
    },
    {
      title: copy.barcodes,
      dataIndex: 'barcodeCount',
      align: 'right',
      width: 64,
    },
    {
      title: copy.status,
      dataIndex: 'status',
      width: 132,
      render: (_: unknown, row) => (
        <Space orientation="vertical" size={spacing[4]}>
          <StatusTag status={catalogGroupStatusLabel(row.status)} type={catalogGroupStatusTone(row.status)} />
          {row.candidateReason && (
            <Typography.Text type="secondary">
              {copy.reasonLabel[row.candidateReason] ?? row.candidateReason}
            </Typography.Text>
          )}
        </Space>
      ),
    },
    {
      title: copy.target,
      key: 'target',
      width: 300,
      onCell: () => ({ 'data-testid': 'catalog-group-target-cell' }) as HTMLAttributes<HTMLElement>,
      render: (_, row) => {
        if (row.product) {
          return (
            <Space orientation="vertical" size={spacing[4]}>
              <span style={{ overflowWrap: 'anywhere' }}>{productLabel(row.product)}</span>
              <Tag color={row.product.active ? 'success' : 'warning'}>
                {row.product.active ? copy.productActive : copy.productInactive}
              </Tag>
            </Space>
          );
        }
        if (row.candidates.length) {
          return (
            <Space orientation="vertical" size={spacing[4]}>
              <Tag color={row.candidates.length === 1 ? 'processing' : 'warning'}>
                {row.candidates.length === 1 ? copy.statusUnique : copy.statusAmbiguous}
              </Tag>
              {row.candidates.map((item) => (
                <span key={item.id} style={{ overflowWrap: 'anywhere' }}>
                  {productLabel(item)}
                </span>
              ))}
            </Space>
          );
        }
        return <Typography.Text type="secondary">{copy.targetNone}</Typography.Text>;
      },
    },
    {
      title: copy.action,
      key: 'action',
      width: 96,
      onCell: () => ({ 'data-testid': 'catalog-group-action-cell' }) as HTMLAttributes<HTMLElement>,
      render: (_, row) => (
        <Space orientation="vertical" size={spacing[4]}>
          <Button size="small" disabled={stale} onClick={() => openSingle(row)}>
            {row.product ? copy.remap : copy.map}
          </Button>
          <Button size="small" type="text" onClick={() => setDetailGroup(snapshot(row))}>
            {copy.detail}
          </Button>
        </Space>
      ),
    },
  ];

  const counts = page?.counts;
  return (
    <section data-testid="catalog-section-groups">
      <Space orientation="vertical" size={spacing[16]} style={{ width: '100%' }}>
        <Card
          title={<SectionTitle title={copy.title} />}
          extra={
            <Toolbar wrap>
              <Button
                icon={<ReloadOutlined />}
                loading={groups.isFetching}
                onClick={() => void groups.refetch()}
              >
                {copy.retryGroups}
              </Button>
            </Toolbar>
          }
        >
          <Space orientation="vertical" size={spacing[8]} style={{ width: '100%' }}>
            <Typography.Text type="secondary">{copy.hintShort}</Typography.Text>
            <Space wrap size={spacing[8]} style={{ width: '100%' }}>
              <Input.Search
                aria-label={copy.searchLabel}
                placeholder={copy.searchPlaceholder}
                allowClear
                enterButton={<SearchOutlined />}
                value={draft}
                onChange={(event) => {
                  setDraft(event.target.value);
                  if (event.target.value === '' && query.q !== '') changeFilter({ q: '', page: 1 });
                }}
                onSearch={submitSearch}
                style={{ width: 'min(420px, 100%)' }}
              />
              <Select<CatalogGroupFilter>
                aria-label={copy.filterLabel}
                value={query.status}
                options={STATUS_OPTIONS}
                onChange={(status) => changeFilter({ status, page: 1 })}
                style={{ width: 180 }}
              />
              <Select<'xlsx' | 'csv'>
                aria-label={copy.templateXlsx}
                value={templateFormat}
                options={[
                  { value: 'xlsx', label: copy.templateXlsx },
                  { value: 'csv', label: copy.templateCsv },
                ]}
                onChange={setTemplateFormat}
                style={{ width: 150 }}
              />
              <Button
                icon={<DownloadOutlined />}
                loading={template.isPending}
                onClick={() => void downloadTemplate('pending', templateFormat)}
              >
                {copy.templateDownloadAll}
              </Button>
              <HintTooltip title={selected.size ? undefined : copy.templateSelectedRequired}>
                <Button
                  icon={<DownloadOutlined />}
                  disabled={!selected.size}
                  loading={template.isPending}
                  onClick={() => void downloadTemplate('selected', templateFormat)}
                >
                  {copy.templateDownloadSelected}
                </Button>
              </HintTooltip>
            </Space>
            {template.error && <RequestError type="error" error={template.error} />}
            {counts && (
              <Space wrap size={spacing[8]} data-testid="catalog-group-counts">
                <StatusTag status={copy.totalCount(counts.totalGroups, counts.totalBarcodes)} type="default" />
                <StatusTag status={`${catalogGroupStatusLabel('mapped')} ${counts.mappedGroups} 组`} type="success" />
                <StatusTag
                  status={`${catalogGroupStatusLabel('unique_candidate')} ${counts.uniqueCandidateGroups} 组`}
                  type="processing"
                />
                <StatusTag status={`${catalogGroupStatusLabel('ambiguous')} ${counts.ambiguousGroups} 组`} type="warning" />
                <StatusTag status={`${catalogGroupStatusLabel('conflict')} ${counts.conflictGroups} 组`} type="error" />
                <StatusTag status={`${catalogGroupStatusLabel('invalid')} ${counts.invalidGroups} 组`} type="warning" />
              </Space>
            )}
            {stale && (
              <Alert
                data-testid="catalog-stale-notice"
                type="warning"
                showIcon
                title={copy.staleNoticeTitle}
                description={copy.staleNoticeHint}
                action={
                  admin && onRebuilt ? (
                    <CandidateRebuild versionId={versionId!} onCandidate={onRebuilt} />
                  ) : undefined
                }
              />
            )}
            {groups.error && (
              <RequestError
                type="error"
                error={groups.error}
                action={<Button onClick={() => void groups.refetch()}>{copy.retryGroups}</Button>}
              />
            )}
            <div
              data-testid="catalog-bulk-toolbar"
              style={{
                alignItems: 'center',
                display: 'flex',
                flexWrap: 'wrap',
                gap: spacing[8],
                minHeight: 40,
              }}
            >
              <Typography.Text strong>
                {copy.selected(selected.size, selectedBarcodes, hiddenSelected.length)}
              </Typography.Text>
              {selected.size > 0 && (
                <Button size="small" onClick={() => setSelected(new Map())}>
                  {copy.clearSelection}
                </Button>
              )}
              <HintTooltip title={uniqueMissing > 0 ? copy.uniqueNotReady(uniqueMissing) : copy.uniqueReadyHint}>
                <Button
                  type="primary"
                  disabled={stale || !selected.size || uniqueMissing > 0 || save.isPending}
                  onClick={() => {
                    save.reset();
                    setConfirmUnique(true);
                  }}
                >
                  {copy.batchConfirmUnique}
                </Button>
              </HintTooltip>
              <Button disabled={stale || !selected.size || save.isPending} onClick={openBatch}>
                {copy.batchAssign}
              </Button>
              {admin && (
                <Button
                  danger
                  disabled={stale || !mappedSelected.length || clear.isPending}
                  onClick={() => {
                    clear.reset();
                    setConfirmClear(true);
                  }}
                >
                  {copy.clearMapping}
                </Button>
              )}
              {hiddenSelected.length > 0 && (
                <Typography.Text type="secondary">
                  {`已选中有 ${hiddenSelected.length} 组不在当前筛选/页，仍会参与批量操作。`}
                </Typography.Text>
              )}
            </div>
            {hiddenSelected.length > 0 && (
              <Alert
                type="warning"
                showIcon
                title={`已选 ${selected.size} 组中有 ${hiddenSelected.length} 组不在当前筛选结果中`}
                description="隐藏的已选项仍保留并会参与批量操作；可清空已选后重新勾选。"
                action={
                  <Button size="small" onClick={() => setSelected(new Map())}>
                    {copy.clearSelection}
                  </Button>
                }
              />
            )}
            {save.error && (
              <RequestError
                type="error"
                error={save.error}
                description={stale ? copy.staleServerConflict : copy.revisionConflict}
                action={
                  <Button
                    onClick={() => {
                      void candidate.refetch();
                      void groups.refetch();
                    }}
                  >
                    刷新候选与来源组
                  </Button>
                }
              />
            )}
            <Table<CatalogCandidateGroupItem>
              data-testid="catalog-groups-table"
              rowKey="sourceKeySha256"
              size="middle"
              columns={columns}
              dataSource={items}
              loading={groups.isFetching}
              scroll={{ x: 880 }}
              rowSelection={{
                selectedRowKeys: [...selected.keys()],
                onChange: handleSelectChange,
                columnWidth: 48,
                fixed: true,
                preserveSelectedRowKeys: true,
                getCheckboxProps: (row) => ({
                  disabled: stale,
                  'aria-label': copy.selectGroupAria(sourceLabel(row.sourceFields)),
                }),
              }}
              pagination={{
                current: query.page,
                pageSize: query.pageSize,
                total: page?.total ?? 0,
                pageSizeOptions: [...CATALOG_CANDIDATE_GROUP_PAGE_SIZES],
                showSizeChanger: true,
                showTotal: (total) => copy.groupCount(total, page?.totalBarcodes ?? 0),
                onChange: (nextPage, nextPageSize) =>
                  changeFilter({
                    page: nextPageSize === query.pageSize ? nextPage : 1,
                    pageSize: nextPageSize,
                  }),
              }}
              locale={{
                emptyText: groups.isFetching ? ' ' : <EmptyState description={copy.empty} />,
              }}
            />
          </Space>
        </Card>
      </Space>
      <Modal
        open={Boolean(picker)}
        title={
          picker?.mode === 'single'
            ? `${copy.productPickerTitle} · ${picker.group ? sourceLabel(picker.group.sourceFields) : ''}`
            : copy.productPickerTitle
        }
        onCancel={() => setPicker(null)}
        onOk={() => {
          if (pickedProductId) pickProduct(pickedProductId);
        }}
        okText={copy.confirmOk}
        cancelText={copy.confirmCancel}
        okButtonProps={{ disabled: stale || !pickedProductId || save.isPending, loading: save.isPending }}
        width={640}
        destroyOnHidden
        afterOpenChange={(open) => {
          if (!open) setPickedProductId(undefined);
        }}
      >
        <Space orientation="vertical" size={spacing[8]} style={{ width: '100%' }}>
          <Typography.Text type="secondary">{copy.hint}</Typography.Text>
          <Typography.Text type="secondary">{copy.productPickerHint}</Typography.Text>
          {picker?.mode === 'batch' && (
            <Alert
              type="info"
              showIcon
              title={`将对选中的 ${selected.size} 组应用同一系统商品（影响 ${selectedBarcodes} 条码）`}
              description={copy.confirmMapHint}
            />
          )}
          {picker?.mode === 'single' && picker.group && (
            <Alert
              type="info"
              showIcon
              title={`当前来源组：${sourceLabel(picker.group.sourceFields)}`}
              description={`影响 ${picker.group.barcodeCount} 条码；${copy.confirmMapHint}`}
            />
          )}
          <label htmlFor="catalog-product-picker">{copy.productSearchLabel}</label>
          <MasterSelect
            id="catalog-product-picker"
            catalog="products"
            owner={[ownerCode]}
            valueField="id"
            value={pickedProductId}
            onChange={(value) => setPickedProductId(value)}
            canCreate={false}
            status="active"
            placeholder={copy.productSearchPlaceholder}
            aria-label={copy.productSearchLabel}
          />
          <Typography.Text type="secondary">{copy.productPickerHint}</Typography.Text>
          {save.error && (
            <RequestError
              type="error"
              error={save.error}
              description={stale ? copy.staleServerConflict : copy.revisionConflict}
              action={
                <Button
                  onClick={() => {
                    void candidate.refetch();
                    void groups.refetch();
                  }}
                >
                  刷新候选与来源组
                </Button>
              }
            />
          )}
        </Space>
      </Modal>
      <Modal
        open={confirmUnique}
        title={copy.confirmBatchUniqueTitle(selected.size)}
        onCancel={() => setConfirmUnique(false)}
        onOk={() => void confirmUniqueMapping()}
        okText={copy.confirmOk}
        cancelText={copy.confirmCancel}
        okButtonProps={{ loading: save.isPending, disabled: uniqueMissing > 0 }}
        width={720}
        destroyOnHidden
      >
        <Space orientation="vertical" size={spacing[8]} style={{ width: '100%' }}>
          <Alert type="warning" showIcon title={copy.confirmBatchUniqueHint} />
          {uniqueMissing > 0 && <Alert type="error" showIcon title={copy.uniqueNotReady(uniqueMissing)} />}
          <div data-testid="catalog-unique-confirm-list">
            {selectedList.map((item) => (
              <div key={item.sourceKeySha256} style={{ paddingBlock: spacing[4] }}>
                <strong style={{ overflowWrap: 'anywhere' }}>{sourceLabel(item.sourceFields)}</strong>
                <span>{`（${item.barcodeCount} 条码）→ `}</span>
                {item.candidates[0] ? (
                  <span style={{ overflowWrap: 'anywhere' }}>{productLabel(item.candidates[0])}</span>
                ) : (
                  <Typography.Text type="secondary">{copy.targetNone}</Typography.Text>
                )}
              </div>
            ))}
          </div>
          <Typography.Text type="secondary">
            {`合计 ${selected.size} 组 · 影响 ${selectedBarcodes} 条码`}
          </Typography.Text>
          {save.error && (
            <RequestError
              type="error"
              error={save.error}
              description={stale ? copy.staleServerConflict : copy.revisionConflict}
            />
          )}
        </Space>
      </Modal>
      <Modal
        open={confirmClear}
        title={copy.clearMappingTitle}
        onCancel={() => setConfirmClear(false)}
        onOk={() => void clearSelectedMapping()}
        okText={copy.clearMappingConfirm}
        cancelText={copy.confirmCancel}
        okButtonProps={{ danger: true, loading: clear.isPending }}
        width={640}
        destroyOnHidden
      >
        <Space orientation="vertical" size={spacing[8]} style={{ width: '100%' }}>
          <Alert type="warning" showIcon title={copy.clearMappingHint} />
          <div>
            {`将清空 ${mappedSelected.length} 组已保存/继承的候选内对应，影响 ${mappedSelected.reduce((sum, item) => sum + item.barcodeCount, 0)} 条码。`}
          </div>
          {mappedSelected.map((item) => (
            <div key={item.sourceKeySha256} style={{ overflowWrap: 'anywhere' }}>
              {sourceLabel(item.sourceFields)}
              {item.product ? ` → ${productLabel(item.product)}` : ''}
            </div>
          ))}
          {clear.error && <RequestError type="error" error={clear.error} description={copy.revisionConflict} />}
        </Space>
      </Modal>
      <Modal
        open={Boolean(detailGroup)}
        title={copy.detailTitle}
        onCancel={() => setDetailGroup(null)}
        footer={
          <Button onClick={() => setDetailGroup(null)}>{copy.confirmCancel}</Button>
        }
        width={640}
        destroyOnHidden
      >
        {detailGroup && (
          <Space orientation="vertical" size={spacing[8]} style={{ width: '100%' }}>
            <div>
              <strong>{copy.groupSourceFields}</strong>
            </div>
            {detailGroup.sourceFields.map((field) => (
              <div key={field.fieldKey} style={{ overflowWrap: 'anywhere' }}>
                {`${field.label}：${field.value ?? '—'}`}
              </div>
            ))}
            <div>
              <strong>{copy.barcodeList}</strong>
            </div>
            <Typography.Text type="secondary">{copy.barcodeListHint}</Typography.Text>
            <div style={{ overflowWrap: 'anywhere' }}>{detailGroup.sampleBarcodes.join('、') || '—'}</div>
            <StatusTag
              status={catalogGroupStatusLabel(detailGroup.status)}
              type={catalogGroupStatusTone(detailGroup.status)}
            />
            {detailGroup.status === 'conflict' && (
              <Typography.Text type="secondary">{copy.conflictHint}</Typography.Text>
            )}
            {detailGroup.status === 'invalid' && (
              <Typography.Text type="secondary">{copy.invalidHint}</Typography.Text>
            )}
            {detailGroup.status === 'ambiguous' && (
              <Typography.Text type="secondary">{copy.ambiguousHint}</Typography.Text>
            )}
            {detailGroup.product ? (
              <div>{`${copy.target}：${productLabel(detailGroup.product)}`}</div>
            ) : detailGroup.candidates.length ? (
              detailGroup.candidates.map((item) => (
                <div key={item.id} style={{ overflowWrap: 'anywhere' }}>
                  {`${copy.candidateLabel}：${productLabel(item)}`}
                </div>
              ))
            ) : (
              <Alert
                type="warning"
                showIcon
                title={copy.insufficientInfo}
                description={copy.ambiguousHint}
              />
            )}
          </Space>
        )}
      </Modal>
    </section>
  );
}
