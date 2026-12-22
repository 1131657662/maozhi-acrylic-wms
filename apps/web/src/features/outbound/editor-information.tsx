import { ProForm, ProFormSelect, ProFormTextArea } from '@ant-design/pro-components';
import {
  DOCUMENT_EXTRA_LIMITS,
  billTypeText,
  documentExtraCopy,
  outboundBillTypeOptions,
  shanghaiToday,
  type Detail,
} from '@wms/contracts';
import { Collapse, Form } from 'antd';
import dayjs from 'dayjs';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BusinessDateField } from '../business-date/field';
import { CustomFieldForm } from '../custom-fields/fields';
import { ContainerNoField } from '../inbound/container-field';
import { PartyContact, PartySelect } from '../inbound/party-fields';
import { MasterSelect } from '../master-data/select';
import { planEditorCopy as text } from './editor-copy';
import { OutboundVehicleField } from './editor-vehicle';
import { objectCopy } from './object-copy';

/** P15-C：③ 补充信息折叠区的字段（含自定义字段值），用于「有值/报错自动展开」。 */
const supplementFields = ['businessDate', 'billType', 'memo', 'customFields'] as const;
const supplementFieldSet: ReadonlySet<string> = new Set(supplementFields);
const supplementKey = 'supplement';
/** 出库单据类型的默认值：系统默认不算「用户已填值」，默认态不因它展开折叠区。 */
const defaultBillType = 'sales';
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

function Snapshot({ label, value }: { label: string; value?: string | null }) {
  return (
    <ProForm.Item label={label}>
      <span>{value || text.missing}</span>
    </ProForm.Item>
  );
}

/** ① 往来方与运输主体（P21）：货主/客户/仓库 后一行 收货人/车号/柜号；只保留收货人，移除 owner 侧重复送货人。 */
export function PlanPartyFields({ order }: { order?: Detail }) {
  return (
    <section className="receipt-section receipt-parties">
      <h2>{text.parties}</h2>
      <div className="receipt-fields">
        {order ? (
          <>
            <Snapshot label={text.owner} value={order.ownerName} />
            <Snapshot label={text.customer} value={order.customerName} />
            <Snapshot label={text.warehouse} value={order.warehouseName} />
            <Snapshot label={text.receiver} value={order.shipToName} />
          </>
        ) : (
          <>
            {/* P1-3 (Q21): the owner must be chosen explicitly; the default owner is never preselected. */}
            <PartySelect partyType="owner" dropdownCreateLabel={text.createOwner} />
            <PartySelect partyType="customer" dropdownCreateLabel={text.createCustomer} />
            <ProForm.Item name="warehouseCode" label={text.warehouse} rules={[{ required: true }]}>
              <MasterSelect catalog="warehouses" dropdownCreateLabel={text.createWarehouse} />
            </ProForm.Item>
            <PartyContact partyType="customer" awaitingContact={text.awaitingReceiver} />
          </>
        )}
        <OutboundVehicleField />
        <ContainerNoField label={text.container} placeholder={text.containerHint} />
      </div>
    </section>
  );
}

/**
 * ③ 补充信息：业务日期（编辑态只读）、单据类型、备注与自定义字段（柜号已移到①车号旁）。
 * 默认折叠；有用户已填值（编辑回填 / 草稿恢复 / 自定义字段有值）或该区报错时自动展开，展开后不再自动收起。
 * 折叠不改提交语义：字段始终挂在同一表单上（forceRender）。
 * 外层的 `Form.Item shouldUpdate` 让本区跟着表单状态（含校验结果）重算，不依赖外部回调传信号。
 * `submitTick`：每次提交（发起即算，含服务端 422）递增；只有提交失败时才把首个错误滚入视口并聚焦，
 * 输入期校验只展开、不抢焦点（P15-F2）。
 */
export function PlanSupplement({ order, submitTick }: { order?: Detail; submitTick: number }) {
  return (
    <Form.Item noStyle shouldUpdate>
      {() => <PlanSupplementFields order={order} submitTick={submitTick} />}
    </Form.Item>
  );
}

function PlanSupplementFields({ order, submitTick }: { order?: Detail; submitTick: number }) {
  const form = Form.useFormInstance();
  const businessDate = Form.useWatch<string | undefined>('businessDate', form);
  const billType = Form.useWatch<string | undefined>('billType', form);
  const memo = Form.useWatch<string | undefined>('memo', form);
  const customFields = Form.useWatch<Record<string, unknown> | undefined>('customFields', form);
  const [activeKeys, setActiveKeys] = useState<string[]>([]);
  const expanded = activeKeys.includes(supplementKey);
  const errorField = form.getFieldsError().find((field) => field.errors.length > 0 && isSupplementField(field.name));
  const hasError = Boolean(errorField);
  const errorKey = errorField ? errorField.name.join('.') : '';

  const summary = useMemo(() => {
    const parts: string[] = [];
    const dated = businessDate && dayjs(businessDate).format('YYYY-MM-DD');
    // 默认今天与系统单据类型默认值都不算「用户已填值」，默认态保持折叠。
    if (dated && dated !== shanghaiToday()) parts.push(text.summaryDate(dated));
    if (billType && billType !== defaultBillType) parts.push(text.summaryBillType(billTypeText('outbound', billType)));
    if (isFilled(memo)) parts.push(text.summaryMemo);
    const custom = customFieldCount(customFields);
    if (custom > 0) parts.push(text.summaryCustom(custom));
    return text.supplementSummary(parts);
  }, [billType, businessDate, customFields, memo]);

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
                  {order ? (
                    <Snapshot
                      label={text.date}
                      value={
                        order.effectiveBusinessDate && order.businessDate && order.effectiveBusinessDate !== order.businessDate
                          ? `${order.effectiveBusinessDate}（${objectCopy.originalDateValue(order.businessDate)}）`
                          : (order.effectiveBusinessDate ?? order.businessDate)
                      }
                    />
                  ) : (
                    <BusinessDateField compact />
                  )}
                  <ProFormSelect
                    name="billType"
                    label={documentExtraCopy.billType}
                    options={[...outboundBillTypeOptions]}
                    placeholder={order && order.billType == null ? text.missing : documentExtraCopy.chooseType}
                    rules={order && order.billType == null ? [] : [{ required: true }]}
                  />
                  <div className="receipt-field-wide">
                    <ProFormTextArea
                      name="memo"
                      label={text.memo}
                      fieldProps={{ maxLength: DOCUMENT_EXTRA_LIMITS.memo, rows: 2 }}
                    />
                  </div>
                </div>
                <CustomFieldForm objectType="outbound_header" namePrefix={['customFields']} heading />
              </div>
            ),
          },
        ]}
      />
    </section>
  );
}
