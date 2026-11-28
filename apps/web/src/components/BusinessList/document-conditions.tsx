import { Space, Tag } from 'antd';
import { filterText as text, filterValue } from './filter-text';
import type { ListState } from './use-list-state';
import type { ListParams } from '../../features/web-lists/keys';
import { useOwnerDirectory } from '../owner-filter/owner-select';
import { ownerCodes, ownerLabel } from '../owner-filter/owner-state';

export type DocumentKind = 'inbound' | 'outbound';
const day = (iso: string) => new Date(iso).toLocaleDateString('sv-SE', { timeZone: 'Asia/Shanghai' });
export function conditions(params: ListParams, kind: DocumentKind) {
  const inbound = kind === 'inbound';
  const items: { keys: string[]; label: string; value: string }[] = [];
  if (params.from || params.to) {
    const from = params.from && day(params.from),
      to = params.to && day(params.to);
    items.push({
      keys: ['from', 'to'],
      label: inbound ? text.inboundDate : text.outboundDate,
      value: from && to ? from + ' 至 ' + to : from ? from + text.dateStart : to + text.dateEnd,
    });
  }
  const keys = inbound
    ? [
        'keyword',
        'owner',
        'vehicleNo',
        'quickStatus',
        'billType',
        'status',
        'statusMissing',
        'postingState',
        'warehouse',
        'productCodes',
        'deliveryNo',
        'createdBy',
      ]
    : [
        'keyword',
        'customer',
        'owner',
        'vehicle',
        'billType',
        'status',
        'statusMissing',
        'warehouse',
        'productCodes',
        'createdBy',
      ];
  for (const key of keys) {
    const value = params[key];
    if (value === undefined || (!value.trim() && key !== 'status')) continue;
    let label = text.fields[key] ?? text.rawStatus;
    if (key === 'keyword') label = inbound ? text.inboundKeyword : text.outboundKeyword;
    if (key === 'createdBy') label = inbound ? text.inboundCreator : text.outboundCreator;
    if (inbound && (key === 'status' || key === 'statusMissing')) label = text.rawStatus;
    const product = key === 'productCodes';
    items.push({
      label,
      keys: product ? [key, 'productMode'] : [key],
      value: product
        ? value + '（' + filterValue('productMode', params.productMode || 'any', kind) + '）'
        : filterValue(key === 'quickStatus' ? 'status' : key, value, kind),
    });
  }
  return items;
}

export function DocumentConditions({ state, kind }: { state: ListState; kind: DocumentKind }) {
  const { byCode } = useOwnerDirectory();
  const items = conditions(state.params, kind);
  if (!items.length) return null;
  return (
    <Space wrap role="group" aria-label={text.applied}>
      {items.map(({ keys, label, value }) => (
        <Tag
          key={keys[0]}
          closable={{ 'aria-label': text.remove(label) }}
          onClose={() => {
            const next = { ...state.params };
            keys.forEach((key) => delete next[key]);
            state.searchFor(next);
          }}
        >
          {`${label}：${keys[0] === 'owner' ? ownerLabel(ownerCodes({ owner: state.params.owner }), byCode) : value}`}
        </Tag>
      ))}
    </Space>
  );
}
