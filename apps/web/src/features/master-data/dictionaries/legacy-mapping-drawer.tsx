import { Alert, Button, Drawer, Flex, Input, Select, Space, Table, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import {
  masterOptionTypeLabels,
  type MasterOption,
  type MasterOptionLegacyAction,
  type MasterOptionLegacyValue,
  type MasterOptionType,
} from '@wms/contracts';
import { RequestError } from '../../../components/RequestError';
import { useLockedConfirm } from '../../../components/form-protection/use-locked-confirm';
import { spacing } from '../../../theme/design-tokens';
import { dictionaryCopy as t } from './copy';
import {
  masterOptionKeys,
  useMasterOptionLegacyApply,
  useMasterOptionLegacyPreview,
} from './queries';
import { useMasterOptionList } from './use-option-list';

type ActionKind = MasterOptionLegacyAction['action'];
interface RowAction {
  action: ActionKind;
  optionId?: string;
  newName?: string;
}

function keyOf(item: MasterOptionLegacyValue): string {
  return `${item.type}\u0000${item.value}`;
}

function initialAction(item: MasterOptionLegacyValue): RowAction {
  return item.optionId ? { action: 'map', optionId: item.optionId } : { action: 'keep' };
}

/**
 * 业务配置 · 存量值映射（P11，admin）：历史自由文本 → 字典项 / 新建并映射 / 保留。
 * 应用前先预览影响行数；只改商品资料四列，不自动合并、不静默丢弃。
 */
export function LegacyMappingDrawer({ onClose }: { onClose: () => void }) {
  const legacy = useQuery(masterOptionKeys.legacy());
  const options = useMasterOptionList({ status: 'all' });
  const preview = useMasterOptionLegacyPreview();
  const apply = useMasterOptionLegacyApply();
  const modal = useLockedConfirm();
  const [actions, setActions] = useState<Record<string, RowAction>>({});
  const [result, setResult] = useState<Awaited<ReturnType<typeof apply.mutateAsync>> | null>(null);
  const items = legacy.data?.items ?? [];
  const optionsByType = useMemo(() => {
    const map = new Map<MasterOptionType, MasterOption[]>();
    for (const option of options.data?.items ?? []) {
      const list = map.get(option.type) ?? [];
      list.push(option);
      map.set(option.type, list);
    }
    return map;
  }, [options.data]);
  const actionOf = (item: MasterOptionLegacyValue): RowAction => actions[keyOf(item)] ?? initialAction(item);
  function updateAction(item: MasterOptionLegacyValue, next: RowAction) {
    setActions((previous) => ({ ...previous, [keyOf(item)]: next }));
    preview.reset();
  }
  function plan(): MasterOptionLegacyAction[] {
    return items.map((item) => {
      const action = actionOf(item);
      return {
        type: item.type,
        value: item.value,
        action: action.action,
        ...(action.action === 'map' ? { optionId: action.optionId } : {}),
        ...(action.action === 'create' ? { newName: action.newName || item.value } : {}),
      };
    });
  }
  async function runApply() {
    let check;
    try {
      check = await preview.mutateAsync(plan());
    } catch {
      return;
    }
    if (check.invalid > 0) return;
    modal.confirm({
      title: t.legacy.confirmTitle,
      content: (
        <div style={{ display: 'grid', gap: spacing[8] }}>
          <span>{t.legacy.confirmContent(check.totalAffected)}</span>
          <span style={{ color: 'var(--wms-color-text-secondary)' }}>{t.legacy.confirmHint}</span>
        </div>
      ),
      okText: t.legacy.apply,
      cancelText: t.cancel,
      onOk: async () => {
        const applied = await apply.mutateAsync(plan());
        setResult(applied);
      },
    });
  }
  const columns: ColumnsType<MasterOptionLegacyValue> = [
    {
      title: t.legacy.type,
      width: 120,
      render: (_, item) => masterOptionTypeLabels[item.type],
    },
    { title: t.legacy.value, dataIndex: 'value', width: 180, ellipsis: true },
    { title: t.legacy.usageCount, dataIndex: 'usageCount', width: 110 },
    {
      title: t.legacy.action,
      key: 'action',
      render: (_, item) => {
        const action = actionOf(item);
        return (
          <Space wrap size={4}>
            <Select<ActionKind>
              aria-label={`${item.value} 处理方式`}
              size="small"
              style={{ width: 150 }}
              value={action.action}
              options={[
                { value: 'map', label: t.legacy.actionMap },
                { value: 'create', label: t.legacy.actionCreate },
                { value: 'keep', label: t.legacy.actionKeep },
              ]}
              onChange={(next) =>
                updateAction(item, {
                  action: next,
                  ...(next === 'map' ? { optionId: action.optionId ?? item.optionId ?? undefined } : {}),
                  ...(next === 'create' ? { newName: item.value } : {}),
                })
              }
            />
            {action.action === 'map' && (
              <Select
                aria-label={`${item.value} 映射到`}
                size="small"
                style={{ width: 160 }}
                placeholder={t.legacy.chooseOption}
                value={action.optionId}
                options={(optionsByType.get(item.type) ?? []).map((option) => ({
                  value: option.id,
                  label: option.active ? option.name : `${option.name}（${t.inactive}）`,
                }))}
                onChange={(optionId) => updateAction(item, { action: 'map', optionId })}
              />
            )}
            {action.action === 'create' && (
              <Input
                aria-label={`${item.value} 新名称`}
                size="small"
                style={{ width: 160 }}
                value={action.newName ?? item.value}
                maxLength={100}
                onChange={(event) => updateAction(item, { action: 'create', newName: event.target.value })}
              />
            )}
          </Space>
        );
      },
    },
  ];
  return (
    <Drawer
      title={t.legacy.title}
      open
      width={840}
      onClose={onClose}
      destroyOnHidden
      footer={
        <Flex justify="flex-end" gap={spacing[8]}>
          <Button onClick={onClose}>{t.legacy.close}</Button>
          <Button
            type="primary"
            loading={preview.isPending || apply.isPending}
            disabled={items.length === 0 || Boolean(result)}
            onClick={() => void runApply()}
          >
            {t.legacy.apply}
          </Button>
        </Flex>
      }
    >
      <Flex vertical gap={spacing[16]}>
        <Typography.Paragraph type="secondary" style={{ margin: 0 }}>
          {t.legacy.description}
        </Typography.Paragraph>
        <Typography.Text type="secondary">{t.legacy.allKeepHint}</Typography.Text>
        {legacy.error && (
          <RequestError
            error={legacy.error}
            description={t.legacy.loadFailed}
            action={<Button onClick={() => void legacy.refetch()}>{t.retry}</Button>}
          />
        )}
        {preview.error && <RequestError error={preview.error} />}
        {apply.error && <RequestError error={apply.error} />}
        {preview.data && (
          <Alert
            type={preview.data.invalid ? 'warning' : 'info'}
            showIcon
            title={preview.data.invalid ? t.legacy.invalid(preview.data.invalid) : t.legacy.affected(preview.data.totalAffected)}
            description={
              preview.data.invalid
                ? preview.data.items
                    .filter((item) => !item.valid)
                    .map((item) => `${item.value}：${item.message ?? ''}`)
                    .join('；')
                : undefined
            }
          />
        )}
        {result && (
          <Alert
            type="success"
            showIcon
            title={t.legacy.applied(result.appliedRows, result.createdOptions)}
            description={`${t.legacy.affected(result.appliedRows)} · ${result.before.legacyRows} → ${result.after.legacyRows}`}
          />
        )}
        <Table<MasterOptionLegacyValue>
          rowKey={(item) => keyOf(item)}
          size="small"
          dataSource={items}
          loading={legacy.isLoading}
          pagination={{ pageSize: 20, showSizeChanger: false }}
          scroll={{ y: 420 }}
          columns={columns}
          locale={{ emptyText: t.legacy.empty }}
        />
        {options.error && <Typography.Text type="secondary">{t.loadFailed}</Typography.Text>}
      </Flex>
    </Drawer>
  );
}
