import { InboxOutlined } from '@ant-design/icons';
import { PageContainer, ProForm } from '@ant-design/pro-components';
import { Link, useLocation, useNavigate } from '@umijs/max';
import type { CreateInbound, InboundReceipt } from '@wms/contracts';
import { App, Form, Result, Tag, theme } from 'antd';
import { useState, type CSSProperties } from 'react';
import { createDesignCssVariables } from '../../theme/design-tokens';
import { PageDataSkeleton } from '../../components/loading/page-data-skeleton';
import { ApiError } from '../../api/client';
import { RequestError } from '../../components/RequestError';
import { useDocumentDraft } from '../../components/form-protection/use-document-draft';
import { clearPending } from '../../components/form-protection/pending-submission';
import { DocumentDraftPanel } from '../../components/form-protection/DocumentDraftPanel';
import { useSession } from '../auth/use-session';
import { useSubmitLock } from '../../components/form-protection/use-submit-lock';
import { useFormErrors } from '../../components/use-form-errors';
import { tonnesToGrams } from '../../lib/weight-input';
import { piecesTotalGrams } from '../document-lines/measure-format';
import { useBackdateConfirmation } from '../business-date/use-backdate-confirmation';
import { receiptEditorCopy as text } from './editor-copy';
import { ReceiptNumberPreview, ReceiptPartyFields, ReceiptSupplement } from './editor-fields';
import { ReceiptFooter } from './editor-footer';
import { ReceiptLines, type ReceiptLine } from './editor-lines';
import { useCreateReceipt } from './use-create-receipt';
import { templateValues } from './receipt-template';
import { useReceipt } from './use-receipt';
import { customFieldPayload } from '../custom-fields/format';
import './editor.css';

interface ReceiptFormValues extends Omit<CreateInbound, 'lines' | 'receiptNo'> {
  lines: ReceiptLine[];
}

function useReceiptEditor(sourceNo?: string) {
  const navigate = useNavigate();
  const create = useCreateReceipt();
  const [form] = Form.useForm<ReceiptFormValues>();
  const username = useSession().data?.username;
  const draft = useDocumentDraft(form, 'inbound', sourceNo, () => {
    // R01：重新开始/清空草稿即放弃原未决请求，下一次提交使用新身份。
    if (username) clearPending('inbound', username);
  });
  const lock = useSubmitLock();
  const confirmBackdate = useBackdateConfirmation();
  useFormErrors(create.error, form);
  async function submit(values: ReceiptFormValues) {
    if (!(await confirmBackdate(values.businessDate))) return false;
    try {
      const receipt = await create.mutateAsync({
        businessDate: values.businessDate,
        billType: values.billType,
        memo: values.memo,
        ownerCode: values.ownerCode,
        contactId: values.contactId,
        warehouseCode: values.warehouseCode,
        containerNo: values.containerNo?.trim() || undefined,
        deliveryNo: values.deliveryNo?.trim() || undefined,
        vehicleNo: values.vehicleNo?.trim() || undefined,
        backdateConfirmed: true,
        customFields: customFieldPayload(values.customFields),
        lines: values.lines.map((line) => {
          const pieceMode = line.measureMode === 'piece_weight';
          const pieces = line.pieceWeightsGrams ?? [];
          return {
            productCode: line.productCode!,
            // P3-3a：按件重行的件数与总重量由逐件重量自动统计，不再取手填值。
            packages: pieceMode ? pieces.length : line.packages!,
            weightGrams: pieceMode ? piecesTotalGrams(pieces) : tonnesToGrams(line.weightTonnes!),
            // 未显式选择时交给服务端按该货主当前作业设置解析默认值（不强制包吨）。
            measureMode: line.measureMode ?? undefined,
            batchId: line.batchId ?? null,
            grade: line.grade?.trim() || null,
            ...(pieceMode ? { pieceWeightsGrams: pieces } : {}),
            memo: line.memo,
            customFields: customFieldPayload(line.customFields),
          };
        }),
      });
      draft.saved();
      navigate(`/inbound/${receipt.id}`);
      return true;
    } catch {
      return false;
    }
  }
  return { form, create, draft, lock, submit };
}

export function InboundEditor() {
  const from = new URLSearchParams(useLocation().search).get('from');
  const query = useReceipt(from ?? '');
  if (from !== null && (query.isError || !from)) return <Result status="error" title={text.templateUnavailable} extra={<Link to="/inbound">{text.back}</Link>} />;
  if (from && !query.data) return <PageDataSkeleton kind="form" />;
  return <ReceiptEntry key={from ?? 'new'} template={from ? query.data : undefined} />;
}

function ReceiptEntry({ template }: { template?: InboundReceipt }) {
  const { form, create, draft, lock, submit } = useReceiptEditor(template?.receiptNo);
  const { token } = theme.useToken();
  const { message } = App.useApp();
  const navigate = useNavigate();
  // P15-F2：只有「提交失败 / 服务端 422」才把补充信息区的首个错误滚入视口并聚焦；
  // 输入期校验只自动展开、不抢焦点。每次提交（发起即算）递增一次，由补充信息区消费。
  const [submitTick, setSubmitTick] = useState(0);
  const busy = lock.busy || create.isPending || !draft.ready;
  const restart = () => {
    if (draft.session.restart() && template) navigate('/inbound/new', { replace: true });
  };
  const back = <Link key="back" to="/inbound">{text.back}</Link>;
  const saveDraft = () => {
    if (draft.session.flush()) void message.success(text.draftSaved);
  };
  return (
    <PageContainer
      className="receipt-editor"
      style={{ ...createDesignCssVariables(token), '--receipt-shadow': token.boxShadowTertiary } as CSSProperties}
      title={
        <h1>
          <InboxOutlined />
          {text.title}
        </h1>
      }
      tags={<Tag>{text.uncreated}</Tag>}
      token={{ paddingInlinePageContainerContent: token.paddingLG }}
      content={
        <div className="receipt-context">
          <ReceiptNumberPreview form={form} />
          <span>{text.effect}</span>
        </div>
      }
      extra={[<DocumentDraftPanel key="draft" draft={draft} restart={restart} busy={busy} />, back]}
    >
      {create.error instanceof ApiError && create.error.status === 403 ? (
        <Result status="403" title="当前账号无权登记入库" extra={back} />
      ) : (
        <ProForm<ReceiptFormValues>
          form={form}
          layout="vertical"
          disabled={busy}
          submitter={false}
          onValuesChange={draft.change}
          onBlurCapture={draft.blur}
          scrollToFirstError={{ focus: true, behavior: 'instant', block: 'center' }}
          initialValues={template ? templateValues(template) : { billType: 'purchase' }}
          onFinish={(values) => {
            setSubmitTick((tick) => tick + 1);
            return lock.run(() => submit(values));
          }}
          onFinishFailed={() => setSubmitTick((tick) => tick + 1)}
        >
          {create.error && <RequestError error={create.error} retry={() => form.submit()} />}
          <ReceiptPartyFields />
          <ReceiptLines busy={busy} />
          <ReceiptSupplement submitTick={submitTick} />
          <ReceiptFooter
            busy={busy}
            resetPrompt={template ? text.resetTemplatePrompt : text.resetPrompt}
            onReset={() => { form.resetFields(); draft.change(); }}
            onSaveDraft={saveDraft}
            submitLabel={lock.text(text.submit)}
            onCancel={() => navigate('/inbound')}
          />
        </ProForm>
      )}
    </PageContainer>
  );
}
