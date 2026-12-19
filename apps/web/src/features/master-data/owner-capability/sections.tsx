import { Button, Checkbox, InputNumber, Select, Space, Switch, Table, Tag, Tooltip, Typography } from 'antd';
import { ArrowDownOutlined, ArrowUpOutlined, DeleteOutlined } from '@ant-design/icons';
import {
  productIdentityFieldKeys,
  productStructuredSearchFieldKeys,
  type CustomFieldItem,
  type LineMeasureMode,
  type ProductBuiltinFieldKey,
} from '@wms/contracts';
import { HintIconButton } from '../../../components/HintIconButton';
import { MasterSelect } from '../select';
import { MAX_SEARCH_RESULT_FIELDS, measureModeOptions } from './options';
import { ownerCapabilityCopy as copy } from './copy';
import type { CapabilityDraft, CapabilityFieldDraft } from './model';

type Patch = (change: (draft: CapabilityDraft) => CapabilityDraft) => void;

interface FieldProps {
  draft: CapabilityDraft;
  definitions: readonly CustomFieldItem[];
  editable: boolean;
  patch: Patch;
}

function fieldFlagDisabled(
  field: CapabilityFieldDraft,
  key: 'visible' | 'required' | 'searchable' | 'exportable',
  definitions: readonly CustomFieldItem[],
) {
  if (key === 'visible' || key === 'required')
    return productIdentityFieldKeys.includes(field.fieldKey as ProductBuiltinFieldKey);
  if (!field.builtin) {
    const definition = definitions.find((item) => `cf:${item.fieldKey}` === field.fieldKey);
    if (!definition) return true;
    return key === 'searchable' ? !definition.searchable : !definition.exportable;
  }
  return key === 'searchable' && !productStructuredSearchFieldKeys.includes(field.fieldKey as ProductBuiltinFieldKey);
}

export function FieldSection({ draft, definitions, editable, patch }: FieldProps) {
  const update = (fieldKey: string, change: Partial<CapabilityFieldDraft>) =>
    patch((current) => ({
      ...current,
      fields: current.fields.map((field) => (field.fieldKey === fieldKey ? { ...field, ...change } : field)),
    }));
  return (
    <Table<CapabilityFieldDraft>
      rowKey="fieldKey"
      size="small"
      pagination={false}
      dataSource={draft.fields}
      scroll={{ x: 760 }}
      columns={[
        {
          title: copy.fieldLabel,
          dataIndex: 'label',
          width: 200,
          render: (_, field) => (
            <Space size={4}>
              <span>{field.label}</span>
              <Tag>{field.builtin ? copy.builtin : copy.custom}</Tag>
            </Space>
          ),
        },
        ...(['visible', 'required', 'searchable', 'exportable'] as const).map((key) => ({
          title: copy[key],
          key,
          width: 84,
          align: 'center' as const,
          render: (_: unknown, field: CapabilityFieldDraft) => {
            const disabled = !editable || fieldFlagDisabled(field, key, definitions);
            return (
              <Checkbox
                aria-label={`${field.label} · ${copy[key]}`}
                checked={field[key]}
                disabled={disabled}
                onChange={(event) => update(field.fieldKey, { [key]: event.target.checked })}
              />
            );
          },
        })),
        {
          title: copy.order,
          key: 'order',
          width: 110,
          render: (_: unknown, field: CapabilityFieldDraft, index: number) => (
            <Space size={4}>
              <Tooltip title={copy.moveUp}>
                <Button
                  type="text"
                  size="small"
                  aria-label={`${field.label} · ${copy.moveUp}`}
                  icon={<ArrowUpOutlined />}
                  disabled={!editable || index === 0}
                  onClick={() =>
                    patch((current) => ({ ...current, fields: moveFieldLocal(current.fields, index, -1) }))
                  }
                />
              </Tooltip>
              <Tooltip title={copy.moveDown}>
                <Button
                  type="text"
                  size="small"
                  aria-label={`${field.label} · ${copy.moveDown}`}
                  icon={<ArrowDownOutlined />}
                  disabled={!editable || index === draft.fields.length - 1}
                  onClick={() =>
                    patch((current) => ({ ...current, fields: moveFieldLocal(current.fields, index, 1) }))
                  }
                />
              </Tooltip>
            </Space>
          ),
        },
      ]}
    />
  );
}

function moveFieldLocal(fields: CapabilityFieldDraft[], index: number, direction: -1 | 1) {
  const target = index + direction;
  if (target < 0 || target >= fields.length) return fields;
  const next = [...fields];
  [next[index], next[target]] = [next[target]!, next[index]!];
  return next.map((field, position) => ({ ...field, sortOrder: (position + 1) * 10 }));
}

