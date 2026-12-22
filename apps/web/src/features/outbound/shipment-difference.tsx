import { Form, Input, Typography, type FormInstance } from 'antd';
import type { ReactNode } from 'react';
import { tonnes, type LineDisposition, type OutboundBucketOptionsLine, type ShipmentQuantity } from '@wms/contracts';
import type { ActualForm } from './actual-form';
import { selectedBucketTotals, useBucketPieces } from './bucket-picker';
import { shipmentCopy as text, SHIPMENT_UI as ui } from './shipment-copy';

export function ShipmentDifference({
  line,
  form,
  index,
  bucket,
}: {
  line: ShipmentQuantity;
  form: FormInstance<ActualForm>;
  index: number;
  /** P3-3b2a：件重行的本次实发由所选桶汇总，不读包数/吨数输入框。 */
  bucket?: OutboundBucketOptionsLine;
}) {
  const value = Form.useWatch(['lines', index], form) as ActualForm['lines'][number] | undefined;
  // R1-17：桶件数从 store 读取完整对象（跨分页保留的输入全部计入差额，不因卸载当前页而丢失）。
  const bucketValues = useBucketPieces(form, index);
  const disposition = (value?.lineDisposition as LineDisposition | undefined) ?? 'unrecorded';
  if (disposition !== 'shipped')
    return (
      <div style={{ textAlign: 'left' }}>
        <Typography.Text type="secondary">{text.blank}</Typography.Text>
      </div>
    );
  const totals = bucket ? selectedBucketTotals(bucket, bucketValues) : null;
  const packages = totals
    ? totals.pieces - line.remainingPackages
    : value?.actualPackages == null
      ? null
      : value.actualPackages - line.remainingPackages;
  const grams = totals
    ? totals.grams - line.remainingWeightGrams
    : value?.actualWeightTonnes == null
      ? null
      : Math.round(value.actualWeightTonnes * ui.gramsPerTonne) - line.remainingWeightGrams;
  return (
    <div style={{ textAlign: 'left', whiteSpace: 'nowrap' }}>
      <ShipmentDifferenceValue packages={packages} grams={grams} separator={<br />} />
      {((packages ?? 0) > 0 || (grams ?? 0) > 0) && (
        <Form.Item
          name={['lines', index, 'overageReason']}
          label={text.reason}
          rules={[{ required: true, whitespace: true, message: text.missingReason }]}
          layout="vertical"
        >
          <Input.TextArea aria-label={text.reason + ' ' + (index + 1)} maxLength={ui.reasonMax} autoSize />
        </Form.Item>
      )}
    </div>
  );
}
function signedQuantity(value: number | null, weight = false) {
  if (value === null) return text.empty;
  const sign = value > 0 ? '+' : value < 0 ? '−' : '';
  return `${sign}${weight ? tonnes(Math.abs(value)) : Math.abs(value)} ${weight ? text.tonneUnit : text.packageUnit}`;
}
export function ShipmentDifferenceValue({
  packages,
  grams,
  separator = ' / ',
}: {
  packages: number | null;
  grams: number | null;
  separator?: ReactNode;
}) {
  if (packages === null && grams === null) return <>{text.empty}</>;
  // R2：一边空白时差异为未知，不能把空白当 0 推断“溢发/欠发”。
  const known = packages !== null && grams !== null;
  const overage = known && ((packages ?? 0) > 0 || (grams ?? 0) > 0);
  const shortage = known && ((packages ?? 0) < 0 || (grams ?? 0) < 0);
  const mixed = overage && shortage;
  const tone = (value: number | null) => (value != null && value > 0 ? 'warning' : undefined);
  const word = (value: number | null) => ((value ?? 0) > 0 ? text.overageWord : text.shortageWord);
  return (
    <Typography.Text style={{ whiteSpace: 'nowrap', fontSize: 'inherit' }}>
      <Typography.Text type={tone(packages)} style={{ fontSize: 'inherit' }}>
        {signedQuantity(packages)}
      </Typography.Text>
      {separator}
      <span>
        <Typography.Text type={tone(grams)} style={{ fontSize: 'inherit' }}>
          {signedQuantity(grams, true)}
        </Typography.Text>
        {!known ? null : mixed ? (
          <>
            （
            <Typography.Text type={tone(packages)} style={{ fontSize: 'inherit' }}>
              包{word(packages)}
            </Typography.Text>
            、
            <Typography.Text type={tone(grams)} style={{ fontSize: 'inherit' }}>
              吨{word(grams)}
            </Typography.Text>
            ）
          </>
        ) : (
          <Typography.Text type={overage ? 'warning' : undefined} style={{ fontSize: 'inherit' }}>
            {overage ? text.overage : shortage ? text.shortage : ''}
          </Typography.Text>
        )}
      </span>
    </Typography.Text>
  );
}
