import { describeApiError, errorMessage } from '../../api/errors';
import { RequestError } from '../RequestError';
import { useRef, useState } from 'react';
import type { Dayjs } from 'dayjs';
import { Alert, Button, DatePicker, Input, Modal, Space, Spin, Table, Tooltip, Typography, theme } from 'antd';
import { batchText, type ExcludedBatchRow } from './batch-text';
import {
  shanghaiToday,
  statusText,
  tonnes,
  type LifecycleKind,
  type BatchReverseResponse,
} from '@wms/contracts';
import {
  BATCH_CONFIRM_DISPLAY_LIMIT,
  batchPreviewResponseSchema,
  type BatchReverseCommand,
} from '@wms/contracts';

type BatchPreviewItem = import('@wms/contracts').BatchPreviewResponse['items'][number];
import { request } from '../../api/client';
import { useIsAdmin } from '../../features/auth/role-gate';
import { useBatchReverse } from '../../features/document-lifecycle/use-batch-reverse';
import { blockerSummary } from '../../features/document-lifecycle/reason-copy';
import { bookingDateCopy as dateText } from '../../features/business-date/booking-date-copy';
import { useSubmitLock } from '../form-protection/use-submit-lock';
import { formCopy } from '../form-protection/copy';
import { batchReverseFailureDisposition, isValidBatchReverseReason } from '../form-protection/batch-reverse-submission';

export interface BatchRow {
  id: string;
  number: string;
}
interface Props {
  refreshing?: boolean;
  kind: LifecycleKind;
  rows: BatchRow[];
  excluded: ExcludedBatchRow[];
  selectedCount: number;
  onClear: () => void;
}
function resultOutcome(result: BatchReverseResponse['results'][number]) {
  if (result.success) return 'succeeded' as const;
  return resultPresentation(result).outcome ?? 'rejected';
}
/**
 * 批量撤销的逐项结果是在 200 响应中返回的明确结果：带稳定业务码的逐项失败属于已返回的拒绝（rejected），
 * 仅缺码或稳定码本身为结果未知（TRANSACTION_OUTCOME_UNKNOWN/INTERNAL_ERROR 等）才归“结果待确认”。
 * 不能把 HTTP 整体成功、仅单项业务失败（如 INVALID_TRANSITION）误报为未知结果。
 */
