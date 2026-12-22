import { dateCorrectionCopy as dateText, DATE_CORRECTION_UI } from '../date-corrections/copy';
import { documentExtraCopy } from '@wms/contracts';
import type { ProColumns } from '@ant-design/pro-components';
import { billTypeText, tonnes, type WebInboundRow } from '@wms/contracts';
import { Tag } from 'antd';
import { InboundRowActions } from './list-actions';
import { inboundListCopy as text } from './list-copy';
import { InboundOriginalStatus, InboundPostingStatus } from './list-status';
import { OverflowText } from '../../components/OverflowText';
import { ListDetailLink } from '../../components/BusinessList/navigation';
import { formatTime } from '../../lib/format-time';
import { matchedSummary } from '../../components/BusinessList/matched-lines';
import { COLUMN_WIDTH } from '../../components/BusinessList/column-settings';
import { rowNumberColumn } from '../../components/BusinessList/row-number-column';

/** P8-L：列表时间列统一完整年份 `YYYY-MM-DD HH:mm`；详情/审计可到秒。 */
const listMinute = (iso: string) => formatTime(iso).slice(0, 16);

/**
 * P8-L 默认列序：复选框 → 序号 → 单号（三者连续左固定，序号 48px）；
 * 中间保留全部细列并把登记时间前置；原始/入账状态与操作右固定。列显隐/拖宽/重排/持久化语义不变。
 */
export const inboundColumns = (offset: number): ProColumns<WebInboundRow>[] => [
  rowNumberColumn(offset),
  {
    title: '入库单号',
    dataIndex: 'receiptNo',
    width: 220,
    fixed: 'left',
    sorter: true,
    disable: { checkbox: true },
    render: (_, row) => {
      const link = <ListDetailLink to={'/inbound/' + row.id}>{row.receiptNo}</ListDetailLink>;
      if (row.postingState !== 'legacy') return link;
      return (
        <span className="inbound-receipt-label">
          {link}
          <Tag>{text.historyBadge}</Tag>
        </span>
      );
    },
  },
  {
    title: '登记时间',
    dataIndex: 'createdAt',
    // R2 F23：非锁定列宽收窄，减少窄屏右侧固定列对关键数量/重量列的遮挡（既有固定列宽保持不变）。
    width: 160,
    sorter: true,
    // 保留列自定义 render 仍是纯文本：真实截断时才用 antd Tooltip 展示全文（UI-CONSISTENCY T-02）。
    render: (_, row) => <OverflowText text={listMinute(row.createdAt)} />,
  },
  { title: '包数', dataIndex: 'packages', sorter: true, width: 100, align: 'right' },
  {
    title: '总重量（吨）',
    dataIndex: 'weightGrams',
    sorter: true,
    width: 120,
    align: 'right',
    render: (_, row) => tonnes(row.weightGrams),
  },
  { title: '货主', dataIndex: 'ownerName', width: 160, ellipsis: { showTitle: false }, sorter: true },
  { title: '仓库', dataIndex: 'warehouseName', width: 140, ellipsis: { showTitle: false }, sorter: true },
  {
    title: '车号',
    dataIndex: 'vehicleNo',
    width: 140,
    ellipsis: { showTitle: false },
    render: (_, row) => row.vehicleNo || text.missingVehicle,
  },
  {
    title: documentExtraCopy.containerNo,
    dataIndex: 'containerNo',
    width: 160,
    ellipsis: { showTitle: false },
  },
  {
    title: documentExtraCopy.billType,
    dataIndex: 'billType',
    width: 130,
    render: (_, row) => billTypeText('inbound', row.billType),
  },
  {
    title: '商品明细',
    dataIndex: 'products',
    width: 220,
    ellipsis: { showTitle: false },
    render: (_, row) => row.products.join('；') || '无有效明细',
  },
  {
    title: '商品反查',
    dataIndex: 'matchedSummary',
    key: 'matchedSummary',
    width: 300,
    hideInSetting: true,
    render: (_, row) => (
      <div data-testid="matched-summary">
        <OverflowText text={matchedSummary(row.matchedLines)} />
      </div>
    ),
  },
  { title: '随货单号', dataIndex: 'deliveryNo', width: 160, hideInTable: true },
  { title: '登记人', dataIndex: 'createdBy', width: 120, hideInTable: true },
  {
    title: dateText.title,
    dataIndex: 'effectiveBusinessDate',
    width: DATE_CORRECTION_UI.dateWidth,
    render: (_, row) => row.effectiveBusinessDate ?? dateText.unknown,
  },
  {
    title: '原始状态',
    dataIndex: 'status',
    width: 120,
    minWidth: COLUMN_WIDTH.statusMin,
    fixed: 'right',
    ellipsis: false,
    onCell: () => ({ style: { whiteSpace: 'nowrap' } }),
    onHeaderCell: () => ({ style: { whiteSpace: 'nowrap' } }),
    render: (_, row) => <InboundOriginalStatus status={row.status} />,
  },
  {
    title: '入账状态',
    dataIndex: 'postingState',
    width: 120,
    minWidth: COLUMN_WIDTH.statusMin,
    fixed: 'right',
    ellipsis: false,
    onCell: () => ({ style: { whiteSpace: 'nowrap' } }),
    onHeaderCell: () => ({ style: { whiteSpace: 'nowrap' } }),
    render: (_, row) => <InboundPostingStatus postingState={row.postingState} />,
  },
  {
    title: '操作',
    valueType: 'option',
    key: 'action',
    width: 150,
    fixed: 'right',
    disable: { checkbox: true },
    render: (_, row) => <InboundRowActions row={row} />,
  },
];
