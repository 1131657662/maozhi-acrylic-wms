import type { ProColumns } from '@ant-design/pro-components';
import {
  listFields,
  listCellText,
  type ReportAgingRow,
  type ReportCountVarianceRow,
  type ReportKind,
  type ReportTurnoverRow,
  type StockJournalReportRow,
} from '@wms/contracts';
import { Tooltip } from 'antd';
import type { KeyboardEvent } from 'react';
import { OverflowText } from '../../components/OverflowText';
import { Link } from '@umijs/max';
import type { ListParams } from '../web-lists/keys';
import { rowDrilldown, varianceDetailHref } from './drilldown';
import { reportInteractionCopy as copy } from './interaction-copy';
import { reportPageCopy } from './report-page-copy';
import { reportSpecialRecordText } from './report-kpi-format';

/** P18 双行单元格：主值一行、规格/货主等第二行（保留 `td > span > span` 结构供导出一致性断言）。 */
function stacked(primary: string, secondary?: string) {
  return (
    <span className="report-cell-stack">
      <OverflowText text={primary} />
      {secondary ? (
        <span className="report-cell-secondary">
          <OverflowText text={secondary} />
        </span>
      ) : null}
    </span>
  );
}

function productModelOf(row: unknown): string {
  const value = (row as { productModel?: unknown }).productModel;
  return value == null ? '' : String(value);
}

function productCell(name: string, row: unknown) {
  return stacked(name, productModelOf(row) || reportPageCopy.specMissing);
}

const detailWidths: Record<string, number> = {
  postedAt: 156,
  directionLabel: 52,
  orderNo: 132,
  operationLabel: 72,
  warehouseName: 104,
  productName: 104,
  packages: 74,
  weightGrams: 112,
  checkState: 80,
};

const summaryWidths: Record<string, number> = {
  period: 76,
  warehouseName: 80,
  productName: 88,
  openingGrams: 78,
  inboundGrams: 78,
  outboundGrams: 78,
  adjustmentGrams: 78,
  otherMovementGrams: 126,
  closingGrams: 78,
  differenceGrams: 78,
  checkState: 50,
};

function fixedSide(kind: ReportKind, key: string, index: number): 'left' | 'right' | undefined {
  if (index === 0) return 'left';
  // 收发存：期末/差额/完整性固定在右侧，默认可见，不依赖横向滚动（REPORTS_PAGE_SPEC §0.4）。
  if (kind === 'report-stock-summary')
    return ['closingGrams', 'differenceGrams', 'checkState'].includes(key) ? 'right' : undefined;
  const measures = kind === 'report-details' ? ['packages', 'weightGrams'] : ['inboundGrams', 'outboundGrams'];
  return key === 'checkState' || measures.includes(key) ? 'right' : undefined;
}

function isSingleMonth(params: ListParams): boolean {
  return Boolean(
    params.fromDay && params.toDay && params.fromDay.slice(0, 7) === params.toDay.slice(0, 7),
  );
}

