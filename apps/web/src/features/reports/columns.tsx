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
import { OverflowText } from '../../components/OverflowText';
import { Link } from '@umijs/max';
import type { ListParams } from '../web-lists/keys';
import { rowDrilldown, varianceDetailHref } from './drilldown';
import { reportInteractionCopy as copy } from './interaction-copy';
import { reportPageCopy } from './report-page-copy';

function fixedSide(kind: ReportKind, key: string, index: number): 'left' | 'right' | undefined {
  if (index === 0) return 'left';
  // 收发存：期末/差额/完整性固定在右侧，默认可见，不依赖横向滚动（REPORTS_PAGE_SPEC §0.4）。
  if (kind === 'report-stock-summary')
    return ['closingGrams', 'differenceGrams', 'checkState'].includes(key) ? 'right' : undefined;
  const measures = kind === 'report-details' ? ['packages', 'weightGrams'] : ['inboundGrams', 'outboundGrams'];
  return key === 'checkState' || measures.includes(key) ? 'right' : undefined;
}
export function reportColumns<Row>(kind: ReportKind, params: ListParams = {}): ProColumns<Row>[] {
  return listFields[kind].map((f, i) => ({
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
    align: f.type === 'integer' || f.type === 'tonnes' ? 'right' : undefined,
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
  const base = reportColumns<ReportCountVarianceRow>('report-count-variance'),
    byKey = new Map(base.map((column) => [String(column.dataIndex), column])),
    widths: Record<string, number> = {
      countDate: 104,
      documentNo: 142,
      countKindLabel: 76,
      warehouseName: 104,
      ownerName: 88,
      productName: 132,
      bookPackages: 76,
      bookGrams: 88,
      actualPackages: 76,
      actualGrams: 88,
      differencePackages: 76,
      differenceGrams: 88,
      directionLabel: 76,
      statusLabel: 76,
      confirmedBy: 88,
      confirmedAt: 148,
      checkState: 88,
    },
    order = [
      'countDate',
      'documentNo',
      'countKindLabel',
      'warehouseName',
      'ownerName',
      'productName',
      'bookPackages',
      'bookGrams',
      'actualPackages',
      'actualGrams',
      'differencePackages',
      'differenceGrams',
      'directionLabel',
      'statusLabel',
      'confirmedBy',
      'confirmedAt',
      'checkState',
    ],
    columns: ProColumns<ReportCountVarianceRow>[] = [];
  for (const key of order) {
    const column = byKey.get(key);
    if (!column) continue;
    const sized = { ...column, width: widths[key] ?? column.width };
    if (key === 'documentNo') {
      columns.push({
        ...sized,
        render: (_: unknown, row: ReportCountVarianceRow) => {
          const href = varianceDetailHref(row);
          return href ? (
            <OverflowText text={row.documentNo} link={<Link to={href} />} />
          ) : (
            <OverflowText text={row.documentNo} />
          );
        },
      });
      continue;
    }
    // 合同把这些审核列默认隐藏；盘点差异表按 §0.8 需要首屏可见，固定可见但不改契约。
    if (key === 'confirmedBy' || key === 'confirmedAt') {
      columns.push({ ...sized, disable: { checkbox: true } });
      continue;
    }
    columns.push(sized);
  }
  return [
    ...columns,
    ...base.filter(
      (column) => !order.includes(String(column.dataIndex)) && String(column.dataIndex) !== 'reasons',
    ),
  ];
}

/** 库存流水：列 key 与 `listFields['stock-journal']` 一致，屏幕列名、导出列和 viewToken 同源。 */
export function ledgerColumns(): ProColumns<StockJournalReportRow>[] {
  const fields = new Map(listFields['stock-journal'].map((field) => [field.key, field])),
    widths: Record<string, number> = {
      createdAt: 150,
      typeLabel: 88,
      directionLabel: 60,
      sourceNo: 130,
      warehouseName: 112,
      inventoryLayerLabel: 78,
      productName: 132,
      packagesDelta: 92,
      gramsDelta: 96,
      afterPackages: 92,
      afterGrams: 96,
      checkState: 88,
    },
    keys = [
      'createdAt',
      'typeLabel',
      'directionLabel',
      'sourceNo',
      'warehouseName',
      'inventoryLayerLabel',
      'productName',
      'packagesDelta',
      'gramsDelta',
      'afterPackages',
      'afterGrams',
      'checkState',
    ];
  return keys.flatMap((key) => {
    const field = fields.get(key);
    if (!field) return [];
    return [
      {
        title: field.label,
        dataIndex: key,
        key,
        width: widths[key] ?? Math.min(176, Math.max(84, field.width * 6)),
        align: field.type === 'integer' || field.type === 'tonnes' ? 'right' : undefined,
        sorter: key === 'createdAt',
        fixed: key === 'checkState' ? 'right' : undefined,
        ellipsis: { showTitle: false },
      } satisfies ProColumns<StockJournalReportRow>,
    ];
  });
}
