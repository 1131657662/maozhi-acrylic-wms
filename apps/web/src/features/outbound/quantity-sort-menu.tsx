import { Dropdown, Button } from 'antd';
import { DownOutlined } from '@ant-design/icons';
import type { ListState } from '../../components/BusinessList/use-list-state';
import { outboundListCopy as text } from './list-copy';

/**
 * 数量列排序：只读/写页面唯一状态源（`useListState`），不再自己建一份 URL 状态。
 * 排序写 URL 交由 `state.change` 处理——默认视图生效时会按 A7 退出默认态并重查，顶部条随之消失。
 */
export function QuantitySortMenu({
  label,
  packages,
  weight,
  state,
}: {
  label: string;
  packages: string;
  weight: string;
  state: ListState;
}) {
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
