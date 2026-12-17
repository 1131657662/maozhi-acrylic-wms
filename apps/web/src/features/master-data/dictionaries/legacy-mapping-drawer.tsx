import { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, App, Button, Drawer, Flex, Input, Select, Space, Table, Typography, theme } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { useQuery } from '@tanstack/react-query';
import {
  MASTER_OPTION_LEGACY_ACTION_MAX,
  MASTER_OPTION_NAME_MAX,
  masterOptionTypeLabels,
  type MasterOption,
  type MasterOptionLegacyAction,
  type MasterOptionLegacyValue,
  type MasterOptionType,
} from '@wms/contracts';
import { OverflowText } from '../../../components/OverflowText';
import { RequestError } from '../../../components/RequestError';
import { useLockedConfirm } from '../../../components/form-protection/use-locked-confirm';
import { spacing } from '../../../theme/design-tokens';
import { useRestoreFocus } from '../use-restore-focus';
import { dictionaryCopy as t } from './copy';
import { masterOptionKeys, useMasterOptionLegacyApply, useMasterOptionLegacyPreview } from './queries';
import { useMasterOptionList } from './use-option-list';
import {
  LEGACY_PAGE_SIZE,
  buildLegacyPlan,
  classifyLegacyFailure,
  firstLegacyIssueIndex,
  hasLegacyChanges,
  legacyActionOf,
  legacyIssuesFromPreview,
  legacyLimitExceeded,
  legacyPlanKey,
  legacyRowKey,
  type LegacyActionMap,
  type LegacyFailure,
  type LegacyRowAction,
} from './state';

type ActionKind = MasterOptionLegacyAction['action'];
const EMPTY_ITEMS: MasterOptionLegacyValue[] = [];

function issuesFromFailure(failure: LegacyFailure | null): Record<string, string> {
  const issues: Record<string, string> = {};
  if (!failure?.items) return issues;
  for (const item of failure.items) {
    issues[`${item.type}\u0000${item.value}`] = item.message ?? t.legacy.invalidRowFallback;
  }
  return issues;
}

/**
 * 业务配置 · 存量值映射（P11/P23-02/12 B）：
 * - 初始全部保留（不自动映射）；停用项不可作为目标；无改动禁用应用；
 * - 只提交非保留动作；20 行分页但预览/应用按完整计划；
 * - 预览计划快照 + 指纹（K2）绑定；任何改选清除预览并需重新预览；应用带 expectedFingerprint，
 *   409 MASTER_OPTION_PLAN_CHANGED 丢弃预览重看；422 逐行原因并可跳至问题行；413/409/422 文案区分；
 * - 存量值总项数超过 1,000 提前阻断，不静默分批；关闭/Esc/遮罩 dirty 确认。
 */
