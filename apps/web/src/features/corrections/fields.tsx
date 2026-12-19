import { Card, Form, InputNumber, Select, Space, Table, Typography } from 'antd';
import type { Dayjs } from 'dayjs';
import { tonnes, correctionCopy, type CorrectionSummary } from '@wms/contracts';
import { gramsToTonnes, tonnesDeltaToGrams } from '../../lib/weight-input';
import { gramsToKilograms } from '../document-lines/measure-format';
import { formatTime } from '../../lib/format-time';
import { productLabel } from '../../lib/product-label';

export interface CorrectionLineFormValues {
  shipmentLineId?: string;
  /** 按包/吨行的更正后包数与吨数；按件重行由桶件数汇总，不再单独填写。 */
  packages?: number;
  weightTonnes?: number;
  /** 按件重行：完整实际桶键（batchId + grade + 具体件重）→ 更正后绝对件数。 */
  bucketPieces?: Record<string, number | null>;
}
export interface CorrectionFormValues {
  reason: string;
  effectiveBusinessDate?: Dayjs;
  lines: CorrectionLineFormValues[];
}
export type CorrectionLine = CorrectionSummary['lines'][number];
export type CorrectionBucket = CorrectionLine['buckets'][number];

const text = {
  correctionBuckets: '件重桶更正',
  correctionBucketsHint: '按原桶键填写更正后件数；未列出的原桶键按 0 件处理。不得换桶或改具体件重，要换桶请撤销重录。',
  pieceWeight: '具体件重',
  batch: '批次',
  grade: '等级',
  bucketBatched: '已分批',
  bucketUnbatched: '未分批',
  bucketBatchMissing: '批号缺失',
  bucketUngraded: '未分级',
  originalPieces: '原单件数',
  effectivePieces: '当前有效件数',
  afterPieces: '更正后件数',
  bucketTotal: (pieces: number, grams: number) => `更正后 ${pieces} 件 / ${tonnes(grams)} 吨`,
  original: '原单值',
  effective: '更正前有效值',
  afterPackages: '更正后包数',
  afterTonnes: '更正后吨数',
  delta: '本次差额',
};

/**
 * F-03：件重桶表单/表格键必须包含实际 bucketId、grade 与具体件重（与 D3 完整桶键一致）；
 * 仅用 pieceWeightGrams 会让同重不同批/级的桶互相串值。用 JSON 数组避免分隔符碰撞。
 */
export function correctionBucketKey(
  bucket: Pick<CorrectionBucket, 'batchId' | 'grade' | 'pieceWeightGrams'>,
): string {
  return JSON.stringify([bucket.batchId ?? null, bucket.grade ?? null, bucket.pieceWeightGrams]);
}

/**
 * P13-WX R3（§9.5）：桶展示用实际业务批号（batchNo，来自 product_batches），绝不显示内部 UUID。
 * - 无批次（batchId 为空）→「未分批」；
 * - 有批次且带实际批号 → 显示批号（同重同等级不同批可辨）；
 * - 有批次但缺批号（旧数据/批次档案缺号）→「批号缺失」（不伪造批号，也不以「已分批」冒充可辨）；
 * - 调用方未提供 batchNo 字段（旧调用兼容）→ 沿用「已分批」。
 */
export function correctionBucketBatchText(
  bucket: Pick<CorrectionBucket, 'batchId'> & { batchNo?: string | null },
): string {
  if (!bucket.batchId) return text.bucketUnbatched;
  if (bucket.batchNo === undefined) return text.bucketBatched;
  const batchNo = String(bucket.batchNo ?? '').trim();
  return batchNo ? batchNo : text.bucketBatchMissing;
}

export function correctionBucketGradeText(bucket: Pick<CorrectionBucket, 'grade'>): string {
  return bucket.grade || text.bucketUngraded;
}

