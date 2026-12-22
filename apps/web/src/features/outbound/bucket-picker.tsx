import { Alert, Flex, Form, InputNumber, Table, Typography, theme, type FormInstance } from 'antd';
import {
  OUTBOUND_ACTUAL_MAX_PACKAGES,
  type LineDisposition,
  type OutboundBucketOption,
  type OutboundBucketOptionsLine,
  type ShipmentQuantity,
} from '@wms/contracts';
import { gramsToKilograms } from '../document-lines/measure-format';
import type { ActualForm } from './actual-form';
import { shipmentCopy as text, SHIPMENT_UI as ui } from './shipment-copy';
import {
  bucketBatchLabel,
  bucketGradeLabel,
  bucketIdentityLabel,
  bucketKey,
  selectedBucketTotals,
} from './bucket-identity';

export * from './bucket-identity';

/** 出库计划行的展示信息（商品型号与计量模式来自单据行，不来自候选桶）。 */
export interface ActualLineInfo {
  measureMode: 'package_tonne' | 'piece_weight';
  productModel?: string | null;
}

function bucketLabel(bucket: OutboundBucketOption): string {
  return `${gramsToKilograms(bucket.pieceWeightGrams)} ${text.kilogramUnit}`;
}

/**
 * 读取某行完整桶件数值（键=完整实际桶键）。
 * R1-17 10,000 桶分页：useWatch 对嵌套对象只返回当前已挂载字段的键；分页切换会卸载其它页的输入框。
 * 因此 useWatch 仅用于触发重渲染，真正的值始终从表单 store 读取（preserve 保留的跨页输入全部计入）。
 */
export function useBucketPieces(form: FormInstance<ActualForm>, index: number) {
  Form.useWatch(['lines', index, 'bucketPieces'], form);
  return form.getFieldValue(['lines', index, 'bucketPieces']) as Record<string, number | null> | undefined;
}

/** 件重行的「本次实发」列：由所选桶汇总，不单独录入包数/吨数，避免与桶件数不一致。 */
function useDisposition(index: number): LineDisposition {
  const form = Form.useFormInstance<ActualForm>();
  return (Form.useWatch(['lines', index, 'lineDisposition'], form) as LineDisposition | undefined) ?? 'unrecorded';
}

export function BucketActualValue({ index, options }: { index: number; options?: OutboundBucketOptionsLine }) {
  const form = Form.useFormInstance<ActualForm>();
  const disposition = useDisposition(index);
  const values = useBucketPieces(form, index);
  if (disposition !== 'shipped') return <Typography.Text type="secondary">{text.blank}</Typography.Text>;
  if (!options) return <Typography.Text type="secondary">{text.bucketLoading}</Typography.Text>;
  if (!options.buckets.length) return <Typography.Text type="secondary">{text.empty}</Typography.Text>;
  const totals = selectedBucketTotals(options, values);
  return <Typography.Text>{text.quantity(totals.pieces, totals.grams)}</Typography.Text>;
}

function BucketSelectedTotal({ index, options }: { index: number; options: OutboundBucketOptionsLine }) {
  const form = Form.useFormInstance<ActualForm>();
  const values = useBucketPieces(form, index);
  const totals = selectedBucketTotals(options, values);
  return (
    <Typography.Text strong role="status">
      {text.bucketTotal(totals.pieces, totals.grams)}
    </Typography.Text>
  );
}

/**
 * 件重行的展开区：按完整实际库存身份（实际批号 + 实际等级 + 具体件重）逐桶展示候选并填写本次件数。
 * 行键/输入键=稳定完整桶键；同件重不同批号/等级各自独立一行，互不串输入。
 * 10,000 桶分页显示全部（显示总桶数、可跳页），表单值按完整桶键保留，不截断、不丢输入。
 */
export function BucketLinePicker({
  line,
  index,
  info,
  options,
}: {
  line: ShipmentQuantity;
  index: number;
  info: ActualLineInfo | undefined;
  options?: OutboundBucketOptionsLine;
}) {
  const { token } = theme.useToken();
  const disposition = useDisposition(index);
  const disabled = disposition !== 'shipped' && disposition !== 'unrecorded';
  if (disabled)
    return (
      <Typography.Text type="secondary" data-testid={`bucket-picker-disabled-${line.lineId}`}>
        {disposition === 'not_shipped' ? text.notShippedHint : text.weightPendingHint}
      </Typography.Text>
    );
  if (!options) return <Typography.Text type="secondary">{text.bucketLoading}</Typography.Text>;
  if (!options.buckets.length)
    return <Alert type="warning" showIcon title={text.bucketEmpty} data-testid="bucket-empty" />;
  return (
    <div data-testid={`bucket-picker-${line.lineId}`} style={{ paddingBlock: token.paddingXS }}>
      <Flex vertical gap="small">
        <Typography.Text type="secondary">{text.bucketHint}</Typography.Text>
        <Table<OutboundBucketOption>
          size="small"
          rowKey="id"
          dataSource={options.buckets}
          pagination={{
            pageSize: ui.bucketPageSize,
            hideOnSinglePage: true,
            showSizeChanger: options.buckets.length > ui.bucketPageSize,
            pageSizeOptions: ui.bucketPageSizeOptions,
            showQuickJumper: options.buckets.length > ui.bucketPageSize,
            showTotal: (total) => text.bucketTotalCount(total),
          }}
          data-testid="bucket-options-table"
          columns={[
            {
              title: text.bucketModel,
              render: () => info?.productModel || text.empty,
            },
            // 实际库存桶自己的批号/等级（不是计划行的限制条件，也不显示内部 UUID）。
            { title: text.bucketBatch, render: (_, bucket) => bucketBatchLabel(bucket) },
            { title: text.bucketGrade, render: (_, bucket) => bucketGradeLabel(bucket) },
            { title: text.bucketPieceWeight, align: 'right', render: (_, bucket) => bucketLabel(bucket) },
            {
              title: text.bucketAvailable,
              align: 'right',
              render: (_, bucket) => `${bucket.pieces} ${text.pieceUnit}`,
            },
            {
              title: text.bucketPieces,
              width: ui.bucketInputWidth,
              render: (_, bucket) => (
                <Form.Item
                  name={['lines', index, 'bucketPieces', bucketKey(bucket)]}
                  noStyle
                  rules={[{ type: 'number', max: bucket.pieces, message: text.bucketExceeds }]}
                >
                  <InputNumber
                    aria-label={`${text.bucketPieces} ${index + 1} ${gramsToKilograms(bucket.pieceWeightGrams)} ${bucketIdentityLabel(bucket)}`}
                    min={0}
                    max={OUTBOUND_ACTUAL_MAX_PACKAGES}
                    precision={0}
                    suffix={text.pieceUnit}
                  />
                </Form.Item>
              ),
            },
          ]}
        />
        <Flex justify="flex-end">
          <BucketSelectedTotal index={index} options={options} />
        </Flex>
      </Flex>
    </div>
  );
}
