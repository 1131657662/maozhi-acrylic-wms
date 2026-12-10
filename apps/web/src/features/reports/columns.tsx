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
import { Tooltip, Typography } from 'antd';
import { OverflowText } from '../../components/OverflowText';
import { Link } from '@umijs/max';
import type { ListParams } from '../web-lists/keys';
import { rowDrilldown, varianceDetailHref } from './drilldown';
import { reportInteractionCopy as copy } from './interaction-copy';
import { reportPageCopy } from './report-page-copy';

const { Text } = Typography;

function stacked(primary: string, secondary: string, unit?: string) {
  return (
    <span style={{ display: 'grid', gap: 0 }}>
      <span>{primary}</span>
      <Text type="secondary">
        {secondary}
        {unit ? ` ${unit}` : ''}
      </Text>
    </span>
  );
}

function fixedSide(kind: ReportKind, key: string, index: number): 'left' | 'right' | undefined {
  if (index === 0) return 'left';
  // 收发存：期末/差额/完整性固定在右侧，默认可见，不依赖横向滚动（REPORTS_PAGE_SPEC §0.4）。
  if (kind === 'report-stock-summary')
    return ['closingGrams', 'differenceGrams', 'checkState'].includes(key) ? 'right' : undefined;
  const measures = kind === 'report-details' ? ['packages', 'weightGrams'] : ['inboundGrams', 'outboundGrams'];
  return key === 'checkState' || measures.includes(key) ? 'right' : undefined;
}
export function reportColumns<Row>(kind: ReportKind, params: ListParams = {}): ProColumns<Row>[] {
  const fields = new Map(listFields[kind].map((field) => [field.key, field]));
  const columns: ProColumns<Row>[] = listFields[kind].map((f, i) => ({
    title: f.label,
    dataIndex: f.key,
    key: f.key,
    width:
      (
        {
          warehouseName: 92,
          productName: 124,
          postedAt: 168,
          directionLabel: 72,
          orderNo: 150,
          operationLabel: 88,
          ownerName: 84,
          id: 80,
          packages: 80,
          weightGrams: 104,
          period: 88,
          openingGrams: 92,
          inboundGrams: 92,
          outboundGrams: 92,
          adjustmentGrams: 92,
          otherMovementGrams: 108,
          closingGrams: 92,
          differenceGrams: 92,
          checkState: 92,
        } as Record<string, number>
      )[f.key] ?? Math.min(288, Math.max(112, f.width * 6)),
    fixed: fixedSide(kind, f.key, i),
    hideInSetting: i === 0,
    sorter: ['postedAt', 'period', 'productCode', 'warehouseCode'].includes(f.key),
    align: f.type === 'integer' || f.type === 'tonnes' ? ('right' as const) : undefined,
    render: (_, row) => {
      const record = row as Record<string, unknown>,
        text = listCellText(kind, f, record);
      const drillColumn =
        kind === 'report-details'
          ? 'orderNo'
          : kind === 'report-monthly' || kind === 'report-stock-summary'
            ? 'period'
            : 'productName';
      if (f.key === drillColumn) {
        const href = rowDrilldown(kind, params, record);
        if (href) return <OverflowText text={text} link={<Link to={href} />} />;
        if (kind === 'report-details' && f.key === 'orderNo')
          return <OverflowText text={text === '-' ? copy.unlinkedOrder : text} />;
        if (kind === 'report-aging')
          return (
            <Tooltip title={copy.historicalStock} trigger={['hover', 'focus']}>
              <span aria-disabled="true" tabIndex={0}>
                {text}
              </span>
            </Tooltip>
          );
      }
      return <OverflowText text={text} />;
    },
  }));
  if (kind !== 'report-details' && kind !== 'report-stock-summary') return columns;
  // 仓库/货主合并为双行，货主列进列设置（F-02），避免 1440 默认列过宽。
  const owner = columns.find((column) => column.dataIndex === 'ownerName');
  return columns
    .filter((column) => column.dataIndex !== 'ownerName')
    .map((column) =>
      column.dataIndex === 'warehouseName'
        ? {
            ...column,
            width: kind === 'report-details' ? 120 : 128,
            ellipsis: false,
            render: (_: unknown, row: Row) => {
              const record = row as Record<string, unknown>,
                warehouse = fields.get('warehouseName'),
                ownerField = fields.get('ownerName');
              return stacked(
                warehouse ? listCellText(kind, warehouse, record) : '',
                ownerField ? listCellText(kind, ownerField, record) : '',
              );
            },
          }
        : column,
    )
    .concat(owner ? [{ ...owner, hideInTable: true } as ProColumns<Row>] : []);
}

