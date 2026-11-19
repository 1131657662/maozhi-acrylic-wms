import { ProForm, ProFormDigit, ProFormList, ProFormText } from '@ant-design/pro-components';
import { DOCUMENT_EXTRA_LIMITS, documentExtraCopy, inboundLineInputSchema } from '@wms/contracts';
import { Button, Form, Popconfirm } from 'antd';
import { tonnesToGrams } from '../../lib/weight-input';
import { MasterSelect } from '../master-data/select';
import { receiptEditorCopy as text } from './editor-copy';
import { ReceiptTotals } from './editor-footer';

export interface ReceiptLine {
  productCode?: string;
  packages?: number;
  weightTonnes?: number;
  memo?: string | null;
}
const maxLines = 50;
const tonneStep = 0.0001;
const maxTonnes = 99999999.9999;
function LineFields({ index, onAdd }: { index: number; onAdd: () => void }) {
  const form = Form.useFormInstance();
  return (
    <>
      <div role="cell">
        <ProForm.Item
          name="productCode"
          label={text.product}
          rules={[
            { required: true, message: text.choose },
            {
              validator: async (_, code) => {
                const lines: ReceiptLine[] = form.getFieldValue('lines') ?? [];
                if (code && lines.slice(0, index).some((line) => line?.productCode === code))
                  throw new Error(text.duplicate);
              },
            },
          ]}
        >
          <MasterSelect catalog="products" placeholder={text.searchProduct} compactEntry />
        </ProForm.Item>
      </div>
      <div role="cell">
        <ProFormDigit
          name="packages"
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
          fieldProps={{ min: 1, precision: 0, step: 1 }}
        />
      </div>
      <div role="cell">
        <ProFormDigit
          name="weightTonnes"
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
          fieldProps={{ min: tonneStep, max: maxTonnes, precision: 4, step: tonneStep }}
        />
      </div>
      <div role="cell">
        <ProFormText
          name="memo"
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
                <span role="rowheader">{text.row(index)}</span>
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
                <div role="cell">
                  <Popconfirm
                    title={text.confirmRemoval(index)}
                    okText={text.confirmDelete}
                    cancelText={text.cancel}
                    disabled={busy || count <= 1}
                    onConfirm={() => {
                      if (!busy && count > 1) actions.remove(index);
                    }}
                  >
                    <Button type="link" disabled={busy || count <= 1} aria-label={text.remove(index)}>
                      {text.delete}
                    </Button>
                  </Popconfirm>
                </div>
              </div>
            )}
          </ProFormList>
          <ReceiptTotals />
        </div>
      </div>
    </section>
  );
}
