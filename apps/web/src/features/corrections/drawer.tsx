import { useSubmitLock } from '../../components/form-protection/use-submit-lock';
import { useLockedConfirm } from '../../components/form-protection/use-locked-confirm';
import { useFormErrors } from '../../components/use-form-errors';
import { useFormDraft } from '../../components/form-protection/use-form-draft';
import { RequestError } from '../../components/RequestError';
import { useRef } from 'react';
import dayjs from 'dayjs';
import { Alert, App, Button, Drawer, Form, Input, Space } from 'antd';
import { shanghaiToday, tonnes, type CorrectionSummary, type CorrectionTarget } from '@wms/contracts';
import { gramsToTonnes } from '../../lib/weight-input';
import { BookingDateField } from '../business-date/booking-date-field';
import {
  CorrectionLineFields,
  bucketPiecesOf,
  correctionBuckets,
  correctionTotals,
  selectedCorrectionLine,
  type CorrectionFormValues,
  type CorrectionLineFormValues,
} from './fields';
import { correctionSubmitPlan } from './changed-lines';
import { useCorrect } from './use-correct';

/** R1 F08：全未变化（含仅改原因/业务日期）不提交空更正，也不发起写请求。 */
const noChangedLineCopy = '更正内容未发生变化，无需提交。';

interface Props {
  target: CorrectionTarget;
  number: string;
  initial: CorrectionSummary;
  onClose: () => void;
}

function latestDate(dates: Array<string | null | undefined>): string | null {
  const values = dates.filter((date): date is string => Boolean(date)).sort();
  return values.at(-1) ?? null;
}

/** 当前每行所选发货批次（未选时取首个）对应原确认流水的业务日；onlyChanged 只算差额≠0 的行。 */
function selectionDates(
  initial: CorrectionSummary,
  lines?: CorrectionFormValues['lines'],
  onlyChanged = false,
): string[] {
  return initial.lines.flatMap((line, index) => {
    const input = lines?.[index];
    if (onlyChanged) {
      if (!input) return [];
      const effective = selectedCorrectionLine(line, input.shipmentLineId).effective;
      const totals = correctionTotals(line, input);
      if (totals.packages === effective.packages && totals.weightGrams === effective.weightGrams) return [];
    }
    const chosen = input?.shipmentLineId ?? line.shipments?.[0]?.shipmentLineId;
    if (line.shipments?.length) {
      const shipment = line.shipments.find((sh) => sh.shipmentLineId === chosen) ?? line.shipments[0];
      return shipment?.effectiveBusinessDate ? [shipment.effectiveBusinessDate] : [];
    }
    return line.effectiveBusinessDate ? [line.effectiveBusinessDate] : [];
  });
}

/** 与原单展示一致的「原业务日」：所选批次日 > 全部原流水日 > 单据有效业务日。 */
function originalDatesFor(initial: CorrectionSummary, lines?: CorrectionFormValues['lines']): string[] {
  const selected = selectionDates(initial, lines);
  if (selected.length) return selected;
  if (initial.originalEffectiveDates.length) return initial.originalEffectiveDates;
  return initial.documentEffectiveBusinessDate ? [initial.documentEffectiveBusinessDate] : [];
}

/** 与服务端 resolveCorrectionEffectiveDate 同口径的缺省归属日：只算有变动的行，多批次/多行取最晚。 */
function defaultDate(initial: CorrectionSummary, lines?: CorrectionFormValues['lines']): string {
  return (
    latestDate(selectionDates(initial, lines, true)) ??
    latestDate(selectionDates(initial, lines)) ??
    latestDate(initial.originalEffectiveDates) ??
    initial.documentEffectiveBusinessDate ??
    shanghaiToday()
  );
}

