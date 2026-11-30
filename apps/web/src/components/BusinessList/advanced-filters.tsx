import type { ReactNode } from 'react';
import { Button, Drawer, Space, theme } from 'antd';
import { createDesignCssVariables } from '../../theme/design-tokens';
import { FILTER_DRAWER_WIDTH, filterText } from './filter-text';

export function FilterGroup({
  group,
  title,
  children,
}: {
  group?: keyof typeof filterText.groups;
  title?: string;
  children: ReactNode;
}) {
  return (
    <section className="document-filter-group">
      <h3>{title ?? (group ? filterText.groups[group] : '')}</h3>
      {children}
    </section>
  );
}

interface Props {
  open: boolean;
  close: () => void;
  reset: () => void;
  submit: () => void;
  children: ReactNode;
}
export function AdvancedFilters({ open, close, reset, submit, children }: Props) {
  const { token } = theme.useToken();
  return (
    <Drawer
      title={filterText.title}
      open={open}
      onClose={close}
      size={FILTER_DRAWER_WIDTH}
      styles={{ wrapper: { maxWidth: '100vw' } }}
      footer={
        <Space>
          <Button onClick={reset}>{filterText.reset}</Button>
          <Button onClick={submit}>{filterText.query}</Button>
        </Space>
      }
    >
      <div
        className="document-filter-groups"
        style={createDesignCssVariables(token)}
        onKeyDown={(event) => {
          if (
            event.key === 'Enter' &&
            !event.nativeEvent.isComposing &&
            event.target instanceof HTMLInputElement &&
            !event.target.closest('.ant-select,.ant-picker')
          ) {
            event.preventDefault();
            submit();
          }
        }}
      >
        {children}
      </div>
    </Drawer>
  );
}