export function reportColumns<Row>(kind: ReportKind, params: ListParams = {}): ProColumns<Row>[] {
  const fields = new Map(listFields[kind].map((field) => [field.key, field])),
    groupBy = kind === 'report-stock-summary' ? (params.groupBy ?? 'product') : undefined,
    singleMonth = kind === 'report-stock-summary' && isSingleMonth(params),
    drillColumn =
      kind === 'report-details'
        ? 'orderNo'
        : kind === 'report-stock-summary'
          ? !singleMonth
            ? 'period'
            : groupBy === 'owner'
              ? 'ownerName'
              : 'warehouseName'
          : 'productName',
    widths = kind === 'report-stock-summary' ? summaryWidths : detailWidths;
  const text = (fieldKey: string, record: Record<string, unknown>) => {
    const field = fields.get(fieldKey);
    if (!field) return '';
    // P20-27/N12：统一精度字段在最终展示层格式化（全精度值不预先舍入）。
    return reportSpecialRecordText(fieldKey, record) ?? listCellText(kind, field, record);
  };
  const ownerLinkFor = (record: Record<string, unknown>) =>
    kind === 'report-stock-summary' && drillColumn === 'ownerName' && record.ownerCode
      ? rowDrilldown(kind, params, record)
      : undefined;
  const base = listFields[kind].map((f, i) => {
    const column: ProColumns<Row> = {
      title: f.label,
      dataIndex: f.key,
      key: f.key,
      width: widths[f.key] ?? Math.min(288, Math.max(112, f.width * 6)),
      fixed: fixedSide(kind, f.key, i),
      // R10：规格合并显示在商品名称列（导出同样合并），不再提供第二个可开启的规格列；
      // 旧字段/列设置 key/productModel 仍保留在列状态中（忽略旧 show=true，不重复）。
      hideInSetting: i === 0 || f.key === 'productModel',
      ...(f.key === 'productModel' ? { hideInTable: true } : {}),
      sorter: ['postedAt', 'period', 'productCode', 'warehouseCode'].includes(f.key),
      align:
        f.type === 'integer' ||
        f.type === 'tonnes' ||
        f.type === 'kilograms' ||
        ['turns', 'turnoverDays', 'averageInventory', 'coverage'].includes(f.key)
          ? ('right' as const)
          : undefined,
      render: (_, row) => {
        const record = row as Record<string, unknown>,
          cell = text(f.key, record);
        if (f.key === drillColumn) {
          const href = rowDrilldown(kind, params, record);
          if (href) return <OverflowText text={cell} link={<Link to={href} />} />;
          return <OverflowText text={cell} />;
        }
        if (kind === 'report-stock-summary' && f.key === 'productName')
          return productCell(cell, record);
        return <OverflowText text={cell} />;
      },
    };
    return column;
  }).filter((column) => {
    const key = String(column.dataIndex);
    if (kind !== 'report-stock-summary') return key !== 'ownerName';
    // 汇总：仓库/货主分组时不显示商品列；单月隐藏期间列（P18 §0.11.3）。
    if (groupBy !== 'product' && (key === 'productName' || key === 'productCode')) return false;
    if (singleMonth && key === 'period') return false;
    if (groupBy === 'owner' && key === 'warehouseName') return false;
    // ownerName 统一在下方只追加一次（owner 分组可见；其他分组作为隐藏列保留列设置）。
    if (key === 'ownerName') return false;
    return true;
  });

  if (kind === 'report-details')
    return base.map((column) =>
      column.dataIndex === 'warehouseName'
        ? {
            ...column,
            ellipsis: false,
            render: (_: unknown, row: Row) => {
              const record = row as Record<string, unknown>;
              return stacked(text('warehouseName', record), text('ownerName', record));
            },
          }
        : column.dataIndex === 'productName'
          ? {
              ...column,
              ellipsis: false,
              render: (_: unknown, row: Row) => {
                const record = row as Record<string, unknown>;
                return productCell(text('productName', record), record);
              },
            }
          : column,
    );

  if (kind === 'report-stock-summary') {
    const ownerField = fields.get('ownerName');
    const ownerColumn: ProColumns<Row> = {
      title: ownerField?.label ?? '货主',
      dataIndex: 'ownerName',
      key: 'ownerName',
      width: 140,
      hideInSetting: false,
      render: (_: unknown, row: Row) => {
        const record = row as Record<string, unknown>;
        const cell = text('ownerName', record);
        const href = ownerLinkFor(record);
        return href ? <OverflowText text={cell} link={<Link to={href} />} /> : <OverflowText text={cell} />;
      },
    };
    if (groupBy === 'owner')
      return [{ ...ownerColumn, disable: { checkbox: true }, fixed: 'left' as const }, ...base];
    const merged = base.map((column) =>
      column.dataIndex === 'warehouseName'
        ? {
            ...column,
            ellipsis: false,
            render: (_: unknown, row: Row) => {
              const record = row as Record<string, unknown>;
              const warehouse = text('warehouseName', record),
                owner = text('ownerName', record);
              if (drillColumn === 'warehouseName') {
                const href = rowDrilldown(kind, params, record);
                if (href)
                  return (
                    <span className="report-cell-stack">
                      <OverflowText text={warehouse} link={<Link to={href} />} />
                      <span className="report-cell-secondary">
                        <OverflowText text={owner} />
                      </span>
                    </span>
                  );
              }
              return stacked(warehouse, owner);
            },
          }
        : column,
    );
    return [...merged, { ...ownerColumn, hideInTable: true }];
  }

  // 其他 kind（report-monthly 已无页面）保持基础列。
  return base;
}

