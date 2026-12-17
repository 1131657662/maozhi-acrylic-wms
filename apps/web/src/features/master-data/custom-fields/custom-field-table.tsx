import { useEffect, useMemo, useState, type Key, type ReactNode } from 'react';
import { ProTable, type ProColumns } from '@ant-design/pro-components';
import { Alert, Button, Input, Popconfirm, Select, Space, Tag, Typography, theme } from 'antd';
import { useSearchParams } from '@umijs/max';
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
import { OverflowText } from '../../../components/OverflowText';
import { useSubmitLock } from '../../../components/form-protection/use-submit-lock';
import { Card, Toolbar } from '../../../components/ui';
import { formatTime } from '../../../lib/format-time';
import { spacing } from '../../../theme/design-tokens';
import { MASTER_PAGE_SIZES } from '../copy';
import { rowActionLabel } from '../list-state';
import { useIsAdmin } from '../../auth/role-gate';
import { useConfigurationPageActions } from '../../configuration/page-actions';
import { customFieldCopy as copy } from './copy';
import { CustomFieldEditor } from './custom-field-editor';
import {
  customFieldDataFormat,
  customFieldDecimalDetail,
  customFieldObjectLabel,
  customFieldRuleLabels,
  customFieldUnitDetail,
} from './display';
import { useCustomFieldExport } from './use-custom-field-export';
import { useCustomFields, useUpdateCustomField } from './use-custom-fields';
import { canonicalCustomFieldSearch, hasCustomFieldFilters, pageOutOfRange, writeCustomFieldSearch } from './url-state';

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

function DetailItem({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div style={{ display: 'grid', gap: 2, minWidth: 0 }}>
      <Typography.Text type="secondary" style={{ fontSize: 12 }}>
        {label}
      </Typography.Text>
      <div style={{ minWidth: 0, overflowWrap: 'anywhere' }}>{children}</div>
    </div>
  );
}

