import { useState } from 'react';
import { App, Alert, Button, Flex, Popconfirm, Skeleton, Tag, Typography } from 'antd';
import { tonnes, type WorkListItem, type WorkListItemInput, type WorkListLine } from '@wms/contracts';
import { ApiError } from '../../api/client';
import { RequestError } from '../../components/RequestError';
import type { OutboundDocument } from '../outbound/object-header';
import { shipmentLines, useShipments } from '../outbound/use-shipments';
import { PrintPanelTrigger } from '../print/print-panel';
import { workListCopy as copy } from './copy';
import { useWorkList } from './use-work-list';
import { useSaveWorkList } from './use-save-work-list';
import { useWorkListStaging } from './staging';
import { WorkListLines } from './lines-table';
import { WorkListItems } from './items-table';
import { WorkListHistory } from './history-table';
import { WorkListEntryDialog } from './entry-dialog';
import './work-list.css';

interface EntryState {
  line: WorkListLine;
  replaceOf: WorkListItem | null;
}

/**
 * 出库详情内的「本次作业清单」（P4-1）。不新增路由/侧栏：
 * 商品行按行加入、手输条码走目录、无条码按型号/批次/等级与具体件重登记；
 * 撤回与换包暂存后整单保存（带清单版本），重开核对以服务端清单为准。
 * 清单写入只改作业数据，任何阶段都不扣库存 —— 只有网页确认发货才扣。
 */
