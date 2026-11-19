import { ProForm, ProFormSelect, ProFormText, ProFormTextArea } from '@ant-design/pro-components';
import { useQuery } from '@tanstack/react-query';
import { DOCUMENT_EXTRA_LIMITS, documentExtraCopy, inboundBillTypeOptions } from '@wms/contracts';
import { Form, Space, Typography, type FormInstance } from 'antd';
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
  return (
    <Space wrap>
      <strong>{text.candidate(rule.preview)}</strong>
      <Typography.Text type="secondary">{text.numberHint}</Typography.Text>
    </Space>
  );
}

export function ReceiptFields() {
  return (
    <>
      <section className="receipt-section">
        <h2>{text.basic}</h2>
        <div className="receipt-fields">
          <BusinessDateField />
          <ProFormSelect
            name="billType"
            label={documentExtraCopy.billType}
            options={[...inboundBillTypeOptions]}
            rules={[{ required: true }]}
          />
          <div className="receipt-full">
            <ProFormTextArea
              name="memo"
              label={text.memo}
              fieldProps={{ maxLength: DOCUMENT_EXTRA_LIMITS.memo, rows: 2 }}
            />
          </div>
        </div>
      </section>
      <section className="receipt-section">
        <h2>{text.party}</h2>
        <div className="receipt-fields">
          <PartyFields partyType="supplier" />
          <ProForm.Item name="warehouseCode" label={text.warehouse} rules={[{ required: true }]}>
            <MasterSelect catalog="warehouses" />
          </ProForm.Item>
        </div>
      </section>
      <section className="receipt-section">
        <h2>{text.transport}</h2>
        <div className="receipt-fields">
          <InboundVehicleField />
          <ProFormText
            name="containerNo"
            label={documentExtraCopy.containerNo}
            fieldProps={{ maxLength: DOCUMENT_EXTRA_LIMITS.containerNo }}
          />
        </div>
      </section>
    </>
  );
}
