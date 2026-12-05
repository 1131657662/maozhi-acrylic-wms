import { Button, Space } from 'antd';
import type { ListState } from '../../components/BusinessList/use-list-state';
import { outboundListCopy as text, outboundStatusChoices as choices } from './list-copy';

export function OutboundStatusChips({ state }: { state: ListState }) {
  const active = choices.find((item) => item.value === state.params.quickStatus);
  function apply(choice: (typeof choices)[number]) {
    const next = { ...state.params };
    if (choice.value) next.quickStatus = choice.value;
    else delete next.quickStatus;
    // stale 是附加条件，切换 chip 时必须清掉，避免隐藏条件残留。
    delete next.stale;
    state.searchFor(next);
  }
  return (
    <div className="outbound-status-chips" role="group" aria-label={text.statusChips}>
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
