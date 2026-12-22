import { Card, Form, InputNumber, Select, Space, Table, Typography } from 'antd';
import type { Dayjs } from 'dayjs';
import { tonnes, correctionCopy, type BucketGroup, type CorrectionSummary } from '@wms/contracts';
import { gramsToTonnes, tonnesDeltaToGrams } from '../../lib/weight-input';
import { gramsToKilograms } from '../document-lines/measure-format';
import { formatTime } from '../../lib/format-time';
import { productLabel } from '../../lib/product-label';
import {
  correctionBucketBatchLabel,
  correctionBucketGradeLabel,
  correctionBucketGroupsFrom,
  correctionBucketKey,
} from './bucket-identity';
export { correctionBucketBatchLabel, correctionBucketGradeLabel, correctionBucketKey } from './bucket-identity';

export interface CorrectionLineFormValues {
  shipmentLineId?: string;
  /** 按包/吨行的更正后包数与吨数；按件重行由桶件数汇总，不再单独填写。 */
  packages?: number;
  weightTonnes?: number;
  /** R1-15：完整实际桶键（批号 + 等级 + 件重）→ 更正后绝对件数；未列出的原桶键按 0 件。 */
  bucketPieces?: Record<string, number | null>;
}
export interface CorrectionFormValues {
  reason: string;
  effectiveBusinessDate?: Dayjs;
  lines: CorrectionLineFormValues[];
}
export type CorrectionLine = CorrectionSummary['lines'][number];
export type CorrectionBucket = CorrectionLine['buckets'][number];

const CORRECTION_BUCKET_PAGE_SIZE = 50;
const CORRECTION_BUCKET_PAGE_SIZES = [20, 50, 100, 200];

const text = {
  correctionBuckets: '更正件重明细',
  correctionBucketsHint:
    '请按原单的批号、等级和单件重量，分别填写更正后件数；同一单件重量下的不同批号或等级请分别填写；未列出的按 0 件处理。不能更改批号、等级或单件重量；如需修改，请撤销后重新登记。',
  batch: '批号',
  grade: '等级',
  unbatched: '未分批',
  batchMissing: '批号缺失',
  ungraded: '未分级',
  pieceWeight: '单件重量',
  originalPieces: '原单件数',
  effectivePieces: '当前有效件数',
  afterPieces: '更正后件数',
  bucketTotal: (pieces: number, grams: number) => `更正后 ${pieces} 件 / ${tonnes(grams)} 吨`,
  bucketTotalCount: (total: number) => `共 ${total} 条件重明细`,
  original: '原单值',
  effective: '更正前有效值',
  afterPackages: '更正后包数',
  afterTonnes: '更正后吨数',
  delta: '本次差额',
};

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

/** 本次提交的件数/折吨：件重行按完整实际桶键的桶件数汇总，按包/吨行取填写值。 */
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

/** 件重行的初始桶件数：按完整实际桶键取所选批次当前有效件数；未列出的桶按 0。 */
export function bucketPiecesOf(buckets: CorrectionBucket[]): Record<string, number> {
  return Object.fromEntries(buckets.map((bucket) => [correctionBucketKey(bucket), bucket.effective.packages]));
}

/**
 * R1-15：更正提交用 bucketGroups（全量绝对件数，含 0；未列出原桶=0 语义保持）。
 * 只允许原确认实际桶键（batchId/grade/pieceWeightGrams 均取该桶自身），不换桶/不加桶；
 * 同一实际 (batchId, grade) 合并为一组 amounts，不同批号/等级的桶不得混组或互相代填。
 */
export function correctionBucketGroups(line: CorrectionLine, input: CorrectionLineFormValues): BucketGroup[] {
  return correctionBucketGroupsFrom(correctionBuckets(line, input.shipmentLineId), input.bucketPieces);
}

export function CorrectionLineFields({ line, index }: { line: CorrectionLine; index: number }) {
  const form = Form.useFormInstance<CorrectionFormValues>();
  const selected = Form.useWatch(['lines', index, 'shipmentLineId'], form) ?? line.shipments?.[0]?.shipmentLineId;
  const selectedLine = selectedCorrectionLine(line, selected);
  const pieceMode = line.measureMode === 'piece_weight';
  const buckets = correctionBuckets(line, selected);
  // R1-17：useWatch 只用于触发重渲染；桶件数始终从表单 store 读取完整对象——
  // 10,000 桶分页时其它页字段已卸载，useWatch 的嵌套返回值只含当前已挂载字段。
  Form.useWatch(['lines', index], form);
  const stored = form.getFieldValue(['lines', index]) as CorrectionLineFormValues | undefined;
  // 表单值尚未挂载时按当前选择回退，避免首帧把「更正后 0 件」当成差额。
  const totals = correctionTotals(
    line,
    stored ??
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
              rowKey={correctionBucketKey}
              dataSource={buckets}
              pagination={{
                pageSize: CORRECTION_BUCKET_PAGE_SIZE,
                hideOnSinglePage: true,
                showSizeChanger: buckets.length > CORRECTION_BUCKET_PAGE_SIZE,
                pageSizeOptions: CORRECTION_BUCKET_PAGE_SIZES,
                showQuickJumper: buckets.length > CORRECTION_BUCKET_PAGE_SIZE,
                showTotal: (total) => text.bucketTotalCount(total),
              }}
              data-testid="correction-buckets"
              columns={[
                {
                  title: text.pieceWeight,
                  align: 'right',
                  render: (_, bucket) => `${gramsToKilograms(bucket.pieceWeightGrams)} kg`,
                },
                { title: text.originalPieces, align: 'right', render: (_, bucket) => bucket.original.packages },
                { title: text.effectivePieces, align: 'right', render: (_, bucket) => bucket.effective.packages },
                // R1-15：原桶自身实际批号/等级（不显示 UUID、不套用计划行限制）；同件重不同批/级各占一行。
                { title: text.batch, render: (_, bucket) => correctionBucketBatchLabel(bucket) },
                { title: text.grade, render: (_, bucket) => correctionBucketGradeLabel(bucket) },
                {
                  title: text.afterPieces,
                  width: 220,
                  render: (_, bucket) => (
                    <Form.Item
                      name={['lines', index, 'bucketPieces', correctionBucketKey(bucket)]}
                      noStyle
                      rules={[{ required: true, message: text.afterPieces }]}
                    >
                      <InputNumber
                        aria-label={`${gramsToKilograms(bucket.pieceWeightGrams)} 千克 ${text.afterPieces}（${correctionBucketBatchLabel(bucket)} · ${correctionBucketGradeLabel(bucket)}）`}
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
