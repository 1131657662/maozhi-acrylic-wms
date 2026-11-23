import { Button, Space } from 'antd';
import type { ListState } from '../../components/BusinessList/use-list-state';
import { inboundListCopy as text, inboundStatusChoices as choices } from './list-copy';

export function InboundStatusChips({ state }: { state: ListState }) {
  const active = choices.find((item) => item.value === state.params.quickStatus);
  function apply(choice: (typeof choices)[number]) {
    const next = { ...state.params };
    if (choice.value) next.quickStatus = choice.value;
    else delete next.quickStatus;
    state.searchFor(next);
  }
  return (
    <div className="inbound-status-chips" role="group" aria-label={text.statusChips}>
      <Space size="small" wrap>
        {choices.map((choice) => {
          const selected = choice.value === (active ? active.value : '');
          return (
            <Button
              key={choice.value}
              color={selected ? 'primary' : 'default'}
              variant={selected ? 'solid' : 'outlined'}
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