/** 库存库龄：P18 短表头 + 商品规格；截止库存/覆盖率默认可见（合同字段默认隐藏，不改契约）。 */
export function agingColumns(params: ListParams = {}): ProColumns<ReportAgingRow>[] {
  const base = reportColumns<ReportAgingRow>('report-aging', params),
    byKey = new Map(base.map((column) => [String(column.dataIndex), column])),
    widths: Record<string, number> = {
      warehouseName: 84,
      productName: 96,
      closingGrams: 108,
      age0To30Grams: 64,
      age31To90Grams: 64,
      age91To180Grams: 64,
      age181To365Grams: 64,
      ageOver365Grams: 64,
      unagedGrams: 66,
      coverage: 54,
      checkState: 52,
    },
    order = [
      'warehouseName',
      'productName',
      'closingGrams',
      'age0To30Grams',
      'age31To90Grams',
      'age91To180Grams',
      'age181To365Grams',
      'ageOver365Grams',
      'unagedGrams',
      'coverage',
      'checkState',
    ],
    titles: Record<string, string> = {
      ...reportPageCopy.agingShortHeaders,
      closingGrams: '截止库存（吨）',
      warehouseName: '仓库',
      productName: '商品名称',
      checkState: '完整性',
    },
    columns = order.flatMap((key) => {
      const column = byKey.get(key);
      if (!column) return [];
      const sized = {
        ...column,
        title: titles[key] ?? column.title,
        width: widths[key] ?? column.width,
      };
      if (key === 'productName')
        return [
          {
            ...sized,
            ellipsis: false,
            render: (_: unknown, row: ReportAgingRow) => {
              const record = row as unknown as Record<string, unknown>,
                name = String(record.productName ?? ''),
                text = productCell(name, record),
                href = rowDrilldown('report-aging', params, record);
              if (href)
                return (
                  <span className="report-cell-stack">
                    <OverflowText text={name} link={<Link to={href} />} />
                    <span className="report-cell-secondary">
                      <OverflowText text={productModelOf(record) || reportPageCopy.specMissing} />
                    </span>
                  </span>
                );
              return (
                <Tooltip
                  title={params.asOf ? copy.asOfBlockedLink : copy.historicalStock}
                  trigger={['hover', 'focus']}
                >
                  <span aria-disabled="true" tabIndex={0}>
                    {text}
                  </span>
                </Tooltip>
              );
            },
          },
        ];
      return key === 'closingGrams' || key === 'coverage'
        ? [{ ...sized, disable: { checkbox: true } }]
        : [sized];
    });
  return [
    ...columns,
    ...base.filter(
      (column) =>
        !order.includes(String(column.dataIndex)) && String(column.dataIndex) !== 'adjustmentSummary',
    ),
  ];
}

function turnoverCategoryOf(row: ReportTurnoverRow): 'noOutbound' | 'calculable' | 'empty' {
  const average = row.averageInventory === null ? null : Number(row.averageInventory);
  if (row.netOutboundGrams === 0 && average !== null && average > 0) return 'noOutbound';
  if (row.turns !== null && row.turnoverDays !== null) return 'calculable';
  return 'empty';
}

function turnoverStatus(row: ReportTurnoverRow): string {
  const category = turnoverCategoryOf(row);
  if (category === 'calculable') return reportPageCopy.turnoverStatusNormal;
  if (category === 'noOutbound') return reportPageCopy.turnoverStatusNoOutbound;
  if (row.checkState === '不可验证') return reportPageCopy.turnoverStatusUnverifiable;
  if (row.netOutboundGrams === null && row.turns === null) return reportPageCopy.turnoverStatusUnverifiable;
  return reportPageCopy.turnoverStatusNotApplicable;
}

