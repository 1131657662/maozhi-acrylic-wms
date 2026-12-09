import { ProForm, ProFormSelect, ProFormText, ProFormTextArea } from '@ant-design/pro-components';
import { DOCUMENT_EXTRA_LIMITS, documentExtraCopy, outboundBillTypeOptions, type Detail } from '@wms/contracts';
import { BusinessDateField } from '../business-date/field';
import { PartyFields } from '../master-data/party-fields';
import { MasterSelect } from '../master-data/select';
import { planEditorCopy as text } from './editor-copy';
import { OutboundVehicleField } from './editor-vehicle';
import type { ReactNode } from 'react';

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="receipt-group">
      <h3>{title}</h3>
      <div className="receipt-fields">{children}</div>
    </section>
  );
}
function Snapshot({ label, value }: { label: string; value?: string | null }) {
  return (
    <ProForm.Item label={label}>
      <span>{value || text.missing}</span>
    </ProForm.Item>
  );
}
export function PlanInformation({ order }: { order?: Detail }) {
  return (
    <section className="receipt-section">
      <h2>{text.info}</h2>
      <Group title={text.basic}>
        {order ? <Snapshot label={text.date} value={order.effectiveBusinessDate} /> : <BusinessDateField compact />}
        <ProFormSelect
          name="billType"
          label={documentExtraCopy.billType}
          options={[...outboundBillTypeOptions]}
          placeholder={order && order.billType == null ? text.missing : documentExtraCopy.chooseType}
          rules={order && order.billType == null ? [] : [{ required: true }]}
        />
        <div className="receipt-field-wide">
          <ProFormTextArea name="memo" label={text.memo} fieldProps={{ maxLength: DOCUMENT_EXTRA_LIMITS.memo, rows: 2 }} />
        </div>
      </Group>
      <Group title={text.party}>
        {order ? (
          <>
            <Snapshot label={text.owner} value={order.ownerName} />
            <Snapshot label={text.customer} value={order.customerName} />
            <Snapshot label={text.receiver} value={order.shipToName} />
            <Snapshot label={text.warehouse} value={order.warehouseName} />
          </>
        ) : (
          <>
            {/* P1-3 (Q21): the owner must be chosen explicitly; the default owner is never preselected. */}
            <PartyFields partyType="owner" dropdownCreateLabel={text.createOwner} />
            <PartyFields partyType="customer" dropdownCreateLabel={text.createCustomer} />
            <ProForm.Item name="warehouseCode" label={text.warehouse} rules={[{ required: true }]}>
              <MasterSelect catalog="warehouses" dropdownCreateLabel={text.createWarehouse} />
            </ProForm.Item>
          </>
        )}
      </Group>
      <Group title={text.transport}>
        <OutboundVehicleField />
        <ProFormText
          name="containerNo"
          label={documentExtraCopy.containerNo}
          fieldProps={{ maxLength: DOCUMENT_EXTRA_LIMITS.containerNo }}
        />
      </Group>
    </section>
  );
}