function resultPresentation(result: BatchReverseResponse['results'][number]) {
  const code = result.code ?? '';
  return describeApiError({
    code,
    status: code ? 409 : 0,
    data: null,
    isWrite: true,
    serverMessage: result.message ?? undefined,
  });
}
function resultText(result: BatchReverseResponse['results'][number]) {
  if (result.success) return `${result.number}：已撤销`;
  return `${result.number}：${resultPresentation(result).message}`;
}
function selectedNumbers(rows: BatchRow[]) {
  const shown = rows.slice(0, BATCH_CONFIRM_DISPLAY_LIMIT).map((row) => row.number);
  const suffix = rows.length > BATCH_CONFIRM_DISPLAY_LIMIT ? `，共 ${rows.length} 条` : '';
  return `${shown.join('、')}${suffix}`;
}
export function BatchReverseActions({ kind, rows, excluded, selectedCount, onClear, refreshing }: Props) {
  const { token } = theme.useToken();
  // 批量撤销仅管理员可做：仓管员仍可看到选中数量与清空选择，但不渲染撤销入口。
  const admin = useIsAdmin();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('批量撤销误确认');
  // P3-0c：可选业务日期；留空时逐单按原业务日（服务端缺省），填写后整批记到该日。
  const [businessDate, setBusinessDate] = useState<Dayjs | null>(null);
  const [previews, setPreviews] = useState<Record<string, BatchPreviewItem>>({});
  const [prepareError, setPrepareError] = useState('');
  const [result, setResult] = useState<BatchReverseResponse | null>(null);
  const [reasonError, setReasonError] = useState('');
  const [preserved, setPreserved] = useState(false);
  const pendingCommand = useRef<BatchReverseCommand | null>(null);
  const mutation = useBatchReverse();
  const lock = useSubmitLock();
  const preparing = open && Object.keys(previews).length !== rows.length && !prepareError && !result;
  const visible = selectedCount > 0;
  const originalDates = [...new Set(Object.values(previews).flatMap((preview) => preview.originalEffectiveDates))].sort();
  const originalRange = originalDates.length
    ? dateText.batchRange(originalDates[0]!, originalDates[originalDates.length - 1]!)
    : dateText.unknown;
  const disabledReason =
    kind === 'inbound'
      ? refreshing
        ? batchText.validating
        : !rows.length
          ? batchText.noneInbound
          : undefined
      : !rows.length
        ? batchText.none
        : undefined;
  async function openModal() {
    setOpen(true);
    setResult(null);
    setPrepareError('');
    setReasonError('');
    setPreserved(false);
    setPreviews({});
    pendingCommand.current = null;
    try {
      // P8-L：一次只读 batch-preview 取代逐单 GET lifecycle（50 单不再发 50 个请求）。
      const preview = await request('/web/lifecycle/batch-preview', batchPreviewResponseSchema, {
        method: 'POST',
        body: JSON.stringify({ kind, ids: rows.map((row) => row.id) }),
      });
      setPreviews(Object.fromEntries(preview.items.map((item) => [item.id, item])));
    } catch (error) {
      setPrepareError(errorMessage(error));
    }
  }
  async function submit() {
    if (refreshing) return;
    if (!isValidBatchReverseReason(reason)) {
      setReasonError(formCopy.batchReverseReasonRequired);
      return;
    }
    setReasonError('');
    if (Object.keys(previews).length !== rows.length) return;
    pendingCommand.current ??= {
      kind,
      reason: reason.trim(),
      ...(businessDate ? { effectiveBusinessDate: businessDate.format('YYYY-MM-DD') } : {}),
      items: rows.map((row) => ({
        id: row.id,
        expectedToken: previews[row.id]!.token,
        key: crypto.randomUUID(),
      })),
    };
    try {
      const response = await mutation.mutateAsync(pendingCommand.current);
      setResult(response);
      setPreserved(false);
    } catch (error) {
      if (batchReverseFailureDisposition(error) === 'released') {
        // 明确拒绝：服务端未执行，释放原请求身份，允许修正原因/日期后以新请求重提。
        pendingCommand.current = null;
        setPreserved(false);
      } else {
        // 结果未知：保留原请求键与正文；原因/日期锁定，重试继续沿用同一 pendingCommand。
        setPreserved(true);
      }
    }
  }
  return (
    <div
      className="business-list-batch-slot"
      style={{ borderColor: token.colorBorderSecondary, background: token.colorFillQuaternary }}
      data-testid={`${kind}-batch-actions`}
    >
      {visible ? (
        <Space size="small">
          <Tooltip
            trigger={['hover', 'focus']}
            title={excluded.map((row) => `${row.number}：${row.reason}`).join('；')}
          >
            <span role="status" tabIndex={excluded.length ? 0 : undefined}>
              {batchText.counts(rows.length, excluded.length)}
              {excluded.length > 0 && excluded.every((row) => row.reason === batchText.history)
                ? `（${batchText.history}）`
                : ''}
            </span>
          </Tooltip>
          <Button type="link" onClick={onClear}>
            清空选择
          </Button>
          {admin && (
            <Tooltip trigger={['hover', 'focus']} title={disabledReason}>
              <span tabIndex={disabledReason ? 0 : undefined}>
                <Button danger disabled={!rows.length || refreshing} onClick={() => void openModal()}>
                  批量撤销
                </Button>
              </span>
            </Tooltip>
          )}
        </Space>
      ) : (
        <span aria-hidden="true">&nbsp;</span>
      )}
      <Modal
        title="确认批量撤销"
        width={840}
        open={open}
        onCancel={() => (mutation.isPending || preserved ? undefined : setOpen(false))}
        closable={!mutation.isPending && !preserved}
        afterOpenChange={(nextOpen) => {
          if (!nextOpen && result) {
            onClear();
            setResult(null);
          }
        }}
        onOk={() => void lock.run(submit).catch(() => undefined)}
        okText={lock.text('确认批量撤销')}
        cancelText="取消"
        okButtonProps={{
          danger: true,
          disabled: lock.busy || refreshing || preparing || Boolean(prepareError) || Boolean(result),
        }}
        confirmLoading={lock.busy}
        cancelButtonProps={{ disabled: mutation.isPending || preserved }}
        destroyOnHidden
      >
        {preparing && <Spin description="正在核对单据状态" />}
        <Typography.Paragraph>受影响单据：{selectedNumbers(rows)}</Typography.Paragraph>
        {excluded.length > 0 && (
          <Alert
            type="info"
            title={`${batchText.excluded}（${excluded.length} 张）`}
            description={
              <div data-testid="batch-excluded">
                {excluded.map((row) => (
                  <div key={row.id}>
                    {row.number}：{row.reason}
                  </div>
                ))}
              </div>
            }
          />
        )}
        {prepareError && <Alert type="error" showIcon title={prepareError} />}
        {mutation.error && <RequestError type="error" showIcon error={mutation.error} />}
        {preserved && (
          <Alert
            type="warning"
            showIcon
            title={formCopy.batchReverseUnknownHint}
            data-testid={`${kind}-batch-preserved`}
          />
        )}
        {result &&
          (() => {
            // R1/F25：逐项结果按稳定业务码呈现；结果暂时无法确认的条目不算“失败”，单独计数并保留核对提示。
            const unknownCount = result.results.filter(
              (item) => !item.success && resultOutcome(item) === 'unknown',
            ).length;
            const failedCount = result.results.filter(
              (item) => !item.success && resultOutcome(item) !== 'unknown',
            ).length;
            return (
              <Alert
                type={failedCount || unknownCount ? 'warning' : 'success'}
                showIcon
                title={`处理结果：成功 ${result.succeeded} 条，失败 ${failedCount} 条${unknownCount ? `，结果待确认 ${unknownCount} 条` : ''}`}
                description={
                  <Space orientation="vertical" size={0} data-testid={`${kind}-batch-results`}>
                    {result.results.map((item) => (
                      <span key={item.id} data-result-outcome={resultOutcome(item)}>
                        {resultText(item)}
                      </span>
                    ))}
                  </Space>
                }
                data-testid={`${kind}-batch-result-summary`}
              />
            );
          })()}
        {!result && (
          <Space orientation="vertical" size="small" style={{ width: '100%' }}>
            {Object.keys(previews).length > 0 && (
              <div data-testid={`${kind}-batch-preview`}>
                <Table<BatchPreviewItem>
                  size="small"
                  rowKey="id"
                  pagination={false}
                dataSource={Object.values(previews)}
                scroll={{ x: 'max-content', y: 220 }}
                  columns={[
                  { title: '单号', dataIndex: 'number', ellipsis: true },
                  {
                    title: '状态',
                    dataIndex: 'status',
                    width: 96,
                    render: (status: string | null) => statusText(status, kind),
                  },
                  {
                    title: '数量',
                    key: 'quantity',
                    width: 130,
                    render: (_, row) => `${row.packages} 包 · ${tonnes(row.weightGrams)} 吨`,
                  },
                  {
                    title: '原业务日',
                    key: 'dates',
                    width: 130,
                    render: (_, row) => row.originalEffectiveDates.join('、') || '—',
                  },
                  {
                    title: '撤销资格',
                    key: 'allowed',
                    width: 150,
                    // P15-RV-02：只按原因代号显示业务中文；服务端 message 带仓库/货主/商品码与流水号，
                    // 不得直出到表格、tooltip 或 aria。未知代号由 blockerText 走安全兜底。
                    render: (_, row) => (row.allowed ? '可撤销' : blockerSummary(row.blockers) || '不可撤销'),
                  },
                  ]}
                />
              </div>
            )}
            <Typography.Text>{dateText.batchLabel}</Typography.Text>
            <DatePicker
              style={{ width: '100%' }}
              format="YYYY-MM-DD"
              aria-label={dateText.batchLabel}
              value={businessDate}
              onChange={(value) => setBusinessDate(value)}
              placeholder="留空按各单原业务日"
              disabled={preserved || mutation.isPending}
              disabledDate={(date) => date.format('YYYY-MM-DD') > shanghaiToday()}
            />
            <Typography.Text type="secondary" data-testid={`${kind}-batch-booking-date-impact`}>
              {`${dateText.original(originalRange)}；${dateText.batchHint}`}
            </Typography.Text>
            <Input.TextArea
              aria-label="批量撤销原因"
              value={reason}
              onChange={(event) => {
                setReason(event.target.value);
                if (reasonError && event.target.value.trim()) setReasonError('');
              }}
              disabled={preserved || mutation.isPending}
              maxLength={500}
              showCount
              autoSize={{ minRows: 3, maxRows: 5 }}
              status={reasonError ? 'error' : undefined}
              aria-invalid={Boolean(reasonError)}
            />
            {reasonError && (
              <Typography.Text type="danger" role="alert" data-testid={`${kind}-batch-reason-error`}>
                {reasonError}
              </Typography.Text>
            )}
          </Space>
        )}
      </Modal>
    </div>
  );
}
