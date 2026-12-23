import { Alert, Space } from 'antd';
import { ProDescriptions } from '@ant-design/pro-components';
import { tonnes, type LifecyclePreview } from '@wms/contracts';
import { isInternalProductCode } from '../../lib/product-label';
import { gramsToKilograms } from '../document-lines/measure-format';
import { blockerText, reasonCopy } from './reason-copy';

const copy = {
  bucketLayer: '按件重登记',
  bucketNote: '撤销后，按原货主、仓库、商品、批号、等级和单件重量恢复件数。按包数和吨数登记的库存不变。',
  batch: '批号',
  grade: '等级',
  pieceWeight: '单件重量',
  currentPieces: '当前件数',
  reversePieces: '撤销时增减件数',
  afterPieces: '撤销后件数',
  weight: '折吨',
  warehouse: '仓库',
  current: '当前库存',
  reverse: '撤销时库存变化',
  after: '撤销后库存',
  empty: '—',
};

function bucketTitle(line: LifecyclePreview['lines'][number]): string {
  const parts = [copy.bucketLayer];
  if (line.pieceWeightGrams != null) parts.push(`${gramsToKilograms(line.pieceWeightGrams)} kg`);
  if (line.batchNo) parts.push(`${copy.batch} ${line.batchNo}`);
  if (line.grade) parts.push(`${copy.grade} ${line.grade}`);
  return parts.join(' · ');
}

export function CompensationPreview({ preview }: { preview: LifecyclePreview }) {
  const hasBuckets = preview.lines.some((line) => line.layer === 'bucket');
  return (
    <Space orientation="vertical" style={{ width: '100%' }}>
      <Alert
        type="warning"
        showIcon
        title={preview.action === 'reverse' ? '仅纠正误确认，不处理实物退货' : '仅作废未入账单据'}
        description="完成后原单、原流水和原单号保留；不能重开确认或扫码。更正与退货不在本批范围。"
      />
      {hasBuckets && <Alert type="info" showIcon title={copy.bucketNote} />}
      {preview.lines.map((line) =>
        line.layer === 'bucket' ? (
          <ProDescriptions
            key={line.journalId}
            title={bucketTitle(line)}
            column={1}
            dataSource={line}
            columns={[
              { title: copy.warehouse, dataIndex: 'warehouseCode' },
              { title: copy.batch, render: () => line.batchNo || copy.empty },
              { title: copy.grade, render: () => line.grade || copy.empty },
              { title: copy.pieceWeight, render: () => `${gramsToKilograms(line.pieceWeightGrams ?? 0)} kg` },
              { title: copy.currentPieces, render: () => `${line.piecesBefore ?? 0} 件` },
              {
                title: copy.reversePieces,
                render: () => `${(line.piecesDelta ?? 0) > 0 ? '+' : ''}${line.piecesDelta ?? 0} 件`,
              },
              { title: copy.afterPieces, render: () => `${line.piecesAfter ?? 0} 件` },
              {
                title: copy.weight,
                render: () => `${tonnes((line.piecesDelta ?? 0) * (line.pieceWeightGrams ?? 0))} 吨`,
              },
            ]}
          />
        ) : (
          <ProDescriptions
            key={line.journalId}
            // P2-1：内部 UUID 编码不展示（历史人工编码保留）。
            title={isInternalProductCode(line.productCode) ? '库存商品' : line.productCode}
            column={1}
            dataSource={line}
            columns={[
              { title: copy.warehouse, dataIndex: 'warehouseCode' },
              {
                title: copy.current,
                render: () => `${line.packagesBefore} 包 / ${tonnes(line.weightBeforeGrams)} 吨`,
              },
              {
                title: copy.reverse,
                render: () => `${line.packagesDelta} 包 / ${tonnes(line.weightDeltaGrams)} 吨`,
              },
              {
                title: copy.after,
                render: () => `${line.packagesAfter} 包 / ${tonnes(line.weightAfterGrams)} 吨`,
              },
            ]}
          />
        ),
      )}
      {preview.blockers.length > 0 && (
        <Alert
          type="warning"
          showIcon
          title={reasonCopy.blockedTitle}
          description={
            <ul>
              {preview.blockers.map((b, i) => (
                <li key={`${b.code}:${i}`}>{blockerText(b)}</li>
              ))}
            </ul>
          }
        />
      )}
    </Space>
  );
}
