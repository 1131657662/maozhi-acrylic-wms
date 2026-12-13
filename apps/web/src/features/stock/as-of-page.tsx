import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from '@umijs/max';
import { CalendarOutlined } from '@ant-design/icons';
import { Alert, Button, Skeleton, Tabs, Tag, Tooltip } from 'antd';
import { shanghaiToday, stockAsOfCopy } from '@wms/contracts';
import { Card, PageShell } from '../../components/ui';
import { RequestError } from '../../components/RequestError';
import { friendlyError } from '../../api/errors';
import { useOwnerDirectory } from '../../components/owner-filter/owner-select';
import { fontSize, spacing } from '../../theme/design-tokens';
import { AsOfExportActions, AsOfExportDialog } from './as-of-export';
import { AsOfFilters, type AsOfFormValues } from './as-of-filters';
import { AsOfKpi } from './as-of-kpi';
import { asOfCopy } from './as-of-copy';
import {
  asOfHref,
  defaultAsOfParams,
  parseAsOfSearch,
  type AsOfParams,
  type AsOfTab,
} from './as-of-keys';
import { AsOfPendingSection } from './as-of-pending';
import { AsOfSummaryTable } from './as-of-table';
import { AsOfGroupSummary } from './as-of-warehouse-totals';
import { useAsOfPreview, useStockAsOf } from './use-as-of';
import { useWarehouseOptions } from './stock-master-fields';

const OWNER_ROWS_LIMIT = 200;

/** 货主名称 → 编码：汇总行与预览只给名称，导出单家需要编码；找不到档案时禁用行内动作。 */
function useNameResolvers() {
  const owners = useOwnerDirectory();
  const warehouses = useWarehouseOptions();
  return useMemo(() => {
    const ownerByName = new Map<string, string>();
    owners.owners.forEach((owner) => {
      if (!ownerByName.has(owner.name)) ownerByName.set(owner.name, owner.code);
    });
    const warehouseByName = new Map<string, string>();
    warehouses.options.forEach((option) => {
      warehouseByName.set(option.label.replace(/（已停用）$/, ''), option.value);
    });
    return {
      ownerCodeOf: (name: string) => ownerByName.get(name),
      warehouseCodeOf: (name: string) => warehouseByName.get(name),
      ownerLabel: (code: string) => owners.byCode.get(code)?.name ?? stockAsOfCopy.missingOwner,
    };
  }, [owners.owners, owners.byCode, warehouses.options]);
}

/**
 * 截止库存（P17 §4.3）：组合筛选、范围恢复/失效、导出预览与三表/单家范围。
 * - 范围条件全部写 URL：刷新、返回、分享恢复同一范围，失效时提示并禁导出；
 * - 页头「导出 N 家 · M 行」与预览、下载共用服务端同一版本令牌；
 * - 待确认独立成页签，不计入合计也不导出。
 */
