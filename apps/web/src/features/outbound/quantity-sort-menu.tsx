import { Dropdown, Button } from 'antd';
import { DownOutlined } from '@ant-design/icons';
import { useListState } from '../../components/BusinessList/use-list-state';
import { outboundListCopy as text } from './list-copy';

export function QuantitySortMenu({ label, packages, weight }: { label: string; packages: string; weight: string }) {
  const state = useListState();
  const choices = [
    [packages, 'asc', text.packagesAsc],
    [packages, 'desc', text.packagesDesc],
    [weight, 'asc', text.weightAsc],
    [weight, 'desc', text.weightDesc],
    ['', '', text.resetSort],
  ] as const;
  return (
    <Dropdown
      trigger={['click']}
      menu={{
        items: choices.map(([key, direction, caption]) => ({ key: key + direction, label: caption })),
        selectable: true,
        selectedKeys: [state.params.sortBy + state.params.direction],
        onClick: ({ key }) => {
          const [sortBy, direction] = choices.find(([field, order]) => field + order === key)!;
          state.change({ page: '1', sortBy, direction });
        },
      }}
    >
      <Button size="small" type="text" aria-label={label + text.sort}>
        {label}
        <DownOutlined />
      </Button>
    </Dropdown>
  );
}