function turnoverNote(row: ReportTurnoverRow): string {
  const category = turnoverCategoryOf(row);
  if (category === 'calculable') return reportPageCopy.turnoverNoteCalculable;
  if (category === 'noOutbound') return reportPageCopy.turnoverNoteNoOutbound;
  if (row.checkState === '不可验证') return row.reasons[0] ?? reportPageCopy.turnoverStatusUnverifiable;
  return reportPageCopy.turnoverNoteNotApplicable;
}

/** 周转率：§0.7 表列 + P18 说明列；商品列带规格，状态按三类互斥口径。 */
export function turnoverColumns(params: ListParams = {}): ProColumns<ReportTurnoverRow>[] {
  const base = reportColumns<ReportTurnoverRow>('report-turnover', params),
    byKey = new Map(base.map((column) => [String(column.dataIndex), column])),
    widths: Record<string, number> = {
      warehouseName: 80,
      productName: 104,
      netOutboundGrams: 94,
      averageInventory: 108,
      turns: 68,
      turnoverDays: 68,
      status: 66,
      statusNote: 150,
      checkState: 52,
    },
    titles: Record<string, string> = {
      warehouseName: '仓库',
      productName: '商品名称',
      averageInventory: '平均库存（吨）',
      turns: '周转次数',
      turnoverDays: '周转天数',
    },
    order = [
      'warehouseName',
      'productName',
      'netOutboundGrams',
      'averageInventory',
      'turns',
      'turnoverDays',
      'status',
      'statusNote',
      'checkState',
    ],
    columns: ProColumns<ReportTurnoverRow>[] = [];
  for (const key of order) {
    if (key === 'status' || key === 'statusNote') {
      columns.push({
        title: key === 'status' ? '状态' : reportPageCopy.turnoverNoteHeader,
        dataIndex: key,
        key,
        width: widths[key],
        render: (_: unknown, row: ReportTurnoverRow) => (
          <OverflowText text={key === 'status' ? turnoverStatus(row) : turnoverNote(row)} />
        ),
      });
      continue;
    }
    const column = byKey.get(key);
    if (!column) continue;
    if (key === 'productName')
      columns.push({
        ...column,
        title: titles[key] ?? column.title,
        width: widths[key] ?? column.width,
        ellipsis: false,
        render: (_: unknown, row: ReportTurnoverRow) => {
          const record = row as unknown as Record<string, unknown>,
            name = String(record.productName ?? ''),
            model = productModelOf(record),
            href = rowDrilldown('report-turnover', params, record);
          if (href)
            return (
              <span className="report-cell-stack">
                <OverflowText text={name} link={<Link to={href} />} />
                <span className="report-cell-secondary">
                  <OverflowText text={model || reportPageCopy.specMissing} />
                </span>
              </span>
            );
          return productCell(name, record);
        },
      });
    else
      columns.push({
        ...column,
        title: titles[key] ?? column.title,
        width: widths[key] ?? column.width,
      });
  }
  return [
    ...columns,
    ...base.filter(
      (column) =>
        !order.includes(String(column.dataIndex)) &&
        !['formula', 'adjustmentSummary', 'reasons', 'timeStatus', 'source'].includes(
          String(column.dataIndex),
        ),
    ),
  ];
}

export type VarianceSortField = 'countDate' | 'documentNo' | 'warehouseCode' | 'productCode';

/**
 * N11（P20）：盘点差异表头排序使用 sortBy + sortDirection，与差异方向 direction 分离。
 * 不使用 antd sorter（共享表格会写 direction），改为表头按钮显式切换并回显当前排序。
 */
function varianceSortHeader(
  field: VarianceSortField,
  label: string,
  params: ListParams,
  onSort: ((field: VarianceSortField) => void) | undefined,
) {
  const active = params.sortBy === field;
  const direction = active ? (params.sortDirection === 'asc' ? 'asc' : 'desc') : undefined;
  if (!onSort) return { title: label };
  return {
    title: label,
    // N17/A9：表头单元格可聚焦，Enter/Space 切换排序；aria-sort 回显当前排序。
    onHeaderCell: () => ({
      'aria-sort': (active ? (direction === 'asc' ? 'ascending' : 'descending') : 'none') as
        | 'ascending'
        | 'descending'
        | 'none',
      'aria-label': copy.sortColumnLabel(label, direction),
      tabIndex: 0,
      style: { cursor: 'pointer' },
      onClick: () => onSort(field),
      onKeyDown: (event: KeyboardEvent<HTMLTableCellElement>) => {
        if (event.key !== 'Enter' && event.key !== ' ') return;
        event.preventDefault();
        onSort(field);
      },
    }),
  };
}

