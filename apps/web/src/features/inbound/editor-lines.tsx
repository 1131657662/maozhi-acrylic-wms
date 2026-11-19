import { DeleteOutlined } from '@ant-design/icons';
import { ProForm, ProFormDigit, ProFormList, ProFormTextArea } from '@ant-design/pro-components';
import { DOCUMENT_EXTRA_LIMITS, documentExtraCopy, inboundLineInputSchema } from '@wms/contracts';
import { Button, Form, Typography } from 'antd';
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
function LineFields({ index }: { index: number }) {
  const form = Form.useFormInstance();
  return (
    <div className="receipt-line-fields">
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
        <MasterSelect catalog="products" />
      </ProForm.Item>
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
      <ProFormTextArea
        name="memo"
        label={documentExtraCopy.lineMemo}
        fieldProps={{ maxLength: DOCUMENT_EXTRA_LIMITS.memo, rows: 1 }}
      />
    </div>
  );
}

export function ReceiptLines() {
  return (
    <section className="receipt-section">
      <h2>{text.detail}</h2>
      <Typography.Paragraph type="secondary">{text.quantityHint}</Typography.Paragraph>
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
          <div className="receipt-line">
            <div className="receipt-line-heading">
              <strong>{text.row(index)}</strong>
              <Button
                type="text"
                icon={<DeleteOutlined />}
                disabled={count <= 1 ? true : undefined}
                aria-label={text.remove(index)}
                onClick={() => actions.remove(index)}
              >
                {text.delete}
              </Button>
            </div>
            <LineFields index={index} />
          </div>
        )}
      </ProFormList>
      <ReceiptTotals />
    </section>
  );
}
