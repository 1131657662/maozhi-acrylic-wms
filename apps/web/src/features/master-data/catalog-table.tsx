import { useSubmitLock } from '../../components/form-protection/use-submit-lock';
import { businessCopy } from '../../business-copy';
import { RequestError } from '../../components/RequestError';
import { useState } from 'react';
import { ProTable, type ProColumns } from '@ant-design/pro-components';
import { Popconfirm, Space, Tag, Button, Input } from 'antd';
import {
  ownerPreferredMeasureModeOptions,
  ownerPreferredPickModeOptions,
  type MasterCatalog,
  type MasterItem,
} from '@wms/contracts';
import { MasterLabel } from './master-label';
import { useMasterItems } from './use-master-items';
import { useUpdateMasterItem } from './use-update-master-item';
import { ContactDrawer } from './contact-drawer';
import { masterCopy as t, MASTER_PAGE_SIZE, MASTER_PAGE_SIZES } from './copy';
import { ApiError } from '../../api/client';
import { z } from 'zod';
import { ItemEditor, NewItemButton } from './item-editor';
import { useIsAdmin } from '../auth/role-gate';
import { Card, SectionTitle, Toolbar } from '../../components/ui';
import { spacing } from '../../theme/design-tokens';
import {
  CustomFieldFilterDrawer,
  customFieldFilterValues,
  withCustomFieldFilters,
  type CustomFieldFilterInput,
  type CustomFieldFilterParams,
} from '../custom-fields/filters';
import { OwnerCapabilityDrawer } from './owner-capability';

type CatalogQuery = { page: number; pageSize: number; keyword: string } & CustomFieldFilterParams;