export function SearchSection({ draft, editable, patch }: Omit<FieldProps, 'definitions'>) {
  const options = draft.fields
    .filter((field) => field.visible && field.fieldKey !== 'name')
    .map((field) => ({ label: field.label, value: field.fieldKey }));
  return (
    <Space orientation="vertical" size={8} style={{ width: '100%' }}>
      <Typography.Text type="secondary">{copy.searchHint}</Typography.Text>
      <Space wrap>
        <Tag color="processing">品名（固定第一）</Tag>
        <Select
          aria-label={copy.searchField}
          mode="multiple"
          disabled={!editable}
          value={draft.resultFields.filter((key) => key !== 'name')}
          options={options}
          placeholder={copy.searchField}
          style={{ minWidth: 320 }}
          maxTagCount="responsive"
          onChange={(values) =>
            patch((current) => ({
              ...current,
              resultFields: ['name', ...values.filter((key) => key !== 'name')].slice(0, MAX_SEARCH_RESULT_FIELDS),
            }))
          }
        />
      </Space>
    </Space>
  );
}

export function MeasureSection({
  draft,
  ownerCode,
  editable,
  patch,
}: Omit<FieldProps, 'definitions'> & { ownerCode: string }) {
  const updateOverride = (index: number, change: Partial<CapabilityDraft['productOverrides'][number]>) =>
    patch((current) => ({
      ...current,
      productOverrides: current.productOverrides.map((override, position) =>
        position === index ? { ...override, ...change } : override,
      ),
    }));
  return (
    <Space orientation="vertical" size={12} style={{ width: '100%' }}>
      <Typography.Text type="secondary">{copy.measureHint}</Typography.Text>
      <Space size={16} wrap>
        <label>
          <div>{copy.defaultMode}</div>
          <Select<LineMeasureMode | 'none'>
            aria-label={copy.defaultMode}
            disabled={!editable}
            style={{ width: 220 }}
            value={draft.defaultMode ?? 'none'}
            options={[{ label: copy.noDefault, value: 'none' }, ...measureModeOptions]}
            onChange={(value) =>
              patch((current) => ({ ...current, defaultMode: value === 'none' ? null : value }))
            }
          />
        </label>
        <div>
          <div>{copy.allowedModes}</div>
          <Checkbox.Group
            aria-label={copy.allowedModes}
            disabled={!editable}
            value={draft.allowedModes}
            options={measureModeOptions}
            onChange={(values) => {
              if (!values.length) return;
              patch((current) => {
                const allowed = values as LineMeasureMode[];
                return {
                  ...current,
                  allowedModes: allowed,
                  defaultMode: current.defaultMode && allowed.includes(current.defaultMode) ? current.defaultMode : null,
                  productOverrides: current.productOverrides.map((override) => ({
                    ...override,
                    allowedModes: override.allowedModes.filter((mode) => allowed.includes(mode)),
                    defaultMode:
                      override.defaultMode && allowed.includes(override.defaultMode) ? override.defaultMode : null,
                  })),
                };
              });
            }}
          />
        </div>
      </Space>
      <Space style={{ width: '100%', justifyContent: 'space-between' }}>
        <div>
          <strong>{copy.productOverrides}</strong>
          <Typography.Text type="secondary">{copy.overrideHint}</Typography.Text>
        </div>
        <Button
          disabled={!editable}
          onClick={() =>
            patch((current) => ({
              ...current,
              productOverrides: [
                ...current.productOverrides,
                { productId: '', defaultMode: null, allowedModes: [...current.allowedModes] },
              ],
            }))
          }
        >
          {copy.addOverride}
        </Button>
      </Space>
      <Table<CapabilityDraft['productOverrides'][number]>
        rowKey={(row, index) => row.productId || `new-${index}`}
        size="small"
        pagination={false}
        dataSource={draft.productOverrides}
        locale={{ emptyText: copy.overrideHint }}
        scroll={{ x: 640 }}
        columns={[
          {
            title: copy.overrideProduct,
            width: 260,
            render: (_, override, index) => (
              <MasterSelect
                catalog="products"
                owner={[ownerCode]}
                disabled={!editable}
                valueField="id"
                value={override.productId || undefined}
                onChange={(value) => updateOverride(index, { productId: value ?? '' })}
              />
            ),
          },
          {
            title: copy.overrideDefault,
            width: 180,
            render: (_, override, index) => (
              <Select<LineMeasureMode | 'none'>
                aria-label={copy.overrideDefault}
                disabled={!editable}
                style={{ width: 150 }}
                value={override.defaultMode ?? 'none'}
                options={[{ label: copy.noDefault, value: 'none' }, ...measureModeOptions]}
                onChange={(value) => updateOverride(index, { defaultMode: value === 'none' ? null : value })}
              />
            ),
          },
          {
            title: copy.overrideAllowed,
            render: (_, override, index) => (
              <Checkbox.Group
                aria-label={copy.overrideAllowed}
                disabled={!editable}
                value={override.allowedModes}
                options={measureModeOptions.filter((option) => draft.allowedModes.includes(option.value))}
                onChange={(values) => {
                  if (!values.length) return;
                  updateOverride(index, { allowedModes: values as LineMeasureMode[] });
                }}
              />
            ),
          },
          {
            title: '',
            width: 70,
            render: (_, _override, index) => (
              <HintIconButton
                type="text"
                aria-label={copy.removeOverride}
                icon={<DeleteOutlined />}
                disabled={!editable}
                onClick={() =>
                  patch((current) => ({
                    ...current,
                    productOverrides: current.productOverrides.filter((_, position) => position !== index),
                  }))
                }
              />
            ),
          },
        ]}
      />
    </Space>
  );
}

