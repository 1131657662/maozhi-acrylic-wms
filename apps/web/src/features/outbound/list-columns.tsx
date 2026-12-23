import { Tag, Tooltip } from 'antd';
import { WarningOutlined } from '@ant-design/icons';
import { dateCorrectionCopy as dateText, DATE_CORRECTION_UI } from '../date-corrections/copy';
import { documentExtraCopy } from '@wms/contracts';
import type { ProColumns } from '@ant-design/pro-components';
import { billTypeText, knownStatus, tonnes, type WebOutboundRow } from '@wms/contracts';
import { StatusTag } from '../../components/StatusTag';
import { OverflowText } from '../../components/OverflowText';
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
import type { ListState } from '../../components/BusinessList/use-list-state';
import { OutboundTripSummary } from './trip-summary';
import { BusinessDateValue } from './business-date';

type PackageField = 'plannedPackages' | 'actualPackages' | 'remainingPackages';
type WeightField = 'plannedWeightGrams' | 'actualWeightGrams' | 'remainingWeightGrams';
function quantityColumn(
  label: string,
  packages: PackageField,
  weight: WeightField,
  getState?: () => ListState,
): ProColumns<WebOutboundRow> {
  return {
    title: label,
    dataIndex: packages,
    width: 100,
    align: 'right',
    ...(packages !== 'remainingPackages'
        ? {
            title: (_column, type) =>
            type === 'table' && getState ? (
              <QuantitySortMenu label={label} packages={packages} weight={weight} state={getState()} />
            ) : (
              label
            ),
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
const unknownStatusHint = '状态未记录或无法识别，不能发货，请核对原始单据';

/**
 * P8-L/P8W-4：null/空状态与“非空但不识别”都给 warning + 原因；
 * 计数仍只由服务端 statusMissing=1 提供，非空未识别不并入计数。
 */
function OutboundStatusCell({ row, hint }: { row: WebOutboundRow; hint?: TripHint }) {
  const missing = row.status == null || row.status === '';
  const unknown = missing || !knownStatus(row.status, 'outbound');
  return (
    <span className="outbound-status-cell">
      <Tooltip title={unknown ? unknownStatusHint : undefined} trigger={['hover', 'focus']}>
        <span tabIndex={unknown ? 0 : undefined} aria-label={unknown ? `未识别状态：${unknownStatusHint}` : undefined}>
          <StatusTag status={row.status} />
          {unknown && <WarningOutlined className="outbound-status-warning" aria-hidden />}
        </span>
      </Tooltip>
      {hint && (
        <Tag color={tripHintColor[hint]} data-testid={`trip-hint-${row.id}`}>
          {tripHintText[hint]}
        </Tag>
      )}
    </span>
  );
}

/** P8-L：列表时间列统一完整年份 `YYYY-MM-DD HH:mm`；详情/审计可到秒。 */
const listMinute = (iso: string) => formatTime(iso).slice(0, 16);

/**
 * P8-L 默认列序：复选框 → 序号 → 单号（三者连续左固定，序号 48px）；
 * 客户/建单时间/三组数量/仓库/业务日期/单据类型/车号/货主保持独立细列；状态与操作右固定。
 */
export const outboundColumns = (
  offset: number,
  tripHints: Map<string, TripHint> = new Map(),
  /** 页面唯一状态源（延迟读取，保持列定义引用稳定）：数量列排序写 URL 并退出默认态。 */
  getState?: () => ListState,
): ProColumns<WebOutboundRow>[] => [
  rowNumberColumn(offset),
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
  // R2 F23：非锁定列（客户/建单时间）小幅收窄，让窄屏初始视口尽量读出已发数量；固定列宽保持不变。
  { title: text.customer, dataIndex: 'customerName', width: 112, ellipsis: { showTitle: false }, sorter: true },
  {
    title: '建单时间',
    dataIndex: 'createdAt',
    width: 160,
    sorter: true,
    // 保留列自定义 render 仍是纯文本：真实截断时才用 antd Tooltip 展示全文（UI-CONSISTENCY T-02）。
    render: (_, row) => <OverflowText text={listMinute(row.createdAt)} />,
  },
  quantityColumn(text.planned, 'plannedPackages', 'plannedWeightGrams', getState),
  quantityColumn(text.shipped, 'actualPackages', 'actualWeightGrams', getState),
  quantityColumn(text.remaining, 'remainingPackages', 'remainingWeightGrams', getState),
  { title: '仓库', dataIndex: 'warehouseName', width: 140, ellipsis: { showTitle: false }, sorter: true },
  {
    title: dateText.title,
    dataIndex: 'effectiveBusinessDate',
    width: DATE_CORRECTION_UI.dateWidth,
    render: (_, row) => (
      <BusinessDateValue
        effective={row.effectiveBusinessDate}
        original={row.businessDate}
        testId={`outbound-row-date-${row.id}`}
      />
    ),
  },
  {
    title: documentExtraCopy.billType,
    dataIndex: 'billType',
    width: 130,
    render: (_, row) => billTypeText('outbound', row.billType),
  },
  {
    title: '车号',
    dataIndex: 'vehicleNo',
    width: 140,
    ellipsis: { showTitle: false },
    sorter: true,
    render: (_, row) => <OutboundTripSummary row={row} field="vehicleNo" />,
  },
  {
    title: documentExtraCopy.containerNo,
    dataIndex: 'containerNo',
    width: 160,
    ellipsis: { showTitle: false },
    render: (_, row) => <OutboundTripSummary row={row} field="containerNo" />,
  },
  { title: '货主', dataIndex: 'ownerName', width: 140, ellipsis: { showTitle: false } },
  {
    title: '商品反查',
    dataIndex: 'matchedSummary',
    key: 'matchedSummary',
    width: 300,
    hideInSetting: true,
    render: (_, row) => (
      <span data-testid="matched-summary">
        <OverflowText text={matchedSummary(row.matchedLines)} />
      </span>
    ),
  },
  { title: text.createdBy, dataIndex: 'createdBy', width: 120, hideInTable: true },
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
    render: (_, row) => <OutboundStatusCell row={row} hint={tripHints.get(row.id)} />,
  },
  {
    title: '操作',
    valueType: 'option',
    key: 'action',
    width: 150,
    fixed: 'right',
    disable: { checkbox: true },
    render: (_, row) => <OutboundRowActions row={row} />,
  },
];
