import { useState } from 'react';
import { Button, Flex, Form, Typography, theme } from 'antd';
import type { ActualQuantity, ShipmentList } from '@wms/contracts';
import { useFormDraft } from '../../components/form-protection/use-form-draft';
import { tonnesDeltaToGrams } from '../../lib/weight-input';
import { ActualLines, type ActualForm } from './actual-lines';
import { ShipmentDialog } from './shipment-dialog';
import { shipmentCopy as text, SHIPMENT_UI as ui } from './shipment-copy';

interface Props {
  id: string;
  snapshot: ShipmentList;
  close: () => void;
  stale: boolean;
  awaitingResult: boolean;
  trackResult: (pending: boolean) => void;
}
export function ShipmentEntry({ id, snapshot, close, stale, awaitingResult, trackResult }: Props) {
  const [form] = Form.useForm<ActualForm>();
  const draft = useFormDraft(form, 'outbound-shipment', `${id}:${snapshot.revision}`);
  const [review, setReview] = useState<ActualQuantity[] | null>(null);
  const { token } = theme.useToken();
  const values = Form.useWatch('lines', form) as ActualForm['lines'] | undefined;
  const lines = snapshot.lines.map((line, index) => ({
    lineId: line.lineId,
    actualPackages: values?.[index]?.actualPackages ?? 0,
    actualWeightGrams: tonnesDeltaToGrams(values?.[index]?.actualWeightTonnes ?? 0),
    overageReason: values?.[index]?.overageReason?.trim(),
  }));
  const active = lines.filter((line) => line.actualPackages || line.actualWeightGrams);
  const packages = active.reduce((sum, l) => sum + l.actualPackages, 0);
  const grams = active.reduce((sum, l) => sum + l.actualWeightGrams, 0);
  async function ask() {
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
            line.actualPackages > snapshot.lines[index]!.remainingPackages ||
            line.actualWeightGrams > snapshot.lines[index]!.remainingWeightGrams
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
        <ActualLines lines={snapshot.lines} form={form} />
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
            <Button type="primary" disabled={!active.length || (stale && !awaitingResult)} onClick={() => void ask()}>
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
        close={() => setReview(null)}
        saved={() => {
          draft.saved();
          close();
        }}
      />
    </Form>
  );
}