/** 可访问名称保留原有「具体件重 + 更正后件数」前缀，并补充桶自身批次/等级以区分同重桶。 */
export function correctionBucketInputLabel(
  bucket: Pick<CorrectionBucket, 'batchId' | 'grade' | 'pieceWeightGrams'> & { batchNo?: string | null },
): string {
  return `${gramsToKilograms(bucket.pieceWeightGrams)} 千克 ${text.afterPieces} ${correctionBucketBatchText(bucket)} ${correctionBucketGradeText(bucket)}`;
}

export function selectedCorrectionLine(line: CorrectionLine, shipmentLineId?: string) {
  const shipment = line.shipments?.find((sh) => sh.shipmentLineId === shipmentLineId);
  return shipment ? { ...line, original: shipment.original, effective: shipment.effective } : line;
}

export function selectedShipment(line: CorrectionLine, shipmentLineId?: string) {
  const shipments = line.shipments ?? [];
  return shipments.find((sh) => sh.shipmentLineId === shipmentLineId) ?? shipments[0];
}

/** 件重行可选的原桶键：多批次时取所选发货批次的桶，单批次直接取该行桶。 */
export function correctionBuckets(line: CorrectionLine, shipmentLineId?: string): CorrectionBucket[] {
  if (line.measureMode !== 'piece_weight') return [];
  return selectedShipment(line, shipmentLineId)?.buckets ?? line.buckets;
}

/** 件数输入归一：非数字/负数按 0，其余取整。 */
export function pieceCount(value: number | null | undefined): number {
  const raw = Number(value ?? 0);
  return Number.isFinite(raw) && raw > 0 ? Math.trunc(raw) : 0;
}

/** 本次提交的件数/折吨：件重行由桶件数汇总，按包/吨行取填写值。 */
export function correctionTotals(
  line: CorrectionLine,
  input: CorrectionLineFormValues,
): { packages: number; weightGrams: number } {
  if (line.measureMode === 'piece_weight') {
    const values = input.bucketPieces ?? {};
    return correctionBuckets(line, input.shipmentLineId).reduce(
      (total, bucket) => {
        const pieces = pieceCount(values[correctionBucketKey(bucket)]);
        return {
          packages: total.packages + pieces,
          weightGrams: total.weightGrams + pieces * bucket.pieceWeightGrams,
        };
      },
      { packages: 0, weightGrams: 0 },
    );
  }
  return {
    packages: input.packages ?? 0,
    weightGrams: tonnesDeltaToGrams(input.weightTonnes ?? 0),
  };
}

/** 件重行的初始桶件数：取所选批次当前有效件数，未列出的桶按 0。 */
export function bucketPiecesOf(buckets: CorrectionBucket[]): Record<string, number> {
  return Object.fromEntries(buckets.map((bucket) => [correctionBucketKey(bucket), bucket.effective.packages]));
}

