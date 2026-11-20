import { Button, Space } from 'antd';
import { filterText } from '../../components/BusinessList/filter-text';
import type { ListState } from '../../components/BusinessList/use-list-state';
import { inboundListCopy as text, inboundStatusChoices as choices } from './list-copy';

export function InboundStatusChips({ state }: { state: ListState }) {
  const { status, statusMissing, postingState } = state.params;
  const active =
    !statusMissing && choices.find((item) => item.value === status && (!postingState || item.posting === postingState));
  function apply(choice: (typeof choices)[number]) {
    const retained = Object.entries(state.params).filter(
      ([key]) => Object.hasOwn(filterText.fields, key) && key !== 'status' && key !== 'statusMissing',
    );
    state.searchFor({
      ...Object.fromEntries(retained),
      ...(choice.value && (!postingState || choice.posting === postingState) ? { status: choice.value } : {}),
    });
  }
  return (
    <div className="inbound-status-chips" role="group" aria-label={text.statusChips}>
      <Space size="small" wrap>
        {choices.map((choice) => {
          const selected = choice.value === (active ? active.value : '');
          return (
            <Button
              key={choice.value}
              shape="round"
              color={selected ? 'primary' : 'default'}
              variant={selected ? 'filled' : 'outlined'}
              aria-pressed={selected}
              onClick={() => apply(choice)}
            >
              {choice.label}
            </Button>
          );
        })}
      </Space>
    </div>
  );
}
