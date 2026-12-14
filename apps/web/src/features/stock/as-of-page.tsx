import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from '@umijs/max';
import { CalendarOutlined } from '@ant-design/icons';
import { Alert, Button, Skeleton, Tabs, Tag, Tooltip } from 'antd';
import { shanghaiToday } from '@wms/contracts';
import { Card, PageShell } from '../../components/ui';
import { RequestError } from '../../components/RequestError';
import { friendlyError } from '../../api/errors';
import { fontSize, spacing } from '../../theme/design-tokens';
import { AsOfExportActions, AsOfExportDialog } from './as-of-export';
import { AsOfFilters, type AsOfFormValues } from './as-of-filters';
import { AsOfKpi } from './as-of-kpi';
import { asOfCopy } from './as-of-copy';
import {
  asOfHref,
  asOfInvalidKeys,
  defaultAsOfParams,
  parseAsOfSearch,
  type AsOfParams,
  type AsOfTab,
} from './as-of-keys';
import { AsOfPendingSection } from './as-of-pending';
import { AsOfSummaryTable } from './as-of-table';
import { AsOfGroupSummary } from './as-of-warehouse-totals';
import { useAsOfPreview, useStockAsOf } from './use-as-of';

/**
 * 截止库存（P17 §4.3 / T28b）：组合筛选、范围恢复/失效、导出预览与三表/单家范围。
 * - 范围条件全部写 URL：刷新、返回、分享恢复同一范围，失效时提示并禁导出；
 * - 汇总行的主体动作按服务端 code（F-02），名称仅展示；
 * - 失效/过期后「重新查询」保留原条件（F-06），只移除确实不可用的那个条件；
 * - 待确认独立成页签，不计入合计也不导出。
 */
export function StockAsOfPage() {
  const today = useMemo(() => shanghaiToday(), []);
  const [search, setSearch] = useSearchParams();
  const parsed = useMemo(() => parseAsOfSearch(search, today), [search, today]);
  const params = parsed.params;
  const [dialog, setDialog] = useState<{ owner?: string; ownerName?: string } | null>(null);
  const [stale, setStale] = useState(false);
  const query = useStockAsOf(params, !parsed.invalid);
  const preview = useAsOfPreview(
    { params, format: 'xlsx', layout: 'reconciliation' },
    !parsed.invalid && query.isSuccess,
  );
  const href = asOfHref(params);
  const error = query.error ? friendlyError(query.error) : null;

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
      basis: values.basis ?? 'auto',
      product: values.product?.trim() || undefined,
      packagesMin: values.packagesMin ?? undefined,
      packagesMax: values.packagesMax ?? undefined,
      weightGramsMin:
        values.weightTonnesMin == null ? undefined : Math.round(values.weightTonnesMin * 1_000_000),
      weightGramsMax:
        values.weightTonnesMax == null ? undefined : Math.round(values.weightTonnesMax * 1_000_000),
      negativeOnly: values.negativeOnly === true,
      tab: 'result',
    });
  const reset = () => navigate(defaultAsOfParams(today));
  /** F-06：保留 URL 里的全部条件，向同一范围重新取数与核对导出范围。 */
  const requery = () => {
    setStale(false);
    void query.refetch();
    void preview.refetch();
  };
  /** F-06：解析层失效时只移除不可用的那个条件（如非法层/范围），其余筛选原样保留。 */
  const repair = () => {
    if (!parsed.invalid) return requery();
    const next = new URLSearchParams(search);
    for (const key of asOfInvalidKeys(parsed.invalid)) next.delete(key);
    if (!next.has('date')) next.set('date', today);
    setSearch(next);
  };
  /** F-06：服务端 422 时优先修正该条条件（关账版本不可用 → 按流水重算；未来日期 → 今天），其余条件不动。 */
  const recoverServerError = () => {
    if (params.basis === 'close') return patch({ basis: 'recalc' });
    if (params.date > today) return patch({ date: today });
    if (
      params.packagesMin !== undefined ||
      params.packagesMax !== undefined ||
      params.weightGramsMin !== undefined ||
      params.weightGramsMax !== undefined
    ) {
      return patch({ packagesMin: undefined, packagesMax: undefined, weightGramsMin: undefined, weightGramsMax: undefined });
    }
    return requery();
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
      : error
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
          <InvalidScope message={asOfCopy.invalid[parsed.invalid]} retry={repair} hint={asOfCopy.repairNote} />
        ) : stale ? (
          <Alert
            data-testid="as-of-stale"
            type="warning"
            showIcon
            title={asOfCopy.staleDownload}
            description={asOfCopy.requeryHint}
            action={
              <Button size="small" onClick={requery} data-testid="as-of-stale-retry">
                {asOfCopy.invalidRetry}
              </Button>
            }
          />
        ) : error ? (
          error.status === 422 ? (
            <InvalidScope message={error.message} retry={recoverServerError} hint={asOfCopy.requeryHint} />
          ) : (
            <RequestError error={query.error} retry={requery} />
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
                <span data-testid="as-of-range-source" style={{ ...styles.secondary, marginInlineStart: spacing[8] }}>
                  {asOfCopy.sourceNote}
                </span>
              </span>
              <span style={{ ...styles.secondary, color: 'inherit' }}>{asOfCopy.rangeNote}</span>
            </div>
            <AsOfKpi data={data} ownerCount={preview.data?.ownerCount} openTab={openTab} />
            <AsOfGroupSummary
              data={data}
              loading={query.isFetching}
              mode={params.summaryBy}
              ownerCount={preview.data?.ownerCount}
              changeMode={(summaryBy) => patch({ summaryBy })}
              pickOwner={(code) => patch({ owner: [code] })}
              exportOwner={(code, name) => setDialog({ owner: code, ownerName: name })}
              pickWarehouse={(code) => patch({ warehouseCodes: [code] })}
            />
            {params.layer === 'bucket' && data.total === 0 && (
              <Alert
                data-testid="as-of-bucket-empty"
                type="info"
                showIcon
                title={asOfCopy.bucketEmptyTitle}
                description={data.basis === 'close_snapshot' ? asOfCopy.bucketEmpty : asOfCopy.bucketEmptyRecalc}
              />
            )}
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
          initialOwnerName={dialog.ownerName}
          rangeChanged={parsed.droppedScope}
          onClose={() => setDialog(null)}
          onStale={staleNow}
        />
      )}
    </PageShell>
  );
}

function InvalidScope({ message, retry, hint }: { message: string; retry: () => void; hint: string }) {
  return (
    <Alert
      data-testid="as-of-invalid"
      type="warning"
      showIcon
      title={asOfCopy.invalidTitle}
      description={
        <>
          <div>{message}</div>
          <div>{hint}</div>
        </>
      }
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
