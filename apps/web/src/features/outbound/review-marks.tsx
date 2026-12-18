import { useEffect, useRef, useState, type RefObject } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Alert,
  App,
  Button,
  Drawer,
  Input,
  Modal,
  Segmented,
  Space,
  Table,
  Typography,
  type TableColumnsType,
} from 'antd';
import { ReloadOutlined } from '@ant-design/icons';
import { listTime, type ReviewMarkAction, type ReviewMarkItem } from '@wms/contracts';
import { ApiError } from '../../api/client';
import { RequestError } from '../../components/RequestError';
import { EmptyState, StatusTag } from '../../components/ui';
import { spacing } from '../../theme/design-tokens';
import {
  fetchReviewMarks,
  reviewMarksKey,
  useCloseReviewMark,
  type ReviewMarkFilter,
} from './review-marks-api';
import {
  reviewMarkActionLabel,
  reviewMarkCanAct,
  reviewMarkCloseHint,
  reviewMarkCopy as copy,
  reviewMarkKindLabel,
  reviewMarkStatusLabel,
  reviewMarkStatusTone,
} from './review-marks-model';

const STATUS_OPTIONS: { value: ReviewMarkFilter; label: string }[] = [
  { value: 'pending', label: copy.statusLabels.pending },
  { value: 'resolved', label: copy.statusLabels.resolved },
  { value: 'dismissed', label: copy.statusLabels.dismissed },
  { value: 'all', label: copy.filterAll },
];

const DRAWER_SIZE = 'min(820px,100%)';

/**
 * P24 F-07 待核对处理入口：放到出库作业/扫码工作台自然位置（不新增路由）。
 * 抽屉里按 pending/resolved/dismissed/all 查看标记；仅 pending 且服务端 canClose+actions 允许时
 * 可标记已处理/忽略（note 必填、二次确认）；active subject 禁用并提示先撤回/替换/归行。
 * 不展示 markId/subjectId/货主/目录版本等内部键；不改有效统计口径（关闭只留痕，不恢复有效）。
 */
export function ReviewMarksEntry({
  orderId,
  testId = 'review-marks-entry',
}: {
  orderId: string;
  testId?: string;
}) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  return (
    <>
      <Button ref={triggerRef} data-testid={testId} onClick={() => setOpen(true)}>
        {copy.entry}
      </Button>
      <ReviewMarksDrawer
        orderId={orderId}
        open={open}
        onClose={() => setOpen(false)}
        returnFocusTo={triggerRef}
      />
    </>
  );
}