export function LegacyMappingDrawer({ onClose }: { onClose: () => void }) {
  const { token } = theme.useToken();
  const { modal } = App.useApp();
  const confirm = useLockedConfirm();
  const legacy = useQuery(masterOptionKeys.legacy());
  const options = useMasterOptionList({ status: 'all' });
  const preview = useMasterOptionLegacyPreview();
  const apply = useMasterOptionLegacyApply();
  const [actions, setActions] = useState<LegacyActionMap>({});
  const [page, setPage] = useState(1);
  const [previewState, setPreviewState] = useState<{
    key: string;
    data: Awaited<ReturnType<typeof preview.mutateAsync>>;
    actions: MasterOptionLegacyAction[];
  } | null>(null);
  const [previewFailure, setPreviewFailure] = useState<LegacyFailure | null>(null);
  const [applyFailure, setApplyFailure] = useState<LegacyFailure | null>(null);
  const [result, setResult] = useState<Awaited<ReturnType<typeof apply.mutateAsync>> | null>(null);
  const [everPreviewed, setEverPreviewed] = useState(false);
  const previewSeq = useRef(0);
  useRestoreFocus();
  const items = legacy.data?.items ?? EMPTY_ITEMS;
  const totalItems = legacy.data?.totalItems ?? items.length;
  const limitBlocked = Boolean(legacy.data) && legacyLimitExceeded(totalItems);
  const plan = useMemo(() => buildLegacyPlan(items, actions), [items, actions]);
  const planKey = useMemo(() => legacyPlanKey(plan), [plan]);
  const hasChanges = hasLegacyChanges(items, actions);
  const previewCurrent = previewState && previewState.key === planKey ? previewState : null;
  const issues = {
    ...legacyIssuesFromPreview(previewCurrent?.data ?? null),
    ...issuesFromFailure(previewFailure),
    ...issuesFromFailure(applyFailure),
  };
  const firstIssueIndex = firstLegacyIssueIndex(items, issues);
  const locked = limitBlocked || Boolean(result) || apply.isPending;
  const optionsByType = useMemo(() => {
    const map = new Map<MasterOptionType, MasterOption[]>();
    for (const option of options.data?.items ?? []) {
      const list = map.get(option.type) ?? [];
      list.push(option);
      map.set(option.type, list);
    }
    return map;
  }, [options.data]);
  const canPreview = hasChanges && !limitBlocked && !preview.isPending && !apply.isPending && !result;
  const canApply =
    Boolean(previewCurrent) &&
    previewCurrent!.data.invalid === 0 &&
    hasChanges &&
    !limitBlocked &&
    !preview.isPending &&
    !apply.isPending &&
    !result;

  // 问题行跨页：只要出现/变化的问题行不在当前页，自动跳到对应页；不因用户手动翻页而反复拉回。
  useEffect(() => {
    if (firstIssueIndex < 0) return;
    setPage(Math.floor(firstIssueIndex / LEGACY_PAGE_SIZE) + 1);
  }, [firstIssueIndex]);
  useEffect(() => {
    if (firstIssueIndex < 0) return;
    const row = document.querySelector<HTMLElement>(`[data-legacy-index="${firstIssueIndex}"]`);
    row?.scrollIntoView({ block: 'nearest' });
  }, [firstIssueIndex, page]);

  function updateAction(item: MasterOptionLegacyValue, next: LegacyRowAction) {
    previewSeq.current += 1;
    preview.reset();
    setPreviewState(null);
    setPreviewFailure(null);
    setApplyFailure(null);
    setResult(null);
    setActions((previous) => {
      const key = legacyRowKey(item);
      if (next.action === 'keep') {
        if (!(key in previous)) return previous;
        const copy = { ...previous };
        delete copy[key];
        return copy;
      }
      return { ...previous, [key]: next };
    });
  }

  async function runPreview() {
    if (!canPreview) return;
    const snapshot = plan;
    const key = planKey;
    const seq = ++previewSeq.current;
    setPreviewFailure(null);
    setApplyFailure(null);
    setPreviewState(null);
    preview.reset();
    try {
      const data = await preview.mutateAsync(snapshot);
      if (seq !== previewSeq.current) return;
      setPreviewState({ key, data, actions: snapshot });
      setEverPreviewed(true);
    } catch (error) {
      if (seq !== previewSeq.current) return;
      setEverPreviewed(true);
      setPreviewFailure(classifyLegacyFailure(error));
    }
  }

  async function submitApply() {
    if (!previewCurrent || previewCurrent.data.invalid > 0 || !hasChanges || limitBlocked || apply.isPending) return;
    const snapshot = previewCurrent;
    confirm.confirm({
      title: t.legacy.confirmTitle,
      content: (
        <div style={{ display: 'grid', gap: spacing[8], textAlign: 'left' }}>
          <span>
            {t.legacy.confirmContent(
              snapshot.data.totalAffected,
              snapshot.data.affectedProductCount ?? null,
              snapshot.data.newOptionCount ?? null,
            )}
          </span>
          <span style={{ color: token.colorTextSecondary }}>{t.legacy.confirmHint}</span>
        </div>
      ),
      okText: t.legacy.apply,
      cancelText: t.legacy.cancel,
      autoFocusButton: 'cancel',
      onOk: async () => {
        setApplyFailure(null);
        previewSeq.current += 1;
        try {
          const applied = await apply.mutateAsync({
            actions: snapshot.actions,
            ...(snapshot.data.planFingerprint ? { expectedFingerprint: snapshot.data.planFingerprint } : {}),
          });
          setResult(applied);
          setActions({});
          setPreviewState(null);
          setPreviewFailure(null);
          setEverPreviewed(false);
          setPage(1);
        } catch (error) {
          const failure = classifyLegacyFailure(error);
          setApplyFailure(failure);
          // 影响范围已变/方案失效：丢弃旧预览、保留用户选择并重新核对；不改写任何数据。
          if (failure.kind === 'conflict' || failure.kind === 'invalid' || failure.kind === 'tooLarge') {
            setPreviewState(null);
            setPreviewFailure(null);
          }
        }
      },
    });
  }

  async function requestClose() {
    if (result || !hasChanges) {
      onClose();
      return;
    }
    const discard = await modal.confirm({
      title: t.legacy.discardTitle,
      content: t.legacy.discardContent,
      okText: t.legacy.discardOk,
      cancelText: t.legacy.discardCancel,
      autoFocusButton: 'cancel',
    });
    if (discard) onClose();
  }

  function changeAction(item: MasterOptionLegacyValue, next: ActionKind) {
    if (next === 'keep') {
      updateAction(item, { action: 'keep' });
      return;
    }
    if (next === 'map') {
      updateAction(
        item,
        item.optionId && item.optionActive ? { action: 'map', optionId: item.optionId } : { action: 'map' },
      );
      return;
    }
    updateAction(item, { action: 'create', newName: item.value });
  }

  function targetCell(item: MasterOptionLegacyValue) {
    const action = legacyActionOf(actions, item);
    const issue = issues[legacyRowKey(item)];
    const status = issue ? ('error' as const) : undefined;
    const control =
      action.action === 'map' ? (
        (() => {
          const bucket = optionsByType.get(item.type) ?? [];
          const optionList = bucket.map((option) => ({
            value: option.id,
            label: option.active ? option.name : `${option.name}${t.legacy.optionDisabledSuffix}`,
            disabled: !option.active,
          }));
          if (action.optionId && !bucket.some((option) => option.id === action.optionId)) {
            optionList.push({ value: action.optionId, label: t.legacy.unknownTarget, disabled: true });
          }
          return (
            <Select<string>
              aria-label={`${item.value} 映射到`}
              size="small"
              status={status}
              style={{ width: 210 }}
              placeholder={t.legacy.chooseOption}
              value={action.optionId}
              disabled={locked}
              options={optionList}
              onChange={(optionId) => updateAction(item, { action: 'map', optionId })}
            />
          );
        })()
      ) : action.action === 'create' ? (
        <Input
          aria-label={`${item.value} 新名称`}
          size="small"
          status={status}
          style={{ width: 210 }}
          value={action.newName}
          maxLength={MASTER_OPTION_NAME_MAX}
          disabled={locked}
          onChange={(event) => updateAction(item, { action: 'create', newName: event.target.value })}
        />
      ) : (
        <span>—</span>
      );
    const hint =
      action.action === 'keep' && item.optionId
        ? item.optionActive
          ? t.legacy.sameNameActive
          : t.legacy.sameNameInactive
        : null;
    return (
      <div style={{ display: 'grid', gap: spacing[4], minWidth: 0 }}>
        {control}
        {hint && (
          <Typography.Text type="secondary" style={{ fontSize: 12, whiteSpace: 'normal' }}>
            {hint}
          </Typography.Text>
        )}
        {issue && (
          <Typography.Text type="danger" role="alert" style={{ whiteSpace: 'normal' }}>
            {issue}
          </Typography.Text>
        )}
      </div>
    );
  }

  const columns: ColumnsType<MasterOptionLegacyValue> = [
    {
      title: t.legacy.type,
      width: 92,
      render: (_, item) => masterOptionTypeLabels[item.type],
    },
    {
      title: t.legacy.value,
      dataIndex: 'value',
      width: 170,
      render: (value: string) => <OverflowText text={value}>{value}</OverflowText>,
    },
    { title: t.legacy.usageCount, dataIndex: 'usageCount', width: 92 },
    {
      title: t.legacy.action,
      key: 'action',
      width: 150,
      render: (_, item) => {
        const action = legacyActionOf(actions, item);
        const issue = issues[legacyRowKey(item)];
        return (
          <Select<ActionKind>
            aria-label={`${item.value} 处理方式`}
            size="small"
            status={issue ? 'error' : undefined}
            style={{ width: 136 }}
            value={action.action}
            disabled={locked}
            options={[
              { value: 'map', label: t.legacy.actionMap },
              { value: 'create', label: t.legacy.actionCreate },
              { value: 'keep', label: t.legacy.actionKeep },
            ]}
            onChange={(next) => changeAction(item, next)}
          />
        );
      },
    },
    {
      title: t.legacy.target,
      key: 'target',
      width: 230,
      render: (_, item) => targetCell(item),
    },
  ];

  const emptyNode =
    legacy.isLoading || legacy.error ? null : items.length === 0 ? (
      <div role="status" style={{ paddingBlock: spacing[8] }}>
        {t.legacy.empty}
      </div>
    ) : undefined;

  return (
    <Drawer
      title={t.legacy.title}
      open
      width="min(840px, 100%)"
      onClose={() => void requestClose()}
      destroyOnHidden
      footer={
        <Flex justify="space-between" align="center" gap={spacing[8]} wrap>
          <Typography.Text type="secondary">
            {legacy.isLoading
              ? t.loading
              : legacy.error || !legacy.data
                ? t.legacy.loadFailed
                : t.legacy.scopeSummary(plan.length, totalItems)}
          </Typography.Text>
          <Space>
            <Button onClick={() => void requestClose()}>{t.legacy.cancel}</Button>
            <Button
              type="primary"
              aria-label={t.legacy.apply}
              aria-busy={apply.isPending || undefined}
              loading={apply.isPending}
              disabled={!canApply}
              onClick={() => void submitApply()}
            >
              {t.legacy.apply}
            </Button>
          </Space>
        </Flex>
      }
    >
      <Flex vertical gap={spacing[16]}>
        <Alert type="info" showIcon title={t.legacy.description} />
        <Space size={8} wrap>
          <Typography.Text strong>{t.legacy.sharedHint}</Typography.Text>
          <Typography.Text type="secondary">{t.legacy.allKeepHint}</Typography.Text>
        </Space>
        {legacy.error && (
          <RequestError
            error={legacy.error}
            description={t.legacy.loadFailed}
            action={<Button onClick={() => void legacy.refetch()}>{t.retry}</Button>}
          />
        )}
        {options.error && (
          <Alert
            type="warning"
            showIcon
            title={t.legacy.optionsLoadFailed}
            action={
              <Button size="small" onClick={() => void options.refetch()}>
                {t.retry}
              </Button>
            }
          />
        )}
        {limitBlocked && (
          <div data-testid="legacy-limit-blocked">
            <Alert type="warning" showIcon title={t.legacy.limitBlocked(totalItems, MASTER_OPTION_LEGACY_ACTION_MAX)} />
          </div>
        )}
        {result && (
          <Alert
            type="success"
            showIcon
            title={t.legacy.applied(result.appliedRows, result.affectedProductCount ?? null, result.createdOptions)}
            description={`${t.legacy.resultCounts(result.before.legacyRows, result.after.legacyRows)} · ${t.legacy.resultNote}`}
          />
        )}
        <Table<MasterOptionLegacyValue>
          rowKey={(item) => legacyRowKey(item)}
          size="small"
          dataSource={legacy.error ? [] : items}
          loading={legacy.isLoading}
          pagination={
            legacy.isLoading || legacy.error || !legacy.data
              ? false
              : {
                  current: page,
                  pageSize: LEGACY_PAGE_SIZE,
                  showSizeChanger: false,
                  showTotal: (total) => `共 ${total} 项`,
                  onChange: setPage,
                }
          }
          scroll={{ x: 734, y: 420 }}
          columns={columns}
          locale={{ emptyText: emptyNode }}
          onRow={(record) => {
            const index = items.indexOf(record);
            return index >= 0 ? ({ 'data-legacy-index': String(index) } as Record<string, string>) : {};
          }}
        />
        <section
          data-testid="legacy-preview"
          style={{
            display: 'grid',
            gap: spacing[8],
            padding: spacing[16],
            borderRadius: token.borderRadiusLG,
            backgroundColor: token.colorFillAlter,
          }}
        >
          <Flex justify="space-between" align="center" gap={spacing[8]} wrap>
            <Typography.Title level={5} style={{ margin: 0 }}>
              {t.legacy.preview}
            </Typography.Title>
            <Button
              size="small"
              aria-label={previewCurrent ? t.legacy.rePreview : t.legacy.preview}
              aria-busy={preview.isPending || undefined}
              onClick={() => void runPreview()}
              loading={preview.isPending}
              disabled={!canPreview}
            >
              {previewCurrent ? t.legacy.rePreview : t.legacy.preview}
            </Button>
          </Flex>
          {previewFailure && (
            <Alert
              type="error"
              showIcon
              title={previewFailure.message}
              description={previewFailure.kind === 'notReady' ? undefined : t.legacy.previewHint}
            />
          )}
          {applyFailure && (
            <Alert
              type="error"
              showIcon
              title={applyFailure.message}
              description={
                applyFailure.kind === 'conflict'
                  ? t.legacy.conflictHint
                  : applyFailure.kind === 'invalid' || applyFailure.kind === 'tooLarge'
                    ? t.legacy.needPreview
                    : undefined
              }
            />
          )}
          {!hasChanges ? (
            <Typography.Text type="secondary">{t.legacy.affectedNone}</Typography.Text>
          ) : previewCurrent ? (
            <>
              <Flex gap={spacing[24]} wrap align="baseline">
                <Typography.Text strong style={{ fontSize: 16 }}>
                  {t.legacy.affected(previewCurrent.data.totalAffected)}
                </Typography.Text>
                {previewCurrent.data.affectedProductCount !== undefined && (
                  <Typography.Text strong>
                    {t.legacy.affectedProducts(previewCurrent.data.affectedProductCount)}
                  </Typography.Text>
                )}
                {previewCurrent.data.newOptionCount !== undefined && (
                  <Typography.Text strong>{t.legacy.newOptions(previewCurrent.data.newOptionCount)}</Typography.Text>
                )}
              </Flex>
              <Typography.Text type="secondary">{t.legacy.countNote}</Typography.Text>
              {previewCurrent.data.invalid > 0 ? (
                <Alert type="warning" showIcon title={t.legacy.invalid(previewCurrent.data.invalid)} />
              ) : (
                <Typography.Text type="secondary">{t.legacy.previewCurrent}</Typography.Text>
              )}
            </>
          ) : previewFailure ? null : (
            <Typography.Text type="secondary">
              {everPreviewed ? t.legacy.needPreview : t.legacy.previewHint}
            </Typography.Text>
          )}
        </section>
      </Flex>
    </Drawer>
  );
}
