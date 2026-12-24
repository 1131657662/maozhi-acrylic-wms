import { useRef, useState } from 'react';
import dayjs, { type Dayjs } from 'dayjs';
import { useQuery } from '@tanstack/react-query';
import { Alert, App, Button, Col, Drawer, Form, Modal, Row, Typography } from 'antd';
import {
  ProForm,
  ProFormDatePicker,
  ProFormDigit,
  ProFormSelect,
  ProFormText,
  ProFormTextArea,
} from '@ant-design/pro-components';
import {
  exceptionPackageReasonLabels,
  exceptionPackageReasonSchema,
  shanghaiToday,
  type ExceptionPackageRow,
} from '@wms/contracts';
import { MasterSelect } from '../master-data/select';
import { useMasterItem } from '../master-data/use-master-item';
import { batchKeys } from '../master-data/batches/use-batches';
import { useSubmitLock } from '../../components/form-protection/use-submit-lock';
import { useFormDraft } from '../../components/form-protection/use-form-draft';
import { RequestError } from '../../components/RequestError';
import { spacing } from '../../theme/design-tokens';
import { ExceptionBatchSelect } from './batch-select';
import { useCreateExceptionPackage } from './keys';
import { exceptionPageCopy as copy } from './copy';

interface Values {
  ownerCode?: string;
  warehouseCode?: string;
  productCode?: string;
  batchId?: string | null;
  grade?: string | null;
  packages?: number;
  reason?: (typeof exceptionPackageReasonSchema.options)[number];
  businessDate?: Dayjs | string;
  remark?: string;
}

function businessDateText(value: Dayjs | string | undefined): string | undefined {
  if (!value) return undefined;
  return typeof value === 'string' ? value.slice(0, 10) : value.format('YYYY-MM-DD');
}

function Section({ title }: { title: string }) {
  return (
    <Typography.Text strong style={{ display: 'block', marginBlockEnd: spacing[8] }}>
      {title}
    </Typography.Text>
  );
}