export function WorkListPanel({ order, readOnly }: { order: OutboundDocument; readOnly: boolean }) {
  const { message } = App.useApp();
  const query = useWorkList(order.id);
  const save = useSaveWorkList();
  const staging = useWorkListStaging();
  const [entry, setEntry] = useState<EntryState | null>(null);
  const list = query.data;
  // P15-A：行待发只认 shipments 有效量（服务端已套用更正、结束待发与终态门禁）；
  // 不再用 order.lines 的 planned - actualPackages 自行相减，读取失败也不回退成 0。
  const shipments = useShipments(order.id);
  const effective = shipmentLines(shipments.data);
  const remaining = effective
    ? new Map(
        [...effective.values()].map((line) => [
          line.lineId,
          { packages: line.remainingPackages, weightGrams: line.remainingWeightGrams },
        ]),
      )
    : undefined;
  const remainingState = effective ? undefined : shipments.isPending ? ('loading' as const) : ('unavailable' as const);
  // P5-1：首趟确认后单据进入部分发货，第二趟仍可在本单继续作业；终态与历史单保持只读。
  const writable = !readOnly && ['open', 'partially_shipped'].includes(order.status);
  const conflict = conflictVersion(save.error) != null;
  async function reload() {
    const result = await query.refetch();
    if (result.error) return;
    staging.clear();
    setEntry(null);
    save.reset();
  }
  async function persist() {
    if (!list || !staging.operations.length) return;
    const closedAttempt = list.session?.status === 'closed';
    try {
      await save.mutateAsync({
        orderId: order.id,
        sessionId: closedAttempt ? null : (list.session?.id ?? null),
        version: closedAttempt ? 0 : (list.session?.version ?? 0),
        operations: staging.operations,
        newAttempt: closedAttempt,
      });
      staging.clear();
      setEntry(null);
      message.success(copy.saved);
    } catch {
      /* 版本冲突或其他失败：保留暂存与现场输入，按页面提示重开核对或重试。 */
    }
  }
  function submitEntry(input: WorkListItemInput, reason: string | null, grams: number | null) {
    if (!entry) return;
    if (entry.replaceOf) staging.replace(entry.replaceOf.id, entry.line.id, input, grams, reason);
    else staging.add(entry.line.id, input, grams);
    setEntry(null);
  }
  return (
    <section className="work-list-panel" data-testid="outbound-work-list" aria-label={copy.title}>
      <Flex align="center" gap="small" wrap className="work-list-heading">
        <h2>{copy.title}</h2>
        {list?.session ? (
          <Tag color="processing">{copy.attempt(list.session.attemptNo)}</Tag>
        ) : (
          <Tag>{copy.noAttempt}</Tag>
        )}
        {list?.session?.tripNo && <Tag>{copy.trip(list.session.tripNo)}</Tag>}
        {!order.historyReadOnly && ['open', 'partially_shipped'].includes(order.status) && (
          <PrintPanelTrigger
            buttonKey="outbound.task.print"
            label="打印拣货任务"
            size="small"
            testId="outbound-task-print"
            placement="bottomLeft"
            documents={[
              {
                id: order.id,
                targetLabel: order.orderNo,
                ownerCode: order.ownerCode ?? '',
                ownerName: order.ownerName ?? '',
                printable: true,
              },
            ]}
          />
        )}
        {list?.session && (
          <Tag color={writable && list.session.status === 'open' ? 'success' : 'default'}>
            {writable && list.session.status === 'open'
              ? copy.sessionOpen
              : writable
                ? copy.nextAttempt
                : copy.sessionClosed}
          </Tag>
        )}
        {list && (
          <Typography.Text strong data-testid="work-list-summary">
            {copy.summary(list.summary.itemCount, list.summary.packages, list.summary.weightGrams)}
          </Typography.Text>
        )}
        {list && list.summary.pendingReview.packages > 0 && (
          <Typography.Text type="warning" data-testid="work-list-pending-review">
            {copy.pendingReviewLine(
              list.summary.pendingReview.itemCount,
              list.summary.pendingReview.packages,
              tonnes(list.summary.pendingReview.weightGrams),
            )}
          </Typography.Text>
        )}
      </Flex>
      {list && list.summary.pendingReview.packages > 0 && (
        <Alert type="warning" showIcon title={copy.reviewPending} description={copy.pendingReviewHint} className="work-list-hint" />
      )}
      {writable ? (
        <Alert type="info" showIcon title={copy.hint} className="work-list-hint" />
      ) : (
        <Alert type="warning" showIcon title={copy.readOnly} className="work-list-hint" />
      )}
      {query.isLoading && <Skeleton active />}
      {query.error && <RequestError error={query.error} retry={() => void query.refetch()} title={copy.loadError} />}
      {shipments.isError && (
        <Alert
          type="warning"
          showIcon
          title={copy.effectiveUnavailable}
          action={<Button onClick={() => void shipments.refetch()}>{copy.retry}</Button>}
          className="work-list-hint"
        />
      )}
      {list && (
        <Flex vertical gap="middle">
          {writable && (
            <div>
              <Typography.Paragraph type="secondary" className="work-list-hint">
                {copy.linesHint}
              </Typography.Paragraph>
              <WorkListLines
                lines={list.lines}
                remaining={remaining}
                remainingState={remainingState}
                add={(line) => setEntry({ line, replaceOf: null })}
              />
            </div>
          )}
          <div>
            <h3 className="work-list-subtitle">{copy.itemsTitle}</h3>
            <WorkListItems
              items={list.items}
              lines={list.lines}
              staged={staging.staged}
              writable={writable}
              onRemove={(item) => staging.remove(item.id, null)}
              onReplace={(item) => {
                const line = list.lines.find((candidate) => candidate.id === item.lineId);
                if (line) setEntry({ line, replaceOf: item });
              }}
              onCancelStage={staging.cancel}
            />
          </div>
          {writable && (
            <Flex align="center" justify="space-between" gap="small" wrap data-testid="work-list-staging">
              <Typography.Text aria-live="polite">
                {staging.staged.length
                  ? copy.stagedBar(staging.counts.add, staging.counts.remove, staging.counts.replace)
                  : copy.stagedEmpty}
              </Typography.Text>
              <Flex gap="small">
                {staging.staged.length ? (
                  <Popconfirm
                    title={copy.reloadHint}
                    okText={copy.reloadConfirm}
                    cancelText={copy.cancel}
                    onConfirm={() => void reload()}
                  >
                    <Button loading={query.isFetching}>{copy.reload}</Button>
                  </Popconfirm>
                ) : (
                  <Button loading={query.isFetching} onClick={() => void reload()}>
                    {copy.reload}
                  </Button>
                )}
                <Button
                  disabled={!staging.staged.length || conflict}
                  loading={save.isPending}
                  onClick={() => void persist()}
                >
                  {copy.save}
                </Button>
              </Flex>
            </Flex>
          )}
          {conflict && (
            <Alert
              type="warning"
              showIcon
              title={copy.conflict}
              description={copy.conflictHint}
              action={
                <Button onClick={() => void reload()} loading={query.isFetching}>
                  {copy.conflictReload}
                </Button>
              }
            />
          )}
          {save.error && !conflict && <RequestError error={save.error} retry={() => void persist()} />}
          <WorkListHistory items={list.items} />
        </Flex>
      )}
      {entry && (
        <WorkListEntryDialog
          line={entry.line}
          ownerCode={order.ownerCode ?? ''}
          replaceOf={entry.replaceOf}
          close={() => setEntry(null)}
          submit={submitEntry}
        />
      )}
    </section>
  );
}

/** 409 且服务端带当前清单版本 = 整单保存的版本冲突（其他 409 走通用错误提示）。 */
function conflictVersion(error: unknown): number | null {
  if (!(error instanceof ApiError) || error.status !== 409) return null;
  const version = (error.data as { version?: unknown } | undefined)?.version;
  return typeof version === 'number' ? version : null;
}
