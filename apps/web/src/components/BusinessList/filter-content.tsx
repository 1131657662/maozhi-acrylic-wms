import type { ReactNode } from 'react';
import { theme } from 'antd';
import { ListViewToolbar } from './list-view-toolbar';
import type { ListState } from './use-list-state';
import type { ListViewModel } from './use-list-views';

interface Props {
  identity: string;
  scopeKey: string;
  design?: boolean;
  model: ListViewModel;
  state: ListState;
  children: ReactNode;
}

export function BusinessListFilterContent({ identity, scopeKey, design, model, state, children }: Props) {
  const { token } = theme.useToken();
  return (
    <>
      {identity !== 'anonymous' && (
        <div className="business-list-view-toolbar" style={{ marginBottom: token.marginSM }}>
          <ListViewToolbar key={scopeKey} design={design} model={model} state={state} />
        </div>
      )}
      {children}
    </>
  );
}
