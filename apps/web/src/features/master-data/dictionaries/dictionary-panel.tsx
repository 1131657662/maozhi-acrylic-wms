import { useState } from 'react';
import { Alert, Button, Input, Popconfirm, Result, Segmented, Select, Space, Table, Tag } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import {
  masterOptionTypeLabels,
  masterOptionTypes,
  type MasterOption,
  type MasterOptionType,
} from '@wms/contracts';
import { ApiError } from '../../../api/client';
import { errorMessage } from '../../../api/errors';
import { useSubmitLock } from '../../../components/form-protection/use-submit-lock';
import { RequestError } from '../../../components/RequestError';
import { Card as UiCard, SectionTitle, Toolbar } from '../../../components/ui';
import { spacing } from '../../../theme/design-tokens';
import { useIsAdmin } from '../../auth/role-gate';
import { dictionaryCopy as t } from './copy';
import { LegacyMappingDrawer } from './legacy-mapping-drawer';
import { OptionEditor } from './option-editor';
import { useMasterOptionList } from './use-option-list';
import { useUpdateMasterOption } from './queries';

/**
 * 业务配置 · 业务字典（P11）：4 类内部切换；名称/排序/使用次数/状态/备注/操作。
 * 仅 admin 可新建/编辑/停用；无删除；被引用的名称只能停用后另建。
 */
export function DictionaryPanel() {
  const admin = useIsAdmin();
  const [type, setType] = useState<MasterOptionType>('unit');
  const [keyword, setKeyword] = useState('');
  const [status, setStatus] = useState<'all' | 'active' | 'inactive'>('all');
  const [editing, setEditing] = useState<MasterOption | null | undefined>(undefined);
  const [mapping, setMapping] = useState(false);
  const query = useMasterOptionList({ type, keyword, status });
  const update = useUpdateMasterOption();
  const lock = useSubmitLock();
  const options = query.data?.items ?? [];
  const notReady = query.error instanceof ApiError && query.error.status === 409;
  const forbidden = query.error instanceof ApiError && query.error.status === 403;
  if (forbidden) return <Result status="403" title={t.forbidden} />;
  const nextOrder = options.reduce((max, option) => Math.max(max, option.displayOrder), 0) + 1;
  const columns: ColumnsType<MasterOption> = [
    { title: t.name, dataIndex: 'name', width: 220, ellipsis: true },
    { title: t.displayOrder, dataIndex: 'displayOrder', width: 80 },
    { title: t.usageCount, dataIndex: 'usageCount', width: 90 },
    {
      title: t.status,
      dataIndex: 'active',
      width: 90,
      render: (active: boolean) => (active ? <Tag color="success">{t.active}</Tag> : <Tag>{t.inactive}</Tag>),
    },
    {
      title: t.memo,
      dataIndex: 'memo',
      width: 240,
      ellipsis: true,
      render: (memo: string | null) => memo || '—',
    },
    ...(admin
      ? [
          {
            title: t.actions,
            key: 'actions',
            width: 130,
            fixed: 'right' as const,
            render: (_: unknown, row: MasterOption) => (
              <Space size={4}>
                <Button type="link" size="small" onClick={() => setEditing(row)}>
                  {t.edit}
                </Button>
                <Popconfirm
                  title={row.active ? t.confirmDisable : t.confirmEnable}
                  description={row.active ? t.confirmDisableHint : undefined}
                  okText={lock.text(t.confirm)}
                  okButtonProps={lock.button}
                  onConfirm={() =>
                    lock.run(async () => {
                      try {
                        await update.mutateAsync({ id: row.id, active: !row.active });
                      } catch {
                        /* RequestError below retains the failure. */
                      }
                    })
                  }
                >
                  <Button type="link" size="small" loading={update.isPending}>
                    {row.active ? t.inactive : t.active}
                  </Button>
                </Popconfirm>
              </Space>
            ),
          },
        ]
      : []),
  ];
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: spacing[16], minWidth: 0 }}>
      <Segmented<MasterOptionType>
        aria-label={t.typeLabel}
        value={type}
        onChange={(next) => {
          setType(next);
          setKeyword('');
          setStatus('all');
        }}
        options={masterOptionTypes.map((value) => ({ value, label: masterOptionTypeLabels[value] }))}
      />
      <UiCard>
        <Toolbar wrap>
          <Input.Search
            aria-label={t.search}
            placeholder={t.search}
            allowClear
            style={{ width: 220 }}
            onSearch={setKeyword}
          />
          <Select
            aria-label={t.status}
            style={{ width: 130 }}
            value={status}
            options={[
              { value: 'all', label: t.statusAll },
              { value: 'active', label: t.active },
              { value: 'inactive', label: t.inactive },
            ]}
            onChange={setStatus}
          />
        </Toolbar>
      </UiCard>
      {notReady && <Alert type="warning" showIcon title={t.notReady} />}
      {query.error && !notReady && (
        <RequestError
          error={query.error}
          description={t.loadFailed}
          action={<Button onClick={() => void query.refetch()}>{t.retry}</Button>}
        />
      )}
      {update.error && <RequestError error={update.error} description={errorMessage(update.error)} />}
      <UiCard>
        <div
          style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: spacing[16] }}
        >
          <SectionTitle title={masterOptionTypeLabels[type]} />
          {admin && (
            <Toolbar>
              <Button disabled={notReady} onClick={() => setMapping(true)}>
                {t.legacy.entry}
              </Button>
              <Button type="primary" disabled={notReady} onClick={() => setEditing(null)}>
                {t.newOption}
              </Button>
            </Toolbar>
          )}
        </div>
        <Table<MasterOption>
          rowKey="id"
          size="middle"
          columns={columns}
          dataSource={query.error ? [] : options}
          loading={query.isLoading}
          pagination={false}
          scroll={{ x: 'max-content' }}
          locale={{ emptyText: keyword ? t.emptySearch : t.empty(type) }}
          style={{ marginTop: spacing[16] }}
        />
      </UiCard>
      {editing !== undefined && (
        <OptionEditor
          type={type}
          editing={editing}
          nextOrder={nextOrder}
          onClose={() => setEditing(undefined)}
          onSaved={() => setEditing(undefined)}
        />
      )}
      {mapping && <LegacyMappingDrawer onClose={() => setMapping(false)} />}
    </div>
  );
}
