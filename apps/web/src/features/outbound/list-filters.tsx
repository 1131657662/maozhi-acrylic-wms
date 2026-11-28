import type { ReactNode } from 'react';
import { ProFormSelect, ProFormText } from '@ant-design/pro-components';
import { SearchOutlined } from '@ant-design/icons';
import { documentExtraCopy, outboundBillTypeOptions } from '@wms/contracts';
import { DocumentToolbar } from '../../components/BusinessList/document-toolbar';
import { FilterGroup } from '../../components/BusinessList/advanced-filters';
import { ProductReverseFilters, WarehouseFilter } from '../../components/BusinessList/filters';
import { OwnerFormField } from '../../components/owner-filter/owner-field';
import { filterText as copy } from '../../components/BusinessList/filter-text';
import { StatusFilter } from '../../components/BusinessList/status-filter';
import type { ListState } from '../../components/BusinessList/use-list-state';
import { outboundListCopy as text } from './list-copy';

function DrawerFields() {
  return (
    <>
      <FilterGroup group="document">
        <ProFormSelect
          name="billType"
          label={documentExtraCopy.billType}
          placeholder={documentExtraCopy.allTypes}
          options={[...outboundBillTypeOptions]}
        />
        <StatusFilter kind="outbound" />
      </FilterGroup>
      <FilterGroup group="product">
        <WarehouseFilter />
        <ProductReverseFilters />
      </FilterGroup>
      <FilterGroup group="other">
        <ProFormText name="vehicle" label={copy.fields.vehicle} placeholder={text.vehicleHint} />
        <ProFormText name="createdBy" label={copy.outboundCreator} placeholder={copy.accountHint} />
      </FilterGroup>
    </>
  );
}

export function OutboundFilters({ state, viewMenu }: { state: ListState; viewMenu: ReactNode }) {
  return (
    <DocumentToolbar kind="outbound" state={state} viewMenu={viewMenu} advanced={<DrawerFields />}>
      <ProFormText
        name="keyword"
        label={copy.outboundKeyword}
        placeholder={text.keywordHint}
        fieldProps={{ type: 'search', 'aria-label': text.search, prefix: <SearchOutlined aria-hidden /> }}
      />
      <ProFormText name="customer" label={text.customer} placeholder={text.customerHint} />
      <OwnerFormField label={copy.fields.owner} />
    </DocumentToolbar>
  );
}
