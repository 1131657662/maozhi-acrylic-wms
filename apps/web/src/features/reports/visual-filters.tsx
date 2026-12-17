import { Button, Drawer, Select, theme } from 'antd';
import {
  agingBandLabels,
  reportMovementLabels,
  reportSelections,
  reportTypeLabels,
  type ReportFacets,
} from '@wms/contracts';
import type { ListState } from '../../components/BusinessList/use-list-state';
import { spacing } from '../../theme/design-tokens';
import { reportInteractionCopy as copy } from './interaction-copy';

type Dimension = keyof ReportFacets;

const dimensions: readonly [Dimension, string, string][] = [
  ['warehouses', 'warehouseCodes', copy.warehouse],
  ['movements', 'movements', copy.movement],
  ['types', 'types', copy.type],
];

function valuesFor(state: ListState, field: string): string[] {
  return reportSelections(
    field === 'movements'
      ? (state.params.movements ?? (state.params.movement === 'all' ? '' : state.params.movement))
      : state.params[field],
  );
}

function optionsFor(facets: ReportFacets | undefined, dimension: Dimension, selected: string[]) {
  const options = facets?.[dimension] ?? [];
  return [
    ...options,
    ...selected
      .filter((value) => !options.some((option) => option.value === value))
      .map((value) => ({
        value,
        label:
          dimension === 'movements'
            ? (reportMovementLabels as Record<string, string>)[value] ?? copy.unrecognizedOption
            : dimension === 'types'
              ? (reportTypeLabels as Record<string, string>)[value] ?? copy.unrecognizedOption
              : copy.unrecognizedOption,
        count: 0,
      })),
  ];
}

/**
 * P9：报表壳的「更多筛选」抽屉承载原先的视觉筛选 chip。
 * 快捷筛选保持最多两行，chips 与抽屉共享同一 URL 状态，不再额外占行。
 */
export function ReportMoreFilters({
  open,
  onClose,
  state,
  facets,
  aging,
  derived,
  stockSummary,
  warehousesOnly = false,
}: {
  open: boolean;
  onClose: () => void;
  state: ListState;
  facets?: ReportFacets;
  aging?: boolean;
  derived?: boolean;
  stockSummary?: boolean;
  /** P20 Wave 5：仅仓库多选（盘点差异页无 movement/type/band 维度）。 */
  warehousesOnly?: boolean;
}) {
  const { token } = theme.useToken();
  // R06：汇总不消费方向/类型，更多筛选只保仓库（facets 的 movements/types 为空且不展示空候选/库值）。
  const groups = dimensions.filter(
    ([dimension]) => !(derived || stockSummary || warehousesOnly) || dimension === 'warehouses',
  );
  const change = (field: string, values: string[]) =>
    state.change({ [field]: values.join(','), ...(field === 'movements' ? { movement: '' } : {}), page: '1' });
  return (
    <Drawer
      title={copy.drawer}
      open={open}
      onClose={onClose}
      width={360}
      footer={
        <Button type="primary" onClick={onClose}>
          {copy.done}
        </Button>
      }
    >
      <div style={{ display: 'grid', gap: spacing[16] }}>
        {groups.map(([dimension, field, label]) => {
          const selected = valuesFor(state, field);
          return (
            <label key={dimension}>
              {label}
              <Select
                mode="multiple"
                aria-label={label}
                value={selected}
                allowClear
                style={{ width: '100%' }}
                options={optionsFor(facets, dimension, selected).map((option) => ({
                  value: option.value,
                  label: `${option.label} (${option.count})`,
                }))}
                onChange={(values) => change(field, values)}
              />
            </label>
          );
        })}
        {aging && (
          <label>
            {copy.band}
            <Select
              aria-label={copy.band}
              value={state.params.band ?? 'all'}
              options={Object.entries(agingBandLabels).map(([value, label]) => ({ value, label }))}
              // P18-7：band 与 quick 互斥；改分段时清空 quick，避免 AND 叠加与计数被叠加影响。
              onChange={(band) =>
                state.change({ band: band === 'all' ? '' : band, quick: '', page: '1' })
              }
            />
          </label>
        )}
        <span style={{ color: token.colorTextTertiary, fontSize: token.fontSizeSM }}>
          {copy.facetCountHint}
        </span>
      </div>
    </Drawer>
  );
}
