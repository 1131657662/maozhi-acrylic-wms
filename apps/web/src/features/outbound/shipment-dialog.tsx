import { ApiError } from '../../api/client';
import { safeBusinessReason } from '../../api/errors';
import { Form, Modal } from 'antd';
import { useEffect, useRef, useState } from 'react';
import type { ActualQuantity, OutboundBucketOptionsLine, ShipmentList } from '@wms/contracts';
import { z } from 'zod';
import { useSubmitLock } from '../../components/form-protection/use-submit-lock';
import { useFormErrors } from '../../components/use-form-errors';
import { RequestError } from '../../components/RequestError';
import { ActualConfirmContent } from './actual-confirm-content';
import { SchemaNotMigratedAlert, schemaNotMigratedMessage } from './schema-migration-error';
import { useConfirm } from './use-confirm';
import { shipmentCopy as text, SHIPMENT_UI as ui } from './shipment-copy';

interface Props {
  open: boolean;
  id: string;
  data: ShipmentList;
  lines: ActualQuantity[];
  /** R1-15：按行候选实桶（仅用于把 bucketGroups 的 batchId 显示为实际批号文本，不显示 UUID）。 */
  bucketOptions?: ReadonlyMap<string, OutboundBucketOptionsLine>;
  saved: () => void;
  awaitingResult: boolean;
  stale: boolean;
  trackResult: (pending: boolean) => void;
  /** P3-3b2a：本单是否含按件重行（含则 409 提示可用量/单据已变化）。 */
  hasBuckets?: boolean;
  refreshBuckets: () => void;
  tripId: string | null;
  tripLabel: string;
  confirmBlock: string | null;
  /** P8-D：弹窗标题单号与客户/仓库副标题。 */
  documentLabel: string;
  subtitle?: string;
  /** P21 §5.4：本次确认期间的柜号初值（首趟=计划柜号；已有活动趟=该趟值；后续/已有趟=空）。 */
  defaultContainerNo?: string | null | undefined;
  /** 当前 /trips 响应口径；旧库 containerReady=false 时不要求/不显示 064 的实际柜型。 */
  containerReady: boolean;
  close: () => void;
}
interface Reasons {
  vehicleNo: string;
  containerNo?: string;
  containerType?: 'large' | 'small';
}

const errorLineSchema = z.object({
  lineNo: z.number().int().positive(),
  productName: z.string().optional(),
  reason: z.string().optional(),
});
const errorLinesSchema = z.object({ lines: z.array(errorLineSchema) });
function errorLines(error: unknown) {
  if (!(error instanceof ApiError)) return [];
  const parsed = errorLinesSchema.safeParse(error.data);
  return parsed.success ? parsed.data.lines : [];
}

export function ShipmentDialog({
  open,
  id,
  data,
  lines,
  bucketOptions,
  saved,
  close,
  awaitingResult,
  stale,
  trackResult,
  refreshBuckets,
  tripId,
  tripLabel,
  confirmBlock,
  documentLabel,
  subtitle,
  defaultContainerNo,
  containerReady,
}: Props) {
  const [form] = Form.useForm<Reasons>();
  const [containerTouched, setContainerTouched] = useState(false);
  const [containerDefaultKnown, setContainerDefaultKnown] = useState(defaultContainerNo !== undefined);
  const defaults = useRef({ vehicleNo: data.vehicleNo, containerNo: defaultContainerNo });
  defaults.current = { vehicleNo: data.vehicleNo, containerNo: defaultContainerNo };
  // P21 §5.4：打开/切换趟次时重置，防止后续趟残留首趟柜号；填写/失败保留本次输入。
  useEffect(() => {
    if (!open) return;
    setContainerTouched(false);
    setContainerDefaultKnown(defaults.current.containerNo !== undefined);
    form.setFieldsValue({
      vehicleNo: defaults.current.vehicleNo,
      containerNo: defaults.current.containerNo ?? undefined,
      containerType: undefined,
    });
  }, [open, tripId, form]);
  const lock = useSubmitLock();
  const { mutateAsync: confirm, error: confirmError, reset } = useConfirm(saved);
  useFormErrors(confirmError, form);
  const migrationError = schemaNotMigratedMessage(confirmError);
  const rows = errorLines(confirmError);
  const apiError = confirmError instanceof ApiError ? confirmError : undefined;
  async function submit() {
    if (confirmBlock) return;
    try {
      await lock.run(async () => {
        const values = await form.validateFields();
        trackResult(true);
        // 默认未知且用户未编辑：省略 containerNo（保持服务端首趟计划默认/当前趟值，绝不以显式 null 清空）。
        const sendContainer = containerTouched || containerDefaultKnown;
        await confirm({
          id,
          input: {
            revision: data.revision,
            digest: data.digest,
            vehicleNo: values.vehicleNo,
            ...(sendContainer ? { containerNo: values.containerNo?.trim() || null } : {}),
            ...(values.containerType ? { containerType: values.containerType } : {}),
            tripId: tripId ?? undefined,
            lines,
          },
        });
      });
    } catch (error) {
      // R1/F25：只有明确未执行（非“结果暂时无法确认”）才结束等待核对状态。
      if (error instanceof ApiError && error.outcome !== 'unknown') trackResult(false);
    }
  }
  return (
    <Modal
      open={open}
      title={`${text.confirmTitle} · ${documentLabel}`}
      width={ui.modalWidth}
      onCancel={close}
      onOk={() => void submit()}
      okText={lock.text(text.confirm)}
      okButtonProps={{
        ...lock.button,
        disabled: lock.busy || (stale && !awaitingResult) || Boolean(confirmBlock),
        'aria-label': lock.text(text.confirm),
        'aria-busy': lock.busy,
      }}
      cancelText={text.cancel}
      cancelButtonProps={{ disabled: lock.busy }}
      keyboard={!lock.busy}
      closable={!lock.busy}
      mask={{ closable: false }}
    >
      <Form
        form={form}
        layout="vertical"
        disabled={lock.busy || awaitingResult}
        initialValues={{
          vehicleNo: data.vehicleNo,
          containerNo: defaultContainerNo ?? undefined,
          containerType: undefined,
        }}
        onValuesChange={(changed) => {
          reset();
          if (Object.prototype.hasOwnProperty.call(changed, 'containerNo')) setContainerTouched(true);
        }}
      >
        <ActualConfirmContent
          data={data}
          lines={lines}
          bucketOptions={bucketOptions}
          tripLabel={tripLabel}
          confirmBlock={confirmBlock}
          subtitle={subtitle}
          containerReady={containerReady}
        />
        {migrationError ? (
          <SchemaNotMigratedAlert error={confirmError} />
        ) : (
          confirmError && (
            <RequestError
              error={confirmError}
              retry={refreshBuckets}
              description={
                rows.length ? (
                  <div data-testid="confirm-error-lines">
                    <div>{text.errorRows}</div>
                    {rows.map((row) => (
                      <div key={row.lineNo}>
                        {text.errorRow(
                          row.lineNo,
                          row.productName ?? '',
                          safeBusinessReason(row.reason, '请检查此行的实发数量'),
                        )}
                      </div>
                    ))}
                    {apiError && apiError.fields.length > 0 && (
                      <div>{[...new Set(apiError.fields.map((field) => field.message))].join('；')}</div>
                    )}
                  </div>
                ) : undefined
              }
            />
          )
        )}
      </Form>
    </Modal>
  );
}
