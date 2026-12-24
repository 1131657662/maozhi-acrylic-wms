import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button, Dropdown, Input, Popconfirm, Select, Space, Tag, Typography } from 'antd';
import { ProTable } from '@ant-design/pro-components';
import type { Vehicle } from '@wms/contracts';
import { HintTooltip } from '../../components/HintTooltip';
import { RequestError } from '../../components/RequestError';
import { OverflowText } from '../../components/OverflowText';
import { Card, SectionTitle, Toolbar } from '../../components/ui';
import { spacing } from '../../theme/design-tokens';
import { vehicleKeys } from './vehicle-keys';
import { useUpdateVehicle } from './use-update-vehicle';
import { VehicleEditor } from './vehicle-editor';
import { masterCopy as t, MASTER_PAGE_SIZE, MASTER_PAGE_SIZES } from './copy';
import { useIsAdmin } from '../auth/role-gate';
import { useMasterExport } from './use-master-export';
import { useMasterConfigReadiness } from './dictionaries/readiness';
import { ImportDrawer } from './import/import-drawer';
import { importCopy } from './import/copy';
import {
  exportLimitReason,
  keywordDraftPending,
  listStateKind,
  listTotalText,
  rowActionLabel,
  visuallyHidden,
} from './list-state';

type VehicleQuery = { page: number; pageSize: number; keyword: string; status: 'all' | 'active' | 'inactive' };
const baseQuery = (keyword?: string): VehicleQuery => ({
  page: 1,
  pageSize: MASTER_PAGE_SIZE,
  keyword: keyword ?? '',
  status: 'all',
});

