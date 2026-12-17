import { useEffect, useState, type ReactNode } from 'react';
import { ProTable, type ProColumns } from '@ant-design/pro-components';
import { Button, Dropdown, Input, Select, Space, Tag, Tooltip, Typography } from 'antd';
import type { MasterItem, MasterListQuery } from '@wms/contracts';
import { OverflowText } from '../../components/OverflowText';
import { useMasterItems } from './use-master-items';
import { ContactDrawer } from './contact-drawer';
import { masterCopy as t, MASTER_PAGE_SIZE, MASTER_PAGE_SIZES } from './copy';
import { ItemEditor, NewItemButton } from './item-editor';
import { useIsAdmin } from '../auth/role-gate';
import { Card, SectionTitle, Toolbar } from '../../components/ui';
import { businessCopy } from '../../business-copy';
import { formatTime } from '../../lib/format-time';
import { RequestError } from '../../components/RequestError';
import { spacing } from '../../theme/design-tokens';
import { DisableMasterItemDialog } from './disable-master-item';
import { useMasterExport } from './use-master-export';
import { useMasterConfigReadiness } from './dictionaries/readiness';
import { ImportDrawer } from './import/import-drawer';
import { importCopy } from './import/copy';
import { OwnerCapabilityDrawer } from './owner-capability';
import {
  exportLimitReason,
  keywordDraftPending,
  listStateKind,
  listTotalText,
  rowActionLabel,
  visuallyHidden,
} from './list-state';
import {
  CustomFieldFilterDrawer,
  customFieldFilterValues,
  withCustomFieldFilters,
  type CustomFieldFilterInput,
  type CustomFieldFilterParams,
} from '../custom-fields/filters';

type CatalogQuery = Partial<MasterListQuery> & CustomFieldFilterParams;
type EditableCatalog = 'categories' | 'warehouses' | 'customers' | 'owners';
const CATALOG_LABELS: Record<EditableCatalog, string> = {
  categories: '分类',
  warehouses: '仓库',
  customers: '客户',
  owners: '货主',
};
/** 各页签列宽合计（P23-10：客户/货主 976，其余保持同步）。 */
const SCROLL_X: Record<EditableCatalog, number> = {
  categories: 730,
  warehouses: 860,
  customers: 976,
  owners: 976,
};

const QUALITY_LABELS: Record<NonNullable<MasterListQuery['quality']>, string> = {
  'missing-category': '缺分类',
  'missing-contact': '缺联系人',
  'duplicate-name': '同名档案',
};

const baseQuery = (keyword?: string, quality?: MasterListQuery['quality']): CatalogQuery => ({
  page: 1,
  pageSize: MASTER_PAGE_SIZE,
  keyword: keyword ?? '',
  status: 'all',
  quality,
});

/**
 * 分类/仓库/客户/货主页签（P11/P23 A）：状态前移到名称/编码后；客户/货主 1280 首屏可见状态+电话+关键操作；
 * 常用操作留表内、停用/启用进「更多」；无操作内容不渲染操作列；受控搜索 + 外部导航重置。
 */
