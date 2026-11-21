import { useId, useState, type ReactNode } from 'react';
import { ProForm } from '@ant-design/pro-components';
import { Button } from 'antd';
import { filterText } from './filter-text';
import { filterValues } from './filters';
import type { ListState } from './use-list-state';

interface Props {
  state: ListState;
  quickKeys: string[];
  viewMenu: ReactNode;
  advanced: ReactNode;
  children: ReactNode;
  quickParams: (values: Record<string, unknown>) => Record<string, string>;
}
export function DocumentToolbar({ state, quickKeys, viewMenu, advanced, children, quickParams }: Props) {
  const id = useId();
  const [resetCount, setResetCount] = useState(0);
  const initial = filterValues(state.params);
  return (
    <div className="document-query-toolbar" data-testid="list-filters">
      <div className="document-toolbar-conditions">
        <ProForm
          key={JSON.stringify([quickKeys.map((key) => initial[key]), resetCount])}
          id={id}
          layout="inline"
          submitter={false}
          initialValues={initial}
          dateFormatter="string"
          onFinish={async (values) => {
            state.searchFor(quickParams(values));
            return true;
          }}
        >
          {children}
        </ProForm>
        {advanced}
      </div>
      <div className="document-toolbar-actions">
        {viewMenu}
        <Button
          onClick={() => {
            setResetCount((count) => count + 1);
            state.reset();
          }}
        >
          {filterText.reset}
        </Button>
        <Button form={id} htmlType="submit">
          {filterText.query}
        </Button>
      </div>
    </div>
  );
}
