import { planDraftCopy, planEditorCopy as text } from './editor-copy';
import { useMemo, useState, type ReactNode, type FocusEventHandler } from 'react';
import { useSubmitLock } from '../../components/form-protection/use-submit-lock';
import { useFormDraft } from '../../components/form-protection/use-form-draft';
import { parseValues, serializeValues, type FormDraftBaseInput, type FormDraftRecord } from '../../components/form-protection/draft-storage';
import { DraftConflictModal } from './draft-conflict';
import { mergePlanDraft, planDraftBinding, snapshotFromFormValues } from './draft-merge';
import { useDocumentDraft } from '../../components/form-protection/use-document-draft';
import { clearPending } from '../../components/form-protection/pending-submission';
import { DocumentDraftPanel } from '../../components/form-protection/DocumentDraftPanel';
import { useSession } from '../auth/use-session';
import { PlanFrame, PlanFooter } from './editor-frame';
import { PlanPartyFields, PlanSupplement } from './editor-information';
import { useFormErrors } from '../../components/use-form-errors';
import { ApiError } from '../../api/client';
import { RequestError } from '../../components/RequestError';
import { Alert, App, Form, Skeleton, type FormInstance } from 'antd';
import { Link, useNavigate, useParams } from '@umijs/max';
import { ProForm } from '@ant-design/pro-components';
import { PageDataSkeleton } from '../../components/loading/page-data-skeleton';
import type { Detail, LineMeasureMode, OutboundPlanFields } from '@wms/contracts';
import { useShipments } from './use-shipments';
import { tonnesToGrams } from '../../lib/weight-input';
import { useOrder } from './use-order';
import { useCreatePlan } from './use-create-plan';
import { useUpdatePlan } from './use-update-plan';
import { PlanLines, partialLineNotices } from './plan-fields';
import { useBackdateConfirmation } from '../business-date/use-backdate-confirmation';
import { customFieldPayload } from '../custom-fields/format';

interface PlanFormValues extends Omit<OutboundPlanFields, 'lines' | 'orderNo' | 'billType'> {
  billType?: OutboundPlanFields['billType'];
  lines: {
    productCode?: string;
    plannedPackages?: number;
    plannedWeightTonnes?: number;
    contractNo?: string | null;
    memo?: string | null;
    measureMode?: LineMeasureMode | null;
    batchId?: string | null;
    grade?: string | null;
    customFields?: Record<string, unknown>;
  }[];
  lineExtras?: {
    contractNo?: string | null;
    memo?: string | null;
    measureMode?: LineMeasureMode | null;
    batchId?: string | null;
    grade?: string | null;
    customFields?: Record<string, unknown>;
  }[];
}