export function CorrectionDrawer({ target, number, initial, onClose }: Props) {
  const { message } = App.useApp();
  const modal = useLockedConfirm(),
    mutation = useCorrect(target);
  const [form] = Form.useForm<CorrectionFormValues>();
  const draft = useFormDraft(form, `correction-${target.kind}`, target.id);
  const lock = useSubmitLock();
  const dateTouched = useRef(false);
  const syncing = useRef(false);
  const watchedLines = Form.useWatch('lines', form);
  const pieceWeight = initial.lines.some((line) => line.measureMode === 'piece_weight');
  useFormErrors(mutation.error, form);
  function onValuesChange(changed: Partial<CorrectionFormValues>) {
    if (syncing.current) return;
    if ('effectiveBusinessDate' in changed) dateTouched.current = true;
    else if ('lines' in changed && !dateTouched.current) {
      // 切换发货批次后，未改选的业务日期跟随新的缺省归属日（与服务端一致）。
      syncing.current = true;
      form.setFieldValue('effectiveBusinessDate', dayjs(defaultDate(initial, form.getFieldValue('lines'))));
      syncing.current = false;
    }
    draft.change();
  }
  async function submit(values: CorrectionFormValues) {
    // R1-17：validateFields 只返回当前已挂载字段；10,000 桶分页时其它页已填的更正后件数仍保留在表单 store，
    // 提交前按行合并 store 的完整值，避免未挂载页的原桶被当成 0 提交（丢输入/错置零）。
    const storeAll = form.getFieldsValue(true) as CorrectionFormValues;
    const complete: CorrectionFormValues = {
      ...values,
      ...storeAll,
      lines: initial.lines.map((_, index) => ({
        ...(values.lines?.[index] ?? {}),
        ...((form.getFieldValue(['lines', index]) as CorrectionLineFormValues | undefined) ?? {}),
      })),
    };
    // R1 F08/R1-11：只把真实变化行（数量/吨数/逐桶件数/仅逐桶重分配）放进请求；未变化行不发送。
    // 仅改原因或业务日期而没有任何行变化时，不发起空更正/写请求。
    const { lines, packagesDelta: packages, gramsDelta: grams } = correctionSubmitPlan(initial, complete);
    if (lines.length === 0) {
      void message.warning(noChangedLineCopy);
      return;
    }
    const picked = complete.effectiveBusinessDate?.format('YYYY-MM-DD');
    const fallback = defaultDate(initial, complete.lines);
    const original = originalDatesFor(initial, complete.lines);
    const unit = pieceWeight ? '件（1 件 = 1 包）' : '包';
    const confirmed = await modal.confirm({
      title: '确认提交数量更正？',
      content: `${number}：差额 ${packages >= 0 ? '+' : ''}${packages} ${unit} / ${grams >= 0 ? '+' : ''}${tonnes(grams)} 吨；业务日期 ${original.length ? original.join('、') : '未记录'} → ${picked ?? fallback}。原单数字保留，更正将立即记账。`,
      okText: '确认更正并入账',
      cancelText: '返回核对',
      okButtonProps: { type: 'default' },
      onOk: async () => {
        await mutation.mutateAsync({
          expectedCorrectionRevision: initial.revision,
          previousCorrectionId: initial.latest?.id ?? null,
          reason: complete.reason,
          // 未改选时不显式传日期，服务端按原确认流水业务日归集（审计 basis=original_journal）。
          ...(picked && picked !== fallback ? { effectiveBusinessDate: picked } : {}),
          lines,
        });
        draft.saved();
      },
    });
    if (confirmed) onClose();
  }
  return (
    <Drawer
      open
      title={`数量更正 · ${number}`}
      size={560}
      mask={{ closable: false }}
      keyboard={!mutation.isPending}
      onClose={mutation.isPending ? undefined : () => void draft.leave(onClose)}
    >
      <Form
        form={form}
        onValuesChange={onValuesChange}
        layout="vertical"
        onFinish={(values) => lock.run(() => submit(values))}
        disabled={lock.busy || mutation.isPending}
        initialValues={{
          effectiveBusinessDate: dayjs(initial.effectiveBusinessDate ?? defaultDate(initial)),
          lines: initial.lines.map((line) => {
            const shipment = line.shipments?.[0];
            const effective = shipment?.effective ?? line.effective;
            return {
              shipmentLineId: shipment?.shipmentLineId,
              packages: effective.packages,
              weightTonnes: gramsToTonnes(effective.weightGrams),
              ...(line.measureMode === 'piece_weight'
                ? { bucketPieces: bucketPiecesOf(correctionBuckets(line, shipment?.shipmentLineId)) }
                : {}),
            };
          }),
        }}
      >
        <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
          <Alert
            type="info"
            showIcon
            title={pieceWeight ? '请按原批号、等级和单件重量，分别填写更正后的件数。' : '包数与吨数独立更正'}
            description={
              pieceWeight
                ? '按件重登记的货物，请按原确认的批号、等级和单件重量，分别填写更正后件数（1 件按 1 包计，吨数随件数变化）；同一单件重量下的不同批号或等级请分别填写。按包数和吨数登记的货物仍可独立更正包数与吨数。商品、仓库、往来单位、批次/等级/单件重量与单号不可修改；业务日期可改选，默认原业务日。'
                : '可只改包数，保持吨数不变。商品、仓库、往来单位与单号不可修改；业务日期可改选，默认原业务日。'
            }
          />
          {mutation.error && (
            <RequestError
              type="error"
              showIcon
              error={mutation.error}
              description="请先查看原单的更正记录。若已有新记录，请重新打开更正页面，按最新数量核对。"
            />
          )}
          <BookingDateField
            originalDates={originalDatesFor(initial, watchedLines)}
            scope="correction"
            disabled={lock.busy || mutation.isPending}
          />
          {initial.lines.map((line, index) => (
            <CorrectionLineFields key={line.originalLineId} line={line} index={index} />
          ))}
          <Form.Item
            name="reason"
            label="更正原因"
            rules={[{ required: true, whitespace: true, message: '请填写更正原因' }, { max: 500 }]}
          >
            <Input.TextArea maxLength={500} showCount rows={3} />
          </Form.Item>
          <Space>
            <Button onClick={() => void draft.leave(onClose)} disabled={lock.busy || mutation.isPending}>
              取消
            </Button>
            <Button htmlType="submit" loading={lock.busy || mutation.isPending} disabled={lock.busy}>
              {lock.text('核对并提交')}
            </Button>
          </Space>
        </Space>
      </Form>
    </Drawer>
  );
}
