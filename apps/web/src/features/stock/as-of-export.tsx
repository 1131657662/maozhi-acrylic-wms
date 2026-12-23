import { useMemo, useState } from 'react';
import { Alert, Button, Modal, Segmented, Select, Space, Table, Tag, Typography } from 'antd';
import { DownloadOutlined, ExportOutlined } from '@ant-design/icons';
import type { StockAsOfExportPreview, StockAsOfPreviewSheet } from '@wms/contracts';
import { HintTooltip } from '../../components/HintTooltip';
import { fontSize, spacing } from '../../theme/design-tokens';
import { asOfCopy } from './as-of-copy';
import type { AsOfFormat, AsOfLayout, AsOfParams, AsOfSource } from './as-of-keys';
import { useAsOfExport } from './use-as-of-export';
import { useAsOfPreview } from './use-as-of';

type SheetKey = 'reconciliation' | 'product' | 'warehouse';
const SHEETS: SheetKey[] = ['reconciliation', 'product', 'warehouse'];

/** 只有版本令牌过期（409/422 范围失效）才需要重新核对范围；其他错误就地显示原因。 */
function isStale(error: unknown): boolean {
  return error instanceof Error && error.message === asOfCopy.exportAction.staleDownload;
}

/** 单家范围 = 页头筛选与该货主的交集；其余条件（日期/仓库/型号/关键词/组合）保持不变。 */
export function ownerScope(params: AsOfParams, owner?: string): AsOfParams {
  return { ...params, owner: owner ? [owner] : params.owner, page: 1 };
}

/**
 * 页头主出口（P17 §4.3；P19 版本同源/D3 严格）：显示当前结果的货主数与行数，按钮文案直接来自导出预览。
 * - 普通同范围导出一键完成（带同一 versionToken）；
 * - 批次/等级/实桶/单层转整款、按已选查截止、或刚关闭过单家预览时先打开范围预览确认；
 * - 任何加载/错误/失效/草稿/版本不一致由 blockedReason 统一禁用。
 */
export function AsOfExportActions({
  preview,
  previewError,
  params,
  rangeChanged,
  requireReconfirm,
  blockedReason,
  openDialog,
  onStale,
}: {
  preview?: StockAsOfExportPreview;
  previewError: boolean;
  params: AsOfParams;
  rangeChanged: boolean;
  /** D3 严格：关闭单家预览后，再次主导出先重开范围预览确认。 */
  requireReconfirm: boolean;
  blockedReason?: string;
  openDialog: (trigger?: HTMLElement) => void;
  onStale: () => void;
}) {
  const mutation = useAsOfExport();
  const onError = (error: unknown) => {
    if (isStale(error)) onStale();
  };
  const reason =
    blockedReason ??
    (previewError ? asOfCopy.disabledReason.failed : preview === undefined ? asOfCopy.disabledReason.loading : undefined);
  const label =
    preview === undefined
      ? asOfCopy.exportAction.primaryPlain
      : asOfCopy.exportAction.primary(preview.ownerCount, preview.rowCount);
  const tooLarge = preview !== undefined && preview.rowCount > asOfCopy.exportLimit;
  const empty = preview !== undefined && preview.rowCount === 0;
  const disabled = Boolean(reason) || preview === undefined || tooLarge || empty || mutation.isPending;
  const disabledReason =
    reason ?? (tooLarge ? asOfCopy.disabledReason.tooLarge : empty ? asOfCopy.disabledReason.noRows : undefined);
  const previewButton = (
    <Button
      onClick={(event) => openDialog(event.currentTarget)}
      data-testid="as-of-export-preview-open"
      disabled={Boolean(blockedReason)}
    >
      {asOfCopy.exportAction.preview}
    </Button>
  );
  const primary = (
    <Button
      type="primary"
      icon={<ExportOutlined />}
      data-testid="as-of-export-primary"
      loading={mutation.isPending}
      disabled={disabled}
      onClick={(event) => {
        if (rangeChanged || requireReconfirm || !preview) return openDialog(event.currentTarget);
        mutation.mutate(
          { params, format: 'xlsx', layout: 'reconciliation', versionToken: preview.versionToken },
          { onError },
        );
      }}
    >
      {label}
    </Button>
  );
  return (
    <Space size={spacing[8]} wrap>
      {blockedReason ? (
        <HintTooltip title={blockedReason} wrapperLabel={asOfCopy.exportAction.preview}>
          {previewButton}
        </HintTooltip>
      ) : (
        previewButton
      )}
      {disabledReason ? (
        <HintTooltip title={disabledReason} wrapperLabel={label}>
          {primary}
        </HintTooltip>
      ) : (
        primary
      )}
      {mutation.error && !isStale(mutation.error) && (
        <Typography.Text type="danger" data-testid="as-of-export-error">
          {mutation.error.message}
        </Typography.Text>
      )}
    </Space>
  );
}

