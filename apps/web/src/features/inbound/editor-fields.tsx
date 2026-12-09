import { ProForm, ProFormSelect, ProFormText, ProFormTextArea } from '@ant-design/pro-components';
import { useQuery } from '@tanstack/react-query';
import { DOCUMENT_EXTRA_LIMITS, documentExtraCopy, inboundBillTypeOptions } from '@wms/contracts';
import { Form, Typography, type FormInstance } from 'antd';
import dayjs from 'dayjs';
import { BusinessDateField } from '../business-date/field';
import { numberingKeys } from '../document-numbering/queries';
import { PartyFields } from '../master-data/party-fields';
import { MasterSelect } from '../master-data/select';
import { receiptEditorCopy as text } from './editor-copy';
import { InboundVehicleField } from './editor-vehicle';

export function ReceiptNumberPreview({ form }: { form: FormInstance }) {
  const date = Form.useWatch('businessDate', form);
  const query = useQuery(numberingKeys.rules);
  const rule = query.data?.find((entry) => entry.kind === 'inbound');
  if (!date || query.isError || !rule?.preview || rule.previewError || dayjs(date).format('YYYYMMDD') !== rule.dateKey)
    return <Typography.Text type="secondary">{text.noPreview}</Typography.Text>;
  return <strong>{text.candidate(rule.preview)}</strong>;
}

export function ReceiptFields() {
  const memo = Form.useWatch<string>('memo') ?? '';
  return (
    <section className="receipt-section">
      <h2>{text.info}</h2>
      <section className="receipt-group">
        <h3>{text.basic}</h3>
        <div className="receipt-fields receipt-basic">
          <BusinessDateField compact />
          <ProFormSelect
            name="billType"
            label={documentExtraCopy.billType}
            options={[...inboundBillTypeOptions]}
            rules={[{ required: true }]}
          />
          <div className="receipt-field-wide">
            <ProFormTextArea
              name="memo"
              label={text.memo}
              fieldProps={{
                rows: 2,
                maxLength: DOCUMENT_EXTRA_LIMITS.memo,
                showCount: memo.length >= DOCUMENT_EXTRA_LIMITS.memo * 0.9,
              }}
            />
          </div>
        </div>
      </section>
      <section className="receipt-group">
        <h3>{text.party}</h3>
        <div className="receipt-fields">
          <PartyFields awaitingContact={text.awaitingContact} partyType="owner" placeholder={text.searchMaster} dropdownCreateLabel={text.createOwner} />
          <ProForm.Item name="warehouseCode" label={text.warehouse} rules={[{ required: true }]}>
            <MasterSelect catalog="warehouses" placeholder={text.searchMaster} dropdownCreateLabel={text.createWarehouse} />
          </ProForm.Item>
        </div>
      </section>
      <section className="receipt-group">
        <h3>{text.transport}</h3>
        <div className="receipt-fields">
          <InboundVehicleField />
          <ProFormText
            name="containerNo"
            label={text.container}
            placeholder={text.containerHint}
            fieldProps={{ maxLength: DOCUMENT_EXTRA_LIMITS.containerNo }}
          />
          <ProFormText name="deliveryNo" label={text.deliveryNo} placeholder={text.optional} fieldProps={{ maxLength: 100 }} />
        </div>
      </section>
    </section>
  );
}
