import { Button, Tag, theme } from 'antd';
import { cycleTypeLabels } from '@wms/contracts';
import { useMasterItem } from '../master-data/use-master-item';
import { spacing } from '../../theme/design-tokens';
import { cyclePageCopy as copy } from './copy';
import type { CycleListState } from './list-params';

interface Chip {
  key: string;
  text: string;
  remove: Record<string, string | undefined>;
}

function dateChip(state: CycleListState): Chip | null {
  if (state.dateFrom && state.dateTo) {
    return {
      key: 'date',
      text: copy.chipDate(state.dateFrom, state.dateTo),
      remove: { dateFrom: undefined, dateTo: undefined },
    };
  }
  if (state.dateFrom) {
    return { key: 'date', text: copy.chipDateFrom(state.dateFrom), remove: { dateFrom: undefined } };
  }
  if (state.dateTo) {
    return { key: 'date', text: copy.chipDateTo(state.dateTo), remove: { dateTo: undefined } };
  }
  return null;
}

export function CycleChips(props: {
  state: CycleListState;
  remove: (patch: Record<string, string | undefined>) => void;
  clear: () => void;
}) {
  const { token } = theme.useToken();
  const warehouse = useMasterItem('warehouses', props.state.warehouseCode);
  const { state } = props;
  const date = dateChip(state);
  const chips: Chip[] = [
    ...(date ? [date] : []),
    ...(state.warehouseCode
      ? [
          {
            key: 'warehouse',
            text: copy.chipWarehouse(warehouse.data?.name ?? '已选仓库'),
            remove: { warehouseCode: undefined },
          },
        ]
      : []),
    ...(state.inventoryLayer
      ? [
          {
            key: 'layer',
            text: copy.chipLayer(state.inventoryLayer === 'bucket' ? copy.layerBucket : copy.layerAggregate),
            remove: { inventoryLayer: undefined },
          },
        ]
      : []),
    ...(state.cycleType
      ? [
          {
            key: 'cycle',
            text: copy.chipCycleType(cycleTypeLabels[state.cycleType]),
            remove: { cycleType: undefined },
          },
        ]
      : []),
    ...(state.keyword
      ? [{ key: 'keyword', text: copy.chipKeyword(state.keyword), remove: { keyword: undefined } }]
      : []),
    ...(state.filter !== 'all'
      ? [
          {
            key: 'reading',
            text: copy.chipReading(
              state.filter === 'unrecorded' ? copy.filterReadingUnrecorded : copy.filterReadingChanged,
            ),
            remove: { filter: undefined },
          },
        ]
      : []),
  ];
  if (chips.length === 0) return null;
  return (
    <div
      data-testid="cycle-chips"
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