export function OutboundPlanEditor() {
  const { id = '' } = useParams();
  const orderQuery = useOrder(id);
  const order = orderQuery.data;
  if (id && orderQuery.isLoading) return <PageDataSkeleton kind="form" />;
  if (orderQuery.error || (id && !order)) return <RequestError error={orderQuery.error} retry={orderQuery.refetch} />;
  if (order && (order.historyReadOnly || !['open', 'partially_shipped'].includes(order.status)))
    return (
      <Alert type="warning" title={text.unavailable} action={<Link to={`/outbound/${id}`}>{text.backDetail}</Link>} />
    );

  return order ? <ExistingPlanEditor key={id} order={order} /> : <NewPlanEditor />;
}
function ExistingPlanEditor({ order }: { order: Detail }) {
  const [form] = Form.useForm<PlanFormValues>();
  // R02：草稿绑定进入本页时的单据基线（revision + digest + 行身份 + 基线表单值），不随后续查询刷新漂移。
  const [initial] = useState(order);
  const binding = useMemo(() => planDraftBinding(initial), [initial]);
  const [conflict, setConflict] = useState<{ saved: FormDraftRecord; current: FormDraftBaseInput } | null>(null);
  const draft = useFormDraft(form, 'outbound', initial.id, {
    binding,
    onBaseConflict: (saved, current) => setConflict({ saved, current }),
  });
  const { message } = App.useApp();
  const saveDraft = () => {
    draft.flush();
    void message.success(text.draftSaved);
  };
  const discardConflict = () => {
    draft.discardSaved();
    setConflict(null);
    void message.info(planDraftCopy.discarded);
  };
  const mergeConflict = (selectedKeys: string[]) => {
    if (!conflict) return;
    const { saved, current } = conflict;
    const savedBase = saved.base;
    if (!savedBase) return;
    const base = snapshotFromFormValues(parseValues(savedBase.values), savedBase.lineIds);
    const savedValues = snapshotFromFormValues(parseValues(saved.values), savedBase.lineIds);
    const currentValues = snapshotFromFormValues(parseValues(current.baseValues), current.lineIds);
    const merged = mergePlanDraft(parseValues(current.baseValues), base, savedValues, currentValues, selectedKeys);
    form.setFieldsValue(merged as Partial<PlanFormValues>);
    // 合并结果以最新单据版本为新基线继续编辑/保存草稿；旧 base 草稿被覆盖为新 base 的草稿。
    draft.rebase({ binding: current, baselineValues: current.baseValues, values: serializeValues(merged) });
    setConflict(null);
    void message.success(planDraftCopy.merged(selectedKeys.length));
  };
  return (
    <>
      <LoadedPlanEditor id={initial.id} order={order} form={form} draft={draft} onSaveDraft={saveDraft} />
      {conflict && (
        <DraftConflictModal
          key={`${conflict.saved.time}:${conflict.current.revision}:${conflict.current.digest}`}
          saved={conflict.saved}
          current={conflict.current}
          onDiscard={discardConflict}
          onMerge={mergeConflict}
        />
      )}
    </>
  );
}
function NewPlanEditor() {
  const [form] = Form.useForm<PlanFormValues>();
  const username = useSession().data?.username;
  const draft = useDocumentDraft(form, 'outbound', undefined, () => {
    // R01：重新开始/清空草稿即放弃原未决请求，下一次提交使用新身份。
    if (username) clearPending('outbound-create', username);
  });
  const { message } = App.useApp();
  const saveDraft = () => {
    if (draft.session.flush()) void message.success(text.draftSaved);
  };
  return <LoadedPlanEditor id="" form={form} draft={draft} onBlur={draft.blur} ready={draft.ready}
    onSaveDraft={saveDraft}
    panel={busy => <DocumentDraftPanel key="draft" draft={draft} restart={draft.session.restart} busy={busy} />} />;
}
interface EditorProps {
  id: string; order?: Detail; form: FormInstance<PlanFormValues>;
  draft: { change: () => void; saved: () => void }; onBlur?: FocusEventHandler;
  ready?: boolean; panel?: (busy: boolean) => ReactNode;
  onSaveDraft: () => void;
}
function LoadedPlanEditor({ id, order: loaded, form, draft, onBlur, ready = true, panel, onSaveDraft }: EditorProps) {
  const [order] = useState(loaded);
  // P15-F2：只有「提交失败 / 服务端 422」才把补充信息区的首个错误滚入视口并聚焦；
  // 输入期校验只自动展开、不抢焦点。每次提交（发起即算）递增一次，由补充信息区消费。
  const [submitTick, setSubmitTick] = useState(0);
  const partial = order?.status === 'partially_shipped';
  const balances = useShipments(partial ? id : '');
  const stale =
    order &&
    (loaded?.digest !== order.digest ||
      loaded?.revision !== order.revision ||
      (partial &&
        balances.data &&
        (balances.data.digest !== order.digest || balances.data.revision !== order.revision)));
  const navigate = useNavigate();
  const create = useCreatePlan();
  const update = useUpdatePlan();
  const retryCommand =
    update.error && (!(update.error instanceof ApiError) || update.error.status >= 500 || update.error.status === 0)
      ? update.variables
      : undefined;
  const blocked = !retryCommand && Boolean(stale || (partial && (!balances.data || balances.error)));
  const watchedLines = Form.useWatch('lines', form) as PlanFormValues['lines'] | undefined;
  // 部分发货：计划低于有效已发时禁保存（下限与差额在明细下方的同一条跨行提示里说明）。
  const belowMinimum = partialLineNotices(order, stale ? undefined : balances.data?.lines, watchedLines ?? []).some(
    (notice) => notice.below,
  );
  const lock = useSubmitLock();
  useFormErrors(create.error ?? update.error, form);
  const confirmBackdate = useBackdateConfirmation();
  async function submit(values: PlanFormValues): Promise<boolean> {
    if (blocked) return false;
    try {
      if (!order && !(await confirmBackdate(values.businessDate))) return false;
      // 明细附加字段只用于行编辑；建单请求是严格对象，不能把 lineExtras 带进单据头。
      const header = { ...values, containerNo: values.containerNo?.trim() || undefined };
      delete header.lineExtras;
      const saved = order
        ? await update.mutateAsync(
            retryCommand ?? {
              id,
              partial,
              revision: order.revision,
              digest: order.digest,
              plan: {
                vehicleNo: values.vehicleNo,
                memo: values.memo ?? null,
                billType: values.billType,
                containerNo: values.containerNo?.trim() || null,
                customFields: customFieldPayload(values.customFields),
                lines: order.lines.map((line, index) => {
                  const extra = values.lineExtras?.[index];
                  return {
                    id: line.id,
                    ...(partial && {
                      plannedPackages: values.lines[index]!.plannedPackages!,
                      plannedWeightGrams: tonnesToGrams(values.lines[index]!.plannedWeightTonnes!),
                    }),
                    contractNo: extra?.contractNo ?? line.contractNo,
                    memo: extra?.memo ?? line.memo,
                    // P3-3a：批次/等级/计量模式按行维护；未提交的字段保持原值（空值代表清空批次）。
                    // 部分发货编辑走 /plan 端点，只接受包吨/备注等字段，计量字段保持原值（界面上同时禁用）。
                    ...(partial
                      ? {}
                      : {
                          measureMode: extra?.measureMode ?? line.measureMode,
                          // 区分「未提交（无该行）→保持原值」与「已清空→写入 null」：
                          // 行已提交时 undefined 表示用户清空，不能用 ?? 回退旧批次/等级。
                          batchId: extra === undefined ? line.batchId : (extra.batchId ?? null),
                          grade: extra === undefined ? line.grade : (extra.grade ?? null),
                        }),
                    customFields: customFieldPayload(extra?.customFields),
                  };
                }),
              },
            },
          )
        : await create.mutateAsync({
            ...header,
            backdateConfirmed: true,
            customFields: customFieldPayload(values.customFields),
            lines: values.lines.map((line) => ({
              productCode: line.productCode!,
              plannedPackages: line.plannedPackages!,
              plannedWeightGrams: tonnesToGrams(line.plannedWeightTonnes!),
              measureMode: line.measureMode ?? undefined,
              batchId: line.batchId ?? null,
              grade: line.grade?.trim() || null,
              contractNo: line.contractNo,
              memo: line.memo,
              customFields: customFieldPayload(line.customFields),
            })),
          });
      draft.saved();
      navigate(`/outbound/${saved.id}`);
      return true;
    } catch {
      return false;
    }
  }
  return (
    <PlanFrame order={order} draftPanel={panel?.(!ready || lock.busy || create.isPending)}>
      {stale && !retryCommand && <Alert type="warning" title={text.changed} />}
      {partial && balances.error && <RequestError error={balances.error} retry={balances.refetch} />}
      {(create.error || update.error) && (
        <RequestError error={create.error ?? update.error} retry={() => form.submit()} />
      )}
      <ProForm<PlanFormValues>
        layout="vertical"
        submitter={false}
        scrollToFirstError={{ focus: true, block: 'center', behavior: 'instant', scrollMode: 'always' }}
        loading={lock.busy || create.isPending || update.isPending}
        form={form}
        onBlurCapture={onBlur}
        onValuesChange={() => {
          if (update.error) update.reset();
          draft.change();
        }}
        disabled={!ready || lock.busy || create.isPending || update.isPending}
        key={id || 'new-plan'}
        initialValues={
          order
            ? {
                vehicleNo: order.vehicleNo,
                memo: order.memo,
                billType: order.billType ?? undefined,
                containerNo: order.containerNo,
                customFields: order.customFields,
                lines: order.lines.map((l) => ({
                  plannedPackages: l.plannedPackages,
                  plannedWeightTonnes: l.plannedWeightGrams / 1_000_000,
                })),
                lineExtras: order.lines.map(({ contractNo, memo, customFields, measureMode, batchId, grade }) => ({
                  contractNo,
                  memo,
                  customFields,
                  measureMode,
                  batchId,
                  grade,
                })),
              }
            : { billType: 'sales' }
        }
        onFinish={(values) => {
          setSubmitTick((tick) => tick + 1);
          return lock.run(() => submit(values));
        }}
        onFinishFailed={() => setSubmitTick((tick) => tick + 1)}
      >
        <PlanPartyFields order={order} />
        {partial && !balances.data ? (
          <Skeleton active={balances.isLoading} />
        ) : (
          <PlanLines order={order} ownerCode={order?.ownerCode ?? undefined} balances={stale ? undefined : balances.data?.lines} />
        )}
        <PlanSupplement order={order} submitTick={submitTick} />
        <PlanFooter
          order={order}
          busy={lock.busy || create.isPending || update.isPending}
          blocked={blocked || belowMinimum}
          onSaveDraft={onSaveDraft}
          cancel={() => navigate(order ? '/outbound/' + order.id : '/outbound')}
        />
      </ProForm>
    </PlanFrame>
  );
}
