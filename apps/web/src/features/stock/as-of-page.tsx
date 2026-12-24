import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from '@umijs/max';
import { CalendarOutlined } from '@ant-design/icons';
import { Alert, Button, Skeleton, Tabs, Tag } from 'antd';
import { shanghaiToday } from '@wms/contracts';
import { Card, PageShell } from '../../components/ui';
import { HintTooltip } from '../../components/HintTooltip';
import { RequestError } from '../../components/RequestError';
import { friendlyError } from '../../api/errors';
import { fontSize, spacing } from '../../theme/design-tokens';
import { AsOfExportActions, AsOfExportDialog } from './as-of-export';
import { AsOfFilters, type AsOfFormValues } from './as-of-filters';
import { AsOfKpi } from './as-of-kpi';
import { asOfCopy } from './as-of-copy';
import {
  AS_OF_LEGACY_SCOPE_KEYS,
  asOfHref,
  asOfInvalidKeys,
  defaultAsOfParams,
  ownerProductKey,
  parseOwnerProductKey,
  parseAsOfSearch,
  type AsOfOwnerProduct,
  type AsOfParams,
  type AsOfTab,
} from './as-of-keys';
import { AsOfPendingSection } from './as-of-pending';
import { AsOfSummaryTable } from './as-of-table';
import { AsOfGroupSummary } from './as-of-warehouse-totals';
import { asOfCellsState } from './as-of-cells-state';
import { useAsOfPreview, useStockAsOf } from './use-as-of';
import { useFocusReturn } from './use-focus-return';
import '../../styles/p20-visual.css';

/**
 * 截止库存（P17 §4.3 / T28b；P19 截止整改）：
 * - 范围条件全部写 URL（含精确商品/精确组合/来源/搜索）：刷新、返回、分享恢复同一范围；
 * - 型号候选来自服务端 model-options，选择后按精确商品过滤（003 不命中 1003）；
 * - 草稿未查询/加载/失败/失效/未来日期/版本不一致/失效组合一律禁用预览与导出；
 * - 查询、预览、导出同版本令牌；同合计换明细 409 提示重新核对；
 * - 预览只消费服务端全量分组；单家仅本次下载，关闭后主导出先重开范围预览（D3 严格）；
 * - 待确认独立成页签，不计入合计也不导出。
 */
