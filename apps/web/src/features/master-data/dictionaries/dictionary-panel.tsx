import { useRef, useState, type ReactNode } from 'react';
import { Alert, Button, Dropdown, Grid, Input, Popconfirm, Result, Select, Space, Table, Tag, Typography, theme } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { masterOptionTypeLabels, masterOptionTypes, type MasterOption, type MasterOptionType } from '@wms/contracts';
import { ApiError } from '../../../api/client';
import { OverflowText } from '../../../components/OverflowText';
import { RequestError } from '../../../components/RequestError';
import { Card as UiCard, SectionTitle, Toolbar } from '../../../components/ui';
import { spacing } from '../../../theme/design-tokens';
import { useIsAdmin } from '../../auth/role-gate';
import { useConfigurationPageActions } from '../../configuration/page-actions';
import { rowActionLabel, visuallyHidden } from '../list-state';
import { dictionaryCopy as t } from './copy';
import { LegacyMappingDrawer } from './legacy-mapping-drawer';
import { OptionEditor } from './option-editor';
import { useMasterOptionList } from './use-option-list';
import { useUpdateMasterOption } from './queries';

/**
 * 业务配置 · 业务字典（P11/P23-08/18 B）：页内左侧四类分类 + 右侧列表；
 * 受控搜索（回车生效、切换类别清空可见词与状态）；仅 admin 可新增/编辑/停用/映射；无删除。
 * 排序默认值交后端整类末位；加载/失败/空/筛选/只读四态互斥；行操作可访问名带业务名称。
 */