export function CreateExceptionPackageDrawer({ onClose }: { onClose: () => void }) {
  const [form] = Form.useForm<Values>();
  const draft = useFormDraft(form, 'exception-package-create', 'new');
  const lock = useSubmitLock();
  const create = useCreateExceptionPackage();
  const { message, modal } = App.useApp();
  const [open, setOpen] = useState(true);
  const [review, setReview] = useState<Values | null>(null);
  const switching = useRef(false);
  const ownerCode = Form.useWatch('ownerCode', form);
  const productCode = Form.useWatch('productCode', form);
  const batchId = Form.useWatch('batchId', form);
  const reason = Form.useWatch('reason', form);
  const owner = useMasterItem('owners', review?.ownerCode);
  const warehouse = useMasterItem('warehouses', review?.warehouseCode);
  const product = useMasterItem('products', review?.productCode);
  const productId = product.data?.id;
  const batchQuery = useQuery({
    ...batchKeys.list({
      owner: review?.ownerCode ? [review.ownerCode] : [],
      ...(productId ? { productId } : {}),
      status: 'all',
      pageSize: 200,
    }),
    enabled: Boolean(review?.ownerCode && productId && review?.batchId),
    staleTime: 60_000,
  });
  const batchNo = batchQuery.data?.items.find((batch) => batch.id === review?.batchId)?.batchNo;
  // P0-3：切换货主/商品只清空从属字段（商品、批次、等级）；已填从属内容时先确认，取消还原原选择与内容。
  async function confirmSwitch(kind: 'owner' | 'product', next: string | undefined) {
    if (switching.current) return;
    switching.current = true;
    try {
      const accepted = await modal.confirm({
        title: kind === 'owner' ? copy.switchOwnerTitle : copy.switchProductTitle,
        content: kind === 'owner' ? copy.switchOwnerBody : copy.switchProductBody,
        okText: kind === 'owner' ? copy.switchOwnerOk : copy.switchProductOk,
        cancelText: copy.switchCancel,
        autoFocusButton: 'cancel',
      });
      if (kind === 'owner') {
        form.setFieldsValue(
          accepted
            ? { ownerCode: next, productCode: undefined, batchId: null, grade: null }
            : { ownerCode },
        );
      } else {
        form.setFieldsValue(accepted ? { productCode: next, batchId: null, grade: null } : { productCode });
      }
      draft.change();
    } finally {
      switching.current = false;
    }
  }
  function handleOwnerChange(next: string | undefined) {
    if (next === ownerCode) return;
    const values = form.getFieldsValue(['productCode', 'batchId', 'grade']);
    if (values.productCode || values.batchId || values.grade) {
      void confirmSwitch('owner', next);
      return;
    }
    form.setFieldsValue({ productCode: undefined, batchId: null, grade: null });
    draft.change();
  }
  function handleProductChange(next: string | undefined) {
    if (next === productCode) return;
    const values = form.getFieldsValue(['batchId', 'grade']);
    if (values.batchId || values.grade) {
      void confirmSwitch('product', next);
      return;
    }
    form.setFieldsValue({ batchId: null, grade: null });
    draft.change();
  }
  async function submit(values: Values) {
    try {
      const created: ExceptionPackageRow = await create.mutateAsync({
        ownerCode: values.ownerCode!,
        warehouseCode: values.warehouseCode!,
        productCode: values.productCode!,
        batchId: values.batchId ?? null,
        grade: values.batchId ? values.grade?.trim() || null : null,
        packages: Number(values.packages),
        reason: values.reason!,
        businessDate: businessDateText(values.businessDate)!,
        remark: values.remark?.trim() || null,
      });
      draft.saved();
      message.success(`${copy.createDone}：${created.number}`);
      onClose();
      return true;
    } catch {
      return false;
    }
  }
  function close() {
    if (lock.busy || create.isPending) return;
    // P0-5 同型修正：选「继续编辑」时保持抽屉打开；确认放弃后才关闭。
    void draft.leave(() => {
      setOpen(false);
      onClose();
    });
  }
  function confirmReview() {
    if (!review) return;
    const values = review;
    setReview(null);
    void lock.run(() => submit(values));
  }
  const reviewDate = review ? businessDateText(review.businessDate) : undefined;
  const reviewProduct = product.data
    ? `${product.data.name}${product.data.model ? ` · ${product.data.model}` : ''}`
    : '—';
  const reviewBatch = review?.batchId ? (batchNo ?? '所选批次') : copy.reviewUnbatched;
  const reviewGrade = review?.batchId ? review.grade?.trim() || copy.reviewUngraded : copy.reviewUngraded;
  return (
    <Drawer
      open={open}
      title={copy.createTitle}
      size={720}
      onClose={close}
      closable={{ disabled: lock.busy || create.isPending }}
      mask={{ closable: false }}
      keyboard={!lock.busy && !create.isPending}
    >
      <Alert type="info" showIcon title={copy.noWriteHint} />
      {create.error && <RequestError type="error" error={create.error} description={copy.keepInput} />}
      <ProForm<Values>
        form={form}
        layout="vertical"
        onValuesChange={draft.change}
        onFinish={(values) => setReview(values)}
        loading={lock.busy || create.isPending}
        disabled={lock.busy || create.isPending}
        initialValues={{ businessDate: dayjs(shanghaiToday()) }}
        submitter={{
          submitButtonProps: lock.button,
          resetButtonProps: false,
          searchConfig: { submitText: lock.text(copy.create) },
        }}
      >
        <Section title={copy.sectionObject} />
        <Row gutter={spacing[16]}>
          <Col span={12}>
            <ProForm.Item name="ownerCode" label={copy.ownerLabel} rules={[{ required: true, message: copy.ownerRequired }]}>
              <MasterSelect
                catalog="owners"
                onChange={handleOwnerChange}
              />
            </ProForm.Item>
          </Col>
          <Col span={12}>
            <ProForm.Item
              name="warehouseCode"
              label={copy.warehouseLabel}
              rules={[{ required: true, message: copy.warehouseRequired }]}
            >
              <MasterSelect catalog="warehouses" />
            </ProForm.Item>
          </Col>
        </Row>
        <ProForm.Item
          name="productCode"
          label={copy.productLabel}
          rules={[{ required: true, message: copy.productRequired }]}
        >
          <MasterSelect
            catalog="products"
            owner={ownerCode ? [ownerCode] : []}
            onChange={handleProductChange}
          />
        </ProForm.Item>
        <Row gutter={spacing[16]}>
          <Col span={12}>
            <ProForm.Item name="batchId" label={copy.batchLabel} extra={copy.batchOptional}>
              <ExceptionBatchSelect
                ownerCode={ownerCode}
                productCode={productCode}
                onChange={(value) => {
                  form.setFieldValue('batchId', value);
                  if (!value) form.setFieldValue('grade', undefined);
                }}
              />
            </ProForm.Item>
          </Col>
          <Col span={12}>
            <ProFormText
              name="grade"
              label={copy.gradeLabel}
              extra={batchId ? copy.gradeHint : copy.gradeBeforeBatch}
              fieldProps={{ maxLength: 32, disabled: !batchId }}
            />
          </Col>
        </Row>
        <Section title={copy.sectionInfo} />
        <Row gutter={spacing[16]}>
          <Col span={12}>
            <ProFormDigit
              name="packages"
              label={copy.packagesLabel}
              rules={[{ required: true, type: 'number', min: 1, message: copy.packagesRequired }]}
              fieldProps={{ min: 1, max: 1_000_000, precision: 0 }}
            />
          </Col>
          <Col span={12}>
            <ProFormSelect
              name="reason"
              label={copy.reasonLabel}
              placeholder={copy.reasonPlaceholder}
              rules={[{ required: true, message: copy.reasonRequired }]}
              options={exceptionPackageReasonSchema.options.map((value) => ({
                value,
                label: exceptionPackageReasonLabels[value],
              }))}
              fieldProps={{ allowClear: false }}
            />
          </Col>
        </Row>
        <Row gutter={spacing[16]}>
          <Col span={12}>
            <ProFormDatePicker
              name="businessDate"
              label={copy.businessDateLabel}
              extra={copy.dateHint}
              rules={[{ required: true, message: copy.dateRequired }]}
              fieldProps={{
                format: 'YYYY-MM-DD',
                disabledDate: (current) => current.isAfter(dayjs(shanghaiToday()), 'day'),
              }}
            />
          </Col>
        </Row>
        <ProFormTextArea
          name="remark"
          label={copy.remarkLabel}
          placeholder={copy.remarkPlaceholder}
          rules={[{ required: reason === 'other', whitespace: true, message: copy.otherRemarkRequired }]}
          fieldProps={{ maxLength: 500, rows: 3, showCount: true }}
        />
      </ProForm>
      <Modal
        open={review !== null}
        title={copy.reviewTitle}
        destroyOnHidden
        onCancel={() => setReview(null)}
        footer={[
          <Button key="cancel" onClick={() => setReview(null)} disabled={lock.busy || create.isPending}>
            {copy.reviewCancel}
          </Button>,
          <Button
            key="confirm"
            type="primary"
            loading={lock.busy || create.isPending}
            onClick={confirmReview}
          >
            {copy.reviewConfirm}
          </Button>,
        ]}
      >
        <div data-testid="exception-review">
          {review && (
            <>
              <dl
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'max-content minmax(0, 1fr)',
                  gap: `${spacing[8]} ${spacing[16]}`,
                  marginBlock: 0,
                }}
              >
                <dt>{copy.reviewOwner}</dt>
                <dd data-testid="exception-review-owner" style={{ margin: 0 }}>
                  {owner.data?.name ?? '—'}
                </dd>
                <dt>{copy.reviewWarehouse}</dt>
                <dd data-testid="exception-review-warehouse" style={{ margin: 0 }}>
                  {warehouse.data?.name ?? '—'}
                </dd>
                <dt>{copy.reviewProduct}</dt>
                <dd data-testid="exception-review-product" style={{ margin: 0 }}>
                  {reviewProduct}
                </dd>
                <dt>{copy.reviewBatch}</dt>
                <dd data-testid="exception-review-batch" style={{ margin: 0 }}>
                  {reviewBatch}
                </dd>
                <dt>{copy.reviewGrade}</dt>
                <dd data-testid="exception-review-grade" style={{ margin: 0 }}>
                  {reviewGrade}
                </dd>
                <dt>{copy.reviewPackages}</dt>
                <dd data-testid="exception-review-packages" style={{ margin: 0 }}>
                  {Number(review.packages)}
                </dd>
                <dt>{copy.reviewReason}</dt>
                <dd data-testid="exception-review-reason" style={{ margin: 0 }}>
                  {review.reason ? exceptionPackageReasonLabels[review.reason] : '—'}
                </dd>
                <dt>{copy.reviewDate}</dt>
                <dd data-testid="exception-review-date" style={{ margin: 0 }}>
                  {reviewDate ?? '—'}
                </dd>
                <dt>{copy.reviewRemark}</dt>
                <dd data-testid="exception-review-remark" style={{ margin: 0, overflowWrap: 'anywhere' }}>
                  {review.remark?.trim() || copy.reviewNoRemark}
                </dd>
              </dl>
              <Typography.Paragraph type="secondary" style={{ marginBlockStart: spacing[16], marginBlockEnd: 0 }}>
                {copy.reviewHint}
              </Typography.Paragraph>
            </>
          )}
        </div>
      </Modal>
    </Drawer>
  );
}