/** 盘点差异：P18 1280 列宽预算、单号完整换行不截断、商品规格；固定列只保留完整性。 */
export function varianceColumns(options: {
  params?: ListParams;
  onSort?: (field: VarianceSortField) => void;
} = {}): ProColumns<ReportCountVarianceRow>[] {
  const params = options.params ?? {};
  const fields = new Map(listFields['report-count-variance'].map((field) => [field.key, field])),
    value = (key: string, row: ReportCountVarianceRow) => {
      const field = fields.get(key);
      return field ? listCellText('report-count-variance', field, row as Record<string, unknown>) : '';
    },
    recordOf = (row: ReportCountVarianceRow) => row as unknown as Record<string, unknown>,
    hidden = (key: string): ProColumns<ReportCountVarianceRow> => {
      const field = fields.get(key)!;
      return {
        title: field.label,
        dataIndex: key,
        key,
        width: Math.min(176, Math.max(64, field.width * 6)),
        align: field.type === 'integer' || field.type === 'tonnes' ? 'right' : undefined,
        hideInTable: true,
      };
    },
    pair = (
      key: string,
      gramKey: string,
      title: string,
      width: number,
      fixed?: 'right',
    ): ProColumns<ReportCountVarianceRow> => ({
      title,
      dataIndex: key,
      key,
      width,
      align: 'right',
      ellipsis: false,
      ...(fixed ? { fixed } : {}),
      render: (_: unknown, row: ReportCountVarianceRow) => stacked(value(key, row), `${value(gramKey, row)} 吨`),
    });
  return [
    {
      ...varianceSortHeader('countDate', fields.get('countDate')!.label, params, options.onSort),
      dataIndex: 'countDate',
      key: 'countDate',
      width: 88,
      // 盘点日期是业务日（YYYY-MM-DD），不按时间戳补 00:00:00，避免 1280 截断。
      // 保留列自定义 render 仍是纯文本：真实截断时才用 antd Tooltip 展示全文（UI-CONSISTENCY T-02）。
      render: (_: unknown, row: ReportCountVarianceRow) => <OverflowText text={row.countDate} />,
    },
    {
      ...varianceSortHeader('documentNo', fields.get('documentNo')!.label, params, options.onSort),
      dataIndex: 'documentNo',
      key: 'documentNo',
      width: 104,
      ellipsis: false,
      render: (_: unknown, row: ReportCountVarianceRow) => {
        const href = varianceDetailHref(row);
        return href ? (
          <Link className="report-cell-wrap" to={href}>
            {row.documentNo}
          </Link>
        ) : (
          <span className="report-cell-wrap">{row.documentNo}</span>
        );
      },
    },
    {
      title: fields.get('countKindLabel')!.label,
      dataIndex: 'countKindLabel',
      key: 'countKindLabel',
      width: 80,
      render: (_: unknown, row: ReportCountVarianceRow) => (
        <OverflowText text={value('countKindLabel', row)} />
      ),
    },
    {
      ...varianceSortHeader('warehouseCode', fields.get('warehouseName')!.label, params, options.onSort),
      dataIndex: 'warehouseName',
      key: 'warehouseName',
      width: 80,
      ellipsis: false,
      render: (_: unknown, row: ReportCountVarianceRow) =>
        stacked(value('warehouseName', row), value('ownerName', row)),
    },
    {
      ...varianceSortHeader('productCode', fields.get('productName')!.label, params, options.onSort),
      dataIndex: 'productName',
      key: 'productName',
      width: 96,
      ellipsis: false,
      render: (_: unknown, row: ReportCountVarianceRow) =>
        productCell(value('productName', row), recordOf(row)),
    },
    pair('bookPackages', 'bookGrams', fields.get('bookPackages')!.label, 80),
    pair('actualPackages', 'actualGrams', fields.get('actualPackages')!.label, 80),
    pair('differencePackages', 'differenceGrams', fields.get('differencePackages')!.label, 80),
    {
      title: fields.get('directionLabel')!.label,
      dataIndex: 'directionLabel',
      key: 'directionLabel',
      width: 80,
    },
    {
      title: fields.get('statusLabel')!.label,
      dataIndex: 'statusLabel',
      key: 'statusLabel',
      width: 80,
    },
    {
      title: fields.get('checkState')!.label,
      dataIndex: 'checkState',
      key: 'checkState',
      width: 80,
      fixed: 'right',
    },
    hidden('ownerName'),
    { ...hidden('productModel'), hideInSetting: true },
    hidden('bookGrams'),
    hidden('actualGrams'),
    hidden('differenceGrams'),
  ];
}