export function StockAsOfPage() {
  const today = useMemo(() => shanghaiToday(), []);
  const [search, setSearch] = useSearchParams();
  const parsed = useMemo(() => parseAsOfSearch(search, today), [search, today]);
  const params = parsed.params;
  const [dialog, setDialog] = useState<{ owner?: string; ownerName?: string } | null>(null);
  const [stale, setStale] = useState(false);
  const [draftDirty, setDraftDirty] = useState(false);
  const [reconfirm, setReconfirm] = useState(false);
  const exportFocus = useFocusReturn<HTMLElement>();
  const query = useStockAsOf(params, !parsed.invalid);
  const preview = useAsOfPreview(
    { params, format: 'xlsx', layout: 'reconciliation' },
    !parsed.invalid && query.isSuccess,
  );
  const href = asOfHref(params);
  const error = query.error ? friendlyError(query.error) : null;
  const onDraftChange = useCallback((dirty: boolean) => setDraftDirty(dirty), []);

  useEffect(() => {
    if (search.has('date')) return;
    const next = new URLSearchParams(search);
    next.set('date', today);
    next.set('tab', params.tab);
    setSearch(next, { replace: true });
  }, [search, setSearch, today, params.tab]);

  // 条件或页签变化后，上一次的「已失效」提示、草稿与单家再确认状态不再成立。
  useEffect(() => {
    setStale(false);
    setDraftDirty(false);
    setReconfirm(false);
  }, [href]);

  /** 保留查询页不可映射的来源条件（批号/等级/清单等），让范围变化提示在查询/翻页/刷新后仍然成立。 */
  const navigate = (next: AsOfParams, keepMarkers = true) => {
    const nextSearch = new URLSearchParams(asOfHref(next));
    if (keepMarkers) {
      for (const key of AS_OF_LEGACY_SCOPE_KEYS) {
        const value = search.get(key)?.trim();
        if (value && value !== '0' && value !== 'false' && !nextSearch.has(key)) nextSearch.set(key, value);
      }
    }
    setSearch(nextSearch);
  };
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
      productModel: values.productModel ?? params.productModel,
      productCodes: (values.productCodes ?? params.productCodes).map((item) => item.trim()).filter(Boolean),
      ownerProducts: (values.ownerProducts ?? params.ownerProducts.map(ownerProductKey))
        .map(parseOwnerProductKey)
        .filter((pair): pair is AsOfOwnerProduct => Boolean(pair)),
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
  const reset = () => navigate(defaultAsOfParams(today), false);
  /** F-06：保留 URL 里的全部条件，向同一范围重新取数与核对导出范围。 */
  const requery = () => {
    setStale(false);
    void query.refetch();
    void preview.refetch();
  };
  /** F-06：解析层失效时只移除不可用的那个条件（如非法层/范围/组合），其余筛选原样保留。 */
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

  const data = query.data;
  const fromSource = data?.from ?? params.from ?? null;
  const cellsState = asOfCellsState(data?.cellsMeta);
  const cellsAbsent = cellsState.absent > 0;
  const cellsOutOfScope = cellsState.outOfScope > 0;
  const versionMismatch = Boolean(data && preview.data && data.versionToken !== preview.data.versionToken);
  const blockedReason = parsed.invalid
    ? asOfCopy.disabledReason.invalid
    : draftDirty
      ? asOfCopy.disabledReason.draft
      : stale
        ? asOfCopy.disabledReason.invalid
        : error
          ? asOfCopy.disabledReason.failed
          : query.isFetching
            ? asOfCopy.disabledReason.loadingData
            : cellsAbsent
              ? asOfCopy.disabledReason.cellsAbsent
              : cellsOutOfScope
                ? asOfCopy.disabledReason.cellsOutOfScope
              : versionMismatch
                ? asOfCopy.disabledReason.versionMismatch
                : undefined;
  /** 批次/等级/实桶/单层或按已选查截止：页头主导出必须先打开范围预览确认，不直接下载。 */
  const requiresConfirm = parsed.droppedScope || fromSource === 'selection';
  const cellsNoBalance =
    data?.cellsMeta && data.cellsMeta.noBalanceCells.length > 0 ? asOfCopy.cellsNoBalanceTitle : undefined;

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
            rangeChanged={requiresConfirm}
            requireReconfirm={reconfirm}
            blockedReason={blockedReason}
            openDialog={(trigger) => {
              if (blockedReason) return;
              exportFocus.remember(trigger ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null));
              setDialog({});
            }}
            onStale={staleNow}
          />
        </>
      }
    >
      <div data-testid="stock-as-of" style={{ display: 'grid', gap: spacing[8], gridTemplateColumns: 'minmax(0, 1fr)', minWidth: 0 }}>
        <Card padding="compact">
          <AsOfFilters
            key={href}
            today={today}
            params={params}
            busy={query.isFetching}
            submit={submit}
            patch={patch}
            reset={reset}
            onDraftChange={onDraftChange}
          />
        </Card>
        {draftDirty && (
          <Alert
            data-testid="as-of-draft-warning"
            type="warning"
            showIcon
            title={asOfCopy.draftChanged}
            description={asOfCopy.draftHint}
          />
        )}
        {parsed.invalid ? (
          <InvalidScope
            message={
              parsed.invalid === 'cells' && params.from === 'selection' && params.cells.length === 0
                ? asOfCopy.invalid.selectionEmpty
                : asOfCopy.invalid[parsed.invalid]
            }
            retry={repair}
            hint={asOfCopy.repairNote}
          />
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
              <HintTooltip title={asOfCopy.cutoverTooltip}>
                <span>{asOfCopy.cutover(data.date)}</span>
              </HintTooltip>
              {data.basis === 'close_snapshot' ? (
                <Tag color="processing" data-testid="as-of-basis">
                  {asOfCopy.closeVersion(data.closeVersion ?? 0)}
                </Tag>
              ) : (
                <HintTooltip title={asOfCopy.basis.recalcNote} focusable wrapperLabel={asOfCopy.basis.recalc}>
                  <Tag data-testid="as-of-basis">{asOfCopy.basis.recalc}</Tag>
                </HintTooltip>
              )}
              {parsed.droppedScope && (
                <Tag color="warning" data-testid="as-of-scope-chip">
                  {asOfCopy.scopeChip}
                </Tag>
              )}
            </div>
            {fromSource && (
              <div data-testid="as-of-source-line" style={styles.sourceLine}>
                <Tag color="processing" data-testid="as-of-source-tag">
                  {asOfCopy.sourceLine(asOfCopy.sourceLabels[fromSource])}
                </Tag>
                {fromSource === 'selection' && (
                  <span data-testid="as-of-selection-note" style={styles.secondary}>
                    {asOfCopy.selectionSource(data.cellsMeta?.requested ?? params.cells.length)}
                  </span>
                )}
              </div>
            )}
            {data.cellsMeta && (
              <div data-testid="as-of-cells-summary" style={styles.secondary}>
                {asOfCopy.cellsSummary(
                  data.cellsMeta.requested,
                  data.cellsMeta.matched,
                  data.cellsMeta.noBalanceCells.length,
                  data.cellsMeta.outOfScopeCells.length,
                )}
              </div>
            )}
            {data.batchWarning && (
              <Alert
                data-testid="as-of-batch-warning"
                type="warning"
                showIcon
                title={asOfCopy.batchWarningTitle}
                description={data.batchWarning}
              />
            )}
            {parsed.droppedScope && (
              <Alert data-testid="as-of-scope-warning" type="warning" showIcon title={asOfCopy.scopeWarning} />
            )}
            {cellsAbsent && (
              <Alert
                data-testid="as-of-cells-absent"
                type="warning"
                showIcon
                title={asOfCopy.cellsAbsentTitle}
                description={asOfCopy.cellsSummary(
                  data.cellsMeta!.requested,
                  data.cellsMeta!.matched,
                  data.cellsMeta!.noBalanceCells.length,
                  data.cellsMeta!.outOfScopeCells.length,
                )}
                action={
                  <Button
                    size="small"
                    data-testid="as-of-cells-absent-retry"
                    onClick={() => patch({ cells: [], from: fromSource === 'selection' ? undefined : params.from })}
                  >
                    {asOfCopy.cellsAbsentAction}
                  </Button>
                }
              />
            )}
            {data.cellsMeta && data.cellsMeta.noBalanceCells.length > 0 && (
              <Alert
                data-testid="as-of-cells-no-balance"
                type="info"
                showIcon
                title={asOfCopy.cellsNoBalanceTitle}
                description={asOfCopy.cellsSummary(
                  data.cellsMeta.requested,
                  data.cellsMeta.matched,
                  data.cellsMeta.noBalanceCells.length,
                  data.cellsMeta.outOfScopeCells.length,
                )}
              />
            )}
            {data.cellsMeta && data.cellsMeta.outOfScopeCells.length > 0 && (
              <Alert
                data-testid="as-of-cells-out-of-scope"
                type="warning"
                showIcon
                title={asOfCopy.cellsOutOfScopeTitle}
                description={asOfCopy.cellsSummary(
                  data.cellsMeta.requested,
                  data.cellsMeta.matched,
                  data.cellsMeta.noBalanceCells.length,
                  data.cellsMeta.outOfScopeCells.length,
                )}
                action={
                  <Button
                    size="small"
                    data-testid="as-of-cells-out-of-scope-action"
                    onClick={() => patch({ cells: [], from: fromSource === 'selection' ? undefined : params.from })}
                  >
                    {asOfCopy.cellsOutOfScopeAction}
                  </Button>
                }
              />
            )}
            {versionMismatch && (
              <Alert
                data-testid="as-of-version-mismatch"
                type="warning"
                showIcon
                title={asOfCopy.versionMismatch}
                action={
                  <Button size="small" onClick={requery} data-testid="as-of-version-retry">
                    {asOfCopy.invalidRetry}
                  </Button>
                }
              />
            )}
            {reconfirm && (
              <Alert data-testid="as-of-reconfirm-note" type="info" showIcon title={asOfCopy.reconfirmNote} />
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
              exportDisabledReason={blockedReason}
              changeMode={(summaryBy) => patch({ summaryBy })}
              pickOwner={(code) => patch({ owner: [code] })}
              exportOwner={(code, name) => {
                if (blockedReason) return;
                exportFocus.rememberActive();
                setDialog({ owner: code, ownerName: name });
              }}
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
          batchWarning={data?.batchWarning}
          from={fromSource}
          cellsNoBalance={cellsNoBalance}
          onClose={(scope) => {
            setDialog(null);
            setReconfirm(scope.singleOwner);
            exportFocus.returnFocus();
          }}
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
  sourceLine: { alignItems: 'center', display: 'flex', flexWrap: 'wrap', gap: spacing[8], minWidth: 0 },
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