/**
 * 导出预览弹窗（P19）：
 * - 预览全部取服务端 `export-preview`（三工作表全量分组前 5 行/分组总数/静态合计行），不再拉 200 行本地重组；
 * - 单家范围在服务端先过滤再汇总；只影响本次下载，关闭后页头仍是原范围；
 * - 关闭后页面记录本次是否用过单家，决定下一次主导出是否先重新确认（D3 严格）；
 * - 预览与下载必须同版本令牌：409 提示重新核对，重新核对后按新令牌下载。
 */
export function AsOfExportDialog({
  params,
  preview,
  initialOwner,
  initialOwnerName,
  rangeChanged,
  batchWarning,
  from,
  cellsNoBalance,
  onClose,
  onStale,
}: {
  params: AsOfParams;
  preview?: StockAsOfExportPreview;
  initialOwner?: string;
  /** 单家入口（行内「导出该货主」）带上的名称，仅在预览尚未返回时兜底展示。 */
  initialOwnerName?: string;
  rangeChanged: boolean;
  /** 批次/等级/实桶/单层转整款提示（服务端 batchWarning）；页头/预览/单家一致展示。 */
  batchWarning?: string | null;
  from?: AsOfSource | null;
  /** 有已选组合在截止日无余额行时的说明（与页头一致）。 */
  cellsNoBalance?: string;
  onClose: (scope: { singleOwner: boolean }) => void;
  onStale: () => void;
}) {
  const [owner, setOwner] = useState<string | undefined>(initialOwner);
  const [format, setFormat] = useState<AsOfFormat>('xlsx');
  const [layout, setLayout] = useState<AsOfLayout>('reconciliation');
  const [sheet, setSheet] = useState<SheetKey>('reconciliation');
  const scope = useMemo(() => ownerScope(params, owner), [params, owner]);
  const scopePreview = useAsOfPreview({ params: scope, format, layout });
  const mutation = useAsOfExport();
  const singleOwner = Boolean(owner);
  const close = () => onClose({ singleOwner });
  const onError = (error: unknown) => {
    if (!isStale(error)) return;
    onStale();
    void scopePreview.refetch();
  };
  const scopeOptions = useMemo(() => {
    const options: { value: string; label: string }[] = [
      { value: '', label: asOfCopy.exportAction.scopeAll(preview?.ownerCount ?? 0) },
    ];
    // F-02：单家范围按服务端 ownerCode 选择，名称仅展示；同名货主不会串单。
    for (const entry of preview?.owners ?? []) options.push({ value: entry.ownerCode, label: entry.ownerName });
    if (owner && !options.some((option) => option.value === owner))
      options.push({ value: owner, label: initialOwnerName ?? asOfCopy.summaryOwnerUnknown });
    return options;
  }, [preview, owner, initialOwnerName]);
  const ownerLabel = (code: string) =>
    preview?.owners.find((entry) => entry.ownerCode === code)?.ownerName ??
    (code === initialOwner ? initialOwnerName : undefined) ??
    asOfCopy.summaryOwnerUnknown;
  const data = scopePreview.data;
  const tooLarge = data !== undefined && data.rowCount > asOfCopy.exportLimit;
  const empty = data !== undefined && data.rowCount === 0;
  const staleError = isStale(mutation.error);
  const disabledReason =
    data === undefined
      ? scopePreview.isError
        ? asOfCopy.exportAction.previewFailed
        : asOfCopy.exportAction.loadingPreview
      : scopePreview.isFetching
        ? asOfCopy.exportAction.loadingPreview
        : tooLarge
          ? asOfCopy.exportAction.tooLarge
          : empty
            ? asOfCopy.exportAction.noRows
            : undefined;
  const download = () => {
    if (!data) return;
    mutation.mutate(
      { params: scope, format, layout, versionToken: data.versionToken },
      { onSuccess: close, onError },
    );
  };
  const totals = serverTotals(data);
  const sheetData = data?.previews[sheet];
  const selectionNote = from === 'selection' && params.cells.length > 0;
  return (
    <Modal
      open
      width={880}
      title={asOfCopy.exportAction.dialogTitle}
      onCancel={close}
      destroyOnHidden
      footer={
        <div style={styles.footer}>
          <HintTooltip
            title={asOfCopy.exportAction.filenameHint}
            focusable
            wrapperLabel={data?.filename ?? asOfCopy.exportAction.filenameHint}
          >
            <Typography.Text data-testid="as-of-export-filename" style={styles.filename} ellipsis>
              {data?.filename ?? '—'}
            </Typography.Text>
          </HintTooltip>
          <Space size={spacing[8]}>
            <Button data-testid="as-of-export-close" onClick={close}>
              {asOfCopy.exportAction.close}
            </Button>
            <Button
              data-testid="as-of-export-legacy"
              onClick={() => {
                setFormat('xlsx');
                setLayout('legacy');
                mutation.mutate(
                  { params: scope, format: 'xlsx', layout: 'legacy', versionToken: data?.versionToken },
                  { onSuccess: close, onError },
                );
              }}
              disabled={Boolean(disabledReason) || mutation.isPending}
            >
              {asOfCopy.exportAction.legacy}
            </Button>
            <HintTooltip
              title={disabledReason}
              wrapperLabel={format === 'csv' ? asOfCopy.exportAction.downloadCsv : asOfCopy.exportAction.downloadXlsx}
            >
              <Button
                type="primary"
                icon={<DownloadOutlined />}
                data-testid="as-of-export-download"
                loading={mutation.isPending}
                disabled={Boolean(disabledReason)}
                onClick={download}
              >
                {format === 'csv' ? asOfCopy.exportAction.downloadCsv : asOfCopy.exportAction.downloadXlsx}
              </Button>
            </HintTooltip>
          </Space>
        </div>
      }
    >
      <div data-testid="as-of-export-dialog" style={styles.stack}>
        <div style={styles.scopeRow}>
          <Space size={spacing[8]}>
            <Typography.Text type="secondary">{asOfCopy.exportAction.onlyThisDownload}</Typography.Text>
            <Select<string>
              aria-label={asOfCopy.exportAction.onlyThisDownload}
              data-testid="as-of-export-scope"
              value={owner ?? ''}
              options={scopeOptions}
              style={{ minWidth: 240 }}
              onChange={(value) => setOwner(value || undefined)}
            />
          </Space>
          <Segmented<AsOfFormat>
            data-testid="as-of-export-format"
            value={format}
            options={[
              { value: 'xlsx', label: asOfCopy.exportAction.format.xlsx },
              { value: 'csv', label: asOfCopy.exportAction.format.csv },
            ]}
            onChange={(value) => {
              setFormat(value as AsOfFormat);
              if (value === 'csv') setLayout('reconciliation');
            }}
          />
        </div>
        {from && (
          <div data-testid="as-of-export-source" style={{ fontWeight: 600 }}>
            {asOfCopy.exportAction.previewSource(asOfCopy.sourceLabels[from])}
          </div>
        )}
        {selectionNote && (
          <Alert
            data-testid="as-of-export-selection-note"
            type="info"
            showIcon
            title={asOfCopy.selectionSource(params.cells.length)}
          />
        )}
        <div data-testid="as-of-export-range">
          <Typography.Text strong>{data?.range ?? '—'}</Typography.Text>
          {/* F-03R：预览与文件同口径说明历史名称/型号来源；服务端 range 已含同文时不重复展示。 */}
          {data && !data.range.includes(asOfCopy.sourceNote) && (
            <div data-testid="as-of-export-source-note" style={styles.secondary}>
              {asOfCopy.sourceNote}
            </div>
          )}
          {data && (
            <div data-testid="as-of-export-scope-counts" style={{ fontWeight: 600 }}>
              {asOfCopy.exportAction.previewCounts(data.ownerCount, data.warehouseCount)}
            </div>
          )}
          <div style={{ ...styles.secondary, fontSize: fontSize.auxiliary }}>{asOfCopy.exportAction.basisNote}</div>
        </div>
        {data && (
          <Space size={spacing[24]} wrap data-testid="as-of-export-counts">
            <Count label={asOfCopy.exportAction.countsHint} value={asOfCopy.exportAction.countRows(data.rowCount)} />
            <Count label={asOfCopy.exportAction.sheets.product} value={asOfCopy.exportAction.countProducts(data.productCount)} />
            <Count
              label={asOfCopy.exportAction.packagesLabel}
              value={totals.packages !== undefined ? asOfCopy.exportAction.countPackagesText(totals.packages) : '—'}
            />
            <Count
              label={asOfCopy.exportAction.weightLabel}
              value={totals.weight !== undefined ? asOfCopy.exportAction.countWeightText(totals.weight) : '—'}
            />
          </Space>
        )}
        {batchWarning && (
          <Alert data-testid="as-of-export-batch-warning" type="warning" showIcon title={batchWarning} />
        )}
        {rangeChanged && (
          <Alert data-testid="as-of-export-scope-warning" type="warning" showIcon title={asOfCopy.scopeWarning} />
        )}
        {!owner && cellsNoBalance && (
          <Alert data-testid="as-of-export-cells-no-balance" type="info" showIcon title={cellsNoBalance} />
        )}
        {data?.bulkNotice && (
          <Alert data-testid="as-of-export-bulk" type="warning" showIcon title={data.bulkNotice} />
        )}
        {owner && (
          <Alert
            data-testid="as-of-export-single-owner"
            type="info"
            showIcon
            title={
              data
                ? asOfCopy.exportAction.singleOwnerNote(ownerLabel(owner), data.warehouseCount)
                : asOfCopy.exportAction.singleOwnerNotePlain(ownerLabel(owner))
            }
          />
        )}
        {scopePreview.isError && (
          <Alert
            data-testid="as-of-export-preview-failed"
            type="error"
            showIcon
            title={asOfCopy.exportAction.previewFailed}
            action={
              <Button size="small" onClick={() => void scopePreview.refetch()}>
                {asOfCopy.exportAction.retryPreview}
              </Button>
            }
          />
        )}
        {staleError && (
          <Alert
            data-testid="as-of-export-stale"
            type="warning"
            showIcon
            title={asOfCopy.exportAction.staleRecheck}
            action={
              <Button
                size="small"
                onClick={() => {
                  mutation.reset();
                  void scopePreview.refetch();
                }}
                data-testid="as-of-export-stale-retry"
              >
                {asOfCopy.exportAction.staleRetry}
              </Button>
            }
          />
        )}
        <div>
          <div style={styles.sheetRow}>
            <Segmented<SheetKey>
              data-testid="as-of-export-sheets"
              size="small"
              value={sheet}
              options={SHEETS.map((key) => ({ value: key, label: asOfCopy.exportAction.sheets[key] }))}
              onChange={(value) => setSheet(value as SheetKey)}
            />
            <Typography.Text type="secondary" style={{ fontSize: fontSize.auxiliary }}>
              {asOfCopy.exportAction.sheetsHint}
            </Typography.Text>
          </div>
          <SheetPreview sheet={sheet} data={data} />
          <Typography.Text
            type="secondary"
            data-testid="as-of-export-preview-note"
            style={{ display: 'block', fontSize: fontSize.auxiliary }}
          >
            {sheetData
              ? asOfCopy.exportAction.sheetRows(sheetData.rows.length, sheetData.rowCount)
              : asOfCopy.exportAction.serverTotalsHint}
          </Typography.Text>
        </div>
        <Typography.Text type="secondary" style={{ fontSize: fontSize.auxiliary }}>
          {asOfCopy.exportAction.tip} {asOfCopy.exportAction.legacyHint}
        </Typography.Text>
        {mutation.error && !staleError && (
          <Alert data-testid="as-of-export-download-error" type="error" showIcon title={mutation.error.message} />
        )}
        {data?.basis === 'recalc' && (
          <Tag color="default" data-testid="as-of-export-basis">
            {asOfCopy.basis.recalcNote}
          </Tag>
        )}
      </div>
    </Modal>
  );
}

