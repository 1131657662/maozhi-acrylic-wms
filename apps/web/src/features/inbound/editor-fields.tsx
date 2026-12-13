import { ProForm, ProFormSelect, ProFormText, ProFormTextArea } from '@ant-design/pro-components';
import { useQuery } from '@tanstack/react-query';
import {
  DOCUMENT_EXTRA_LIMITS,
  billTypeText,
  documentExtraCopy,
  inboundBillTypeOptions,
  shanghaiToday,
} from '@wms/contracts';
import { Collapse, Form, Typography, type FormInstance } from 'antd';
import dayjs from 'dayjs';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BusinessDateField } from '../business-date/field';
import { CustomFieldForm } from '../custom-fields/fields';
import { numberingKeys } from '../document-numbering/queries';
import { PartyFields } from '../master-data/party-fields';
import { MasterSelect } from '../master-data/select';
import { receiptEditorCopy as text } from './editor-copy';
import { InboundVehicleField } from './editor-vehicle';

/** P15-C：③ 补充信息折叠区的字段（含自定义字段值），用于「有值/报错自动展开」。 */
const supplementFields = ['businessDate', 'billType', 'containerNo', 'deliveryNo', 'memo', 'customFields'] as const;
const supplementFieldSet: ReadonlySet<string> = new Set(supplementFields);
const supplementKey = 'supplement';
/** 入库单据类型的默认值：系统默认不算「用户已填值」，默认态不因它展开折叠区。 */
const defaultBillType = 'purchase';
/** antd Collapse 展开动效结束后再校正一次滚动，保证该区错误字段落在可视区中部。 */
const supplementExpandSettleMs = 240;

export function isSupplementField(name: readonly (string | number)[]): boolean {
  return supplementFieldSet.has(String(name[0]));
}

function isFilled(value: unknown): boolean {
  if (value == null) return false;
  if (typeof value === 'string') return value.trim().length > 0;
  return true;
}

function customFieldCount(values?: Record<string, unknown>): number {
  if (!values) return 0;
  return Object.values(values).filter(isFilled).length;
}

function nearLimit(value: number, limit: number): boolean {
  return value >= limit * 0.9;
}

export function ReceiptNumberPreview({ form }: { form: FormInstance }) {
  const date = Form.useWatch('businessDate', form);
  const query = useQuery(numberingKeys.rules);
  const rule = query.data?.find((entry) => entry.kind === 'inbound');
  if (!date || query.isError || !rule?.preview || rule.previewError || dayjs(date).format('YYYYMMDD') !== rule.dateKey)
    return <Typography.Text type="secondary">{text.noPreview}</Typography.Text>;
  return <strong>{text.candidate(rule.preview)}</strong>;
}

/** ① 往来方与运输主体：首屏先确认货主 / 送货人 / 仓库 / 车号，再录商品。 */
export function ReceiptPartyFields() {
  return (
    <section className="receipt-section receipt-parties">
      <h2>{text.parties}</h2>
      <div className="receipt-fields">
        <PartyFields
          awaitingContact={text.awaitingContact}
          partyType="owner"
          placeholder={text.searchMaster}
          dropdownCreateLabel={text.createOwner}
        />
        <ProForm.Item name="warehouseCode" label={text.warehouse} rules={[{ required: true }]}>
          <MasterSelect catalog="warehouses" placeholder={text.searchMaster} dropdownCreateLabel={text.createWarehouse} />
        </ProForm.Item>
        <InboundVehicleField />
      </div>
    </section>
  );
}

/**
 * ③ 补充信息：业务日期、单据类型、柜号、随货单号、备注与自定义字段。
 * 默认折叠；该区有用户已填值（编辑回填 / 草稿恢复 / 模板带入 / 自定义字段有值）或该区报错时自动展开，
 * 展开后不再自动收起。折叠不改提交语义：字段始终挂在同一表单上（forceRender）。
 * 外层的 `Form.Item shouldUpdate` 让本区跟着表单状态（含校验结果）重算，不依赖外部回调传信号。
 * `submitTick`：每次提交（发起即算，含服务端 422）递增；只有提交失败时才把首个错误滚入视口并聚焦，
 * 输入期校验只展开、不抢焦点（P15-F2）。
 */
export function ReceiptSupplement({ submitTick }: { submitTick: number }) {
  return (
    <Form.Item noStyle shouldUpdate>
      {() => <ReceiptSupplementFields submitTick={submitTick} />}
    </Form.Item>
  );
}

