import { Alert, Card, Collapse, Descriptions, Space, Timeline, Typography } from 'antd';
import { tonnes, correctionCopy, type CorrectionSummary } from '@wms/contracts';
import { formatTime } from '../../lib/format-time';
import { isInternalProductCode } from '../../lib/product-label';
import { gramsToKilograms } from '../document-lines/measure-format';
import { reasonText } from '../document-lifecycle/reason-copy';
import { correctionBucketBatchText, correctionBucketGradeText } from './fields';

const bucketCopy = {
  effectiveTitle: '件重桶有效件数',
  recordTitle: '件重桶差额',
};

function bucketProductLabel(productCode: string) {
  return isInternalProductCode(productCode) ? '库存商品' : productCode;
}

function piecesText(pieces: number) {
  return `${pieces} 件`;
}

function deltaText(delta: number) {
  return `${delta >= 0 ? '+' : ''}${delta}`;
}

/** P13-WX R3（§9.5）：件重桶展示实际业务批号 + 等级（无批显示「未分批」，缺批号旧数据显示「批号缺失」；绝不显示 UUID）。 */
function bucketTag(bucket: Parameters<typeof correctionBucketBatchText>[0] & Parameters<typeof correctionBucketGradeText>[0]) {
  return `（${correctionBucketBatchText(bucket)} · ${correctionBucketGradeText(bucket)}）`;
}

export function CorrectionSummaryPanel({
  summary,
  number,
  createdAt,
  title = '更正与有效数量',
  emptyLabel,
  inline = false,
}: {
  summary: CorrectionSummary;
  number: string;
  createdAt: string;
  title?: string;
  emptyLabel?: string;
  inline?: boolean;
}) {
  const content = (
    <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
      {summary.offset && <Alert type="info" title="原单已撤销，更正链已抵消，不再允许更正" />}
      <Descriptions
        column={2}
        items={[
          {
            key: 'original',
            label: '原单数量',
            children: `${summary.original.packages} 包 / ${tonnes(summary.original.weightGrams)} 吨`,
          },
          {
            key: 'effective',
            label: '有效数量',
            children: `${summary.effective.packages} 包 / ${tonnes(summary.effective.weightGrams)} 吨`,
          },
          {
            key: 'delta',
            label: '累计差额',
            children: `${summary.delta.packages >= 0 ? '+' : ''}${summary.delta.packages} 包 / ${summary.delta.weightGrams >= 0 ? '+' : ''}${tonnes(summary.delta.weightGrams)} 吨`,
          },
          {
            key: 'latest',
            label: '最近一次更正',
            children: summary.latest
              ? `${summary.latest.number} · ${formatTime(summary.latest.createdAt)}`
              : '尚无更正',
          },
        ]}
      />
      {summary.lines.some((line) => line.buckets.length > 0) && (
        <section data-testid="correction-bucket-summary">
          <Typography.Text strong>{bucketCopy.effectiveTitle}</Typography.Text>
          {summary.lines
            .filter((line) => line.buckets.length > 0)
            .map((line) => (
              <div key={line.originalLineId}>
                {bucketProductLabel(line.productCode)}：
                {line.buckets
                  .map(
                    (bucket) =>
                      `${gramsToKilograms(bucket.pieceWeightGrams)} kg ${piecesText(bucket.effective.packages)}${bucketTag(bucket)}`,
                  )
                  .join('；')}
              </div>
            ))}
        </section>
      )}
      <Timeline
        items={[
          {
            key: 'original',
            content: `原单 ${number} · ${formatTime(createdAt)}：${summary.original.packages} 包 / ${tonnes(summary.original.weightGrams)} 吨`,
          },
          ...summary.records.map((record, index) => {
            const packages = record.lines.reduce((sum, line) => sum + line.delta.packages, 0);
            const grams = record.lines.reduce((sum, line) => sum + line.delta.weightGrams, 0);
            return {
              key: record.id,
              content: (
                <div>
                  更正{index + 1} · 已被更正：{packages >= 0 ? '+' : ''}
                  {packages} 包（{record.number}，{formatTime(record.createdAt)}）
                  <div>
                    吨数差额：{grams >= 0 ? '+' : ''}
                    {tonnes(grams)} 吨；操作人：{record.actor}；原因：{reasonText(record.reason)}
                  </div>
                  {record.lines
                    .filter((line) => line.shipment)
                    .map((line) => (
                      <div key={line.originalLineId}>
                        {correctionCopy.shipment(
                          line.shipment!.seq,
                          line.shipment!.vehicleNo,
                          formatTime(line.shipment!.shippedAt),
                        )}
                      </div>
                    ))}
                  {record.lines
                    .filter((line) => line.buckets.length > 0)
                    .map((line) => (
                      <div key={`bucket-${line.originalLineId}`} data-testid="correction-bucket-record">
                        {bucketCopy.recordTitle}：
                        {line.buckets
                          .map(
                            (bucket) =>
                              `${gramsToKilograms(bucket.pieceWeightGrams)} kg：${bucket.before.packages} → ${bucket.after.packages} 件（${deltaText(bucket.delta.packages)}）${bucketTag(bucket)}`,
                          )
                          .join('；')}
                      </div>
                    ))}
                </div>
              ),
            };
          }),
        ]}
      />
    </Space>
  );
  if (inline) return <div data-testid="correction-summary">{content}</div>;
  if (emptyLabel && !summary.records.length)
    return (
      <Collapse
        size="small"
        data-testid="correction-summary"
        items={[{ key: 'quantities', label: emptyLabel, children: content }]}
      />
    );
  return (
    <Card title={title} data-testid="correction-summary">
      {content}
    </Card>
  );
}
