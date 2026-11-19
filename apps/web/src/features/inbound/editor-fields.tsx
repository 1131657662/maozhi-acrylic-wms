import { ProForm, ProFormSelect, ProFormText } from '@ant-design/pro-components';
import { useQuery } from '@tanstack/react-query';
import { DOCUMENT_EXTRA_LIMITS, documentExtraCopy, inboundBillTypeOptions } from '@wms/contracts';
import { Button, Form, Popconfirm, Typography, type FormInstance } from 'antd';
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

export function ReceiptFields({ onReset, busy }: { onReset: () => void; busy: boolean }) {
  return (
    <section className="receipt-section">
      <div className="receipt-card-title"><h2>{text.info}</h2>
        <Popconfirm disabled={busy} title={text.resetPrompt} okText={text.confirmReset} cancelText={text.cancel}
          onConfirm={() => { if (!busy) onReset(); }}><Button type="text" disabled={busy}>{text.reset}</Button></Popconfirm>
      </div>
      <section className="receipt-group">
        <h3>{text.basic}</h3>
        <div className="receipt-fields">
          <BusinessDateField />
          <ProFormSelect
            name="billType"
            label={documentExtraCopy.billType}
            options={[...inboundBillTypeOptions]}
            rules={[{ required: true }]}
          />
            <ProFormText
              name="memo"
              label={text.memo}
              fieldProps={{ maxLength: DOCUMENT_EXTRA_LIMITS.memo }}
            />
        </div>
      </section>
      <section className="receipt-group">
        <h3>{text.party}</h3>
        <div className="receipt-fields">
          <PartyFields partyType="supplier" placeholder={text.searchMaster} />
          <ProForm.Item name="warehouseCode" label={text.warehouse} rules={[{ required: true }]}>
            <MasterSelect catalog="warehouses" placeholder={text.searchMaster} />
          </ProForm.Item>
        </div>
      </section>
      <section className="receipt-group">
        <h3>{text.transport}</h3>
        <div className="receipt-fields">
          <InboundVehicleField />
          <ProFormText
            name="containerNo"
            label={documentExtraCopy.containerNo}
            placeholder={text.containerHint}
            fieldProps={{ maxLength: DOCUMENT_EXTRA_LIMITS.containerNo }}
          />
        </div>
      </section>
    </section>
  );
}