export function CorrectionLineFields({ line, index }: { line: CorrectionLine; index: number }) {
  const form = Form.useFormInstance<CorrectionFormValues>();
  const selected = Form.useWatch(['lines', index, 'shipmentLineId'], form) ?? line.shipments?.[0]?.shipmentLineId;
  const selectedLine = selectedCorrectionLine(line, selected);
  const pieceMode = line.measureMode === 'piece_weight';
  const buckets = correctionBuckets(line, selected);
  const watched = Form.useWatch(['lines', index], form) as CorrectionLineFormValues | undefined;
  // 表单值尚未挂载时按当前选择回退，避免首帧把「更正后 0 件」当成差额。
  const totals = correctionTotals(
    line,
    watched ??
      (pieceMode
        ? { bucketPieces: bucketPiecesOf(buckets) }
        : {
            packages: selectedLine.effective.packages,
            weightTonnes: gramsToTonnes(selectedLine.effective.weightGrams),
          }),
  );
  const packages = totals.packages;
  const weightGrams = totals.weightGrams;
  const packagesDelta = packages - selectedLine.effective.packages;
  const weightDelta = weightGrams - selectedLine.effective.weightGrams;
  return (
    <Card size="small" title={productLabel(line.productName, line.productCode)}>
      <Space orientation="vertical" style={{ width: '100%' }}>
        {Boolean(line.shipments?.length) && (
          <Form.Item
            name={['lines', index, 'shipmentLineId']}
            label={correctionCopy.chooseShipment}
            rules={[{ required: true, message: correctionCopy.chooseShipment }]}
          >
            <Select
              aria-label={correctionCopy.chooseShipment}
              options={line.shipments!.map((sh) => ({
                value: sh.shipmentLineId,
                label: correctionCopy.shipment(sh.seq, sh.vehicleNo, formatTime(sh.shippedAt)),
              }))}
              onChange={(id) => {
                const next = selectedCorrectionLine(line, id);
                const nextBuckets = correctionBuckets(line, id);
                form.setFieldValue(['lines', index, 'packages'], next.effective.packages);
                form.setFieldValue(['lines', index, 'weightTonnes'], gramsToTonnes(next.effective.weightGrams));
                if (pieceMode) form.setFieldValue(['lines', index, 'bucketPieces'], bucketPiecesOf(nextBuckets));
              }}
            />
          </Form.Item>
        )}
        <Typography.Text>
          {text.original}：{selectedLine.original.packages} 包 / {tonnes(selectedLine.original.weightGrams)} 吨
        </Typography.Text>
        <Typography.Text>
          {text.effective}：{selectedLine.effective.packages} 包 / {tonnes(selectedLine.effective.weightGrams)} 吨
        </Typography.Text>
        {pieceMode ? (
          <>
            <Typography.Text type="secondary">{text.correctionBucketsHint}</Typography.Text>
            <Table<CorrectionBucket>
              size="small"
              rowKey={(bucket) => correctionBucketKey(bucket)}
              dataSource={buckets}
              pagination={false}
              data-testid="correction-buckets"
              columns={[
                {
                  title: text.batch,
                  render: (_, bucket) => correctionBucketBatchText(bucket),
                },
                {
                  title: text.grade,
                  render: (_, bucket) => correctionBucketGradeText(bucket),
                },
                {
                  title: text.pieceWeight,
                  align: 'right',
                  render: (_, bucket) => `${gramsToKilograms(bucket.pieceWeightGrams)} kg`,
                },
                { title: text.originalPieces, align: 'right', render: (_, bucket) => bucket.original.packages },
                { title: text.effectivePieces, align: 'right', render: (_, bucket) => bucket.effective.packages },
                {
                  title: text.afterPieces,
                  width: 150,
                  render: (_, bucket) => (
                    <Form.Item
                      name={['lines', index, 'bucketPieces', correctionBucketKey(bucket)]}
                      noStyle
                      rules={[{ required: true, message: text.afterPieces }]}
                    >
                      <InputNumber
                        aria-label={correctionBucketInputLabel(bucket)}
                        min={0}
                        max={1_000_000}
                        precision={0}
                      />
                    </Form.Item>
                  ),
                },
              ]}
            />
            <Typography.Text role="status">{text.bucketTotal(packages, weightGrams)}</Typography.Text>
          </>
        ) : (
          <>
            <Form.Item name={['lines', index, 'packages']} label={text.afterPackages} rules={[{ required: true }]}>
              <InputNumber
                min={0}
                max={1_000_000}
                precision={0}
                aria-label={`${productLabel(line.productName, line.productCode)} ${text.afterPackages}`}
              />
            </Form.Item>
            <Form.Item name={['lines', index, 'weightTonnes']} label={text.afterTonnes} rules={[{ required: true }]}>
              <InputNumber
                min={0}
                max={99999999.9999}
                precision={4}
                step={0.0001}
                aria-label={`${productLabel(line.productName, line.productCode)} ${text.afterTonnes}`}
              />
            </Form.Item>
          </>
        )}
        <Typography.Text role="status">
          {text.delta}：{packagesDelta >= 0 ? '+' : ''}
          {packagesDelta}
          {pieceMode ? ' 件' : ' 包'} / {weightDelta >= 0 ? '+' : ''}
          {tonnes(weightDelta)} 吨
        </Typography.Text>
      </Space>
    </Card>
  );
}