/** 库存库龄：按 §0.6 固定首屏列顺序；截止库存/覆盖率默认可见（合同字段默认隐藏，不改契约）。 */
export function agingColumns(params: ListParams = {}): ProColumns<ReportAgingRow>[] {
  const base = reportColumns<ReportAgingRow>('report-aging', params),
    byKey = new Map(base.map((column) => [String(column.dataIndex), column])),
    widths: Record<string, number> = {
      warehouseName: 92,
      productName: 124,
      closingGrams: 112,
      age0To30Grams: 82,
      age31To90Grams: 82,
      age91To180Grams: 82,
      age181To365Grams: 82,
      ageOver365Grams: 82,
      unagedGrams: 96,
      coverage: 112,
      checkState: 92,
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
    columns = order.flatMap((key) => {
      const column = byKey.get(key);
      if (!column) return [];
      // 这两个合同字段在报表默认列里是隐藏的；库龄页将它们作为核心结论列固定可见，其余列仍可自由切换。
      const sized = { ...column, width: widths[key] ?? column.width };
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

function turnoverStatus(row: ReportTurnoverRow): string {
  if (row.checkState === '不可验证') return reportPageCopy.turnoverStatusUnverifiable;
  if (row.netOutboundGrams === null && row.turns === null) return reportPageCopy.turnoverStatusUnverifiable;
  if (row.netOutboundGrams === 0) return reportPageCopy.turnoverStatusNoOutbound;
  if (row.turns === null) return reportPageCopy.turnoverStatusNotApplicable;
  return reportPageCopy.turnoverStatusNormal;
}

/** 周转率：§0.7 表列固定为仓库、商品、净出库、平均库存、次数、天数、状态、完整性。 */
export function turnoverColumns(params: ListParams = {}): ProColumns<ReportTurnoverRow>[] {
  const base = reportColumns<ReportTurnoverRow>('report-turnover', params),
    byKey = new Map(base.map((column) => [String(column.dataIndex), column])),
    widths: Record<string, number> = {
      warehouseName: 96,
      productName: 132,
      netOutboundGrams: 104,
      averageInventory: 112,
      turns: 92,
      turnoverDays: 92,
      status: 92,
      checkState: 92,
    },
    titles: Record<string, string> = {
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
      'checkState',
    ],
    columns: ProColumns<ReportTurnoverRow>[] = [];
  for (const key of order) {
    if (key === 'status') {
      columns.push({
        title: '状态',
        dataIndex: 'status',
        key: 'status',
        width: widths[key],
        render: (_: unknown, row: ReportTurnoverRow) => <OverflowText text={turnoverStatus(row)} />,
      });
      continue;
    }
    const column = byKey.get(key);
    if (column)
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
        !['formula', 'adjustmentSummary', 'reasons'].includes(String(column.dataIndex)),
    ),
  ];
}

/** 盘点差异：§0.8 表列；行跳对应盘点详情，确认人/时间默认可见（未确认显示「—」）。 */
export function varianceColumns(): ProColumns<ReportCountVarianceRow>[] {
  const fields = new Map(listFields['report-count-variance'].map((field) => [field.key, field])),
    value = (key: string, row: ReportCountVarianceRow) => {
      const field = fields.get(key);
      return field ? listCellText('report-count-variance', field, row as Record<string, unknown>) : '';
    },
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
      render: (_: unknown, row: ReportCountVarianceRow) =>
        stacked(value(key, row), value(gramKey, row), '吨'),
    });
  return [
    {
      title: fields.get('countDate')!.label,
      dataIndex: 'countDate',
      key: 'countDate',
      width: 92,
      sorter: true,
      render: (_: unknown, row: ReportCountVarianceRow) => value('countDate', row),
    },
    {
      title: fields.get('documentNo')!.label,
      dataIndex: 'documentNo',
      key: 'documentNo',
      width: 120,
      render: (_: unknown, row: ReportCountVarianceRow) => {
        const href = varianceDetailHref(row);
        return href ? (
          <OverflowText text={row.documentNo} link={<Link to={href} />} />
        ) : (
          <OverflowText text={row.documentNo} />
        );
      },
    },
    { title: fields.get('countKindLabel')!.label, dataIndex: 'countKindLabel', key: 'countKindLabel', width: 58 },
    {
      title: fields.get('warehouseName')!.label,
      dataIndex: 'warehouseName',
      key: 'warehouseName',
      width: 116,
      ellipsis: false,
      render: (_: unknown, row: ReportCountVarianceRow) =>
        stacked(value('warehouseName', row), value('ownerName', row)),
    },
    {
      title: fields.get('productName')!.label,
      dataIndex: 'productName',
      key: 'productName',
      width: 112,
      render: (_: unknown, row: ReportCountVarianceRow) => <OverflowText text={value('productName', row)} />,
    },
    pair('bookPackages', 'bookGrams', fields.get('bookPackages')!.label, 84),
    pair('actualPackages', 'actualGrams', fields.get('actualPackages')!.label, 84),
    pair('differencePackages', 'differenceGrams', fields.get('differencePackages')!.label, 84, 'right'),
    {
      title: fields.get('directionLabel')!.label,
      dataIndex: 'directionLabel',
      key: 'directionLabel',
      width: 62,
      fixed: 'right',
    },
    {
      title: fields.get('statusLabel')!.label,
      dataIndex: 'statusLabel',
      key: 'statusLabel',
      width: 62,
      fixed: 'right',
    },
    {
      title: fields.get('checkState')!.label,
      dataIndex: 'checkState',
      key: 'checkState',
      width: 72,
      fixed: 'right',
    },
    hidden('ownerName'),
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
        stacked(value(key, row), value(gramKey, row), '吨'),
    });
  return [
    {
      title: fields.get('createdAt')!.label,
      dataIndex: 'createdAt',
      key: 'createdAt',
      width: 132,
      sorter: true,
      render: (_: unknown, row: StockJournalReportRow) => value('createdAt', row),
    },
    {
      title: fields.get('typeLabel')!.label,
      dataIndex: 'typeLabel',
      key: 'typeLabel',
      width: 96,
      ellipsis: false,
      render: (_: unknown, row: StockJournalReportRow) =>
        stacked(value('typeLabel', row), value('directionLabel', row)),
    },
    {
      title: fields.get('sourceNo')!.label,
      dataIndex: 'sourceNo',
      key: 'sourceNo',
      width: 118,
      render: (_: unknown, row: StockJournalReportRow) => <OverflowText text={value('sourceNo', row)} />,
    },
    {
      title: fields.get('warehouseName')!.label,
      dataIndex: 'warehouseName',
      key: 'warehouseName',
      width: 108,
      ellipsis: false,
      render: (_: unknown, row: StockJournalReportRow) =>
        stacked(value('warehouseName', row), value('inventoryLayerLabel', row)),
    },
    {
      title: fields.get('productName')!.label,
      dataIndex: 'productName',
      key: 'productName',
      width: 120,
      render: (_: unknown, row: StockJournalReportRow) => <OverflowText text={value('productName', row)} />,
    },
    pair('packagesDelta', 'gramsDelta', fields.get('packagesDelta')!.label, 94),
    pair('afterPackages', 'afterGrams', fields.get('afterPackages')!.label, 94, 'right'),
    {
      title: fields.get('checkState')!.label,
      dataIndex: 'checkState',
      key: 'checkState',
      width: 76,
      fixed: 'right',
    },
    hidden('directionLabel'),
    hidden('inventoryLayerLabel'),
    hidden('gramsDelta'),
    hidden('afterGrams'),
    hidden('ownerName'),
  ];
}
