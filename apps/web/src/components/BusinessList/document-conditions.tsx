import { Button, Space, Tag } from 'antd';
import type { CustomFieldSearchField } from '@wms/contracts';
import { filterText as text, filterValue } from './filter-text';
import type { ListState } from './use-list-state';
import type { ListParams } from '../../features/web-lists/keys';
import { useOwnerDirectory } from '../owner-filter/owner-select';
import { ownerCodes, ownerLabel } from '../owner-filter/owner-state';
import { CUSTOM_FIELD_FILTER_PREFIX, customFieldFilterLabel } from '../../features/custom-fields/filters';
import { useCustomFieldIndexStatus } from '../../features/custom-fields/queries';

export type DocumentKind = 'inbound' | 'outbound';
const day = (iso: string) => new Date(iso).toLocaleDateString('sv-SE', { timeZone: 'Asia/Shanghai' });
export function conditions(
  params: ListParams,
  kind: DocumentKind,
  customFields: readonly CustomFieldSearchField[] = [],
) {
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
        'documentNo',
        'keyword',
        'owner',
        'vehicleNo',
        'containerNo',
        'quickStatus',
        'billType',
        'status',
        'statusMissing',
        'postingState',
        'history',
        'warehouse',
        'productCodes',
        'deliveryNo',
        'createdBy',
      ]
    : [
        'documentNo',
        'keyword',
        'customer',
        'owner',
        'vehicle',
        'containerNo',
        'billType',
        'status',
        'statusMissing',
        'stale',
        'warehouse',
        'productCodes',
        'createdBy',
      ];
  for (const key of keys) {
    const value = params[key];
    if (value === undefined || (!value.trim() && key !== 'status')) continue;
    let label = text.fields[key] ?? text.rawStatus;
    if (key === 'keyword') label = text.keywordChip;
    if (key === 'documentNo') label = inbound ? text.inboundDocumentNo : text.outboundDocumentNo;
    if (key === 'createdBy') label = inbound ? text.inboundCreator : text.outboundCreator;
    if (inbound && (key === 'status' || key === 'statusMissing')) label = text.rawStatus;
    const product = key === 'productCodes';
    items.push({
      label,
      keys: product ? [key, 'productMode'] : [key],
      value: product
        ? value + '（' + filterValue('productMode', params.productMode || 'any', kind) + '）'
        : filterValue(key, value, kind),
    });
  }
  // P2-5：已应用的自定义字段筛选同样出现在条件标签里，用中文标签而不是内部字段键。
  for (const [key, value] of Object.entries(params)) {
    if (!key.startsWith(CUSTOM_FIELD_FILTER_PREFIX) || !value.trim()) continue;
    const field = customFields.find((candidate) => key === CUSTOM_FIELD_FILTER_PREFIX + candidate.fieldKey);
    const shown = customFieldFilterLabel(field, value);
    items.push({ keys: [key], label: shown.label, value: shown.value });
  }
  return items;
}

export function DocumentConditions({ state, kind }: { state: ListState; kind: DocumentKind }) {
  const { byCode } = useOwnerDirectory();
  const customFields = useCustomFieldIndexStatus(kind === 'inbound' ? 'inbound_header' : 'outbound_header').data;
  const items = conditions(state.params, kind, customFields);
  if (!items.length) return null;
  function clearAll() {
    const next = { ...state.params };
    for (const item of items) item.keys.forEach((key) => delete next[key]);
    delete next.productMode;
    state.searchFor(next);
  }
  return (
    <Space wrap role="group" aria-label={text.applied} className="business-filter-chips">
      <span className="business-filter-chips-label">{text.chipGroup}</span>
      {items.map(({ keys, label, value }) => (
        <Tag
          key={keys[0]}
          className="business-filter-chip"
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
      <Button type="link" size="small" className="business-filter-clear" onClick={clearAll}>
        {text.clearAll}
      </Button>
    </Space>
  );
}
