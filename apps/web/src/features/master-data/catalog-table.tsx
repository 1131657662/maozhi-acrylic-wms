import { useState } from 'react';
import { ProTable, type ProColumns } from '@ant-design/pro-components';
import { Button, Input, Select, Space, Tag, Typography } from 'antd';
import { useEffect } from 'react';
import type { MasterItem, MasterListQuery } from '@wms/contracts';
import { MasterLabel } from './master-label';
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
import { DisableMasterItemButton } from './disable-master-item';
import { useMasterExport } from './use-master-export';
import { useMasterConfigReadiness } from './dictionaries/readiness';
import { ImportDrawer } from './import/import-drawer';
import { importCopy } from './import/copy';
import { OwnerCapabilityDrawer } from './owner-capability';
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
/** 各页签默认列宽合计：表格内横滚由它驱动，页面本身不横滚。 */
const SCROLL_X: Record<EditableCatalog, number> = {
  categories: 750,
  warehouses: 860,
  customers: 1110,
  owners: 1090,
};

const QUALITY_LABELS: Record<NonNullable<MasterListQuery['quality']>, string> = {
  'missing-category': '缺分类',
  'missing-contact': '缺联系人',
  'duplicate-name': '同名档案',
};

/** 分类/仓库/客户/货主页签（P11）：默认列按 1280 优先级，停用前看引用摘要，导入/导出复用现有能力。 */
export function CatalogTable({
  catalog,
  keyword,
  quality,
  onClearQuality,
}: {
  catalog: EditableCatalog;
  keyword?: string;
  quality?: MasterListQuery['quality'];
  onClearQuality: () => void;
}) {
  const admin = useIsAdmin();
  const config = useMasterConfigReadiness();
  const [contactOwner, setContactOwner] = useState<string | null>(null);
  const [settingOwner, setSettingOwner] = useState<MasterItem | null>(null);
  const [editing, setEditing] = useState<MasterItem | null>(null);
  const [creating, setCreating] = useState(false);
  const [importing, setImporting] = useState(false);
  const [query, setQuery] = useState<CatalogQuery>({
    page: 1,
    pageSize: MASTER_PAGE_SIZE,
    keyword: keyword ?? '',
    status: 'all',
    quality,
  });
  const { data, isLoading, error, refetch } = useMasterItems(catalog, query);
  const exporter = useMasterExport(catalog, CATALOG_LABELS[catalog]);
  const ownerTab = catalog === 'owners';
  const contactTab = catalog === 'customers' || catalog === 'owners';
  const patch = (next: CatalogQuery) => setQuery((previous) => ({ ...previous, ...next, page: next.page ?? 1 }));
  useEffect(() => {
    if (keyword) setQuery((previous) => ({ ...previous, keyword, page: 1 }));
  }, [keyword]);
  useEffect(() => {
    setQuery((previous) => ({ ...previous, quality, page: 1 }));
  }, [quality]);
  const applyCustomFilters = (next: CustomFieldFilterInput) =>
    setQuery((previous) => ({ ...withCustomFieldFilters(previous, next), page: 1 }));
  const codeColumn: ProColumns<MasterItem> = {
    title: t.code,
    dataIndex: 'code',
    width: 120,
    render: (_, row) => (
      <Typography.Text copyable={{ text: row.code, tooltips: [t.copyCode, t.copiedCode] }}>{row.code}</Typography.Text>
    ),
  };
  const nameColumn: ProColumns<MasterItem> = {
    title: ownerTab ? t.owner : t.name,
    dataIndex: 'name',
    width: ownerTab ? 220 : 200,
    ellipsis: true,
    render: (_, row) => <MasterLabel item={row} hideCode />,
  };
  const contactColumns: ProColumns<MasterItem>[] = contactTab
    ? [
        { title: t.contact, dataIndex: 'contact', width: 110, render: (_, row) => row.contact ?? '—' },
        { title: t.phone, dataIndex: 'phone', width: 130, render: (_, row) => row.phone ?? '—' },
        { title: t.address, dataIndex: 'address', width: 240, ellipsis: true, render: (_, row) => row.address ?? '—' },
      ]
    : [];
  const columns: ProColumns<MasterItem>[] = [
    nameColumn,
    ...(ownerTab ? [] : [codeColumn]),
    ...(catalog === 'warehouses'
      ? [
          {
            title: t.address,
            dataIndex: 'address',
            width: 300,
            ellipsis: true,
            render: (_: unknown, row: MasterItem) => row.address ?? '—',
          } as ProColumns<MasterItem>,
        ]
      : []),
    ...contactColumns,
    {
      title: t.statusLabel,
      dataIndex: 'active',
      width: 90,
      render: (_, row) => (row.active ? <Tag color="success">{t.active}</Tag> : <Tag>{t.inactive}</Tag>),
    },
    ...(catalog === 'categories'
      ? [
          {
            title: t.updatedAt,
            width: 170,
            render: (_: unknown, row: MasterItem) => (row.updatedAt ? formatTime(row.updatedAt) : '—'),
          } as ProColumns<MasterItem>,
        ]
      : []),
    {
      title: '操作',
      key: 'actions',
      valueType: 'option',
      width: ownerTab ? 300 : contactTab ? 220 : 150,
      fixed: 'right',
      render: (_, row) => (
        <Space size={4} wrap>
          {admin && contactTab && (
            <Button type="link" size="small" onClick={() => setContactOwner(row.code)}>
              {t.contacts}
            </Button>
          )}
          {ownerTab && (
            <Button type="link" size="small" onClick={() => setSettingOwner(row)}>
              作业设置
            </Button>
          )}
          {admin && (
            <>
              <Button type="link" size="small" onClick={() => setEditing(row)}>
                {t.edit}
              </Button>
              <DisableMasterItemButton catalog={catalog} item={row} />
            </>
          )}
        </Space>
      ),
    },
  ];
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: spacing[16], minWidth: 0 }}>
      <Card>
        <Toolbar wrap>
          <Input.Search
            aria-label={businessCopy.masterDataCatalogTable1}
            placeholder={ownerTab ? '按名称或联系人搜索' : t.search}
            allowClear
            style={{ width: 260 }}
            defaultValue={query.keyword}
            onSearch={(value) => patch({ keyword: value })}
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
          {catalog === 'owners' && (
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
      <ProTable<MasterItem>
        rowKey="code"
        columns={columns}
        scroll={{ x: SCROLL_X[catalog] }}
        columnsState={{ persistenceKey: `p11-master-${catalog}`, persistenceType: 'localStorage' }}
        dataSource={error ? [] : data?.items}
        loading={isLoading}
        search={false}
        options={{ setting: true, reload: false, density: false, fullScreen: false }}
        pagination={{
          current: query.page,
          pageSize: query.pageSize,
          total: data?.total ?? 0,
          showSizeChanger: true,
          pageSizeOptions: MASTER_PAGE_SIZES,
          showTotal: (total) => `共 ${total} 条`,
          onChange: (page, pageSize) =>
            setQuery((previous) => ({ ...previous, page: pageSize === previous.pageSize ? page : 1, pageSize })),
        }}
        toolbar={{
          title: <SectionTitle title={CATALOG_LABELS[catalog]} />,
          actions: [
            ...(admin
              ? [
                  <Button
                    key="import"
                    disabled={!config.ready}
                    title={config.ready ? undefined : config.reason}
                    onClick={() => setImporting(true)}
                  >
                    {importCopy.entry[catalog]}
                  </Button>,
                ]
              : []),
            <Button key="export" loading={exporter.isPending} onClick={() => exporter.mutate(query)}>
              {t.exportCurrentView}
            </Button>,
            ...(admin
              ? [
                  <Toolbar key="new">
                    <NewItemButton onClick={() => setCreating(true)} />
                  </Toolbar>,
                ]
              : []),
          ],
        }}
        locale={{ emptyText: quality ? t.qualityEmpty : businessCopy.masterDataCatalogTable3 }}
      />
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
      {contactOwner && (
        <ContactDrawer
          owner={{ partyType: catalog === 'customers' ? 'customer' : 'owner', partyCode: contactOwner }}
          onClose={() => setContactOwner(null)}
        />
      )}
      {settingOwner && (
        <OwnerCapabilityDrawer
          owner={{ code: settingOwner.code, name: settingOwner.name }}
          onClose={() => setSettingOwner(null)}
        />
      )}
      {importing && <ImportDrawer kind={catalog} onClose={() => setImporting(false)} />}
    </div>
  );
}
