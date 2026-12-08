import { Button, Tag, theme } from 'antd';
import { exceptionPackageReasonLabels } from '@wms/contracts';
import { useMasterItem } from '../master-data/use-master-item';
import { spacing } from '../../theme/design-tokens';
import { exceptionPageCopy as copy } from './copy';
import type { LedgerState } from './ledger-params';

interface Chip {
  key: string;
  text: string;
  remove: Record<string, string | undefined>;
}

export function LedgerChips(props: {
  state: LedgerState;
  remove: (patch: Record<string, string | undefined>) => void;
  clear: () => void;
}) {
  const { token } = theme.useToken();
  const warehouse = useMasterItem('warehouses', props.state.warehouseCode);
  const owner = useMasterItem('owners', props.state.ownerCode);
  const { state } = props;
  const chips: Chip[] = [
    {
      key: 'date',
      text: state.allTime ? copy.chipAllTime : copy.chipDate(state.dateFrom, state.dateTo),
      remove: { dateFrom: undefined, dateTo: undefined },
    },
    ...(state.warehouseCode
      ? [
          {
            key: 'warehouse',
            text: copy.chipWarehouse(warehouse.data?.name ?? '已选仓库'),
            remove: { warehouseCode: undefined },
          },
        ]
      : []),
    ...(state.ownerCode
      ? [{ key: 'owner', text: copy.chipOwner(owner.data?.name ?? '已选货主'), remove: { ownerCode: undefined } }]
      : []),
    ...(state.reason
      ? [{ key: 'reason', text: copy.chipReason(exceptionPackageReasonLabels[state.reason]), remove: { reason: undefined } }]
      : []),
    ...(state.productKeyword
      ? [{ key: 'product', text: copy.chipProduct(state.productKeyword), remove: { productKeyword: undefined } }]
      : []),
  ];
  return (
    <div
      data-testid="exception-chips"
      style={{ alignItems: 'center', display: 'flex', flexWrap: 'wrap', gap: spacing[8], minWidth: 0 }}
    >
      {chips.map((chip) => (
        <Tag
          key={chip.key}
          closable
          onClose={(event) => {
            event.preventDefault();
            props.remove({ ...chip.remove, page: '1' });
          }}
        >
          {chip.text}
        </Tag>
      ))}
      <Button type="link" size="small" onClick={props.clear} style={{ color: token.colorPrimary }}>
        {copy.chipsClear}
      </Button>
    </div>
  );
}