export function CatalogTable({
  catalog,
  keyword,
  quality,
  navigationKey,
  onClearQuality,
}: {
  catalog: EditableCatalog;
  keyword?: string;
  quality?: MasterListQuery['quality'];
  navigationKey?: string;
  onClearQuality: () => void;
}) {
  const admin = useIsAdmin();
  const config = useMasterConfigReadiness();
  const [contactOwner, setContactOwner] = useState<string | null>(null);
  const [settingOwner, setSettingOwner] = useState<MasterItem | null>(null);
  const [editing, setEditing] = useState<MasterItem | null>(null);
  const [disabling, setDisabling] = useState<MasterItem | null>(null);
  const [creating, setCreating] = useState(false);
  const [importing, setImporting] = useState(false);
  const [query, setQuery] = useState<CatalogQuery>(() => baseQuery(keyword, quality));
  const [keywordDraft, setKeywordDraft] = useState(keyword ?? '');
  const { data, isLoading, error, refetch } = useMasterItems(catalog, query);
  const exporter = useMasterExport(catalog, CATALOG_LABELS[catalog]);
  const ownerTab = catalog === 'owners';
  const contactTab = catalog === 'customers' || catalog === 'owners';
  const patch = (next: CatalogQuery) => setQuery((previous) => ({ ...previous, ...next, page: 1 }));
  useEffect(() => {
    setQuery(baseQuery(keyword, quality));
    setKeywordDraft(keyword ?? '');
  }, [navigationKey, keyword, quality]);
  const applyKeyword = (value: string) => {
    const next = value.trim();
    setKeywordDraft(next);
    setQuery((previous) => ({ ...previous, keyword: next, page: 1 }));
  };
  const clearFilters = () => {
    setQuery(baseQuery(undefined, undefined));
    setKeywordDraft('');
    if (quality) onClearQuality();
  };
  const applyCustomFilters = (next: CustomFieldFilterInput) =>
    setQuery((previous) => ({ ...withCustomFieldFilters(previous, next), page: 1 }));
  const customCount = Object.keys(customFieldFilterValues(query)).length;
  const exportPending = keywordDraftPending(keywordDraft, query.keyword ?? '');
  const exportBlocked = exportLimitReason(data?.total);
  const exportReason = exportPending ? t.exportDraftPending : exportBlocked;
  const hasFilters = Boolean(
    (query.keyword ?? '').trim() || query.status !== 'all' || customCount || quality,
  );
  const stateKind = listStateKind({
    loading: isLoading,
    error: Boolean(error),
    hasData: Boolean(data?.items.length),
    quality: Boolean(quality),
    hasFilters,
  });
  const totalText = listTotalText(data?.total, { loading: isLoading, error: Boolean(error) });

  const codeColumn: ProColumns<MasterItem> = {
    title: t.code,
    dataIndex: 'code',
    width: catalog === 'customers' ? 132 : 120,
    render: (_, row) => (
      <Typography.Text copyable={{ text: row.code, tooltips: [t.copyCode, t.copiedCode] }}>{row.code}</Typography.Text>
    ),
  };
  const nameColumn: ProColumns<MasterItem> = {
    title: ownerTab ? t.owner : t.name,
    dataIndex: 'name',
    width: ownerTab ? 184 : catalog === 'customers' ? 152 : 200,
    render: (_, row) => (
      <OverflowText text={`${row.name}${row.active ? '' : `（${t.inactive}）`}`}>
        {row.name}
        {row.active ? '' : `（${t.inactive}）`}
      </OverflowText>
    ),
  };
  const contactColumns: ProColumns<MasterItem>[] = contactTab
    ? [
        {
          title: t.contact,
          dataIndex: 'contact',
          width: ownerTab ? 108 : 100,
          render: (_, row) =>
            row.contact ? (
              <OverflowText text={row.contact} />
            ) : (
              <Tooltip title={t.contactPendingHint}>
                <span tabIndex={0} aria-label={t.contactPendingHint}>
                  <Tag color="warning">{t.contactPending}</Tag>
                </span>
              </Tooltip>
            ),
        },
        { title: t.phone, dataIndex: 'phone', width: ownerTab ? 128 : 124, render: (_, row) => row.phone ?? '—' },
        {
          title: t.address,
          dataIndex: 'address',
          width: ownerTab ? 236 : 178,
          render: (_, row) => (row.address ? <OverflowText text={row.address} /> : '—'),
        },
      ]
    : [];
  const statusWidth = contactTab ? 80 : 90;
  const statusColumn: ProColumns<MasterItem> = {
    title: t.statusLabel,
    dataIndex: 'active',
    width: statusWidth,
    render: (_, row) => (row.active ? <Tag color="success">{t.active}</Tag> : <Tag>{t.inactive}</Tag>),
  };
  const columns: ProColumns<MasterItem>[] = [
    nameColumn,
    ...(ownerTab ? [] : [codeColumn]),
    statusColumn,
    ...(catalog === 'warehouses'
      ? [
          {
            title: t.address,
            dataIndex: 'address',
            width: 300,
            render: (_: unknown, row: MasterItem) =>
              row.address ? <OverflowText text={row.address} /> : '—',
          } as ProColumns<MasterItem>,
        ]
      : []),
    ...contactColumns,
    ...(catalog === 'categories'
      ? [
          {
            title: t.updatedAt,
            width: 170,
            render: (_: unknown, row: MasterItem) => (row.updatedAt ? formatTime(row.updatedAt) : '—'),
          } as ProColumns<MasterItem>,
        ]
      : []),
  ];

  // P23 A：常用操作留表内（客户：收送货档案；货主：作业设置(+收送货档案)；分类/仓库：编辑），低频（停用/启用）进「更多」。
  const inlineActions = (row: MasterItem) => {
    const nodes: ReactNode[] = [];
    if (contactTab && admin) {
      nodes.push(
        <Button
          key="contacts"
          type="link"
          size="small"
          aria-label={rowActionLabel(t.contacts, row.name)}
          onClick={() => setContactOwner(row.code)}
        >
          {t.contacts}
        </Button>,
      );
    }
    if (ownerTab) {
      nodes.push(
        <Button
          key="settings"
          type="link"
          size="small"
          aria-label={rowActionLabel(t.settings, row.name)}
          onClick={() => setSettingOwner(row)}
        >
          {t.settings}
        </Button>,
      );
    }
    if (admin && (catalog === 'categories' || catalog === 'warehouses')) {
      nodes.push(
        <Button
          key="edit"
          type="link"
          size="small"
          aria-label={rowActionLabel(t.edit, row.name)}
          onClick={() => setEditing(row)}
        >
          {t.edit}
        </Button>,
      );
    }
    return nodes;
  };
  const menuItems = (row: MasterItem) => {
    const items = [];
    if (contactTab) {
      items.push({
        key: 'edit',
        label: (
          <span>
            {t.edit}
            <span style={visuallyHidden}>{` ${row.name}`}</span>
          </span>
        ),
        onClick: () => setEditing(row),
      });
    }
    items.push({
      key: 'toggle',
      label: (
        <span>
          {row.active ? t.inactive : t.active}
          <span style={visuallyHidden}>{` ${row.name}`}</span>
        </span>
      ),
      onClick: () => setDisabling(row),
    });
    return items;
  };
  const hasActions = admin || ownerTab;
  if (hasActions) {
    columns.push({
      title: '操作',
      key: 'actions',
      valueType: 'option',
      width: ownerTab ? 240 : contactTab ? 210 : 150,
      fixed: 'right',
      render: (_, row) => (
        <Space size={4} wrap>
          {inlineActions(row)}
          {admin && (
            <Dropdown trigger={['click']} menu={{ items: menuItems(row) }}>
              <Button type="link" size="small" aria-label={rowActionLabel(t.more, row.name)}>
                {t.more}
              </Button>
            </Dropdown>
          )}
        </Space>
      ),
    });
  }

  const label = CATALOG_LABELS[catalog];
  const emptyNode =
    stateKind === 'loading' ? (
      <span>{t.loading}</span>
    ) : stateKind === 'quality' ? (
      <div style={{ display: 'grid', gap: spacing[8], justifyItems: 'center', paddingBlock: spacing[8] }}>
        <span>{t.qualityEmpty}</span>
        <Button type="link" size="small" onClick={clearFilters}>
          {t.clearFilters}
        </Button>
      </div>
    ) : stateKind === 'filtered' ? (
      <div style={{ display: 'grid', gap: spacing[8], justifyItems: 'center', paddingBlock: spacing[8] }}>
        <span>{t.noMatch}</span>
        <Button type="link" size="small" onClick={clearFilters}>
          {t.clearFilters}
        </Button>
      </div>
    ) : (
      <div style={{ display: 'grid', gap: spacing[4], justifyItems: 'center', paddingBlock: spacing[8] }}>
        <strong>{t.firstEmptyTitle(label)}</strong>
        <span>{admin ? t.firstEmptyAdminHint(label) : t.operatorEmptyHint}</span>
      </div>
    );

  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: spacing[16], minWidth: 0 }}>
      <Card>
        <Toolbar wrap>
          <Input.Search
            aria-label={businessCopy.masterDataCatalogTable1}
            placeholder={ownerTab ? '按名称或联系人搜索' : t.search}
            allowClear
            style={{ width: 240 }}
            value={keywordDraft}
            onChange={(event) => {
              const next = event.target.value;
              setKeywordDraft(next);
              if (next === '' && (query.keyword ?? '') !== '') {
                setQuery((previous) => ({ ...previous, keyword: '', page: 1 }));
              }
            }}
            onSearch={(value) => applyKeyword(value)}
          />
          <Select
            aria-label={t.statusLabel}
            style={{ width: 130 }}
            value={query.status ?? 'all'}
            options={[
              { value: 'all', label: t.statusAll },
              { value: 'active', label: t.active },
              { value: 'inactive', label: t.inactive },
            ]}
            onChange={(status) => patch({ status: status as MasterListQuery['status'] })}
          />
          {ownerTab && (
            <CustomFieldFilterDrawer
              objectType="owner"
              values={customFieldFilterValues(query)}
              onChange={applyCustomFilters}
            />
          )}
          {quality && (
            <Tag closable onClose={onClearQuality}>
              {QUALITY_LABELS[quality]}
            </Tag>
          )}
        </Toolbar>
      </Card>
      {error && (
        <RequestError type="error" error={error} action={<Button onClick={() => void refetch()}>{t.retry}</Button>} />
      )}
      {exporter.error && <RequestError error={exporter.error} />}
      {!(error && !data) && (
        <ProTable<MasterItem>
          rowKey="code"
          columns={columns}
          scroll={{ x: SCROLL_X[catalog] }}
          columnsState={{ persistenceKey: `p11-master-${catalog}`, persistenceType: 'localStorage' }}
          dataSource={data?.items}
          loading={isLoading}
          search={false}
          options={{ setting: true, reload: false, density: false, fullScreen: false }}
          pagination={{
            current: query.page,
            pageSize: query.pageSize,
            total: data?.total,
            showSizeChanger: true,
            pageSizeOptions: MASTER_PAGE_SIZES,
            showTotal: () => totalText ?? '',
            onChange: (page, pageSize) =>
              setQuery((previous) => ({ ...previous, page: pageSize === previous.pageSize ? page : 1, pageSize })),
          }}
          toolbar={{
            title: (
              <SectionTitle
                title={
                  <span style={{ display: 'inline-flex', alignItems: 'baseline', gap: spacing[8] }}>
                    {`${label}档案`}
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
                    <Tooltip key="import" title={config.ready ? undefined : config.reason}>
                      <span
                        tabIndex={config.ready ? -1 : 0}
                        aria-label={config.ready ? undefined : config.reason}
                        style={{ display: 'inline-block' }}
                      >
                        <Button disabled={!config.ready} onClick={() => setImporting(true)}>
                          {importCopy.entry[catalog]}
                        </Button>
                      </span>
                    </Tooltip>,
                  ]
                : []),
              <Tooltip key="export" title={exportReason ?? t.exportHint(data?.total)}>
                <span>
                  <Button
                    loading={exporter.isPending}
                    disabled={Boolean(exportReason)}
                    onClick={() => exporter.mutate(query)}
                  >
                    {t.exportCurrentView}
                  </Button>
                </span>
              </Tooltip>,
              ...(admin
                ? [
                    <Toolbar key="new">
                      <NewItemButton onClick={() => setCreating(true)} />
                    </Toolbar>,
                  ]
                : []),
            ],
          }}
          locale={{ emptyText: emptyNode }}
        />
      )}
      {(creating || editing) && (
        <ItemEditor
          catalog={catalog}
          editing={editing}
          onClose={() => {
            setCreating(false);
            setEditing(null);
          }}
          onSaved={() => {
            setCreating(false);
            setEditing(null);
          }}
        />
      )}
      {disabling && (
        <DisableMasterItemDialog catalog={catalog} item={disabling} open onClose={() => setDisabling(null)} />
      )}
      {contactOwner && (
        <ContactDrawer
          owner={{ partyType: catalog === 'customers' ? 'customer' : 'owner', partyCode: contactOwner }}
          onClose={() => setContactOwner(null)}
        />
      )}
      {settingOwner && (
        <OwnerCapabilityDrawer
          key={settingOwner.code}
          owner={{ code: settingOwner.code, name: settingOwner.name }}
          onClose={() => setSettingOwner(null)}
        />
      )}
      {importing && <ImportDrawer kind={catalog} onClose={() => setImporting(false)} />}
    </div>
  );
}
