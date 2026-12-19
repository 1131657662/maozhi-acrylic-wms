import { useMemo, useState, type ReactNode } from 'react';
import { Drawer, Empty, Input, Skeleton, Table, Typography } from 'antd';
import { SearchOutlined } from '@ant-design/icons';
import type { PrintCatalogDataset, PrintCatalogField, PrintCatalogGroup } from '@wms/contracts';
import { RequestError } from '../../components/RequestError';
import { printCopy } from '../print/copy';
import { usePrintCatalog } from '../print/keys';

const copy = printCopy.dataCatalog;

function unitText(field: PrintCatalogField): string {
  if (!field.unit && !field.precision) return '—';
  const unit = field.unit ?? '—';
  return field.precision ? `${unit} · 精度 ${field.precision}` : unit;
}

function matches(field: PrintCatalogField, needle: string): boolean {
  if (!needle) return true;
  return [field.name, field.type, field.unit ?? '', field.description, field.example]
    .join(' ')
    .toLowerCase()
    .includes(needle);
}

function filterGroups(groups: readonly PrintCatalogGroup[], keyword: string): PrintCatalogGroup[] {
  const needle = keyword.trim().toLowerCase();
  if (!needle) return [...groups];
  const result: PrintCatalogGroup[] = [];
  for (const group of groups) {
    const groupMatches = group.name.toLowerCase().includes(needle);
    const datasets: PrintCatalogDataset[] = [];
    for (const dataset of group.datasets) {
      const datasetMatches =
        groupMatches || dataset.name.toLowerCase().includes(needle) || dataset.description.toLowerCase().includes(needle);
      const fields = datasetMatches ? [...dataset.fields] : dataset.fields.filter((field) => matches(field, needle));
      if (fields.length || datasetMatches) datasets.push({ ...dataset, fields });
    }
    if (datasets.length) result.push({ ...group, datasets });
  }
  return result;
}

function FieldTable({ fields }: { fields: readonly PrintCatalogField[] }) {
  return (
    <Table<PrintCatalogField>
      size="small"
      rowKey={(field) => `${field.name}-${field.type}-${field.description}`}
      pagination={false}
      dataSource={[...fields]}
      scroll={{ x: 640 }}
      columns={[
        { title: copy.columns.name, dataIndex: 'name', width: 150 },
        { title: copy.columns.type, dataIndex: 'type', width: 80 },
        { title: copy.columns.unit, width: 110, render: (_, field) => unitText(field) },
        { title: copy.columns.description, dataIndex: 'description', width: 200 },
        { title: copy.columns.example, dataIndex: 'example', width: 140 },
      ]}
    />
  );
}

function DrawerShell({ open, onClose, children }: { open: boolean; onClose: () => void; children: ReactNode }) {
  return (
    <Drawer
      title={printCopy.dataCatalog.title}
      open={open}
      onClose={onClose}
      size={760}
      destroyOnHidden
      data-testid="print-catalog-drawer"
      styles={{ wrapper: { maxWidth: '100vw' } }}
    >
      {children}
    </Drawer>
  );
}

export function CatalogDrawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  const query = usePrintCatalog(open);
  const [keyword, setKeyword] = useState('');
  const groups = useMemo(() => filterGroups(query.data?.groups ?? [], keyword), [query.data?.groups, keyword]);
  const empty = Boolean(query.data) && groups.length === 0;
  return (
    <DrawerShell open={open} onClose={onClose}>
      {query.isLoading && !query.data ? (
        <Skeleton active paragraph={{ rows: 6 }} />
      ) : query.error && !query.data ? (
        <RequestError error={query.error} title={copy.loadFailed} retry={() => void query.refetch()} />
      ) : (
        <>
          <div className="wms-print-catalog-toolbar">
            <Input
              aria-label={copy.searchLabel}
              placeholder={copy.searchPlaceholder}
              prefix={<SearchOutlined aria-hidden />}
              value={keyword}
              onChange={(event) => setKeyword(event.target.value)}
              allowClear
            />
            {query.data && (
              <Typography.Text type="secondary">{copy.contractVersion(query.data.contractVersion)}</Typography.Text>
            )}
          </div>
          <Typography.Paragraph type="secondary" className="wms-print-note">
            {copy.note}
          </Typography.Paragraph>
          {empty ? (
            <Empty description={copy.empty}>
              <Typography.Text type="secondary">{copy.emptyHint}</Typography.Text>
            </Empty>
          ) : (
            <div className="wms-print-catalog-groups">
              {groups.map((group) => (
                <section key={group.name} className="wms-print-catalog-group">
                  <Typography.Title level={5} style={{ marginTop: 0 }}>
                    {group.name}
                  </Typography.Title>
                  {group.datasets.map((dataset) => (
                    <div key={`${group.name}-${dataset.name}`} className="wms-print-catalog-dataset">
                      <div className="wms-print-catalog-dataset-head">
                        <Typography.Text strong>{dataset.name}</Typography.Text>
                        <Typography.Text type="secondary">{dataset.description}</Typography.Text>
                      </div>
                      <FieldTable fields={dataset.fields} />
                    </div>
                  ))}
                </section>
              ))}
            </div>
          )}
        </>
      )}
    </DrawerShell>
  );
}
