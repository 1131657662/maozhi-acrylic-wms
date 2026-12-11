import { useSubmitLock } from '../../components/form-protection/use-submit-lock';
import { notifyError } from '../../api/error-events';
import { RequestError } from '../../components/RequestError';
import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button, Input, Popconfirm, Select, Space, Tag } from 'antd';
import { ProTable } from '@ant-design/pro-components';
import type { Vehicle } from '@wms/contracts';
import { vehicleKeys } from './vehicle-keys';
import { useUpdateVehicle } from './use-update-vehicle';
import { VehicleEditor } from './vehicle-editor';
import { masterCopy as t, MASTER_PAGE_SIZE, MASTER_PAGE_SIZES } from './copy';
import { Card, SectionTitle, Toolbar } from '../../components/ui';
import { spacing } from '../../theme/design-tokens';
import { useIsAdmin } from '../auth/role-gate';
import { useMasterExport } from './use-master-export';
import { useMasterConfigReadiness } from './dictionaries/readiness';
import { ImportDrawer } from './import/import-drawer';
import { importCopy } from './import/copy';

/** 车辆页签（P11）：车牌即标识；默认列 车牌/司机/电话/来源/状态/操作。 */
export function VehicleTable({ keyword }: { keyword?: string }) {
  const admin = useIsAdmin();
  const config = useMasterConfigReadiness();
  const [query, setQuery] = useState<{
    page: number;
    pageSize: number;
    keyword: string;
    status: 'all' | 'active' | 'inactive';
  }>({ page: 1, pageSize: MASTER_PAGE_SIZE, keyword: keyword ?? '', status: 'all' });
  const [editor, setEditor] = useState<{ item: Vehicle | null } | null>(null);
  const [importing, setImporting] = useState(false);
  const { data: vehicles, isLoading: loading, error, refetch } = useQuery(vehicleKeys.list(query));
  const update = useUpdateVehicle();
  const exporter = useMasterExport('vehicles', '车辆');
  const lock = useSubmitLock();
  useEffect(() => {
    if (keyword) setQuery((previous) => ({ ...previous, keyword, page: 1 }));
  }, [keyword]);
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: spacing[16], minWidth: 0 }}>
      <Card>
        <Toolbar wrap>
          <Input.Search
            aria-label={t.plate}
            placeholder={t.plate}
            allowClear
            style={{ width: 260 }}
            defaultValue={query.keyword}
            onSearch={(value) => setQuery({ ...query, keyword: value, page: 1 })}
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
      <ProTable<Vehicle>
        rowKey="id"
        dataSource={vehicles?.items}
        loading={loading}
        search={false}
        options={{ setting: true, reload: false, density: false, fullScreen: false }}
        columnsState={{ persistenceKey: 'p11-master-vehicles', persistenceType: 'localStorage' }}
        scroll={{ x: 810 }}
        toolbar={{
          title: <SectionTitle title={t.vehicles} />,
          actions: [
            ...(admin
              ? [
                  <Button
                    key="import"
                    disabled={!config.ready}
                    title={config.ready ? undefined : config.reason}
                    onClick={() => setImporting(true)}
                  >
                    {importCopy.entry.vehicles}
                  </Button>,
                ]
              : []),
            <Button key="export" loading={exporter.isPending} onClick={() => exporter.mutate(query)}>
              {t.exportCurrentView}
            </Button>,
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
          showTotal: (total) => `共 ${total} 条`,
          onChange: (page, pageSize) => setQuery({ ...query, page, pageSize }),
        }}
        columns={[
          { title: t.plate, dataIndex: 'plate', width: 160 },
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
                  render: (_: unknown, row: Vehicle) => (
                    <Space size={4}>
                      <Button type="link" size="small" onClick={() => setEditor({ item: row })}>
                        {t.edit}
                      </Button>
                      <Popconfirm
                        title={row.active ? t.confirmDisable : t.confirmEnable}
                        okText={lock.text(t.confirm)}
                        okButtonProps={lock.button}
                        onConfirm={() =>
                          lock.run(async () => {
                            try {
                              await update.mutateAsync({ id: row.id, active: !row.active });
                            } catch (error) {
                              notifyError(error);
                            }
                          })
                        }
                      >
                        <Button type="link" size="small">
                          {row.active ? t.inactive : t.active}
                        </Button>
                      </Popconfirm>
                    </Space>
                  ),
                },
              ]
            : []),
        ]}
      />
      {editor && <VehicleEditor editing={editor.item} onClose={() => setEditor(null)} />}
      {importing && <ImportDrawer kind="vehicles" onClose={() => setImporting(false)} />}
    </div>
  );
}
