import { Alert, Flex, Form, InputNumber, Table, Typography, theme } from 'antd';
import {
  OUTBOUND_ACTUAL_MAX_PACKAGES,
  type BucketAllocation,
  type LineDisposition,
  type OutboundBucketOption,
  type OutboundBucketOptionsLine,
  type ShipmentQuantity,
} from '@wms/contracts';
import { gramsToKilograms } from '../document-lines/measure-format';
import type { ActualForm } from './actual-form';
import { shipmentCopy as text, SHIPMENT_UI as ui } from './shipment-copy';

/** 出库计划行的展示信息（商品型号与计量模式来自单据行，不来自候选桶）。 */
export interface ActualLineInfo {
  measureMode: 'package_tonne' | 'piece_weight';
  productModel?: string | null;
}

export interface BucketTotals {
  pieces: number;
  grams: number;
}

const EMPTY: BucketTotals = { pieces: 0, grams: 0 };

function pieceValue(value: number | null | undefined): number {
  const count = Math.trunc(Number(value ?? 0));
  return Number.isFinite(count) && count > 0 ? count : 0;
}

/** 汇总本次所选桶件数与折吨（按完整实际桶键 `bucket.id` 取值；忽略脏键，候选为空时返回零）。 */
export function selectedBucketTotals(
  options: OutboundBucketOptionsLine | undefined,
  values: Record<string, number | null> | undefined,
): BucketTotals {
  if (!options) return EMPTY;
  return options.buckets.reduce<BucketTotals>(
    (total, bucket) => {
      const pieces = pieceValue(values?.[bucket.id]);
      return { pieces: total.pieces + pieces, grams: total.grams + pieces * bucket.pieceWeightGrams };
    },
    { pieces: 0, grams: 0 },
  );
}

/**
 * 提交用的桶分配：只带本次件数 > 0 的桶；批次/等级/件重全部取该候选桶自己的实际来源，
 * 不得取行级计划限制（服务端仍按当前库存与计划限制复核）。
 */
export function selectedBucketAllocations(
  options: OutboundBucketOptionsLine | undefined,
  values: Record<string, number | null> | undefined,
): BucketAllocation[] {
  if (!options) return [];
  return options.buckets
    .map((bucket) => ({
      batchId: bucket.batchId,
      grade: bucket.grade,
      pieceWeightGrams: bucket.pieceWeightGrams,
      pieces: pieceValue(values?.[bucket.id]),
    }))
    .filter((bucket) => bucket.pieces > 0);
}

function bucketLabel(bucket: OutboundBucketOption): string {
  return `${gramsToKilograms(bucket.pieceWeightGrams)} ${text.kilogramUnit}`;
}

/**
 * F-11a：可访问名称保留「本次件数 + 行序号 + 具体件重」前缀，并追加该实际桶自身的批号/等级，
 * 使同重不同批/级的候选桶具有唯一标签；未分批/未分级也显式标注，避免只靠同重文本冲突。
 */
export function bucketInputLabel(
  index: number,
  bucket: Pick<OutboundBucketOption, 'batchNo' | 'grade' | 'pieceWeightGrams'>,
): string {
  const batch = bucket.batchNo || text.bucketUnbatched;
  const grade = bucket.grade || text.bucketUngraded;
  return `${text.bucketPieces} ${index + 1} ${gramsToKilograms(bucket.pieceWeightGrams)} ${batch} ${grade}`;
}

/** 件重行的「本次实发」列：由所选桶汇总，不单独录入包数/吨数，避免与桶件数不一致。 */
function useDisposition(index: number): LineDisposition {
  const form = Form.useFormInstance<ActualForm>();
  return (Form.useWatch(['lines', index, 'lineDisposition'], form) as LineDisposition | undefined) ?? 'unrecorded';
}

export function BucketActualValue({ index, options }: { index: number; options?: OutboundBucketOptionsLine }) {
  const form = Form.useFormInstance<ActualForm>();
  const disposition = useDisposition(index);
  const values = Form.useWatch(['lines', index, 'bucketPieces'], form) as Record<string, number | null> | undefined;
  if (disposition !== 'shipped') return <Typography.Text type="secondary">{text.blank}</Typography.Text>;
  if (!options) return <Typography.Text type="secondary">{text.bucketLoading}</Typography.Text>;
  if (!options.buckets.length) return <Typography.Text type="secondary">{text.empty}</Typography.Text>;
  const totals = selectedBucketTotals(options, values);
  return <Typography.Text>{text.quantity(totals.pieces, totals.grams)}</Typography.Text>;
}

function BucketSelectedTotal({ index, options }: { index: number; options: OutboundBucketOptionsLine }) {
  const form = Form.useFormInstance<ActualForm>();
  const values = Form.useWatch(['lines', index, 'bucketPieces'], form) as Record<string, number | null> | undefined;
  const totals = selectedBucketTotals(options, values);
  return (
    <Typography.Text strong role="status">
      {text.bucketTotal(totals.pieces, totals.grams)}
    </Typography.Text>
  );
}

/** 件重行的展开区：按具体件重展示候选桶、可用件数与本次件数。 */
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
          pagination={false}
          data-testid="bucket-options-table"
          columns={[
            {
              title: text.bucketModel,
              render: () => info?.productModel || text.empty,
            },
            { title: text.bucketBatch, render: (_, bucket) => bucket.batchNo || text.empty },
            { title: text.bucketGrade, render: (_, bucket) => bucket.grade || text.empty },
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
                  name={['lines', index, 'bucketPieces', bucket.id]}
                  noStyle
                  rules={[{ type: 'number', max: bucket.pieces, message: text.bucketExceeds }]}
                >
                  <InputNumber
                    aria-label={bucketInputLabel(index, bucket)}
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