function Count({ label, value }: { label: string; value: string }) {
  return (
    <div style={styles.count}>
      <span style={styles.countLabel}>{label}</span>
      <strong style={styles.countValue}>{value}</strong>
    </div>
  );
}

/** 服务端预览合计行的包数/重量（按表头定位，不本地重算）。 */
function serverTotals(data?: StockAsOfExportPreview): { packages?: string; weight?: string } {
  const sheet = data?.previews.reconciliation;
  if (!sheet?.totalRow) return {};
  const packagesIndex = sheet.headers.indexOf(asOfCopy.summaryColumns.packages);
  const weightIndex = sheet.headers.indexOf(asOfCopy.summaryColumns.weight);
  return {
    packages: packagesIndex >= 0 ? sheet.totalRow[packagesIndex] : undefined,
    weight: weightIndex >= 0 ? sheet.totalRow[weightIndex] : undefined,
  };
}

interface PreviewRow {
  key: string;
  cells: string[];
}

/** 只渲染服务端返回的全量分组预览（前 5 行 + 分组总数 + 静态合计行），不在前端重算/重组。 */
function SheetPreview({ sheet, data }: { sheet: SheetKey; data?: StockAsOfExportPreview }) {
  const sheetData: StockAsOfPreviewSheet | undefined = data?.previews[sheet];
  if (!sheetData)
    return (
      <Typography.Text type="secondary" data-testid="as-of-export-preview-loading">
        {asOfCopy.exportAction.loadingPreview}
      </Typography.Text>
    );
  const rows: PreviewRow[] = sheetData.rows.map((cells, index) => ({ key: String(index), cells }));
  const totalRow = sheetData.totalRow;
  const width = Math.max(640, sheetData.headers.length * 140);
  return (
    <Table<PreviewRow>
      data-testid="as-of-export-preview-table"
      size="small"
      pagination={false}
      rowKey="key"
      dataSource={rows}
      scroll={{ x: width }}
      locale={{ emptyText: '—' }}
      columns={sheetData.headers.map((header, index) => ({
        title: header,
        key: `col-${index}`,
        render: (_: unknown, row: PreviewRow) => row.cells[index] ?? '',
      }))}
      summary={
        totalRow
          ? () => (
              <Table.Summary.Row data-testid="as-of-export-preview-total">
                {sheetData.headers.map((_, index) => (
                  <Table.Summary.Cell key={index} index={index}>
                    <strong>{totalRow[index] ?? ''}</strong>
                  </Table.Summary.Cell>
                ))}
              </Table.Summary.Row>
            )
          : undefined
      }
    />
  );
}

const styles = {
  stack: { display: 'flex', flexDirection: 'column', gap: spacing[16], minWidth: 0 },
  scopeRow: { alignItems: 'center', display: 'flex', flexWrap: 'wrap', gap: spacing[8], justifyContent: 'space-between' },
  sheetRow: { alignItems: 'center', display: 'flex', flexWrap: 'wrap', gap: spacing[8], justifyContent: 'space-between', marginBlockEnd: spacing[8] },
  count: { display: 'flex', flexDirection: 'column', gap: spacing[4], minWidth: 96 },
  countLabel: { fontSize: fontSize.auxiliary },
  countValue: { fontSize: fontSize.cardTitle },
  footer: { alignItems: 'center', display: 'flex', flexWrap: 'wrap', gap: spacing[8], justifyContent: 'space-between', minWidth: 0 },
  filename: { flex: '1 1 320px', minWidth: 0 },
  secondary: { opacity: 0.75 },
} as const;