/** 库存流水：列 key 与 `listFields['stock-journal']` 一致，屏幕列名、导出列和 viewToken 同源。 */
export function ledgerColumns(): ProColumns<StockJournalReportRow>[] {
  const fields = new Map(listFields['stock-journal'].map((field) => [field.key, field])),
    value = (key: string, row: StockJournalReportRow) => {
      const field = fields.get(key);
      return field ? listCellText('stock-journal', field, row as Record<string, unknown>) : '';
    },
    hidden = (key: string): ProColumns<StockJournalReportRow> => {
      const field = fields.get(key)!;
      return {
        title: field.label,
        dataIndex: key,
        key,
        width: Math.min(176, Math.max(64, field.width * 6)),
        align: field.type === 'integer' || field.type === 'tonnes' ? 'right' : undefined,
        hideInTable: true,
      };
    },
    pair = (
      key: string,
      gramKey: string,
      title: string,
      width: number,
      fixed?: 'right',
    ): ProColumns<StockJournalReportRow> => ({
      title,
      dataIndex: key,
      key,
      width,
      align: 'right',
      ellipsis: false,
      ...(fixed ? { fixed } : {}),
      render: (_: unknown, row: StockJournalReportRow) =>
        stacked(value(key, row), `${value(gramKey, row)} 吨`),
    });
  return [
    {
      title: fields.get('createdAt')!.label,
      dataIndex: 'createdAt',
      key: 'createdAt',
      width: 156,
      sorter: true,
      render: (_: unknown, row: StockJournalReportRow) => (
        <OverflowText text={value('createdAt', row)} />
      ),
    },
    {
      title: fields.get('typeLabel')!.label,
      dataIndex: 'typeLabel',
      key: 'typeLabel',
      width: 84,
      ellipsis: false,
      render: (_: unknown, row: StockJournalReportRow) =>
        stacked(value('typeLabel', row), value('directionLabel', row)),
    },
    {
      title: fields.get('sourceNo')!.label,
      dataIndex: 'sourceNo',
      key: 'sourceNo',
      width: 132,
      render: (_: unknown, row: StockJournalReportRow) => <OverflowText text={value('sourceNo', row)} />,
    },
    {
      title: fields.get('warehouseName')!.label,
      dataIndex: 'warehouseName',
      key: 'warehouseName',
      width: 104,
      ellipsis: false,
      render: (_: unknown, row: StockJournalReportRow) =>
        stacked(value('warehouseName', row), value('inventoryLayerLabel', row)),
    },
    {
      title: fields.get('productName')!.label,
      dataIndex: 'productName',
      key: 'productName',
      width: 108,
      ellipsis: false,
      render: (_: unknown, row: StockJournalReportRow) =>
        productCell(value('productName', row), row),
    },
    pair('packagesDelta', 'gramsDelta', fields.get('packagesDelta')!.label, 84),
    pair('afterPackages', 'afterGrams', fields.get('afterPackages')!.label, 96, 'right'),
    {
      title: fields.get('checkState')!.label,
      dataIndex: 'checkState',
      key: 'checkState',
      width: 52,
      fixed: 'right',
    },
    hidden('directionLabel'),
    hidden('inventoryLayerLabel'),
    hidden('gramsDelta'),
    hidden('afterGrams'),
    hidden('ownerName'),
  ];
}
