import { InboxOutlined } from '@ant-design/icons';
import { PageContainer, ProForm } from '@ant-design/pro-components';
import { Link, useNavigate } from '@umijs/max';
import type { CreateInbound } from '@wms/contracts';
import { Form, Result, Tag, theme } from 'antd';
import type { CSSProperties } from 'react';
import { createDesignCssVariables } from '../../theme/design-tokens';
import { ApiError } from '../../api/client';
import { RequestError } from '../../components/RequestError';
import { useFormDraft } from '../../components/form-protection/use-form-draft';
import { useSubmitLock } from '../../components/form-protection/use-submit-lock';
import { useFormErrors } from '../../components/use-form-errors';
import { tonnesToGrams } from '../../lib/weight-input';
import { useBackdateConfirmation } from '../business-date/use-backdate-confirmation';
import { receiptEditorCopy as text } from './editor-copy';
import { ReceiptFields, ReceiptNumberPreview } from './editor-fields';
import { ReceiptFooter } from './editor-footer';
import { ReceiptLines, type ReceiptLine } from './editor-lines';
import { useCreateReceipt } from './use-create-receipt';
import './editor.css';

interface ReceiptFormValues extends Omit<CreateInbound, 'lines' | 'receiptNo'> {
  lines: ReceiptLine[];
}

function useReceiptEditor() {
  const navigate = useNavigate();
  const create = useCreateReceipt();
  const [form] = Form.useForm<ReceiptFormValues>();
  const draft = useFormDraft(form, 'inbound', 'new');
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
        supplierCode: values.supplierCode,
        contactId: values.contactId,
        warehouseCode: values.warehouseCode,
        containerNo: values.containerNo,
        vehicleNo: values.vehicleNo?.trim() || undefined,
        backdateConfirmed: true,
        lines: values.lines.map((line) => ({
          productCode: line.productCode!,
          packages: line.packages!,
          weightGrams: tonnesToGrams(line.weightTonnes!),
          memo: line.memo,
        })),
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
  const { form, create, draft, lock, submit } = useReceiptEditor();
  const { token } = theme.useToken();
  const navigate = useNavigate();
  const busy = lock.busy || create.isPending;
  const back = <Link to="/inbound">{text.back}</Link>;
  return (
    <PageContainer
      className="receipt-editor"
      style={createDesignCssVariables(token) as CSSProperties}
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
      extra={back}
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
          scrollToFirstError={{ focus: true, behavior: 'instant', block: 'center' }}
          initialValues={{ billType: 'purchase' }}
          onFinish={(values) => lock.run(() => submit(values))}
        >
          {create.error && <RequestError error={create.error} retry={() => form.submit()} />}
          <ReceiptFields busy={busy} onReset={() => { form.resetFields(); draft.change(); }} />
          <ReceiptLines busy={busy} />
          <ReceiptFooter
            busy={busy}
            submitLabel={lock.text(text.submit)}
            onCancel={() => navigate('/inbound')}
          />
        </ProForm>
      )}
    </PageContainer>
  );
}
