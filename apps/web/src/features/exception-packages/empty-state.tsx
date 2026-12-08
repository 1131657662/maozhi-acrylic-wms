import { Button, Space } from 'antd';
import { EmptyState } from '../../components/ui';
import { spacing } from '../../theme/design-tokens';
import { exceptionPageCopy as copy } from './copy';
import type { LedgerState } from './ledger-params';

export function LedgerEmpty(props: {
  state: LedgerState;
  create: () => void;
  viewAllTime: () => void;
  clear: () => void;
}) {
  const narrowed = Boolean(
    props.state.warehouseCode || props.state.ownerCode || props.state.reason || props.state.productKeyword,
  );
  if (narrowed || (props.state.filtered && props.state.tab !== 'voided')) {
    return (
      <EmptyState
        description={copy.emptyFiltered}
        action={<Button onClick={props.clear}>{copy.clearFilters}</Button>}
      />
    );
  }
  if (props.state.tab === 'voided') return <EmptyState description={copy.emptyVoided} />;
  return (
    <EmptyState
      description={copy.emptyMonth}
      action={
        <Space size={spacing[8]}>
          <Button type="primary" onClick={props.create}>
            {copy.create}
          </Button>
          <Button onClick={props.viewAllTime}>{copy.viewAllTime}</Button>
        </Space>
      }
    />
  );
}
