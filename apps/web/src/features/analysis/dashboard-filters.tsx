import { DatePicker, Segmented, Select, Typography } from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import { useSearchParams } from '@umijs/max';
import type { AnalysisQuery } from '@wms/contracts';
import { analysisQuerySchema, ownerFilterCopy, ownerCodesSchema } from '@wms/contracts';
import { spacing } from '../../theme/design-tokens';
import { dashboardCopy as copy } from './dashboard-copy';
import { OwnerSelect } from '../../components/owner-filter/owner-select';

import {
  ANALYSIS_PRESETS,
  defaultAnalysisRange,
  isAnalysisPreset,
  rangeForPreset,
  rangePreset,
  shanghaiToday,
  type AnalysisPreset,
} from './date-range';
import { analysisSearchQuery } from './initial-request';

const { RangePicker } = DatePicker;

function useRangeControls() {
  const [search, setSearch] = useSearchParams();
  const parsed = analysisSearchQuery(search.toString(), shanghaiToday());
  const hasExplicitDates = search.has('fromDay') || search.has('toDay');
  const canonical = parsed ? new URLSearchParams(parsed) : null;
  const fromDay = canonical?.get('fromDay') ?? defaultAnalysisRange()[0];
  const toDay = canonical?.get('toDay') ?? defaultAnalysisRange()[1];
  const presetParam = !hasExplicitDates && search.getAll('preset').length === 1 ? search.get('preset') : null;
  const basisValues = search.getAll('basis');
  const basis: AnalysisQuery['basis'] = basisValues.at(-1) === 'restated' ? 'restated' : 'posted';
  const selectedPreset =
    search.get('preset') === 'custom'
      ? 'custom'
      : isAnalysisPreset(presetParam)
        ? presetParam
        : rangePreset(fromDay, toDay);
  function updateRange(range: [string, string], preset: AnalysisPreset) {
    const next = new URLSearchParams(search);
    next.set('fromDay', range[0]);
    next.set('toDay', range[1]);
    next.set('preset', preset);
    setSearch(next);
  }
  function selectPreset(value: string) {
    if (!isAnalysisPreset(value)) return;
    const range = rangeForPreset(value);
    updateRange(range ?? [fromDay, toDay], value);
  }
  return { fromDay, toDay, basis, selectedPreset, search, setSearch, updateRange, selectPreset, parsed };
}

function pickerDates(fromDay: string, toDay: string): [Dayjs, Dayjs] {
  const defaults = defaultAnalysisRange(),
    start = dayjs(fromDay),
    end = dayjs(toDay);
  return [start.isValid() ? start : dayjs(defaults[0]), end.isValid() ? end : dayjs(defaults[1])];
}

export function useDashboardFilterState() {
  const state = useRangeControls();
  const result = state.parsed
    ? analysisQuerySchema.safeParse(Object.fromEntries(new URLSearchParams(state.parsed)))
    : null;
  const query = result?.success ? result.data : undefined;
  const parsedOwner = ownerCodesSchema.safeParse(state.search.getAll('owner'));
  const owner = parsedOwner.success ? (parsedOwner.data ?? []).sort() : [];
  const invalidOwner = state.search.has('owner') && owner.length === 0;
  const basis = state.search.getAll('basis');
  const invalidBasis = basis.length > 1 || basis.some((value) => value !== 'posted' && value !== 'restated');
  return { ...state, owner, query, invalidOwner, invalidBasis, invalidRange: !query && !invalidOwner && !invalidBasis };
}

type FilterState = ReturnType<typeof useDashboardFilterState>;

function PresetField({ state }: { state: FilterState }) {
  return (
    <div className="an-field">
      <Typography.Text type="secondary">{copy.range}</Typography.Text>
      <Select
        aria-label={copy.range}
        value={state.selectedPreset}
        options={ANALYSIS_PRESETS.map((preset) => ({ value: preset, label: copy.preset[preset] }))}
        onChange={state.selectPreset}
        style={{ width: '100%' }}
      />
    </div>
  );
}

function DateRangeField({ state }: { state: FilterState }) {
  const nextDates = pickerDates(state.fromDay, state.toDay);
  return (
    <div className="an-field">
      <Typography.Text type="secondary">{copy.period}</Typography.Text>
      <RangePicker
        aria-label={copy.period}
        allowClear={false}
        format="YYYY-MM-DD"
        value={nextDates}
        disabledDate={(date) => date.isAfter(dayjs(shanghaiToday()), 'day')}
        onChange={(dates) => {
          if (dates?.[0] && dates[1])
            state.updateRange([dates[0].format('YYYY-MM-DD'), dates[1].format('YYYY-MM-DD')], 'custom');
        }}
        style={{ width: '100%' }}
      />
    </div>
  );
}

function OwnerField({ state }: { state: FilterState }) {
  function changeOwner(codes: string[]) {
    const next = new URLSearchParams(state.search);
    if (codes.length) next.set('owner', [...new Set(codes)].sort().join(','));
    else next.delete('owner');
    state.setSearch(next);
  }
  return (
    <div className="an-field">
      <Typography.Text type="secondary">{ownerFilterCopy.label}</Typography.Text>
      <OwnerSelect
        placeholder={copy.allActive}
        value={state.owner}
        onChange={changeOwner}
        aria-label={ownerFilterCopy.label}
      />
    </div>
  );
}

function BasisField({ state }: { state: FilterState }) {
  function changeBasis(value: string) {
    const next = new URLSearchParams(state.search);
    next.set('basis', value);
    state.setSearch(next);
  }
  return (
    <div className="an-field">
      <Typography.Text type="secondary">{copy.basis}</Typography.Text>
      <Segmented<string>
        aria-label={copy.basis}
        value={state.basis}
        options={[
          { value: 'posted', label: copy.basisPosted },
          { value: 'restated', label: copy.basisRestated },
        ]}
        onChange={changeBasis}
      />
    </div>
  );
}

export function DashboardFilters({ state }: { state: FilterState }) {
  return (
    <section aria-label={copy.filters} data-testid="analysis-filters">
      <div className="an-filters">
        <PresetField state={state} />
        <DateRangeField state={state} />
        <OwnerField state={state} />
        <BasisField state={state} />
      </div>
      {state.invalidBasis && (
        <Typography.Text role="alert" type="danger">
          {copy.customBasis}
        </Typography.Text>
      )}
      {state.invalidRange && (
        <Typography.Text type="danger" role="alert" style={{ display: 'block', marginTop: spacing[8] }}>
          {copy.dateInvalid}
        </Typography.Text>
      )}
    </section>
  );
}