export function DictionaryPanel({ active = true }: { active?: boolean }) {
  const admin = useIsAdmin();
  const { token } = theme.useToken();
  const screens = Grid.useBreakpoint();
  const compact = screens.lg === false;
  const [type, setType] = useState<MasterOptionType>('unit');
  const [inputText, setInputText] = useState('');
  const [keyword, setKeyword] = useState('');
  const [status, setStatus] = useState<'all' | 'active' | 'inactive'>('all');
  const [editing, setEditing] = useState<MasterOption | null | undefined>(undefined);
  const [mapping, setMapping] = useState(false);
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const [pendingToggle, setPendingToggle] = useState<MasterOption | null>(null);
  const moreTrigger = useRef<HTMLElement | null>(null);
  const query = useMasterOptionList({ type, keyword, status });
  const allQuery = useMasterOptionList({ status: 'all' });
  const update = useUpdateMasterOption();
  const options = query.data?.items ?? [];
  const notReady = query.error instanceof ApiError && query.error.code === 'SCHEMA_NOT_MIGRATED';
  const forbidden = query.error instanceof ApiError && query.error.status === 403;
  const loading = query.isLoading;
  const failed = Boolean(query.error) && !notReady && !forbidden;
  const hasFilters = Boolean(keyword.trim()) || status !== 'all';
  const counts = new Map<MasterOptionType, number>();
  if (allQuery.data) {
    for (const option of allQuery.data.items) counts.set(option.type, (counts.get(option.type) ?? 0) + 1);
  }
  useConfigurationPageActions(
    active && admin && !forbidden,
    () => (
      <>
        <Button disabled={notReady} onClick={() => setMapping(true)}>
          {t.legacy.entry}
        </Button>
        <Button type="primary" disabled={notReady} onClick={() => setEditing(null)}>
          {t.newOption}
        </Button>
      </>
    ),
    [active, admin, forbidden, notReady],
  );
  if (forbidden) return <Result status="403" title={t.forbidden} />;
  function clearFilters() {
    setInputText('');
    setKeyword('');
    setStatus('all');
  }
  function changeType(next: MasterOptionType) {
    setType(next);
    setInputText('');
    setKeyword('');
    setStatus('all');
  }
  function returnToggleFocus() {
    requestAnimationFrame(() => {
      const node = moreTrigger.current;
      if (node?.isConnected) node.focus({ preventScroll: true });
    });
  }
  function closeToggle() {
    setPendingToggle(null);
    returnToggleFocus();
  }
  function confirmToggle() {
    if (!pendingToggle || update.isPending) return;
    const target = pendingToggle;
    setPendingToggle(null);
    update.mutate({ id: target.id, active: !target.active });
    returnToggleFocus();
  }
  // PG-1：固定表布局 + 明确列宽，长名称/长备注仅在单元格内省略（OverflowText 悬停/聚焦查看全文），
  // 不再撑宽表格；排序/使用次数按表头文字留足宽度并 nowrap，操作列固定在右侧保证 1440/1280 可达。
  const nowrapHeader = () => ({ style: { whiteSpace: 'nowrap' as const } });
  const columns: ColumnsType<MasterOption> = [
    {
      title: t.name,
      dataIndex: 'name',
      width: 176,
      onHeaderCell: nowrapHeader,
      render: (name: string) => <OverflowText text={name}>{name}</OverflowText>,
    },
    { title: t.displayOrder, dataIndex: 'displayOrder', width: 76, onHeaderCell: nowrapHeader },
    { title: t.usageCount, dataIndex: 'usageCount', width: 92, onHeaderCell: nowrapHeader },
    {
      title: t.status,
      dataIndex: 'active',
      width: 76,
      onHeaderCell: nowrapHeader,
      render: (value: boolean) => (value ? <Tag color="success">{t.active}</Tag> : <Tag>{t.inactive}</Tag>),
    },
    {
      title: t.memo,
      dataIndex: 'memo',
      width: 210,
      onHeaderCell: nowrapHeader,
      render: (memo: string | null) => (memo ? <OverflowText text={memo}>{memo}</OverflowText> : '—'),
    },
    ...(admin
      ? [
          {
            title: t.actions,
            key: 'actions',
            width: 128,
            fixed: 'right' as const,
            onHeaderCell: nowrapHeader,
            render: (_: unknown, row: MasterOption) => {
              const pendingForRow = pendingToggle?.id === row.id ? pendingToggle : null;
              return (
                <Space size={4}>
                  <Button
                    type="link"
                    size="small"
                    aria-label={rowActionLabel(t.edit, row.name)}
                    onClick={() => setEditing(row)}
                  >
                    {t.edit}
                  </Button>
                  <Popconfirm
                    open={Boolean(pendingForRow)}
                    title={pendingForRow?.active ? t.confirmDisable(row.name) : t.confirmEnable(row.name)}
                    description={pendingForRow?.active ? t.confirmDisableHint : t.confirmEnableHint}
                    okText={pendingForRow?.active ? t.inactive : t.active}
                    cancelText={t.cancel}
                    disabled={!pendingForRow}
                    onConfirm={confirmToggle}
                    onCancel={closeToggle}
                    onOpenChange={(next) => {
                      if (!next && pendingForRow) closeToggle();
                    }}
                  >
                    <span style={{ display: 'inline-flex' }}>
                      <Dropdown
                        trigger={['click']}
                        open={menuFor === row.id}
                        onOpenChange={(next) => setMenuFor(next ? row.id : null)}
                        menu={{
                          items: [
                            {
                              key: 'toggle',
                              label: (
                                <span>
                                  {row.active ? t.inactive : t.active}
                                  <span style={visuallyHidden}>{` ${row.name}`}</span>
                                </span>
                              ),
                              onClick: () => {
                                setMenuFor(null);
                                setPendingToggle(row);
                              },
                            },
                          ],
                        }}
                      >
                        <Button
                          type="link"
                          size="small"
                          aria-haspopup="menu"
                          aria-expanded={menuFor === row.id}
                          aria-label={rowActionLabel(t.more, row.name)}
                          loading={update.isPending && update.variables?.id === row.id}
                          onClick={(event) => {
                            moreTrigger.current = event.currentTarget;
                          }}
                        >
                          {t.more}
                        </Button>
                      </Dropdown>
                    </span>
                  </Popconfirm>
                </Space>
              );
            },
          },
        ]
      : []),
  ];
  const emptyNode: ReactNode =
    loading || failed || notReady ? null : query.isSuccess && options.length === 0 ? (
      <div role="status" style={{ display: 'grid', gap: spacing[4], justifyItems: 'center', paddingBlock: spacing[8] }}>
        {hasFilters ? (
          <>
            <span>{t.emptySearch}</span>
            <Button type="link" size="small" onClick={clearFilters}>
              {t.clearFilters}
            </Button>
          </>
        ) : (
          <>
            <strong>{t.empty(type)}</strong>
            <span>{admin ? t.emptyAdminHint : t.emptyOperatorHint}</span>
          </>
        )}
      </div>
    ) : undefined;
  const countText = (value: MasterOptionType) => (allQuery.isSuccess ? `${counts.get(value) ?? 0} 项` : null);
  const categoryButtons = (
    <div
      role="group"
      aria-label={t.typeLabel}
      style={{
        display: 'flex',
        flexDirection: compact ? 'row' : 'column',
        flexWrap: compact ? 'wrap' : 'nowrap',
        gap: spacing[4],
      }}
    >
      {masterOptionTypes.map((value) => {
        const selected = value === type;
        return (
          <Button
            key={value}
            type="text"
            aria-pressed={selected}
            onClick={() => changeType(value)}
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              gap: spacing[8],
              width: compact ? 'auto' : '100%',
              height: 36,
              paddingInline: spacing[16],
              ...(selected
                ? { backgroundColor: token.colorPrimaryBg, color: token.colorPrimary, fontWeight: 600 }
                : null),
            }}
          >
            <span>{masterOptionTypeLabels[value]}</span>
            {countText(value) && (
              <span style={{ color: selected ? token.colorPrimary : token.colorTextSecondary }}>
                {countText(value)}
              </span>
            )}
          </Button>
        );
      })}
    </div>
  );
  const categoryCard = (
    <UiCard>
      <Space orientation="vertical" size={spacing[16]} style={{ width: '100%' }}>
        <Typography.Title level={5} style={{ margin: 0 }}>
          {t.categoryTitle}
        </Typography.Title>
        {categoryButtons}
        <div>
          <Typography.Text strong>{t.sharedScopeTitle}</Typography.Text>
          <Typography.Paragraph type="secondary" style={{ margin: 0 }}>
            {t.sharedScopeHint}
          </Typography.Paragraph>
        </div>
      </Space>
    </UiCard>
  );
  return (
    <div
      style={{
        display: 'grid',
        gap: spacing[16],
        minWidth: 0,
        ...(compact ? null : { gridTemplateColumns: 'minmax(180px, 208px) minmax(0, 1fr)', alignItems: 'start' }),
      }}
    >
      {categoryCard}
      <UiCard>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: spacing[16],
            flexWrap: 'wrap',
          }}
        >
          <SectionTitle title={masterOptionTypeLabels[type]} />
          <Toolbar wrap>
            <Input.Search
              aria-label={t.search}
              placeholder={t.search}
              allowClear
              style={{ width: 220 }}
              value={inputText}
              onChange={(event) => {
                const next = event.target.value;
                setInputText(next);
                if (next === '' && keyword !== '') setKeyword('');
              }}
              onSearch={(value) => {
                setInputText(value);
                setKeyword(value.trim());
              }}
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
        </div>
        <Alert type="info" showIcon title={t.info} style={{ marginTop: spacing[16] }} />
        {!admin && (
          <Typography.Paragraph type="secondary" style={{ margin: 0, marginTop: spacing[8] }}>
            {t.readOnly}
          </Typography.Paragraph>
        )}
        {notReady && <Alert type="warning" showIcon title={t.notReady} style={{ marginTop: spacing[16] }} />}
        {failed && (
          <div style={{ marginTop: spacing[16] }}>
            <RequestError
              error={query.error}
              description={t.loadFailed}
              action={<Button onClick={() => void query.refetch()}>{t.retry}</Button>}
            />
          </div>
        )}
        {update.error && (
          <div style={{ marginTop: spacing[16] }}>
            <RequestError error={update.error} />
          </div>
        )}
        <Table<MasterOption>
          rowKey="id"
          size="middle"
          columns={columns}
          dataSource={query.error ? [] : options}
          loading={query.isFetching}
          pagination={false}
          tableLayout="fixed"
          scroll={{ x: 758 }}
          locale={{ emptyText: emptyNode }}
          style={{ marginTop: spacing[16] }}
        />
        <Typography.Paragraph type="secondary" style={{ margin: 0, marginTop: spacing[16] }}>
          {t.usageNote}
        </Typography.Paragraph>
      </UiCard>
      {editing !== undefined && (
        <OptionEditor
          type={type}
          editing={editing}
          onClose={() => setEditing(undefined)}
          onSaved={() => setEditing(undefined)}
        />
      )}
      {mapping && <LegacyMappingDrawer onClose={() => setMapping(false)} />}
    </div>
  );
}
