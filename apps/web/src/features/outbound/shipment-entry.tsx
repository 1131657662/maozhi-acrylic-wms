import { useState } from 'react';
import { Alert, Button, Flex, Form, Typography, theme } from 'antd';
import { useQuery } from '@tanstack/react-query';
import type { ActualQuantity, ShipmentList } from '@wms/contracts';
import { useFormDraft } from '../../components/form-protection/use-form-draft';
import { RequestError } from '../../components/RequestError';
import { tonnesDeltaToGrams } from '../../lib/weight-input';
import { ActualLines, type ActualForm } from './actual-lines';
import type { ActualLineInfo } from './bucket-picker';
import { selectedBucketAllocations, selectedBucketTotals } from './bucket-picker';
import { ShipmentDialog } from './shipment-dialog';
import { outboundKeys } from './keys';
import { shipmentCopy as text, SHIPMENT_UI as ui } from './shipment-copy';

interface Props {
  id: string;
  snapshot: ShipmentList;
  lineInfo?: ReadonlyMap<string, ActualLineInfo>;
  close: () => void;
  stale: boolean;
  awaitingResult: boolean;
  trackResult: (pending: boolean) => void;
}
export function ShipmentEntry({ id, snapshot, lineInfo, close, stale, awaitingResult, trackResult }: Props) {
  const [form] = Form.useForm<ActualForm>();
  const draft = useFormDraft(form, 'outbound-shipment', `${id}:${snapshot.revision}`);
  const [review, setReview] = useState<ActualQuantity[] | null>(null);
  const bucketQuery = useQuery({ ...outboundKeys.bucketOptions(id), enabled: Boolean(id) });
  const { token } = theme.useToken();
  const values = Form.useWatch('lines', form) as ActualForm['lines'] | undefined;
  const optionsByLine = new Map((bucketQuery.data?.lines ?? []).map((line) => [line.lineId, line]));
  const pieceLines = snapshot.lines.filter((line) => lineInfo?.get(line.lineId)?.measureMode === 'piece_weight');
  const missingOptions = pieceLines.some((line) => !optionsByLine.has(line.lineId));
  const bucketBlocked =
    pieceLines.length > 0 &&
    (!bucketQuery.data || bucketQuery.isPending || Boolean(bucketQuery.error) || missingOptions);
  const lines = snapshot.lines.map((line, index) => {
    const overageReason = values?.[index]?.overageReason?.trim();
    if (lineInfo?.get(line.lineId)?.measureMode === 'piece_weight') {
      const options = optionsByLine.get(line.lineId);
      const allocations = selectedBucketAllocations(options, values?.[index]?.bucketPieces);
      const totals = selectedBucketTotals(options, values?.[index]?.bucketPieces);
      return {
        lineId: line.lineId,
        actualPackages: totals.pieces,
        actualWeightGrams: totals.grams,
        overageReason,
        // 未选桶的件重行不传 buckets（服务端把 0/0 视为本行未发）。
        ...(allocations.length ? { buckets: allocations } : {}),
      };
    }
    return {
      lineId: line.lineId,
      actualPackages: values?.[index]?.actualPackages ?? 0,
      actualWeightGrams: tonnesDeltaToGrams(values?.[index]?.actualWeightTonnes ?? 0),
      overageReason,
    };
  });
  const active = lines.filter((line) => line.actualPackages || line.actualWeightGrams);
  const packages = active.reduce((sum, l) => sum + (l.actualPackages ?? 0), 0);
  const grams = active.reduce((sum, l) => sum + (l.actualWeightGrams ?? 0), 0);
  async function ask() {
    if (bucketBlocked) return;
    try {
      await form.validateFields();
    } catch {
      return;
    }
    if (active.length)
      setReview(
        lines.map((line, index) => ({
          ...line,
          overageReason:
            (line.actualPackages ?? 0) > snapshot.lines[index]!.remainingPackages ||
            (line.actualWeightGrams ?? 0) > snapshot.lines[index]!.remainingWeightGrams
              ? line.overageReason
              : undefined,
        })),
      );
  }
  return (
    <Form
      form={form}
      disabled={awaitingResult}
      onValuesChange={draft.change}
      initialValues={{
        lines: snapshot.lines.map((line) => ({
          actualPackages: line.prefillPackages,
          actualWeightTonnes: line.prefillWeightGrams == null ? null : line.prefillWeightGrams / ui.gramsPerTonne,
        })),
      }}
    >
      <Flex vertical gap="middle">
        <Typography.Text type="secondary">{text.inputHint}</Typography.Text>
        {bucketBlocked &&
          (bucketQuery.error ? (
            <RequestError
              error={bucketQuery.error}
              title={text.bucketLoadError}
              retry={() => void bucketQuery.refetch()}
            />
          ) : (
            <Alert type="info" showIcon title={text.bucketLoading} />
          ))}
        <ActualLines lines={snapshot.lines} form={form} lineInfo={lineInfo} bucketOptions={optionsByLine} />
        <Flex
          align="center"
          justify="space-between"
          gap="small"
          data-testid="shipment-review-bar"
          style={{
            position: 'sticky',
            bottom: token.marginXS,
            background: token.colorBgContainer,
            paddingBlock: token.paddingXS,
            zIndex: 1,
          }}
        >
          <Typography.Text strong aria-live="polite">
            {text.total(active.length, text.quantity(packages, grams))}
          </Typography.Text>
          <Flex gap="small">
            <Button disabled={awaitingResult} onClick={() => void draft.leave(close)}>
              {text.leave}
            </Button>
            <Button
              type="primary"
              disabled={!active.length || bucketBlocked || (stale && !awaitingResult)}
              onClick={() => void ask()}
            >
              {text.review}
            </Button>
          </Flex>
        </Flex>
      </Flex>
      <ShipmentDialog
        open={review !== null}
        id={id}
        data={snapshot}
        awaitingResult={awaitingResult}
        stale={stale}
        trackResult={trackResult}
        lines={review ?? []}
        hasBuckets={pieceLines.length > 0}
        refreshBuckets={() => void bucketQuery.refetch()}
        close={() => setReview(null)}
        saved={() => {
          draft.saved();
          close();
        }}
      />
    </Form>
  );
}
