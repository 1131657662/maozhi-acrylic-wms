import { Tag, Tooltip } from 'antd';
import type { WebInboundRow } from '@wms/contracts';
import { StatusTag } from '../../components/StatusTag';
import { StatusTabs } from '../../components/BusinessList/status-tabs';
import type { ListState } from '../../components/BusinessList/use-list-state';
import { inboundListCopy as text, inboundStatusChoices as choices } from './list-copy';

type Label = { text: string; hint: string };

const history: Label = { text: '历史', hint: '历史单据，保留原始记录供核对。' };
const unknown: Label = { text: '未识别', hint: '原始状态未记录或无法识别，请核对原始单据。' };
const original = new Map<string, Label>([
  ['pending', { text: '待入库确认', hint: '入库单已登记，等待核对并确认入库。' }],
  ['confirmed', { text: '已入账', hint: '入库单已确认，已登记入库流水。' }],
  ['voided', { text: '已作废', hint: '入库单在确认入账前已作废。' }],
  ['cancelled', { text: '已撤销', hint: '已入账的入库单已办理撤销。' }],
  ['audited', history],
  ['submit', history],
]);
const posting: Record<WebInboundRow['postingState'], Label> = {
  pending: { text: '待确认入账', hint: '等待确认入账，当前尚未计入库存。' },
  confirmed: { text: '已确认入账', hint: '已确认入账，入库数量已计入库存。' },
  voided: { text: '未入账', hint: '单据已作废，入库数量未计入库存。' },
  reversed: { text: '已撤销', hint: '已撤销入账，原入库的库存影响已冲回。' },
  legacy: { text: '历史记录', hint: '历史入库记录，仅供只读核对。' },
};

export function InboundOriginalStatus({
  status,
  accessible,
}: Pick<WebInboundRow, 'status'> & { accessible?: boolean }) {
  const label = original.get(status ?? '');
  return (
    <Tooltip title={(label ?? unknown).hint} trigger={['hover', 'focus']}>
      <span tabIndex={0} aria-label={accessible ? '原始状态：' + (label ?? unknown).text : undefined}>
        <StatusTag kind="inbound" status={label ? status : null} label={(label ?? unknown).text} showIcon />
      </span>
    </Tooltip>
  );
}

export function InboundPostingStatus({
  postingState,
  accessible,
}: Pick<WebInboundRow, 'postingState'> & { accessible?: boolean }) {
  const label = posting[postingState];
  return (
    <Tooltip title={label.hint} trigger={['hover', 'focus']}>
      <Tag tabIndex={0} aria-label={accessible ? '入账状态：' + label.text : undefined}>
        {label.text}
      </Tag>
    </Tooltip>
  );
}

/** P8-L：状态 tabs + 计数；计数来自列表 statusCounts，切换写 quickStatus，不新增确认动作。 */
export function InboundStatusTabs({
  state,
  counts,
  allCount,
}: {
  state: ListState;
  counts?: Record<string, number> | null;
  allCount?: number | null;
}) {
  const active = state.params.quickStatus ?? '';
  const total = counts ? Object.values(counts).reduce((sum, value) => sum + value, 0) : undefined;
  return (
    <StatusTabs
      ariaLabel={text.statusTabs}
      choices={choices}
      active={active}
      counts={counts}
      total={total}
      allCount={allCount}
      onChange={(value) => {
        const next = { ...state.params };
        if (value) next.quickStatus = value;
        else delete next.quickStatus;
        state.searchFor(next);
      }}
    />
  );
}
