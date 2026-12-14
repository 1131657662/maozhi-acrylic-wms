import { useMemo, useState } from 'react';
import { Alert, Button, Modal, Segmented, Select, Space, Table, Tag, theme, Tooltip, Typography } from 'antd';
import { DownloadOutlined, ExportOutlined } from '@ant-design/icons';
import {
  tonnes,
  type StockAsOf,
  type StockAsOfExportPreview,
  type StockAsOfRow,
} from '@wms/contracts';
import { fontSize, spacing } from '../../theme/design-tokens';
import { asOfCopy } from './as-of-copy';
import type { AsOfFormat, AsOfLayout, AsOfParams } from './as-of-keys';
import { useAsOfExport } from './use-as-of-export';
import { useAsOfPreview, useStockAsOf } from './use-as-of';

type SheetKey = 'owner' | 'product' | 'warehouse';
interface ProductPreviewRow {
  owner: string;
  code: string;
  name: string;
  model: string;
  warehouses: Set<string>;
  packages: number;
  weightGrams: number;
}
const SHEETS: SheetKey[] = ['owner', 'product', 'warehouse'];
const PREVIEW_ROWS = 5;
const PREVIEW_SOURCE_LIMIT = 200;

/** 只有版本令牌过期（409）才需要重新核对范围；其他错误就地显示原因。 */
function isStale(error: unknown): boolean {
  return error instanceof Error && error.message === asOfCopy.exportAction.staleDownload;
}

/** 单家范围 = 页头筛选与该货主的交集；其余条件（日期/仓库/型号/关键词）保持不变。 */
export function ownerScope(params: AsOfParams, owner?: string): AsOfParams {
  return { ...params, owner: owner ? [owner] : params.owner, page: 1 };
}

/**
 * 页头主出口（P17 §4.3）：显示当前结果的货主数与行数，按钮文案直接来自导出预览。
 * 普通同范围导出一键完成；带入了按批/等级/桶条件（范围会变成整款全部层）时先打开预览确认。
 */
