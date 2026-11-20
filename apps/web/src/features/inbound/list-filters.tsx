import { ProFormSelect, ProFormText, QueryFilter } from '@ant-design/pro-components';
import { documentExtraCopy, inboundBillTypeOptions } from '@wms/contracts';
import { AdvancedFilters } from '../../components/BusinessList/advanced-filters';
import {
  filterValues,
  ListDateFilter,
  ProductReverseFilters,
  toParams,
  WarehouseFilter,
} from '../../components/BusinessList/filters';
import { filterText } from '../../components/BusinessList/filter-text';
import { StatusFilter } from '../../components/BusinessList/status-filter';
import type { ListState } from '../../components/BusinessList/use-list-state';
import { inboundListCopy as text, inboundStatusChoices, postingOptions } from './list-copy';
import { InboundStatusChips } from './status-chips';

const quick = new Set(['from', 'to', 'keyword']);
function submitted(state: ListState, values: Record<string, unknown>, isQuick: boolean) {
  const matches = (key: string) => quick.has(key) === isQuick;
  const retained = Object.entries(state.params).filter(
    ([key]) => Object.hasOwn(filterText.fields, key) && !matches(key),
  );
  const applied = Object.entries(toParams(values)).filter(([key]) => matches(key));
  const next = Object.fromEntries([...retained, ...applied]);
  const previousChip = inboundStatusChoices.find((choice) => choice.value && choice.value === state.params.status);
  if (
    !isQuick &&
    previousChip &&
    next.status === previousChip.value &&
    next.postingState &&
    next.postingState !== state.params.postingState &&
    next.postingState !== previousChip.posting
  )
    delete next.status;
  return next;
}

function Advanced({ state }: { state: ListState }) {
  return (
    <AdvancedFilters
      state={state}
      kind="inbound"
      initialValues={filterValues(state.params)}
      toParams={(values) => submitted(state, values, false)}
    >
      <ProFormSelect
        name="billType"
        label={documentExtraCopy.billType}
        placeholder={documentExtraCopy.allTypes}
        options={[...inboundBillTypeOptions]}
      />
      <ProFormText name="supplier" label={text.supplier} placeholder={text.supplierHint} />
      <WarehouseFilter key="warehouse" />
      <ProductReverseFilters key="productCodes" />
      <StatusFilter key="statusChoice" kind="inbound" />
      <ProFormSelect name="postingState" label={text.posting} placeholder={text.allPosting} options={postingOptions} />
    </AdvancedFilters>
  );
}

export function InboundListFilters({ state }: { state: ListState }) {
  const initial = filterValues(state.params);
  return (
    <>
      <QueryFilter
        key={JSON.stringify([initial.dateRange, initial.keyword])}
        initialValues={initial}
        labelWidth="auto"
        span={8}
        collapsed={false}
        collapseRender={false}
        dateFormatter="string"
        searchText={filterText.query}
        resetText={filterText.reset}
        submitter={{ submitButtonProps: { type: 'default' } }}
        onFinish={async (values) => {
          state.searchFor(submitted(state, values, true));
          return true;
        }}
        onReset={state.reset}
      >
        <ListDateFilter label={text.createdAt} />
        <ProFormText
          name="keyword"
          label={text.keyword}
          placeholder={text.keywordHint}
          fieldProps={{ type: 'search', 'aria-label': text.keywordSearch }}
        />
      </QueryFilter>
      <Advanced state={state} />
      <InboundStatusChips state={state} />
    </>
  );
}