function ReceiptSupplementFields({ submitTick }: { submitTick: number }) {
  const form = Form.useFormInstance();
  const businessDate = Form.useWatch<string | undefined>('businessDate', form);
  const billType = Form.useWatch<string | undefined>('billType', form);
  const containerNo = Form.useWatch<string | undefined>('containerNo', form);
  const deliveryNo = Form.useWatch<string | undefined>('deliveryNo', form);
  const memo = Form.useWatch<string | undefined>('memo', form);
  const customFields = Form.useWatch<Record<string, unknown> | undefined>('customFields', form);
  const [activeKeys, setActiveKeys] = useState<string[]>([]);
  const expanded = activeKeys.includes(supplementKey);
  // 该区当前是否有校验错误（含服务端 422 定位到本区的字段）。
  const errorField = form.getFieldsError().find((field) => field.errors.length > 0 && isSupplementField(field.name));
  const hasError = Boolean(errorField);
  const errorKey = errorField ? errorField.name.join('.') : '';

  const summary = useMemo(() => {
    const parts: string[] = [];
    const dated = businessDate && dayjs(businessDate).format('YYYY-MM-DD');
    // 默认今天不展开：业务日期默认值与系统单据类型默认值都不算「用户已填值」。
    if (dated && dated !== shanghaiToday()) parts.push(text.summaryDate(dated));
    if (billType && billType !== defaultBillType) parts.push(text.summaryBillType(billTypeText('inbound', billType)));
    if (isFilled(containerNo)) parts.push(text.summaryContainer(String(containerNo).trim()));
    if (isFilled(deliveryNo)) parts.push(text.summaryDelivery(String(deliveryNo).trim()));
    if (isFilled(memo)) parts.push(text.summaryMemo);
    const custom = customFieldCount(customFields);
    if (custom > 0) parts.push(text.summaryCustom(custom));
    return text.supplementSummary(parts);
  }, [billType, businessDate, containerNo, customFields, deliveryNo, memo]);

  const expand = useCallback(() => {
    setActiveKeys((keys) => (keys.includes(supplementKey) ? keys : [supplementKey]));
  }, []);

  useEffect(() => {
    if (summary || hasError) expand();
  }, [expand, hasError, summary]);

  // 只在「提交失败 / 服务端 422」时定位：展开后把首个错误字段滚到视口中部并聚焦
  // （覆盖 antd 原生在折叠态的定位）。每次提交只消费一次，输入期校验不触发。
  const locatedSubmitTick = useRef(0);
  useEffect(() => {
    if (!submitTick || submitTick === locatedSubmitTick.current) return;
    if (!expanded || !errorKey) return;
    locatedSubmitTick.current = submitTick;
    const name = errorKey.split('.');
    const scroll = () => form.scrollToField(name, { focus: true, behavior: 'instant', block: 'center' });
    const frame = requestAnimationFrame(scroll);
    const timer = window.setTimeout(scroll, supplementExpandSettleMs);
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(timer);
    };
  }, [errorKey, expanded, form, submitTick]);

  return (
    <section className="receipt-section receipt-supplement">
      <Collapse
        ghost
        activeKey={activeKeys}
        onChange={(keys) => {
          // 该区仍有校验错误时不折叠：错误保持可见，避免「提交无反应」。
          if (!keys.includes(supplementKey) && hasError) return;
          setActiveKeys(keys);
        }}
        items={[
          {
            key: supplementKey,
            forceRender: true,
            label: (
              <span className="receipt-supplement-title">
                <strong>{text.supplement}</strong>
                <span className="receipt-supplement-summary">{summary || text.supplementHint}</span>
              </span>
            ),
            children: (
              <div className="receipt-supplement-body">
                <div className="receipt-fields">
                  <BusinessDateField compact />
                  <ProFormSelect
                    name="billType"
                    label={documentExtraCopy.billType}
                    options={[...inboundBillTypeOptions]}
                    rules={[{ required: true }]}
                  />
                  <ProFormText
                    name="containerNo"
                    label={text.container}
                    placeholder={text.containerHint}
                    fieldProps={{ maxLength: DOCUMENT_EXTRA_LIMITS.containerNo }}
                  />
                  <ProFormText
                    name="deliveryNo"
                    label={text.deliveryNo}
                    placeholder={text.optional}
                    fieldProps={{ maxLength: 100 }}
                  />
                  <div className="receipt-field-wide">
                    <ProFormTextArea
                      name="memo"
                      label={text.memo}
                      fieldProps={{
                        rows: 2,
                        maxLength: DOCUMENT_EXTRA_LIMITS.memo,
                        showCount: nearLimit(memo?.length ?? 0, DOCUMENT_EXTRA_LIMITS.memo),
                      }}
                    />
                  </div>
                </div>
                <CustomFieldForm objectType="inbound_header" namePrefix={['customFields']} heading />
              </div>
            ),
          },
        ]}
      />
    </section>
  );
}
