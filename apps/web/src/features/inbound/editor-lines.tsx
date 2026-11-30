import { ProForm, ProFormDigit, ProFormList, ProFormText } from '@ant-design/pro-components';
import { DOCUMENT_EXTRA_LIMITS, documentExtraCopy, inboundLineInputSchema } from '@wms/contracts';
import { CopyOutlined, DeleteOutlined } from '@ant-design/icons';
import { useState, type ClipboardEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { masterDataKeys } from '../master-data/keys';
import { useMasterItem } from '../master-data/use-master-item';
import { Form, Popconfirm } from 'antd';
import { tonnesToGrams } from '../../lib/weight-input';
import { HintIconButton } from '../../components/HintIconButton';
import { MasterSelect } from '../master-data/select';
import { CustomFieldLineFields } from '../custom-fields/fields';
import { receiptEditorCopy as text } from './editor-copy';

export interface ReceiptLine {
  productCode?: string;
  packages?: number;
  weightTonnes?: number;
  memo?: string | null;
  customFields?: Record<string, unknown>;
}
const maxLines = 50;
const tonneStep = 0.0001;
const maxTonnes = 99999999.9999;
function rejectSignedOrExponentialPaste(event: ClipboardEvent<HTMLInputElement>) {
  if (/[eE+-]/.test(event.clipboardData.getData('text/plain'))) event.preventDefault();
}
function LineFields({ index, onAdd }: { index: number; onAdd: () => void }) {
  const form = Form.useFormInstance();
  const code = Form.useWatch(['lines', index, 'productCode'], form);
  const product = useMasterItem('products', code);
  const client = useQueryClient();
  return (
    <>
      <div role="cell" onKeyDownCapture={(event) => {
        if (event.key !== 'Tab' || event.shiftKey || !(event.target instanceof HTMLInputElement)) return;
        if (event.target.getAttribute('aria-expanded') === 'true') return;
        event.preventDefault();
        form.scrollToField(['lines', index, 'packages'], { focus: true, block: 'nearest' });
      }}>
        <ProForm.Item
          name="productCode"
          label={text.product}
          extra={product.data && !product.data.active ? <strong className="receipt-inactive">{text.inactiveProduct}</strong> : undefined}
          rules={[
            { required: true, message: text.choose },
            {
              validator: async (_, code) => {
                if (!code) return;
                const query = { ...masterDataKeys.detail('products', code), networkMode: 'always' as const, retry: false };
                const item = navigator.onLine ? await client.fetchQuery(query) : await client.ensureQueryData(query);
                if (!item.active) throw new Error(text.inactiveProduct);
              },
            },
          ]}
        >
          <MasterSelect catalog="products" placeholder={text.searchProduct} dropdownCreateLabel={text.createProduct} />
        </ProForm.Item>
      </div>
      <div role="cell">
        <ProFormDigit
          name="packages"
          placeholder={text.piecesHint}
          label={text.packages}
          rules={[
            { required: true, message: text.enterPackages },
            {
              validator: async (_, value) => {
                if (value != null && !inboundLineInputSchema.shape.packages.safeParse(value).success)
                  throw new Error(text.packageRange);
              },
            },
          ]}
          fieldProps={{ controls: false, onPaste: rejectSignedOrExponentialPaste, min: 1, precision: 0, step: 1 }}
        />
      </div>
      <div role="cell">
        <ProFormDigit
          name="weightTonnes"
          placeholder="0.0000"
          label={text.tonnes}
          rules={[
            { required: true, message: text.enterTonnes },
            {
              validator: async (_, value) => {
                if (value != null && !inboundLineInputSchema.shape.weightGrams.safeParse(tonnesToGrams(value)).success)
                  throw new Error(text.tonneRange);
              },
            },
          ]}
          fieldProps={{ controls: false, onPaste: rejectSignedOrExponentialPaste, min: tonneStep, max: maxTonnes, precision: 4, step: tonneStep }}
        />
      </div>
      <div role="cell">
        <ProFormText
          name="memo"
          placeholder={text.optional}
          label={documentExtraCopy.lineMemo}
          fieldProps={{
            maxLength: DOCUMENT_EXTRA_LIMITS.memo,
            onPressEnter: (event) => {
              if (event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) return;
              event.preventDefault();
              if (!event.repeat) onAdd();
            },
          }}
        />
      </div>
    </>
  );
}

function LineDeleteButton({ index, disabled, onRemove }: { index: number; disabled: boolean; onRemove: () => void }) {
  const [confirming, setConfirming] = useState(false);
  return (
    <Popconfirm
      title={text.confirmRemoval(index)} okText={text.confirmDelete} cancelText={text.cancel}
      disabled={disabled} onOpenChange={setConfirming} onConfirm={() => { if (!disabled) onRemove(); }}
    >
      <span>
        <HintIconButton type="text" className="receipt-delete" icon={<DeleteOutlined />}
          disabled={disabled} aria-label={text.remove(index)} hideHint={confirming} />
      </span>
    </Popconfirm>
  );
}

export function ReceiptLines({ busy }: { busy: boolean }) {
  const form = Form.useFormInstance();
  const headings = [text.sequence, text.product, text.packages, text.tonnes, documentExtraCopy.lineMemo, text.action];
  return (
    <section className="receipt-section">
      <h2>{text.detail}</h2>
      <div className="receipt-table-scroll">
        <div role="table" aria-label={text.detail} className="receipt-table">
          <div role="row" className="receipt-columns receipt-table-head">
            {headings.map((heading) => (
              <span key={heading} role="columnheader">
                {heading}
              </span>
            ))}
          </div>
          <ProFormList
            name="lines"
            initialValue={[{}]}
            min={1}
            max={maxLines}
            creatorButtonProps={{ creatorButtonText: text.add }}
            copyIconProps={false}
            actionRender={() => []}
            itemRender={({ listDom }) => listDom}
          >
            {(_field, index, actions, count) => (
              <div className="receipt-columns receipt-line" role="row">
                <span role="rowheader">{index + 1}</span>
                <LineFields
                  index={index}
                  onAdd={() => {
                    if (busy || count >= maxLines) return;
                    actions.add({}, index + 1);
                    requestAnimationFrame(() =>
                      form.scrollToField(['lines', index + 1, 'productCode'], { focus: true, block: 'nearest' }),
                    );
                  }}
                />
                <CustomFieldLineFields objectType="inbound_line" namePrefix={['customFields']} />
                <div role="cell" className="receipt-actions">
                  <HintIconButton type="text" icon={<CopyOutlined />} disabled={busy || count >= maxLines}
                    aria-label={text.copyRow(index)} onClick={() => actions.add({ ...form.getFieldValue(['lines', index]) }, index + 1)} />
                  <LineDeleteButton index={index} disabled={busy || count <= 1} onRemove={() => actions.remove(index)} />
                </div>
              </div>
            )}
          </ProFormList>

        </div>
      </div>
    </section>
  );
}
