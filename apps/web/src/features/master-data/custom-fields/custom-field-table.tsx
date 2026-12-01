import { useState } from 'react';
import { ProTable, type ProColumns } from '@ant-design/pro-components';
import { Button, Input, Popconfirm, Select, Space, Tag } from 'antd';
import {
  customFieldDataTypeLabels,
  customFieldDataTypes,
  customFieldObjectTypeLabels,
  customFieldObjectTypes,
  type CustomFieldDataType,
  type CustomFieldItem,
  type CustomFieldListQuery,
  type CustomFieldObjectType,
} from '@wms/contracts';
import { RequestError } from '../../../components/RequestError';
import { useSubmitLock } from '../../../components/form-protection/use-submit-lock';
import { Card, SectionTitle, Toolbar } from '../../../components/ui';
import { formatTime } from '../../../lib/format-time';
import { spacing } from '../../../theme/design-tokens';
import { masterCopy as t, MASTER_PAGE_SIZE, MASTER_PAGE_SIZES } from '../copy';
import { useIsAdmin } from '../../auth/role-gate';
import { customFieldCopy as copy } from './copy';
import { CustomFieldEditor } from './custom-field-editor';
import { useCustomFieldExport } from './use-custom-field-export';
import { useCustomFields, useUpdateCustomField } from './use-custom-fields';

type CustomFieldQuery = Partial<CustomFieldListQuery>;
const STATUS_OPTIONS = [
  { value: 'all', label: copy.allStatus },
  { value: 'active', label: copy.statusActive },
  { value: 'inactive', label: copy.statusInactive },
];
const OBJECT_TYPE_OPTIONS = customFieldObjectTypes.map((value) => ({
  value,
  label: customFieldObjectTypeLabels[value],
}));
const DATA_TYPE_OPTIONS = customFieldDataTypes.map((value) => ({
  value,
  label: customFieldDataTypeLabels[value],
}));

/**
 * 基础资料第 7 页签「字段配置」（P2-3）：维护 7 类对象的字段定义。
 * 只保存定义；字段值落库、动态表单、搜索索引与回填属 P2-4/P2-5。
 */
export function CustomFieldTable() {
  const admin = useIsAdmin();
  const [query, setQuery] = useState<CustomFieldQuery>({
    page: 1,
    pageSize: MASTER_PAGE_SIZE,
    status: 'all',
    keyword: '',
  });
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<CustomFieldItem | null>(null);
  const { data, isLoading, error, refetch } = useCustomFields(query);
  const update = useUpdateCustomField();
  const exportList = useCustomFieldExport();
  const lock = useSubmitLock();
  const patch = (next: CustomFieldQuery) => setQuery((previous) => ({ ...previous, ...next, page: 1 }));
  const columns: ProColumns<CustomFieldItem>[] = [
    {
      title: copy.objectType,
      width: 110,
      render: (_, row) => customFieldObjectTypeLabels[row.objectType],
    },
    { title: copy.label, dataIndex: 'label', width: 150 },
    { title: copy.fieldKey, dataIndex: 'fieldKey', width: 140 },
    {
      title: copy.dataType,
      width: 100,
      render: (_, row) => customFieldDataTypeLabels[row.dataType],
    },
    { title: copy.unit, width: 80, render: (_, row) => row.unit ?? '—' },
    { title: copy.decimalPlaces, width: 80, render: (_, row) => (row.decimalPlaces === null ? '—' : row.decimalPlaces) },
    { title: copy.required, width: 80, render: (_, row) => (row.required ? copy.yes : copy.no) },
    { title: copy.searchable, width: 90, render: (_, row) => (row.searchable ? copy.yes : copy.no) },
    { title: copy.exportable, width: 90, render: (_, row) => (row.exportable ? copy.yes : copy.no) },
    { title: copy.sortOrder, width: 70, render: (_, row) => row.sortOrder },
    {
      title: copy.statusLabel,
      width: 80,
      render: (_, row) => (row.active ? <Tag color="success">{t.active}</Tag> : <Tag>{t.inactive}</Tag>),
    },
    { title: copy.updatedAt, width: 160, render: (_, row) => formatTime(row.updatedAt) },
    {
      title: copy.actions,
      key: 'actions',
      valueType: 'option',
      width: 130,
      render: (_, row) => (
        <Space>
          <Button type="link" onClick={() => setEditing(row)}>
            {copy.edit}
          </Button>
          <Popconfirm
            title={row.active ? copy.confirmDisable : copy.confirmEnable}
            description={row.active ? copy.disableHint : undefined}
            okText={lock.text(copy.confirm)}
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
            <Button type="link" loading={update.isPending}>
              {row.active ? copy.disable : copy.enable}
            </Button>
          </Popconfirm>
        </Space>
      ),
    },
  ];
  return (
    <div style={{ display: 'grid', gap: spacing[16], minWidth: 0 }}>
      <Card>
        <Toolbar wrap>
          <Input.Search
            aria-label={copy.keyword}
            placeholder={copy.keyword}
            allowClear
            style={{ width: 240 }}
            onSearch={(keyword) => patch({ keyword })}
          />
          <Select<CustomFieldObjectType>
            aria-label={copy.objectType}
            placeholder={copy.allObjectTypes}
            allowClear
            style={{ width: 150 }}
            value={query.objectType}
            options={OBJECT_TYPE_OPTIONS}
            onChange={(objectType) => patch({ objectType })}
          />
          <Select<CustomFieldDataType>
            aria-label={copy.dataType}
            placeholder={copy.allDataTypes}
            allowClear
            style={{ width: 140 }}
            value={query.dataType}
            options={DATA_TYPE_OPTIONS}
            onChange={(dataType) => patch({ dataType })}
          />
          <Select
            aria-label={copy.statusLabel}
            style={{ width: 130 }}
            value={query.status ?? 'all'}
            options={STATUS_OPTIONS}
            onChange={(status) => patch({ status: status as CustomFieldListQuery['status'] })}
          />
        </Toolbar>
      </Card>
      {error && (
        <RequestError type="error" error={error} action={<Button onClick={() => void refetch()}>{copy.retry}</Button>} />
      )}
      {update.error && <RequestError error={update.error} />}
      {exportList.error && <RequestError error={exportList.error} />}
      <ProTable<CustomFieldItem>
        rowKey="id"
        columns={admin ? columns : columns.filter((column) => column.key !== 'actions')}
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
          onChange: (page, pageSize) =>
            setQuery((previous) => ({ ...previous, page: pageSize === previous.pageSize ? page : 1, pageSize })),
        }}
        toolbar={{
          title: <SectionTitle title={copy.tab} />,
          actions: [
            <Button key="export" onClick={() => exportList.mutate(query)} loading={exportList.isPending}>
              {copy.exportFields}
            </Button>,
            ...(admin
              ? [
                  <Button key="new" type="primary" onClick={() => setCreating(true)}>
                    {copy.newField}
                  </Button>,
                ]
              : []),
          ],
        }}
        locale={{ emptyText: copy.empty }}
      />
      {(creating || editing) && (
        <CustomFieldEditor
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
    </div>
  );
}