export function StockAsOfPage() {
  const today = useMemo(() => shanghaiToday(), []);
  const [search, setSearch] = useSearchParams();
  const parsed = useMemo(() => parseAsOfSearch(search, today), [search, today]);
  const params = parsed.params;
  const [dialog, setDialog] = useState<{ owner?: string } | null>(null);
  const [stale, setStale] = useState(false);
  const query = useStockAsOf(params, !parsed.invalid);
  const preview = useAsOfPreview(
    { params, format: 'xlsx', layout: 'reconciliation' },
    !parsed.invalid && query.isSuccess,
  );
  const complete = query.data !== undefined && query.data.page === 1 && query.data.total <= query.data.pageSize;
  const ownerRows = useStockAsOf(
    { ...params, page: 1, pageSize: OWNER_ROWS_LIMIT },
    !parsed.invalid && params.summaryBy === 'owner' && !complete,
  );
  const resolvers = useNameResolvers();
  const href = asOfHref(params);

  useEffect(() => {
    if (search.has('date')) return;
    const next = new URLSearchParams(search);
    next.set('date', today);
    next.set('tab', params.tab);
    setSearch(next, { replace: true });
  }, [search, setSearch, today, params.tab]);

  // 条件或页签变化后，上一次的「已失效」提示不再成立。
  useEffect(() => {
    setStale(false);
  }, [href]);

  const ownerWarehouses = useMemo(() => {
    const source = complete ? query.data : ownerRows.data;
    const counts = new Map<string, number | null>();
    if (!source) return counts;
    const truncated = !complete && source.total > source.rows.length;
    const warehouses = new Map<string, Set<string>>();
    for (const row of source.rows) {
      const set = warehouses.get(row.ownerName) ?? new Set<string>();
      set.add(row.warehouseCode);
      warehouses.set(row.ownerName, set);
    }
    for (const [name, set] of warehouses) counts.set(name, truncated ? null : set.size);
    return counts;
  }, [complete, query.data, ownerRows.data]);

  const navigate = (next: AsOfParams) => setSearch(new URLSearchParams(asOfHref(next)));
  const patch = (values: Partial<AsOfParams>) => {
    const next: AsOfParams = { ...params, ...values };
    if (!('page' in values)) next.page = 1;
    navigate(next);
  };
  const submit = (values: AsOfFormValues) =>
    patch({
      date: values.date.format('YYYY-MM-DD'),
      owner: values.owner ?? [],
      warehouseCodes: values.warehouseCodes ?? [],
      productModel: (values.productModel ?? []).map((item) => item.trim()).filter(Boolean),
      keyword: values.keyword?.trim() || undefined,
      layer: values.layer ?? 'all',
      tab: 'result',
    });
  const reset = () => {
    navigate(defaultAsOfParams(today));
  };
  const recover = () => {
    navigate(defaultAsOfParams(today));
  };
  const openTab = (tab: AsOfTab) => patch({ tab });
  const staleNow = () => {
    setStale(true);
    void query.refetch();
    void preview.refetch();
  };
  const blockedReason = parsed.invalid
    ? asOfCopy.disabledReason.invalid
    : stale
      ? asOfCopy.disabledReason.invalid
      : query.error
        ? asOfCopy.disabledReason.failed
        : undefined;
  const data = query.data;

  return (
    <PageShell
      title={asOfCopy.title}
      icon={<CalendarOutlined />}
      description={asOfCopy.subtitle}
      actions={
        <>
          <Link to="/stock/query">
            <Button>{asOfCopy.backToQuery}</Button>
          </Link>
          <AsOfExportActions
            preview={preview.data}
            previewError={preview.isError}
            params={params}
            rangeChanged={parsed.droppedScope}
            blockedReason={blockedReason}
            openDialog={() => {
              if (!blockedReason) setDialog({});
            }}
            onStale={staleNow}
          />
        </>
      }
    >
      <div data-testid="stock-as-of" style={{ display: 'grid', gap: spacing[16], gridTemplateColumns: 'minmax(0, 1fr)', minWidth: 0 }}>
        <Card padding="large">
          <AsOfFilters
            key={href}
            today={today}
            params={params}
            busy={query.isFetching}
            submit={submit}
            patch={patch}
            reset={reset}
          />
        </Card>
        {parsed.invalid ? (
          <InvalidScope message={asOfCopy.invalid[parsed.invalid]} retry={recover} />
        ) : stale ? (
          <Alert
            data-testid="as-of-stale"
            type="warning"
            showIcon
            title={asOfCopy.staleDownload}
            action={
              <Button size="small" onClick={recover}>
                {asOfCopy.invalidRetry}
              </Button>
            }
          />
        ) : query.error ? (
          friendlyError(query.error).status === 422 ? (
            <InvalidScope message={friendlyError(query.error).message} retry={recover} />
          ) : (
            <RequestError error={query.error} retry={query.refetch} />
          )
        ) : !data ? (
          <Skeleton data-testid="as-of-loading" active paragraph={{ rows: 6 }} />
        ) : (
          <>
            <div data-testid="as-of-cutoff-line" style={styles.cutoff}>
              <Tooltip title={asOfCopy.cutoverTooltip}>
                <span>{asOfCopy.cutover(data.date)}</span>
              </Tooltip>
              {data.basis === 'close_snapshot' ? (
                <Tag color="processing" data-testid="as-of-basis">
                  {asOfCopy.closeVersion(data.closeVersion ?? 0)}
                </Tag>
              ) : (
                <Tooltip title={asOfCopy.basis.recalcNote}>
                  <Tag data-testid="as-of-basis">{asOfCopy.basis.recalc}</Tag>
                </Tooltip>
              )}
              {parsed.droppedScope && (
                <Tag color="warning" data-testid="as-of-scope-chip">
                  {asOfCopy.scopeChip}
                </Tag>
              )}
            </div>
            {parsed.droppedScope && (
              <Alert data-testid="as-of-scope-warning" type="warning" showIcon title={asOfCopy.scopeWarning} />
            )}
            <div data-testid="as-of-range-line" style={styles.rangeLine}>
              <span>
                {preview.data
                  ? asOfCopy.rangeLine(preview.data.ownerCount, preview.data.rowCount)
                  : preview.isError
                    ? asOfCopy.rangeLineFailed
                    : asOfCopy.rangeLineLoading}
              </span>
              <span style={{ ...styles.secondary, color: 'inherit' }}>{asOfCopy.rangeNote}</span>
            </div>
            <AsOfKpi data={data} ownerCount={preview.data?.ownerCount} openTab={openTab} />
            <AsOfGroupSummary
              data={data}
              loading={query.isFetching}
              mode={params.summaryBy}
              ownerWarehouses={ownerWarehouses}
              ownerCodeOf={resolvers.ownerCodeOf}
              warehouseCodeOf={resolvers.warehouseCodeOf}
              changeMode={(summaryBy) => patch({ summaryBy })}
              pickOwner={(code) => patch({ owner: [code] })}
              exportOwner={(code) => setDialog({ owner: code })}
              pickWarehouse={(code) => patch({ warehouseCodes: [code] })}
            />
            <Tabs
              data-testid="as-of-tabs"
              activeKey={params.tab}
              onChange={(key) => openTab(key as AsOfTab)}
              items={[
                {
                  key: 'result',
                  label: `${asOfCopy.resultTab}（${data.total}）`,
                  children: (
                    <>
                      {data.negativeRows > 0 && (
                        <Alert
                          data-testid="as-of-negative-hint"
                          type="warning"
                          showIcon
                          title={asOfCopy.negativeHint(data.negativeRows)}
                          style={{ marginBlockEnd: spacing[8] }}
                        />
                      )}
                      <AsOfSummaryTable
                        data={data}
                        loading={query.isFetching}
                        sortBy={params.sortBy}
                        direction={params.direction}
                        change={(values) => patch({ ...values })}
                      />
                    </>
                  ),
                },
                {
                  key: 'pending-inbound',
                  label: `${asOfCopy.pendingInbound}（${data.pending.inbound.total}）`,
                  children: <AsOfPendingSection kind="inbound" pending={data.pending} loading={query.isFetching} />,
                },
                {
                  key: 'pending-outbound',
                  label: `${asOfCopy.pendingOutbound}（${data.pending.outbound.total}）`,
                  children: <AsOfPendingSection kind="outbound" pending={data.pending} loading={query.isFetching} />,
                },
              ]}
            />
          </>
        )}
      </div>
      {dialog && (
        <AsOfExportDialog
          params={params}
          preview={preview.data}
          initialOwner={dialog.owner}
          ownerCodeOf={resolvers.ownerCodeOf}
          ownerLabel={resolvers.ownerLabel}
          rangeChanged={parsed.droppedScope}
          onClose={() => setDialog(null)}
          onStale={staleNow}
        />
      )}
    </PageShell>
  );
}

function InvalidScope({ message, retry }: { message: string; retry: () => void }) {
  return (
    <Alert
      data-testid="as-of-invalid"
      type="warning"
      showIcon
      title={asOfCopy.invalidTitle}
      description={message}
      action={
        <Button size="small" onClick={retry} data-testid="as-of-invalid-retry">
          {asOfCopy.invalidRetry}
        </Button>
      }
    />
  );
}

const styles = {
  cutoff: { alignItems: 'center', display: 'flex', flexWrap: 'wrap', gap: spacing[8], minWidth: 0 },
  rangeLine: {
    alignItems: 'center',
    display: 'flex',
    flexWrap: 'wrap',
    gap: spacing[8],
    justifyContent: 'space-between',
    minWidth: 0,
  },
  secondary: { fontSize: fontSize.auxiliary },
} as const;