export function CatalogTable({ catalog }: { catalog: MasterCatalog }) {
  const admin = useIsAdmin();
  const [contactOwner, setContactOwner] = useState<string | null>(null);
  const [settingOwner, setSettingOwner] = useState<MasterItem | null>(null);
  const [editing, setEditing] = useState<MasterItem | null>(null);
  const [creating, setCreating] = useState(false);
  const [query, setQuery] = useState<CatalogQuery>({ page: 1, pageSize: MASTER_PAGE_SIZE, keyword: '' });
  const { data, isLoading, error, refetch } = useMasterItems(catalog, query);
  const ownerTab = catalog === 'owners' || catalog === 'suppliers';
  const customers = useMasterItems('customers', { page: 1, pageSize: 200, status: 'all' }, ownerTab);
  const customerNames = new Map((customers.data?.items ?? []).map((item) => [item.code, item.name]));
  const optionLabel = (options: readonly { value: string; label: string }[], value?: string | null) =>
    options.find((option) => option.value === value)?.label ?? '—';
  // P2-5：货主页签按自定义字段值筛选（客户/仓库/车辆等对象没有该能力，不显示入口）。
  const applyCustomFilters = (next: CustomFieldFilterInput) =>
    setQuery((previous) => ({ ...withCustomFieldFilters(previous, next), page: 1 }));
  const update = useUpdateMasterItem();
  const lock = useSubmitLock();
  const references =
    update.error instanceof ApiError
      ? z.object({ references: z.array(z.object({ documentNo: z.string() })) }).safeParse(update.error.data)
      : null;
  const columns: ProColumns<MasterItem>[] = [
    {
      title: t.name,
      dataIndex: 'name',
      render: (_, row) => <MasterLabel item={row} hideCode={ownerTab} />,
    },
    ...(ownerTab
      ? [
          {
            title: `${t.contact}/${t.phone}`,
            render: (_: unknown, row: MasterItem) => row.contact ?? row.phone ?? '—',
          },
          { title: t.address, render: (_: unknown, row: MasterItem) => row.address ?? '—' },
          {
            title: t.defaultCustomer,
            render: (_: unknown, row: MasterItem) =>
              row.defaultCustomerCode ? (customerNames.get(row.defaultCustomerCode) ?? row.defaultCustomerCode) : '—',
          },
          {
            title: t.preferredMeasureMode,
            render: (_: unknown, row: MasterItem) =>
              optionLabel(ownerPreferredMeasureModeOptions, row.preferredMeasureMode),
          },
          {
            title: t.preferredPickMode,
            render: (_: unknown, row: MasterItem) => optionLabel(ownerPreferredPickModeOptions, row.preferredPickMode),
          },
        ]
      : []),
    ...(catalog === 'products'
      ? [
          { title: t.source, render: (_: unknown, row: MasterItem) => t.origin[row.originKind ?? 'unknown'] },
          {
            title: t.eligibility,
            render: (_: unknown, row: MasterItem) => (row.inventoryEligible ? t.eligible : t.ineligible),
          },
        ]
      : []),
    {
      title: '状态',
      dataIndex: 'active',
      width: 100,
      render: (_, row) => (row.active ? <Tag color="success">启用</Tag> : <Tag>停用</Tag>),
    },
    {
      title: '操作',
      key: 'actions',
      valueType: 'option',
      width: ownerTab ? 300 : 180,
      render: (_, row) => (
        <Space>
          {admin && (catalog === 'customers' || catalog === 'owners') && (
            <Button type="link" onClick={() => setContactOwner(row.code)}>
              {t.contacts}
            </Button>
          )}
          {catalog === 'owners' && (
            <Button type="link" onClick={() => setSettingOwner(row)}>
              作业设置
            </Button>
          )}
          {admin && (
            <>
              <Button type="link" onClick={() => setEditing(row)}>
                编辑
              </Button>
              <Popconfirm
                title={`确认${row.active ? '停用' : '启用'} ${row.name}？`}
                okText={lock.text(t.confirm)}
                okButtonProps={lock.button}
                onConfirm={() =>
                  lock.run(async () => {
                    try {
                      await update.mutateAsync({ catalog, code: row.code, active: !row.active });
                    } catch {
                      /* RequestError retains the failure and related documents below. */
                    }
                  })
                }
              >
                <Button type="link" loading={update.isPending}>
                  {row.active ? '停用' : '启用'}
                </Button>
              </Popconfirm>
            </>
          )}
        </Space>
      ),
    },
  ];
  return (
    <div style={{ display: 'grid', gap: spacing[16], minWidth: 0 }}>
      <Card>
        <Toolbar>
          <Input.Search
            aria-label={businessCopy.masterDataCatalogTable1}
            placeholder={t.search}
            allowClear
            onSearch={(keyword) => setQuery({ ...query, keyword, page: 1 })}
          />
          {ownerTab && (
            <CustomFieldFilterDrawer
              objectType="owner"
              values={customFieldFilterValues(query)}
              onChange={applyCustomFilters}
            />
          )}
        </Toolbar>
      </Card>
      {error && (
        <RequestError type="error" error={error} action={<Button onClick={() => void refetch()}>重试</Button>} />
      )}
      {update.error && (
        <RequestError
          error={update.error}
          description={
            references?.success ? references.data.references.map((row) => row.documentNo).join('、') : undefined
          }
        />
      )}
      <ProTable<MasterItem>
        rowKey="code"
        columns={
          admin || ownerTab ? columns : columns.filter((column) => column.key !== 'actions')
        }
        dataSource={error ? [] : data?.items}
        loading={isLoading}
        search={false}
        options={false}
        pagination={{
          current: query.page,
          pageSize: query.pageSize,
          total: data?.total ?? 0,
          showSizeChanger: true,
          pageSizeOptions: MASTER_PAGE_SIZES,
          showTotal: (total) => `共 ${total} 条`,
          onChange: (page, pageSize) => setQuery({ ...query, page: pageSize === query.pageSize ? page : 1, pageSize }),
        }}
        toolbar={{
          title: <SectionTitle title={businessCopy.masterDataCatalogTable2} />,
          actions: admin
            ? [
                <Toolbar key="new">
                  <NewItemButton onClick={() => setCreating(true)} />
                </Toolbar>,
              ]
            : [],
        }}
        locale={{ emptyText: businessCopy.masterDataCatalogTable3 }}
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
    </div>
  );
}
