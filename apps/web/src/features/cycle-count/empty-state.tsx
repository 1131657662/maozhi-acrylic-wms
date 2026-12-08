import { Button } from 'antd';
import { EmptyState } from '../../components/ui';
import { cyclePageCopy as copy } from './copy';
import type { CycleListState } from './list-params';

export function CycleEmpty(props: { state: CycleListState; create: () => void; clear: () => void }) {
  if (props.state.filtered) {
    return (
      <EmptyState
        description={copy.emptyFiltered}
        action={<Button onClick={props.clear}>{copy.clearFilters}</Button>}
      />
    );
  }
  if (props.state.tab === 'voided') return <EmptyState description={copy.emptyVoided} />;
  if (props.state.tab === 'completed') return <EmptyState description={copy.emptyCompleted} />;
  if (props.state.tab === 'counting') return <EmptyState description={copy.emptyCounting} />;
  return (
    <EmptyState
      description={copy.empty}
      action={
        <Button type="primary" onClick={props.create}>
          {copy.create}
        </Button>
      }
    />
  );
}