/** 行详情（P23-17）：完整标签/键/格式/业务规则/下拉选项/说明/更新时间；不新增路由与抽屉。 */
function FieldDetail({ row }: { row: CustomFieldItem }) {
  const rules = customFieldRuleLabels(row);
  return (
    <div
      role="region"
      aria-label={copy.detailRegion(row.label)}
      style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
        gap: `${spacing[16]}px ${spacing[24]}px`,
        paddingBlock: spacing[8],
        paddingInline: spacing[8],
        minWidth: 0,
      }}
    >
      <DetailItem label={copy.detailFieldKey}>{row.fieldKey}</DetailItem>
      <DetailItem label={copy.detailLabel}>{row.label}</DetailItem>
      <DetailItem label={copy.detailObjectType}>{customFieldObjectLabel(row)}</DetailItem>
      <DetailItem label={copy.detailDataType}>{customFieldDataTypeLabels[row.dataType]}</DetailItem>
      <DetailItem label={copy.detailUnit}>{customFieldUnitDetail(row)}</DetailItem>
      <DetailItem label={copy.detailDecimalPlaces}>{customFieldDecimalDetail(row)}</DetailItem>
      <DetailItem label={copy.detailSortOrder}>{row.sortOrder}</DetailItem>
      <DetailItem label={copy.detailStatus}>{row.active ? copy.active : copy.disable}</DetailItem>
      <DetailItem label={copy.detailUpdatedAt}>{formatTime(row.updatedAt)}</DetailItem>
      <DetailItem label={copy.detailRules}>
        {`${rules.required} · ${rules.searchable} · ${rules.exportable}`}
      </DetailItem>
      <DetailItem label={copy.detailDescription}>{row.description || '—'}</DetailItem>
      <div style={{ gridColumn: '1 / -1', minWidth: 0 }}>
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
          {copy.detailOptions}
        </Typography.Text>
        <div style={{ marginTop: 2, minWidth: 0 }}>
          {row.dataType === 'select' && row.options.length > 0 ? (
            <Space size={4} wrap>
              {row.options.map((option) => (
                <Tag key={option} style={{ whiteSpace: 'normal', overflowWrap: 'anywhere' }}>
                  {option}
                </Tag>
              ))}
            </Space>
          ) : (
            <Typography.Text>{copy.detailEmpty}</Typography.Text>
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * 业务配置 · 字段配置（P2-3/P23-17/18 B）：
 * - URL 六参数白名单（objectType/dataType/status/keyword/page/pageSize）为唯一筛选状态源，非法值回退并清理；
 * - 7 列按业务含义合并（使用对象/标签与键/数据格式/业务规则/排序/状态/操作）+ 行详情（更新时间、完整枚举）；
 * - 空/错/加载/筛选/只读四态互斥；total 加载/失败不显示“共 0 条”；行/详情可访问名带业务名。
 */
export function CustomFieldTable({ active = true }: { active?: boolean }) {
  const admin = useIsAdmin();
  const { token } = theme.useToken();
  const [search, setSearch] = useSearchParams();
  const searchString = search.toString();
  const canonical = useMemo(() => canonicalCustomFieldSearch(new URLSearchParams(searchString)), [searchString]);
  const query = canonical.query;
  const [keywordDraft, setKeywordDraft] = useState(query.keyword);
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<CustomFieldItem | null>(null);
  const [expandedKeys, setExpandedKeys] = useState<Key[]>([]);
  const { data, isLoading, isFetching, error, refetch } = useCustomFields(query);
  const update = useUpdateCustomField();
  const exportList = useCustomFieldExport();
  const lock = useSubmitLock();
  const loading = isLoading;
  const failed = Boolean(error);
  const hasFilters = hasCustomFieldFilters(query);

  // 非法/非规范参数（或旧默认值残留）就地规范化并写回 URL（replace），避免反复请求非法查询。
  useEffect(() => {
    if (!canonical.changed) return;
    setSearch(canonical.params, { replace: true });
  }, [canonical, setSearch]);
  useEffect(() => {
    setKeywordDraft(query.keyword);
  }, [query.keyword]);
  // 合法但越界的页码（含 total=0 且 page>1）回退第 1 页并清理 URL。
  useEffect(() => {
    if (!data || !pageOutOfRange(query, data.total)) return;
    setSearch(writeCustomFieldSearch(new URLSearchParams(searchString), { ...query, page: 1 }), {
      replace: true,
    });
  }, [data, query, searchString, setSearch]);

  function patchFields(next: Partial<CustomFieldListQuery>) {
    const merged: CustomFieldListQuery = {
      ...query,
      ...next,
      ...(next.page === undefined ? { page: 1 } : null),
    };
    setSearch(writeCustomFieldSearch(new URLSearchParams(searchString), merged), { replace: true });
  }
  function clearFilters() {
    setKeywordDraft('');
    patchFields({
      objectType: undefined,
      dataType: undefined,
      status: 'all',
      keyword: '',
      page: 1,
    });
  }
  function toggleDetail(row: CustomFieldItem) {
    setExpandedKeys((current) =>
      current.includes(row.id) ? current.filter((key) => key !== row.id) : [...current, row.id],
    );
  }

  useConfigurationPageActions(
    active,
    () => (
      <>
        <Button
          key="export"
          onClick={() =>
            exportList.mutate({
              objectType: query.objectType,
              dataType: query.dataType,
              status: query.status,
              keyword: query.keyword,
            })
          }
          loading={exportList.isPending}
        >
          {copy.exportFields}
        </Button>
        {admin && (
          <Button key="new" type="primary" onClick={() => setCreating(true)}>
            {copy.newField}
          </Button>
        )}
      </>
    ),
    [active, admin, query.objectType, query.dataType, query.status, query.keyword, exportList.isPending],
  );

  const columns: ProColumns<CustomFieldItem>[] = [
    {
      title: copy.objectType,
      width: 96,
      render: (_, row) => customFieldObjectLabel(row),
    },
    {
      title: copy.labelAndKey,
      width: 180,
      render: (_, row) => (
        <div style={{ display: 'grid', gap: 2, minWidth: 0 }}>
          <OverflowText text={row.label}>
            <strong>{row.label}</strong>
          </OverflowText>
          <OverflowText text={row.fieldKey}>
            <Typography.Text type="secondary">{row.fieldKey}</Typography.Text>
          </OverflowText>
        </div>
      ),
    },
    {
      title: copy.dataFormat,
      width: 180,
      render: (_, row) => <Typography.Text>{customFieldDataFormat(row)}</Typography.Text>,
    },
    {
      title: copy.rules,
      width: 180,
      render: (_, row) => {
        const labels = customFieldRuleLabels(row);
        return (
          <Space size={4} wrap>
            <Tag color={row.required ? 'warning' : undefined}>{labels.required}</Tag>
            <Tag color={row.searchable ? 'processing' : undefined}>{labels.searchable}</Tag>
            <Tag color={row.exportable ? 'success' : undefined}>{labels.exportable}</Tag>
          </Space>
        );
      },
    },
    { title: copy.sortOrder, dataIndex: 'sortOrder', width: 58 },
    {
      title: copy.statusLabel,
      width: 68,
      render: (_, row) => (row.active ? <Tag color="success">{copy.active}</Tag> : <Tag>{copy.disable}</Tag>),
    },
    {
      title: copy.actions,
      key: 'actions',
      valueType: 'option',
      width: 190,
      render: (_, row) => {
        const expanded = expandedKeys.includes(row.id);
        return (
          <Space size={4} wrap>
            {admin && (
              <Button
                type="link"
                size="small"
                aria-label={rowActionLabel(copy.edit, row.label)}
                onClick={() => setEditing(row)}
              >
                {copy.edit}
              </Button>
            )}
            <Button
              type="link"
              size="small"
              aria-label={rowActionLabel(expanded ? copy.detailClose : copy.detail, row.label)}
              onClick={() => toggleDetail(row)}
            >
              {expanded ? copy.detailClose : copy.detail}
            </Button>
            {admin && (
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
                <Button
                  type="link"
                  size="small"
                  aria-label={rowActionLabel(row.active ? copy.disable : copy.enable, row.label)}
                  loading={update.isPending}
                >
                  {row.active ? copy.disable : copy.enable}
                </Button>
              </Popconfirm>
            )}
          </Space>
        );
      },
    },
  ];

  const emptyNode: ReactNode =
    loading || failed ? null : data && data.total === 0 ? (
      hasFilters ? (
        <div
          role="status"
          style={{ display: 'grid', gap: spacing[4], justifyItems: 'center', paddingBlock: spacing[8] }}
        >
          <span>{copy.filteredEmpty}</span>
          <Button type="link" size="small" onClick={clearFilters}>
            {copy.clearFilters}
          </Button>
        </div>
      ) : (
        <div
          role="status"
          style={{ display: 'grid', gap: spacing[4], justifyItems: 'center', paddingBlock: spacing[8] }}
        >
          <strong>{copy.emptyTitle}</strong>
          <span>{admin ? copy.emptyAdminHint : copy.emptyOperatorHint}</span>
          <span>{copy.emptyLockHint}</span>
        </div>
      )
    ) : undefined;
  const totalText = data && !failed && !loading ? `共 ${data.total} 条` : null;

  return (
    <div style={{ display: 'grid', gap: spacing[16], minWidth: 0 }}>
      <Card>
        <Toolbar wrap>
          <Input.Search
            aria-label={copy.keyword}
            placeholder={copy.keyword}
            allowClear
            style={{ width: 240 }}
            value={keywordDraft}
            onChange={(event) => {
              const next = event.target.value;
              setKeywordDraft(next);
              if (next === '' && query.keyword !== '') patchFields({ keyword: '', page: 1 });
            }}
            onSearch={(value) => patchFields({ keyword: value.trim(), page: 1 })}
          />
          <Select<CustomFieldObjectType>
            aria-label={copy.objectType}
            placeholder={copy.allObjectTypes}
            allowClear
            style={{ width: 150 }}
            value={query.objectType}
            options={OBJECT_TYPE_OPTIONS}
            onChange={(objectType) => patchFields({ objectType, page: 1 })}
          />
          <Select<CustomFieldDataType>
            aria-label={copy.dataType}
            placeholder={copy.allDataTypes}
            allowClear
            style={{ width: 140 }}
            value={query.dataType}
            options={DATA_TYPE_OPTIONS}
            onChange={(dataType) => patchFields({ dataType, page: 1 })}
          />
          <Select
            aria-label={copy.statusLabel}
            style={{ width: 130 }}
            value={query.status}
            options={STATUS_OPTIONS}
            onChange={(status) => patchFields({ status: status as CustomFieldListQuery['status'], page: 1 })}
          />
        </Toolbar>
      </Card>
      {!admin && <Alert type="info" showIcon title={copy.readOnly} />}
      {error && (
        <RequestError
          type="error"
          error={error}
          action={<Button onClick={() => void refetch()}>{copy.retry}</Button>}
        />
      )}
      {update.error && <RequestError error={update.error} />}
      {exportList.error && <RequestError error={exportList.error} />}
      <ProTable<CustomFieldItem>
        rowKey="id"
        columns={columns}
        dataSource={error ? [] : (data?.items ?? [])}
        loading={loading || isFetching}
        search={false}
        options={false}
        scroll={{ x: 952 }}
        expandable={{
          expandedRowRender: (row) => <FieldDetail row={row} />,
          expandedRowKeys: expandedKeys,
          showExpandColumn: false,
          rowExpandable: () => true,
        }}
        pagination={
          data && !error
            ? {
                current: query.page,
                pageSize: query.pageSize,
                total: data.total,
                showSizeChanger: true,
                pageSizeOptions: MASTER_PAGE_SIZES,
                showTotal: () => totalText ?? '',
                onChange: (page, pageSize) =>
                  patchFields(pageSize === query.pageSize ? { page } : { page: 1, pageSize }),
              }
            : false
        }
        locale={{ emptyText: emptyNode }}
      />
      <div
        style={{
          padding: `${spacing[16]}px ${spacing[16]}px`,
          borderRadius: token.borderRadiusLG,
          backgroundColor: token.colorFillAlter,
        }}
      >
        <Typography.Text strong>{copy.businessNoteTitle}</Typography.Text>
        <Typography.Paragraph type="secondary" style={{ margin: 0 }}>
          {copy.businessNote}
        </Typography.Paragraph>
      </div>
      {/* 仅 admin 可打开字段编辑器（非 admin 即使状态异常也不挂载编辑器/草稿钩子，t23 F-01）。 */}
      {(creating || editing) && admin && (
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