function ReviewMarksDrawer({
  orderId,
  open,
  onClose,
  returnFocusTo,
}: {
  orderId: string;
  open: boolean;
  onClose: () => void;
  returnFocusTo: RefObject<HTMLButtonElement | null>;
}) {
  const { message } = App.useApp();
  const [status, setStatus] = useState<ReviewMarkFilter>('pending');
  const [decision, setDecision] = useState<{ mark: ReviewMarkItem; action: ReviewMarkAction } | null>(null);
  const [note, setNote] = useState('');
  const refreshRef = useRef<HTMLButtonElement>(null);
  const focusRefreshAfterClose = useRef(false);
  const query = useQuery({
    queryKey: [...reviewMarksKey(orderId), status],
    queryFn: () => fetchReviewMarks(orderId, { status }),
    enabled: open,
    retry: false,
  });
  const close = useCloseReviewMark(orderId);
  useEffect(() => {
    if (open) return;
    setDecision(null);
    setNote('');
    close.reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 关闭抽屉时清理本次处理输入
  }, [open]);
  const forbidden = query.error instanceof ApiError && query.error.status === 403;
  const items = query.data?.items ?? [];

  function openDecision(mark: ReviewMarkItem, action: ReviewMarkAction) {
    close.reset();
    setNote('');
    setDecision({ mark, action });
  }
  async function submitDecision() {
    if (!decision || !note.trim()) return;
    const action = decision.action;
    try {
      await close.mutateAsync({
        markId: decision.mark.markId,
        decision: { status: action, note: note.trim() },
      });
      void message.success(action === 'resolved' ? copy.resolvedDone : copy.dismissedDone);
      // pending 筛选下该行会被移除：关闭弹窗后把焦点落到“刷新”上，避免焦点丢到页面。
      focusRefreshAfterClose.current = status === 'pending';
      setDecision(null);
      setNote('');
    } catch {
      /* 保留弹窗、说明与焦点；错误在弹窗内展示，列表已刷新以更新 canClose/状态。 */
    }
  }

  const columns: TableColumnsType<ReviewMarkItem> = [
    {
      title: copy.columns.kind,
      dataIndex: 'subjectKind',
      width: 110,
      render: (_, row) => reviewMarkKindLabel(row.subjectKind),
    },
    {
      title: copy.columns.barcode,
      dataIndex: 'barcode',
      width: 170,
      render: (_, row) =>
        row.barcode ? (
          <span style={{ overflowWrap: 'anywhere', wordBreak: 'break-all' }}>{row.barcode}</span>
        ) : (
          <Typography.Text type="secondary">{copy.noBarcode}</Typography.Text>
        ),
    },
    {
      title: copy.columns.reason,
      dataIndex: 'reasonText',
      width: 190,
      render: (_, row) => (
        <span style={{ overflowWrap: 'anywhere' }}>{row.reasonText?.trim() || copy.reasonUnknown}</span>
      ),
    },
    {
      title: copy.columns.note,
      dataIndex: 'note',
      width: 170,
      render: (_, row) =>
        row.note?.trim() ? (
          <span style={{ overflowWrap: 'anywhere' }}>{row.note}</span>
        ) : (
          <Typography.Text type="secondary">{copy.notProcessed}</Typography.Text>
        ),
    },
    {
      title: copy.columns.status,
      dataIndex: 'status',
      width: 160,
      render: (_, row) => (
        <Space orientation="vertical" size={spacing[4]}>
          <StatusTag status={reviewMarkStatusLabel(row.status)} type={reviewMarkStatusTone(row.status)} />
          {row.status !== 'pending' && row.resolvedAt && (
            <Typography.Text type="secondary">
              {`${listTime(row.resolvedAt)}${row.resolvedBy ? ` · ${row.resolvedBy}` : ''}`}
            </Typography.Text>
          )}
        </Space>
      ),
    },
    {
      title: copy.columns.time,
      dataIndex: 'createdAt',
      width: 160,
      render: (_, row) => listTime(row.createdAt),
    },
    {
      title: copy.columns.action,
      key: 'action',
      fixed: 'right',
      width: 190,
      render: (_, row) => {
        if (row.status !== 'pending') {
          return <Typography.Text type="secondary">{copy.notProcessed}</Typography.Text>;
        }
        if (!reviewMarkCanAct(row)) {
          const hint = reviewMarkCloseHint(row);
          return (
            <Space orientation="vertical" size={spacing[4]}>
              <Button size="small" disabled data-testid="review-mark-cant-close">
                {copy.cantClose}
              </Button>
              {hint && (
                <Typography.Text
                  type="secondary"
                  data-testid={row.subjectActive ? 'review-mark-active-hint' : 'review-mark-close-hint'}
                >
                  {hint}
                </Typography.Text>
              )}
            </Space>
          );
        }
        return (
          <Space wrap size={spacing[4]}>
            {row.actions.map((action) => (
              <Button
                key={action}
                size="small"
                data-testid={action === 'resolved' ? 'review-mark-resolve' : 'review-mark-dismiss'}
                onClick={() => openDecision(row, action)}
              >
                {reviewMarkActionLabel(action)}
              </Button>
            ))}
          </Space>
        );
      },
    },
  ];

  return (
    <Drawer
      title={copy.title}
      open={open}
      onClose={onClose}
      size={DRAWER_SIZE}
      destroyOnHidden
      focusable={{ focusTriggerAfterClose: false }}
      afterOpenChange={(next) => {
        if (next) return;
        window.setTimeout(() => {
          if (returnFocusTo.current?.isConnected) returnFocusTo.current.focus({ preventScroll: true });
        }, 0);
      }}
    >
      <div data-testid="review-marks-drawer">
        <Space orientation="vertical" size={spacing[8]} style={{ width: '100%' }}>
          <Alert type="info" showIcon title={copy.hint} />
          <Space wrap size={spacing[8]} align="center">
            <Segmented<ReviewMarkFilter>
              aria-label={copy.filterLabel}
              data-testid="review-marks-filter"
              value={status}
              options={STATUS_OPTIONS}
              onChange={(value) => setStatus(value)}
            />
            <Button
              ref={refreshRef}
              data-testid="review-marks-refresh"
              icon={<ReloadOutlined />}
              loading={query.isFetching}
              onClick={() => void query.refetch()}
            >
              {copy.refresh}
            </Button>
            {query.data && <Typography.Text type="secondary">{`${copy.statusLabels.pending}/${copy.statusLabels.resolved}/${copy.statusLabels.dismissed} · 当前 ${items.length} 条`}</Typography.Text>}
          </Space>
          {forbidden && (
            <Alert type="warning" showIcon title={copy.forbidden} data-testid="review-marks-forbidden" />
          )}
          {!forbidden && query.error && (
            <RequestError
              type="error"
              error={query.error}
              action={<Button onClick={() => void query.refetch()}>{copy.retry}</Button>}
            />
          )}
          {!forbidden && (
            <Table<ReviewMarkItem>
              data-testid="review-marks-table"
              rowKey="markId"
              size="small"
              loading={query.isFetching}
              columns={columns}
              dataSource={items}
              pagination={false}
              scroll={{ x: 1080 }}
              locale={{
                emptyText: query.isLoading ? (
                  <Typography.Text type="secondary">{copy.loading}</Typography.Text>
                ) : (
                  <EmptyState description={copy.empty} />
                ),
              }}
            />
          )}
        </Space>
      </div>
      <Modal
        open={Boolean(decision)}
        title={
          decision
            ? `${copy.decisionTitle(decision.action)} · ${reviewMarkKindLabel(decision.mark.subjectKind)}`
            : ''
        }
        onCancel={() => {
          if (close.isPending) return;
          setDecision(null);
          setNote('');
          close.reset();
        }}
        onOk={() => void submitDecision()}
        okText={decision ? copy.confirm(decision.action) : copy.confirm('resolved')}
        cancelText={copy.cancel}
        confirmLoading={close.isPending}
        okButtonProps={{ disabled: !note.trim() || close.isPending }}
        cancelButtonProps={{ disabled: close.isPending }}
        closable={!close.isPending}
        keyboard={!close.isPending}
        width={560}
        destroyOnHidden
        afterClose={() => {
          if (!focusRefreshAfterClose.current) return;
          focusRefreshAfterClose.current = false;
          window.setTimeout(() => refreshRef.current?.focus({ preventScroll: true }), 0);
        }}
      >
        {decision && (
          <div data-testid="review-mark-decision">
            <Space orientation="vertical" size={spacing[8]} style={{ width: '100%' }}>
              <Alert type="warning" showIcon title={copy.decisionHint(decision.action)} />
              <Space wrap size={spacing[8]}>
                {decision.mark.barcode && <span>{`${copy.columns.barcode}：${decision.mark.barcode}`}</span>}
                <span>{`${copy.columns.reason}：${decision.mark.reasonText?.trim() || copy.reasonUnknown}`}</span>
              </Space>
              <label htmlFor="review-mark-note">{copy.noteLabel}</label>
              <Input.TextArea
                id="review-mark-note"
                data-testid="review-mark-note"
                rows={3}
                maxLength={500}
                showCount
                value={note}
                disabled={close.isPending}
                placeholder={copy.notePlaceholder}
                onChange={(event) => setNote(event.target.value)}
              />
              {!note.trim() && <Typography.Text type="secondary">{copy.noteRequired}</Typography.Text>}
              {close.error && <RequestError type="error" error={close.error} />}
            </Space>
          </div>
        )}
      </Modal>
    </Drawer>
  );
}
