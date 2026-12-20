import { useState } from 'react';
import { Alert, App, Button, Flex, Form, Typography } from 'antd';
import { useQuery } from '@tanstack/react-query';
import type { ActualQuantity, LineDisposition, ShipmentList, TripDetail } from '@wms/contracts';
import { useFormDraft } from '../../components/form-protection/use-form-draft';
import { useSubmitLock } from '../../components/form-protection/use-submit-lock';
import { RequestError } from '../../components/RequestError';
import { tonnesDeltaToGrams } from '../../lib/weight-input';
import { ActualLines, type ActualForm } from './actual-lines';
import type { ActualLineInfo } from './bucket-picker';
import { bucketInputError, selectedBucketGroups, selectedBucketTotals } from './bucket-picker';
import { ShipmentDialog } from './shipment-dialog';
import { outboundKeys } from './keys';
import { shipmentCopy as text, SHIPMENT_UI as ui } from './shipment-copy';
import { p51Copy } from './p5-1/copy';
import { useSaveTrip, useStartTrip, useTrips } from './p5-1/use-trips';

interface Props {
  id: string;
  snapshot: ShipmentList;
  lineInfo?: ReadonlyMap<string, ActualLineInfo>;
  close: () => void;
  stale: boolean;
  awaitingResult: boolean;
  trackResult: (pending: boolean) => void;
  tripId: string | null;
  tripDetail: TripDetail | null;
  tripLabel: string;
  /** P21 §5.4：首趟确认默认带入计划柜号（后续/已有活动趟为空；undefined=默认未知，未编辑不携带）。 */
  defaultContainerNo?: string | null | undefined;
  confirmBlock: string | null;
  closedLineIds: string[];
  /** P8-D：确认弹窗标题用单号与客户/仓库副标题。 */
  documentLabel: string;
  subtitle?: string;
  /** P8-D：成功后回到阅读态并聚焦本次发货记录。 */
  onSaved?: () => void;
}
export function ShipmentEntry({
  id,
  snapshot,
  lineInfo,
  close,
  stale,
  awaitingResult,
  trackResult,
  tripId,
  tripDetail,
  tripLabel,
  defaultContainerNo,
  confirmBlock,
  closedLineIds,
  documentLabel,
  subtitle,
  onSaved,
}: Props) {
  const { message } = App.useApp();
  const [form] = Form.useForm<ActualForm>();
  const draftLock = useSubmitLock();
  const trips = useTrips(id);
  const start = useStartTrip(id);
  const saveTrip = useSaveTrip(id);
  const draft = useFormDraft(form, 'outbound-shipment', `${id}:${snapshot.revision}`);
  const [review, setReview] = useState<ActualQuantity[] | null>(null);
  const bucketQuery = useQuery({ ...outboundKeys.bucketOptions(id), enabled: Boolean(id) });
  // 仅订阅值变化触发重渲染；实际取值从表单 store 读取完整对象——分页卸载页的已填桶值仍保留在 store，
  // 而 useWatch 对嵌套对象的返回值只含当前已挂载字段的键，不能直接用于跨页合计/提交。
  Form.useWatch('lines', form);
  const storedLines = ((form.getFieldsValue(true) as ActualForm).lines ?? []) as ActualForm['lines'];
  // 状态默认「尚无记录」；经办人在该行输入数量/件重后自动转为「实发」，仍可手动改回未装/待补。
  function applyValues(changed: ActualForm, all: ActualForm) {
    const changedLines = changed?.lines ?? [];
    changedLines.forEach((line, index) => {
      if (!line || !Object.prototype.hasOwnProperty.call(line, 'lineDisposition')) return;
      // 本趟未装或清空为「尚无记录」时，不保留数量/件重桶/溢发原因，避免状态与输入矛盾。
      if (line.lineDisposition === 'not_shipped' || line.lineDisposition === undefined) {
        form.setFieldsValue({
          lines: all.lines.map((row, rowIndex) =>
            rowIndex === index
              ? {
                  ...row,
                  actualPackages: null,
                  actualWeightTonnes: null,
                  bucketPieces: undefined,
                  overageReason: undefined,
                  notShippedReason: line.lineDisposition === 'not_shipped' ? row.notShippedReason : null,
                }
              : row,
          ),
        });
      } else if (line.lineDisposition === 'weight_pending') {
        if (form.getFieldValue(['lines', index, 'bucketPieces']) != null)
          form.setFieldValue(['lines', index, 'bucketPieces'], undefined);
        if (form.getFieldValue(['lines', index, 'notShippedReason']) != null)
          form.setFieldValue(['lines', index, 'notShippedReason'], null);
      } else if (form.getFieldValue(['lines', index, 'notShippedReason']) != null) {
        form.setFieldValue(['lines', index, 'notShippedReason'], null);
      }
    });
    const typedRows = changedLines
      .map((line, index) => ({ line, index }))
      .filter(
        ({ line }) =>
          line &&
          (Object.prototype.hasOwnProperty.call(line, 'actualPackages') ||
            Object.prototype.hasOwnProperty.call(line, 'actualWeightTonnes') ||
            Object.prototype.hasOwnProperty.call(line, 'bucketPieces')),
      );
    if (!typedRows.length) return;
    const lines = all?.lines ?? [];
    lines.forEach((line, index) => {
      const disposition = line?.lineDisposition ?? 'unrecorded';
      if (disposition !== 'unrecorded') return;
      const typed =
        line?.actualPackages != null ||
        line?.actualWeightTonnes != null ||
        Object.values(line?.bucketPieces ?? {}).some((pieces) => pieces != null);
      if (typed) form.setFieldValue(['lines', index, 'lineDisposition'], 'shipped');
    });
  }
  const optionsByLine = new Map((bucketQuery.data?.lines ?? []).map((line) => [line.lineId, line]));
  const pieceLines = snapshot.lines.filter((line) => lineInfo?.get(line.lineId)?.measureMode === 'piece_weight');
  const missingOptions = pieceLines.some((line) => !optionsByLine.has(line.lineId));
  const bucketBlocked =
    pieceLines.length > 0 &&
    (!bucketQuery.data || bucketQuery.isPending || Boolean(bucketQuery.error) || missingOptions);
  const lines = snapshot.lines.map((line, index) => {
    if (closedLineIds.includes(line.lineId))
      return {
        lineId: line.lineId,
        lineDisposition: 'not_shipped' as LineDisposition,
        actualPackages: null,
        actualWeightGrams: null,
        notShippedReason: p51Copy.closedLineReason,
        overageReason: undefined,
      } satisfies ActualQuantity;
    const disposition: LineDisposition =
      (storedLines[index]?.lineDisposition as LineDisposition | undefined) ?? 'unrecorded';
    const overageReason = storedLines[index]?.overageReason?.trim();
    if (lineInfo?.get(line.lineId)?.measureMode === 'piece_weight') {
      const options = optionsByLine.get(line.lineId);
      // R1-15：只提交 bucketGroups（每桶带实际 batchId/grade/件重，按实际 (批号,等级) 分组），不再发旧 buckets。
      const bucketGroups = selectedBucketGroups(options, storedLines[index]?.bucketPieces);
      const totals = selectedBucketTotals(options, storedLines[index]?.bucketPieces);
      if (disposition === 'not_shipped')
        return {
          lineId: line.lineId,
          lineDisposition: disposition,
          actualPackages: null,
          actualWeightGrams: null,
          notShippedReason: storedLines[index]?.notShippedReason?.trim() || null,
        } satisfies ActualQuantity;
      return {
        lineId: line.lineId,
        lineDisposition: disposition,
        // 件重行的实发由所选桶汇总；未选桶时不补 0，服务端按 shipped 缺数量拒绝。
        actualPackages: bucketGroups.length ? totals.pieces : null,
        actualWeightGrams: bucketGroups.length ? totals.grams : null,
        ...(disposition === 'shipped' && bucketGroups.length ? { bucketGroups } : {}),
        ...(disposition === 'shipped' && overageReason ? { overageReason } : {}),
      };
    }
    if (disposition === 'not_shipped')
      return {
        lineId: line.lineId,
        lineDisposition: disposition,
        actualPackages: null,
        actualWeightGrams: null,
        notShippedReason: storedLines[index]?.notShippedReason?.trim() || null,
      } satisfies ActualQuantity;
    const weightTonnes = storedLines[index]?.actualWeightTonnes;
    return {
      lineId: line.lineId,
      lineDisposition: disposition,
      // 空白保持 null；只有经办人输入的数字才进入请求。
      actualPackages: storedLines[index]?.actualPackages ?? null,
      actualWeightGrams: weightTonnes == null ? null : tonnesDeltaToGrams(weightTonnes),
      ...(disposition === 'shipped' && overageReason ? { overageReason } : {}),
    };
  });
  const shipped = lines.filter((line) => line.lineDisposition === 'shipped');
  const notShipped = lines.filter((line) => line.lineDisposition === 'not_shipped');
  const pending = lines.length - shipped.length - notShipped.length;
  // R2：shipped 行只填了一边时不得在合计里补 0；显示“数量待补”。
  const incomplete = shipped.filter((line) => line.actualPackages == null || line.actualWeightGrams == null);
  const blocking = pending + incomplete.length;
  const entered = shipped.some((line) => line.actualPackages != null || line.actualWeightGrams != null);
  const allNotShipped = lines.length > 0 && notShipped.length === lines.length;
  const packages = shipped.reduce((sum, l) => sum + (l.actualPackages ?? 0), 0);
  const grams = shipped.reduce((sum, l) => sum + (l.actualWeightGrams ?? 0), 0);
  async function ask() {
    if (bucketBlocked) return;
    // 全量核对未在当前分页挂载的桶输入：超过可用件数/单行 10,000 桶在上报前拦截，不截断、不静默改输入。
    for (const [index, line] of snapshot.lines.entries()) {
      if (lineInfo?.get(line.lineId)?.measureMode !== 'piece_weight') continue;
      const error = bucketInputError(
        optionsByLine.get(line.lineId),
        (form.getFieldsValue(true) as ActualForm).lines?.[index]?.bucketPieces,
      );
      if (error) {
        void message.error(error);
        return;
      }
    }
    try {
      await form.validateFields();
    } catch {
      return;
    }
    if (!entered) return;
    setReview(
      lines.map((line, index) => ({
        ...line,
        overageReason:
          line.lineDisposition === 'shipped' &&
          ((line.actualPackages ?? 0) > snapshot.lines[index]!.remainingPackages ||
            (line.actualWeightGrams ?? 0) > snapshot.lines[index]!.remainingWeightGrams)
            ? line.overageReason
            : undefined,
      })),
    );
  }
  function draftLines(): {
    lineId: string;
    disposition: LineDisposition;
    actualPackages: number | null;
    actualWeightGrams: number | null;
    notShippedReason: string | null;
  }[] {
    return lines.map((line) => {
      const packages = line.actualPackages ?? null;
      const weightGrams = line.actualWeightGrams ?? null;
      const disposition = line.lineDisposition ?? 'unrecorded';
      if (disposition === 'not_shipped')
        return {
          lineId: line.lineId,
          disposition,
          actualPackages: 0,
          actualWeightGrams: 0,
          notShippedReason: line.notShippedReason ?? null,
        };
      if (disposition === 'shipped' && packages != null && weightGrams != null)
        return {
          lineId: line.lineId,
          disposition: 'shipped',
          actualPackages: packages,
          actualWeightGrams: weightGrams,
          notShippedReason: null,
        };
      return {
        lineId: line.lineId,
        disposition: disposition === 'shipped' ? 'weight_pending' : disposition,
        actualPackages: packages,
        actualWeightGrams: weightGrams,
        notShippedReason: null,
      };
    });
  }
  async function persistTrip(status: 'loading' | 'weight_pending') {
    if (status === 'weight_pending' && !draftLines().some((line) => line.disposition === 'weight_pending')) {
      void message.warning(p51Copy.draftBlocked);
      return;
    }
    await draftLock.run(async () => {
      try {
        let activeId = tripId ?? trips.data?.current?.id ?? null;
        let version = trips.data
          ? { revision: trips.data.revision, digest: trips.data.digest }
          : { revision: snapshot.revision, digest: snapshot.digest };
        if (!activeId) {
          const started = await start.mutateAsync({ revision: snapshot.revision, digest: snapshot.digest });
          activeId = started.current?.id ?? null;
          version = { revision: started.revision, digest: started.digest };
        }
        if (!activeId) return;
        await saveTrip.mutateAsync({
          tripId: activeId,
          input: { ...version, status, lines: draftLines() },
        });
        message.success(status === 'weight_pending' ? p51Copy.weightPendingSaved : p51Copy.draftSaved);
      } catch {
        /* 错误通过 saveTrip.error / start.error 在下方提示。 */
      }
    });
  }
  return (
    <Form
      form={form}
      disabled={awaitingResult}
      onValuesChange={(_changed, all) => {
        draft.change();
        applyValues(_changed as ActualForm, all as ActualForm);
      }}
      initialValues={{
        lines: snapshot.lines.map((line) => {
          if (closedLineIds.includes(line.lineId))
            return {
              lineDisposition: 'not_shipped' satisfies LineDisposition,
              actualPackages: null,
              actualWeightTonnes: null,
              notShippedReason: p51Copy.closedLineReason,
            };
          const saved = tripDetail?.lines.find((item) => item.lineId === line.lineId);
          if (saved && saved.disposition !== 'unrecorded')
            return {
              lineDisposition: saved.disposition satisfies LineDisposition,
              actualPackages: saved.actualPackages,
              actualWeightTonnes:
                saved.actualWeightGrams == null ? null : saved.actualWeightGrams / ui.gramsPerTonne,
            };
          const prefilled =
            line.prefillPackages != null &&
            line.prefillWeightGrams != null &&
            (line.prefillPackages > 0 || line.prefillWeightGrams > 0);
          return {
            // 未选择状态时保持 undefined，Select 显示「尚无记录」占位，不出现内部状态值。
            lineDisposition: prefilled ? ('shipped' satisfies LineDisposition) : undefined,
            actualPackages: prefilled ? line.prefillPackages : null,
            actualWeightTonnes: prefilled ? line.prefillWeightGrams! / ui.gramsPerTonne : null,
          };
        }),
      }}
    >
      <Flex vertical gap="middle">
        <Typography.Text type="secondary">{text.inputHint}</Typography.Text>
        <Typography.Text type="secondary" data-testid="entry-trip-label">
          {tripLabel}
        </Typography.Text>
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
        <ActualLines
          lines={snapshot.lines}
          form={form}
          lineInfo={lineInfo}
          bucketOptions={optionsByLine}
          lockedLineIds={new Set(closedLineIds)}
        />
        <Flex
          align="center"
          justify="space-between"
          gap="small"
          className="shipment-review-bar"
          data-testid="shipment-review-bar"
        >
          <Typography.Text strong aria-live="polite">
            {incomplete.length
              ? text.totalPending(shipped.length, notShipped.length)
              : text.total(shipped.length, text.quantity(packages, grams), notShipped.length)}
          </Typography.Text>
          {blocking > 0 && <Typography.Text type="warning">{text.pendingRows(blocking)}</Typography.Text>}
          {allNotShipped && <Typography.Text type="secondary">{text.noShipped}</Typography.Text>}
          <Flex gap="small">
            <Button disabled={awaitingResult} loading={draftLock.busy} onClick={() => void persistTrip('loading')}>
              {p51Copy.saveDraft}
            </Button>
            <Button
              disabled={awaitingResult}
              loading={draftLock.busy}
              onClick={() => void persistTrip('weight_pending')}
            >
              {p51Copy.saveWeightPending}
            </Button>
            <Button disabled={awaitingResult} onClick={() => void draft.leave(close)}>
              {text.leave}
            </Button>
            <Button
              type="primary"
              disabled={!entered || bucketBlocked || (stale && !awaitingResult)}
              onClick={() => void ask()}
            >
              {text.review}
            </Button>
          </Flex>
        </Flex>
        {(start.error || saveTrip.error) && <RequestError error={start.error ?? saveTrip.error} />}
      </Flex>
      <ShipmentDialog
        open={review !== null}
        id={id}
        data={snapshot}
        awaitingResult={awaitingResult}
        stale={stale}
        trackResult={trackResult}
        lines={review ?? []}
        bucketOptions={optionsByLine}
        hasBuckets={pieceLines.length > 0}
        refreshBuckets={() => void bucketQuery.refetch()}
        tripId={tripId}
        tripLabel={tripLabel}
        defaultContainerNo={defaultContainerNo}
        containerReady={trips.data?.containerReady ?? snapshot.containerReady}
        confirmBlock={confirmBlock}
        documentLabel={documentLabel}
        subtitle={subtitle}
        close={() => setReview(null)}
        saved={() => {
          draft.saved();
          close();
          onSaved?.();
        }}
      />
    </Form>
  );
}