/** 车辆页签（P11/P23 A）：车牌即标识；状态 + 常用操作（编辑）+ 更多（停用/启用）；受控搜索；四态互斥。 */
export function VehicleTable({ keyword, navigationKey }: { keyword?: string; navigationKey?: string }) {
  const admin = useIsAdmin();
  const config = useMasterConfigReadiness();
  const [query, setQuery] = useState<VehicleQuery>(() => baseQuery(keyword));
  const [keywordDraft, setKeywordDraft] = useState(keyword ?? '');
  const [editor, setEditor] = useState<{ item: Vehicle | null } | null>(null);
  const [importing, setImporting] = useState(false);
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const [pendingToggle, setPendingToggle] = useState<Vehicle | null>(null);
  const moreTrigger = useRef<HTMLElement | null>(null);
  const { data: vehicles, isLoading: loading, error, refetch } = useQuery(vehicleKeys.list(query));
  const update = useUpdateVehicle();
  const exporter = useMasterExport('vehicles', '车辆');
  useEffect(() => {
    setQuery(baseQuery(keyword));
    setKeywordDraft(keyword ?? '');
  }, [navigationKey, keyword]);
  const applyKeyword = (value: string) => {
    const next = value.trim();
    setKeywordDraft(next);
    setQuery((previous) => ({ ...previous, keyword: next, page: 1 }));
  };
  const clearFilters = () => {
    setQuery(baseQuery(undefined));
    setKeywordDraft('');
  };
  const exportPending = keywordDraftPending(keywordDraft, query.keyword);
  const exportBlocked = exportLimitReason(vehicles?.total);
  const exportReason = exportPending ? t.exportDraftPending : exportBlocked;
  const stateKind = listStateKind({
    loading,
    error: Boolean(error),
    hasData: Boolean(vehicles?.items.length),
    quality: false,
    hasFilters: Boolean((query.keyword ?? '').trim() || query.status !== 'all'),
  });
  const totalText = listTotalText(vehicles?.total, { loading, error: Boolean(error) });
  const returnToggleFocus = () => {
    requestAnimationFrame(() => {
      const node = moreTrigger.current;
      if (node?.isConnected) node.focus({ preventScroll: true });
    });
  };
  const closeToggle = () => {
    setPendingToggle(null);
    returnToggleFocus();
  };
  const confirmToggle = () => {
    if (!pendingToggle || update.isPending) return;
    const target = pendingToggle;
    setPendingToggle(null);
    update.mutate({ id: target.id, active: !target.active });
    returnToggleFocus();
  };
  const emptyNode =
    stateKind === 'loading' ? (
      <span>{t.loading}</span>
    ) : stateKind === 'filtered' ? (
      <div style={{ display: 'grid', gap: spacing[8], justifyItems: 'center', paddingBlock: spacing[8] }}>
        <span>{t.noMatch}</span>
        <Button type="link" size="small" onClick={clearFilters}>
          {t.clearFilters}
        </Button>
      </div>
    ) : (
      <div style={{ display: 'grid', gap: spacing[4], justifyItems: 'center', paddingBlock: spacing[8] }}>
        <strong>{t.firstEmptyTitle(t.vehicles)}</strong>
        <span>{admin ? t.firstEmptyAdminHint(t.vehicles) : t.operatorEmptyHint}</span>
      </div>
    );

  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: spacing[16], minWidth: 0 }}>
      <Card>
        <Toolbar wrap>
          <Input.Search
            aria-label={t.plate}
            placeholder={t.plate}
            allowClear
            style={{ width: 240 }}
            value={keywordDraft}
            onChange={(event) => {
              const next = event.target.value;
              setKeywordDraft(next);
              if (next === '' && query.keyword !== '') {
                setQuery((previous) => ({ ...previous, keyword: '', page: 1 }));
              }
            }}
            onSearch={(value) => applyKeyword(value)}
          />
          <Select
            aria-label={t.statusLabel}
            style={{ width: 130 }}
            value={query.status}
            options={[
              { value: 'all', label: t.statusAll },
              { value: 'active', label: t.active },
              { value: 'inactive', label: t.inactive },
            ]}
            onChange={(status) => setQuery({ ...query, status, page: 1 })}
          />
        </Toolbar>
      </Card>
      {error && (
        <RequestError type="error" error={error} action={<Button onClick={() => void refetch()}>{t.retry}</Button>} />
      )}
      {exporter.error && <RequestError error={exporter.error} />}
      {!(error && !vehicles) && (
        <ProTable<Vehicle>
          rowKey="id"
          dataSource={vehicles?.items}
          loading={loading}
          search={false}
          options={{ setting: true, reload: false, density: false, fullScreen: false }}
          columnsState={{ persistenceKey: 'p11-master-vehicles', persistenceType: 'localStorage' }}
          scroll={{ x: 810 }}
          toolbar={{
            title: (
              <SectionTitle
                title={
                  <span style={{ display: 'inline-flex', alignItems: 'baseline', gap: spacing[8] }}>
                    {t.vehicles}
                    {totalText && (
                      <Typography.Text type="secondary" style={{ fontSize: 12, fontWeight: 400 }}>
                        {totalText}
                      </Typography.Text>
                    )}
                  </span>
                }
              />
            ),
            actions: [
              ...(admin
                ? [
                    <HintTooltip key="import" title={config.ready ? undefined : config.reason}>
                      <Button disabled={!config.ready} onClick={() => setImporting(true)}>
                        {importCopy.entry.vehicles}
                      </Button>
                    </HintTooltip>,
                  ]
                : []),
              <HintTooltip key="export" title={exportReason ?? t.exportHint(vehicles?.total)}>
                <Button
                  loading={exporter.isPending}
                  disabled={Boolean(exportReason)}
                  onClick={() => exporter.mutate(query)}
                >
                  {t.exportCurrentView}
                </Button>
              </HintTooltip>,
              ...(admin
                ? [
                    <Toolbar key="new">
                      <Button type="primary" onClick={() => setEditor({ item: null })}>
                        {t.newVehicle}
                      </Button>
                    </Toolbar>,
                  ]
                : []),
            ],
          }}
          pagination={{
            current: query.page,
            pageSize: query.pageSize,
            total: vehicles?.total,
            pageSizeOptions: MASTER_PAGE_SIZES,
            showSizeChanger: true,
            showTotal: () => totalText ?? '',
            onChange: (page, pageSize) => setQuery({ ...query, page, pageSize }),
          }}
          columns={[
            { title: t.plate, dataIndex: 'plate', width: 160, render: (_, row) => <OverflowText text={row.plate} /> },
            { title: t.driver, dataIndex: 'driver', width: 140, render: (_, row) => row.driver ?? '—' },
            { title: t.phone, dataIndex: 'phone', width: 150, render: (_, row) => row.phone ?? '—' },
            { title: t.source, width: 120, render: (_, row) => t.vehicleSource[row.source] },
            {
              title: t.statusLabel,
              dataIndex: 'active',
              width: 90,
              render: (_, row) => (row.active ? <Tag color="success">{t.active}</Tag> : <Tag>{t.inactive}</Tag>),
            },
            ...(admin
              ? [
                  {
                    title: '操作',
                    key: 'actions',
                    valueType: 'option' as const,
                    width: 150,
                    fixed: 'right' as const,
                    render: (_: unknown, row: Vehicle) => {
                      const pendingForRow = pendingToggle?.id === row.id ? pendingToggle : null;
                      return (
                        <Space size={4}>
                          <Button
                            type="link"
                            size="small"
                            aria-label={rowActionLabel(t.edit, row.plate)}
                            onClick={() => setEditor({ item: row })}
                          >
                            {t.edit}
                          </Button>
                          <Popconfirm
                            open={Boolean(pendingForRow)}
                            title={pendingForRow?.active ? t.confirmDisable : t.confirmEnable}
                            description={row.plate}
                            okText={pendingForRow?.active ? t.inactive : t.active}
                            cancelText={t.cancel}
                            okButtonProps={{ danger: pendingForRow?.active }}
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
                                          <span style={visuallyHidden}>{` ${row.plate}`}</span>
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
                                  aria-label={rowActionLabel(t.more, row.plate)}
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
          ]}
          locale={{ emptyText: emptyNode }}
        />
      )}
      {editor && <VehicleEditor editing={editor.item} onClose={() => setEditor(null)} />}
      {importing && <ImportDrawer kind="vehicles" onClose={() => setImporting(false)} />}
    </div>
  );
}
