import type { ReactNode } from 'react';
import { ProFormText, ProFormSelect } from '@ant-design/pro-components';
import { documentExtraCopy, outboundBillTypeOptions } from '@wms/contracts';
import { DocumentToolbar } from '../../components/BusinessList/document-toolbar';
import { AdvancedFilters } from '../../components/BusinessList/advanced-filters';
import { filterText } from '../../components/BusinessList/filter-text';
import {
  filterValues,
  ListDateFilter,
  ProductReverseFilters,
  toParams,
  WarehouseFilter,
} from '../../components/BusinessList/filters';
import { StatusFilter } from '../../components/BusinessList/status-filter';
import type { ListState } from '../../components/BusinessList/use-list-state';
import { outboundListCopy as text } from './list-copy';

const quick = new Set(['from', 'to', 'vehicle', 'customer']);
export function OutboundFilters({ state, viewMenu }: { state: ListState; viewMenu: ReactNode }) {
  function submit(values: Record<string, unknown>, quickForm: boolean) {
    const retained = Object.entries(state.params).filter(
      ([key]) => Object.hasOwn(filterText.fields, key) && quick.has(key) !== quickForm,
    );
    const applied = Object.entries(toParams(values)).filter(([key]) => quick.has(key) === quickForm);
    return Object.fromEntries([...retained, ...applied]);
  }
  const advanced = (
    <AdvancedFilters
      tagsInDrawer
      state={state}
      kind="outbound"
      initialValues={filterValues(state.params)}
      toParams={(values) => submit(values, false)}
    >
      <ProFormText
        name="keyword"
        label={text.keyword}
        placeholder={text.keywordHint}
        fieldProps={{
          type: 'search',
          'aria-label': text.search,
          onPressEnter: (event) => {
            if (event.nativeEvent.isComposing) return;
            event.preventDefault();
            event.currentTarget.form?.requestSubmit();
          },
        }}
      />
      <ProFormSelect
        name="billType"
        label={documentExtraCopy.billType}
        placeholder={documentExtraCopy.allTypes}
        options={[...outboundBillTypeOptions]}
      />
      <StatusFilter key="statusChoice" kind="outbound" />
      <WarehouseFilter key="warehouse" />
      <ProductReverseFilters key="productCodes" />
    </AdvancedFilters>
  );
  return (
    <DocumentToolbar
      quickKeys={['dateRange', 'vehicle', 'customer']}
      state={state}
      advanced={advanced}
      viewMenu={viewMenu}
      quickParams={(values) => submit(values, true)}
    >
      <ListDateFilter label={text.createdAt} />
      <ProFormText name="vehicle" label={text.vehicle} placeholder={text.vehicleHint} />
      <ProFormText name="customer" label={text.customer} placeholder={text.customerHint} />
    </DocumentToolbar>
  );
}
