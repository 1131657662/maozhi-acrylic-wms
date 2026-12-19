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
import { customFieldCopy } from '../custom-fields/copy';
import { CustomFieldFilterFields } from '../custom-fields/filters';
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
      {/* P2-5：只列可搜索字段；回填中置灰显示进度，失败可重试。 */}
      <FilterGroup title={customFieldCopy.filterGroup}>
        <CustomFieldFilterFields objectType="outbound_header" />
      </FilterGroup>
    </>
  );
}

export function OutboundFilters({ state, viewMenu }: { state: ListState; viewMenu: ReactNode }) {
  return (
    <DocumentToolbar kind="outbound" state={state} viewMenu={viewMenu} advanced={<DrawerFields />}>
      <ProFormText
        name="documentNo"
        label={text.documentNo}
        placeholder={text.documentNoHint}
        fieldProps={{
          type: 'search',
          'aria-label': text.documentNoSearch,
          prefix: <SearchOutlined aria-hidden />,
          maxLength: 200,
        }}
      />
      <ProFormText
        name="containerNo"
        label={copy.fields.containerNo}
        placeholder={text.containerHint}
        fieldProps={{ 'aria-label': text.containerSearch, maxLength: 64 }}
      />
      <ProFormText name="customer" label={text.customer} placeholder={text.customerHint} />
      <OwnerFormField label={copy.fields.owner} />
    </DocumentToolbar>
  );
}