export function AsOfExportActions({
  preview,
  previewError,
  params,
  rangeChanged,
  blockedReason,
  openDialog,
  onStale,
}: {
  preview?: StockAsOfExportPreview;
  previewError: boolean;
  params: AsOfParams;
  rangeChanged: boolean;
  blockedReason?: string;
  openDialog: () => void;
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
  const disabledReason = reason ?? (tooLarge ? asOfCopy.disabledReason.tooLarge : empty ? asOfCopy.disabledReason.noRows : undefined);
  const primary = (
    <Button
      type="primary"
      icon={<ExportOutlined />}
      data-testid="as-of-export-primary"
      loading={mutation.isPending}
      disabled={disabled}
      onClick={() => {
        if (rangeChanged || !preview) return openDialog();
        mutation.mutate(
          { params, format: 'xlsx', layout: 'reconciliation', versionToken: preview.versionToken },
          { onError },
        );
      }}
    >
      {label}
    </Button>
  );
  const previewButton = (
    <Button onClick={openDialog} data-testid="as-of-export-preview-open" disabled={Boolean(blockedReason)}>
      {asOfCopy.exportAction.preview}
    </Button>
  );
  return (
    <Space size={spacing[8]} wrap>
      {blockedReason ? (
        <Tooltip title={blockedReason}>
          <span style={{ display: 'inline-flex' }}>{previewButton}</span>
        </Tooltip>
      ) : (
        previewButton
      )}
      {disabledReason ? (
        <Tooltip title={disabledReason}>
          <span style={{ display: 'inline-flex' }}>{primary}</span>
        </Tooltip>
      ) : (
        primary
      )}
      {mutation.error && (
        <Typography.Text type="danger" data-testid="as-of-export-error">
          {mutation.error.message}
        </Typography.Text>
      )}
    </Space>
  );
}

/**
 * 导出预览弹窗：Excel 三工作表 / CSV 选项、仅本次下载单家、范围变化提示、前 5 行预览。
 * 弹窗里的单家选择只影响本次下载，不改变页头筛选；关闭后页头仍显示原范围。
 */
export function AsOfExportDialog({
  params,
  preview,
  initialOwner,
  initialOwnerName,
  rangeChanged,
  onClose,
  onStale,
}: {
  params: AsOfParams;
  preview?: StockAsOfExportPreview;
  initialOwner?: string;
  /** 单家入口（行内「导出该货主」）带上的名称，仅在预览尚未返回时兜底展示。 */
  initialOwnerName?: string;
  rangeChanged: boolean;
  onClose: () => void;
  onStale: () => void;
}) {
  const { token } = theme.useToken();
  const [owner, setOwner] = useState<string | undefined>(initialOwner);
  const [format, setFormat] = useState<AsOfFormat>('xlsx');
  const [layout, setLayout] = useState<AsOfLayout>('reconciliation');
  const [sheet, setSheet] = useState<SheetKey>('owner');
  const scope = useMemo(() => ownerScope(params, owner), [params, owner]);
  const scopePreview = useAsOfPreview({ params: scope, format, layout });
  const rows = useStockAsOf({ ...scope, page: 1, pageSize: PREVIEW_SOURCE_LIMIT });
  const mutation = useAsOfExport();
  const onError = (error: unknown) => {
    if (isStale(error)) onStale();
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
  const totals = rows.data?.totals;
  const tooLarge = data !== undefined && data.rowCount > asOfCopy.exportLimit;
  const empty = data !== undefined && data.rowCount === 0;
  const disabledReason =
    data === undefined
      ? scopePreview.isError
        ? asOfCopy.exportAction.previewFailed
        : asOfCopy.exportAction.loadingPreview
      : tooLarge
        ? asOfCopy.exportAction.tooLarge
        : empty
          ? asOfCopy.exportAction.noRows
          : undefined;
  const download = () => {
    if (!data) return;
    mutation.mutate(
      { params: scope, format, layout, versionToken: data.versionToken },
      { onSuccess: onClose, onError },
    );
  };
  return (
    <Modal
      open
      width={880}
      title={asOfCopy.exportAction.dialogTitle}
      onCancel={onClose}
      destroyOnHidden
      footer={
        <div style={styles.footer}>
          <Tooltip title={asOfCopy.exportAction.filenameHint}>
            <Typography.Text data-testid="as-of-export-filename" style={styles.filename} ellipsis>
              {data?.filename ?? '—'}
            </Typography.Text>
          </Tooltip>
          <Space size={spacing[8]}>
            <Button data-testid="as-of-export-close" onClick={onClose}>
              {asOfCopy.exportAction.close}
            </Button>
            <Button
              data-testid="as-of-export-legacy"
              onClick={() => {
                setFormat('xlsx');
                setLayout('legacy');
                mutation.mutate(
                  { params: scope, format: 'xlsx', layout: 'legacy', versionToken: data?.versionToken },
                  { onSuccess: onClose, onError },
                );
              }}
              disabled={Boolean(disabledReason) || mutation.isPending}
            >
              {asOfCopy.exportAction.legacy}
            </Button>
            <Tooltip title={disabledReason}>
              <span style={{ display: 'inline-flex' }}>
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
              </span>
            </Tooltip>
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
        <div data-testid="as-of-export-range">
          <Typography.Text strong>{data?.range ?? '—'}</Typography.Text>
          {/* F-03R：预览与文件同口径说明历史名称/型号来源；服务端 range 已含同文时不重复展示。 */}
          {data && !data.range.includes(asOfCopy.sourceNote) && (
            <div data-testid="as-of-export-source-note" style={{ color: token.colorTextSecondary }}>
              {asOfCopy.sourceNote}
            </div>
          )}
          {data && (
            <div data-testid="as-of-export-scope-counts" style={{ fontWeight: 600 }}>
              {asOfCopy.exportAction.previewCounts(data.ownerCount, data.warehouseCount)}
            </div>
          )}
          <div style={{ color: token.colorTextSecondary, fontSize: fontSize.auxiliary }}>
            {asOfCopy.exportAction.basisNote}
          </div>
        </div>
        {data && (
          <Space size={spacing[24]} wrap data-testid="as-of-export-counts">
            <Count label={asOfCopy.exportAction.countsHint} value={asOfCopy.exportAction.countRows(data.rowCount)} />
            <Count label={asOfCopy.exportAction.sheets.product} value={asOfCopy.exportAction.countProducts(data.productCount)} />
            <Count
              label={asOfCopy.exportAction.packagesLabel}
              value={totals ? asOfCopy.exportAction.countPackages(totals.packages) : '—'}
            />
            <Count
              label={asOfCopy.exportAction.weightLabel}
              value={totals ? `${tonnes(totals.weightGrams)} 吨` : '—'}
            />
          </Space>
        )}
        {rangeChanged && (
          <Alert data-testid="as-of-export-scope-warning" type="warning" showIcon title={asOfCopy.scopeWarning} />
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
              rows.data
                ? asOfCopy.exportAction.singleOwnerNote(ownerLabel(owner), rows.data.warehouseTotals.length)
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
          <SheetPreview
            sheet={sheet}
            data={data}
            rows={rows.data}
          />
          <Typography.Text type="secondary" style={{ fontSize: fontSize.auxiliary }}>
            {rows.data && rows.data.total > rows.data.rows.length
              ? asOfCopy.exportAction.previewTruncated
              : asOfCopy.exportAction.firstRows}
          </Typography.Text>
        </div>
        <Typography.Text type="secondary" style={{ fontSize: fontSize.auxiliary }}>
          {asOfCopy.exportAction.tip} {asOfCopy.exportAction.legacyHint}
        </Typography.Text>
        {mutation.error && (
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

function SheetPreview({
  sheet,
  data,
  rows,
}: {
  sheet: SheetKey;
  data?: StockAsOfExportPreview;
  rows?: StockAsOf;
}) {
  const { token } = theme.useToken();
  if (sheet === 'owner') {
    const owners = (data?.owners ?? []).slice(0, PREVIEW_ROWS);
    return (
      <Table<StockAsOfExportPreview['owners'][number]>
        data-testid="as-of-export-preview-table"
        size="small"
        pagination={false}
        rowKey="ownerName"
        dataSource={owners}
        scroll={{ x: 640 }}
        columns={[
          { title: asOfCopy.summaryColumns.owner, dataIndex: 'ownerName', width: 200 },
          { title: asOfCopy.summaryColumns.rows, dataIndex: 'rowCount', width: 110, align: 'right' },
          { title: asOfCopy.summaryColumns.packages, dataIndex: 'packages', width: 120, align: 'right' },
          {
            title: asOfCopy.summaryColumns.weight,
            dataIndex: 'weightGrams',
            width: 140,
            align: 'right',
            render: (_, row) => tonnes(row.weightGrams),
          },
        ]}
        summary={
          rows?.totals && owners.length
            ? () => (
                <Table.Summary.Row>
                  <Table.Summary.Cell index={0}>{asOfCopy.totals}</Table.Summary.Cell>
                  <Table.Summary.Cell index={1} align="right">
                    {rows.total}
                  </Table.Summary.Cell>
                  <Table.Summary.Cell index={2} align="right">
                    {rows.totals.packages}
                  </Table.Summary.Cell>
                  <Table.Summary.Cell index={3} align="right">
                    {tonnes(rows.totals.weightGrams)}
                  </Table.Summary.Cell>
                </Table.Summary.Row>
              )
            : undefined
        }
      />
    );
  }
  const source = rows?.rows ?? [];
  if (sheet === 'product') {
    // 仅用于弹窗预览前 5 行；合计与导出数值一律取服务端快照，页面不做二次汇总。
    const groups = new Map<string, ProductPreviewRow>();
    for (const row of source) {
      const key = `${row.ownerCode}:${row.productCode}`;
      const current =
        groups.get(key) ??
        { owner: row.ownerName, code: row.externalCode ?? asOfCopy.unrecordedCode, name: row.productName, model: row.productModel ?? '', warehouses: new Set<string>(), packages: 0, weightGrams: 0 };
      current.warehouses.add(row.warehouseCode);
      current.packages += row.packages;
      current.weightGrams += row.weightGrams;
      groups.set(key, current);
    }
    const preview = [...groups.values()].slice(0, PREVIEW_ROWS);
    return (
      <Table<ProductPreviewRow>
        data-testid="as-of-export-preview-table"
        size="small"
        pagination={false}
        rowKey={(row) => `${row.owner}:${row.code}`}
        dataSource={preview}
        scroll={{ x: 760 }}
        columns={[
          { title: asOfCopy.summaryColumns.owner, dataIndex: 'owner', width: 160 },
          { title: asOfCopy.columns.externalCode, dataIndex: 'code', width: 120 },
          { title: asOfCopy.exportAction.productNameLabel, dataIndex: 'name', width: 160 },
          { title: asOfCopy.model, dataIndex: 'model', width: 140 },
          { title: asOfCopy.summaryColumns.warehouses, dataIndex: 'warehouses', width: 90, align: 'right', render: (_, row) => row.warehouses.size },
          { title: asOfCopy.summaryColumns.packages, dataIndex: 'packages', width: 100, align: 'right' },
          { title: asOfCopy.summaryColumns.weight, dataIndex: 'weightGrams', width: 120, align: 'right', render: (_, row) => tonnes(row.weightGrams) },
        ]}
        locale={{ emptyText: '—' }}
      />
    );
  }
  return (
    <Table<StockAsOfRow>
      data-testid="as-of-export-preview-table"
      size="small"
      pagination={false}
      rowKey={(row) => `${row.warehouseCode}:${row.ownerCode}:${row.productCode}`}
      dataSource={source.slice(0, PREVIEW_ROWS)}
      scroll={{ x: 760 }}
      columns={[
        { title: asOfCopy.summaryColumns.owner, dataIndex: 'ownerName', width: 150 },
        { title: asOfCopy.columns.externalCode, dataIndex: 'externalCode', width: 110, render: (_, row) => row.externalCode ?? asOfCopy.unrecordedCode },
        { title: asOfCopy.exportAction.productNameLabel, dataIndex: 'productName', width: 150 },
        { title: asOfCopy.model, dataIndex: 'productModel', width: 130, render: (_, row) => row.productModel ?? '—' },
        { title: asOfCopy.columns.warehouse, dataIndex: 'warehouseName', width: 130 },
        { title: asOfCopy.summaryColumns.packages, dataIndex: 'packages', width: 90, align: 'right' },
        {
          title: asOfCopy.summaryColumns.weight,
          dataIndex: 'weightGrams',
          width: 110,
          align: 'right',
          render: (_, row) => <span style={{ color: row.negative ? token.colorError : undefined }}>{tonnes(row.weightGrams)}</span>,
        },
      ]}
      locale={{ emptyText: '—' }}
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
} as const;
