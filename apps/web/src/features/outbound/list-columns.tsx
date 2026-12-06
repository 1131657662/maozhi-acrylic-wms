import { Tag } from 'antd';
import { dateCorrectionCopy as dateText, DATE_CORRECTION_UI } from '../date-corrections/copy';
import { documentExtraCopy } from '@wms/contracts';
import type { ProColumns } from '@ant-design/pro-components';
import { billTypeText, tonnes, type WebOutboundRow } from '@wms/contracts';
import { StatusTag } from '../../components/StatusTag';
import { ListDetailLink } from '../../components/BusinessList/navigation';
import { formatTime } from '../../lib/format-time';
import { OutboundRowActions } from './list-actions';
import { outboundListCopy as text } from './list-copy';
import { outboundDetailPath } from './list-route';
import { QuantitySortMenu } from './quantity-sort-menu';
import { matchedSummary } from '../../components/BusinessList/matched-lines';
import { COLUMN_WIDTH } from '../../components/BusinessList/column-settings';
import { rowNumberColumn } from '../../components/BusinessList/row-number-column';
import { p51Copy } from './p5-1/copy';
import type { TripHint } from './p5-1/list-hints';

type PackageField = 'plannedPackages' | 'actualPackages' | 'remainingPackages';
type WeightField = 'plannedWeightGrams' | 'actualWeightGrams' | 'remainingWeightGrams';
function quantityColumn(label: string, packages: PackageField, weight: WeightField): ProColumns<WebOutboundRow> {
  return {
    title: label,
    dataIndex: packages,
    width: 100,
    align: 'right',
    ...(packages !== 'remainingPackages'
      ? {
          title: (_column, type) =>
            type === 'table' ? <QuantitySortMenu label={label} packages={packages} weight={weight} /> : label,
        }
      : {}),
    render: (_, row) => (
      <span className="outbound-quantity">
        <span>{row[packages]} 包</span>
        <span>{tonnes(row[weight])} 吨</span>
      </span>
    ),
  };
}

const tripHintText: Record<TripHint, string> = {
  loading: p51Copy.tripChipLoading,
  weight_pending: p51Copy.tripChipWeightPending,
  cancelled: p51Copy.tripChipCancelled,
};
const tripHintColor: Record<TripHint, string> = {
  loading: 'processing',
  weight_pending: 'warning',
  cancelled: 'default',
};

export const outboundColumns = (
  offset: number,
  tripHints: Map<string, TripHint> = new Map(),
): ProColumns<WebOutboundRow>[] => [
  {
    title: '出库单号',
    dataIndex: 'orderNo',
    width: 220,
    fixed: 'left',
    sorter: true,
    disable: { checkbox: true },
    render: (_, row) => (
      <span className="outbound-number">
        <ListDetailLink to={outboundDetailPath(row)}>{row.orderNo}</ListDetailLink>
        {row.historyReadOnly && !['audited', 'submit'].includes(row.status) && <Tag>{text.history}</Tag>}
      </span>
    ),
  },
  rowNumberColumn(offset),
  { title: text.customer, dataIndex: 'customerName', width: 120, ellipsis: { showTitle: false }, sorter: true },
  quantityColumn(text.planned, 'plannedPackages', 'plannedWeightGrams'),
  quantityColumn(text.shipped, 'actualPackages', 'actualWeightGrams'),
  quantityColumn(text.remaining, 'remainingPackages', 'remainingWeightGrams'),
  { title: '仓库', dataIndex: 'warehouseName', width: 140, ellipsis: { showTitle: false }, sorter: true },
  {
    title: dateText.title,
    dataIndex: 'effectiveBusinessDate',
    width: DATE_CORRECTION_UI.dateWidth,
    render: (_, row) => row.effectiveBusinessDate ?? dateText.unknown,
  },
  {
    title: documentExtraCopy.billType,
    dataIndex: 'billType',
    width: 130,
    render: (_, row) => billTypeText('outbound', row.billType),
  },
  {
    title: '商品反查',
    dataIndex: 'matchedSummary',
    key: 'matchedSummary',
    width: 300,
    hideInSetting: true,
    render: (_, row) => <span data-testid="matched-summary">{matchedSummary(row.matchedLines)}</span>,
  },
  {
    title: '状态',
    dataIndex: 'status',
    width: 112,
    minWidth: COLUMN_WIDTH.statusMin,
    fixed: 'right',
    ellipsis: false,
    onCell: () => ({ style: { whiteSpace: 'nowrap' } }),
    onHeaderCell: () => ({ style: { whiteSpace: 'nowrap' } }),
    // 趟次提示来自列表行之外的查询，同一行对象也要随提示更新。
    shouldCellUpdate: () => true,
    render: (_, row) => {
      const hint = tripHints.get(row.id);
      return (
        <span className="outbound-status-cell">
          <StatusTag status={row.status} />
          {hint && (
            <Tag color={tripHintColor[hint]} data-testid={`trip-hint-${row.id}`}>
              {tripHintText[hint]}
            </Tag>
          )}
        </span>
      );
    },
  },
  { title: '车牌', dataIndex: 'vehicleNo', width: 140, ellipsis: { showTitle: false }, sorter: true },
  {
    title: '建单时间',
    dataIndex: 'createdAt',
    width: 180,
    sorter: true,
    render: (_, row) => formatTime(row.createdAt),
  },
  { title: text.createdBy, dataIndex: 'createdBy', width: 120 },
  { title: '货主', dataIndex: 'ownerName', width: 140, ellipsis: { showTitle: false } },
  {
    title: '操作',
    valueType: 'option',
    key: 'action',
    width: 120,
    fixed: 'right',
    disable: { checkbox: true },
    render: (_, row) => <OutboundRowActions row={row} />,
  },
];