export function SiteSection({ draft, editable, patch }: Omit<FieldProps, 'definitions'>) {
  return (
    <Space orientation="vertical" size={8}>
      <Typography.Text type="secondary">{copy.siteHint}</Typography.Text>
      <label>
        <div>{copy.defaultPickMode}</div>
        <Select<'scan' | 'manual' | 'none'>
          aria-label={copy.defaultPickMode}
          disabled={!editable}
          style={{ width: 220 }}
          value={draft.defaultPickMode ?? 'none'}
          options={[
            { label: copy.noDefault, value: 'none' },
            { label: copy.pickScan, value: 'scan' },
            { label: copy.pickManual, value: 'manual' },
          ]}
          onChange={(value) =>
            patch((current) => ({ ...current, defaultPickMode: value === 'none' ? null : value }))
          }
        />
      </label>
    </Space>
  );
}

const columnOptions = Array.from({ length: 8 }, (_, index) => ({ label: String(index + 1), value: index + 1 }));

export function CatalogSection({ draft, editable, patch }: Omit<FieldProps, 'definitions'>) {
  const columns = draft.catalog.columns;
  const setColumns = (change: Partial<typeof columns>) =>
    patch((current) => ({
      ...current,
      catalog: { ...current.catalog, columns: { ...current.catalog.columns, ...change } },
    }));
  return (
    <Space orientation="vertical" size={12} style={{ width: '100%' }}>
      <Typography.Text type="secondary">{copy.catalogHint}</Typography.Text>
      <Space size={8}>
        <Switch
          aria-label={copy.catalogEnabled}
          checked={draft.catalog.enabled}
          disabled={!editable}
          onChange={(checked) =>
            patch((current) => ({ ...current, catalog: { ...current.catalog, enabled: checked } }))
          }
        />
        <span>{copy.catalogEnabled}</span>
      </Space>
      <Space size={16} wrap>
        <ReadonlyField label={copy.catalogFormat} value={copy.catalogFormatValue} />
        <ReadonlyField label={copy.barcodeMode} value={copy.barcodeModeValue} />
        <label>
          <div>{copy.weightUnit}</div>
          <Select
            aria-label={copy.weightUnit}
            disabled={!editable}
            style={{ width: 140 }}
            value={draft.catalog.weightUnit}
            options={[
              { label: 'kg（千克）', value: 'kg' },
              { label: 'g（克）', value: 'g' },
              { label: 't（吨）', value: 't' },
            ]}
            onChange={(value) =>
              patch((current) => ({ ...current, catalog: { ...current.catalog, weightUnit: value } }))
            }
          />
        </label>
      </Space>
      <Space size={16} wrap>
        {([
          [copy.columnSpec, 'spec'],
          [copy.columnBarcode, 'barcode'],
          [copy.columnWeight, 'weight'],
        ] as const).map(([label, key]) => (
          <label key={key}>
            <div>{label}</div>
            <Select
              aria-label={label}
              disabled={!editable}
              style={{ width: 120 }}
              value={columns[key]}
              options={columnOptions}
              onChange={(value) => setColumns({ [key]: value })}
            />
          </label>
        ))}
        <label>
          <div>{copy.columnProductCode}</div>
          <Space size={4}>
            <Switch
              aria-label={`${copy.columnProductCode}开关`}
              checked={columns.productCode !== null}
              disabled={!editable}
              onChange={(checked) => setColumns({ productCode: checked ? 4 : null })}
            />
            {columns.productCode !== null ? (
              <InputNumber
                aria-label={copy.columnProductCode}
                min={1}
                max={8}
                precision={0}
                disabled={!editable}
                value={columns.productCode}
                onChange={(value) => setColumns({ productCode: typeof value === 'number' ? value : null })}
              />
            ) : (
              <Typography.Text type="secondary">{copy.columnEmpty}</Typography.Text>
            )}
          </Space>
        </label>
      </Space>
      <Typography.Text type="secondary">{copy.columnRange}</Typography.Text>
    </Space>
  );
}

function ReadonlyField({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div>{label}</div>
      <strong>{value}</strong>
    </div>
  );
}
