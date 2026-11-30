import { Tag, Typography } from 'antd';
import type { CustomFieldItem, CustomFieldObjectType, CustomFieldsValue } from '@wms/contracts';
import { customFieldCopy } from './copy';
import {
  formatCustomFieldValue,
  hasCustomFieldValue,
  readonlyCustomFieldEntries,
  sortCustomFieldDefinitions,
} from './format';
import { useCustomFieldDefinitions } from './queries';
import './custom-fields.css';

function ValuesList({
  definitions,
  values,
  historyOnly = false,
}: {
  definitions: readonly CustomFieldItem[];
  values: CustomFieldsValue | null | undefined;
  historyOnly?: boolean;
}) {
  const entries = readonlyCustomFieldEntries(definitions, values).filter((entry) => !historyOnly || entry.inactive);
  if (!entries.length) return null;
  return (
    <dl className="custom-field-meta" data-testid="custom-field-values">
      {entries.map(({ definition, value, inactive }) => (
        <div key={definition.fieldKey}>
          <dt>
            {definition.label}
            {inactive && (
              <Tag className="custom-field-inactive" color="default">
                {customFieldCopy.inactiveTag}
              </Tag>
            )}
          </dt>
          <dd>{formatCustomFieldValue(definition, value)}</dd>
        </div>
      ))}
    </dl>
  );
}

/** 详情页「自定义字段」小节：启用字段全展示（空值「—」），停用字段只展示历史值。 */
export function CustomFieldReadonlySection({
  objectType,
  values,
}: {
  objectType: CustomFieldObjectType;
  values: CustomFieldsValue | null | undefined;
}) {
  const query = useCustomFieldDefinitions(objectType, false);
  if (!query.data) return null;
  const definitions = sortCustomFieldDefinitions(query.data.items);
  if (!readonlyCustomFieldEntries(definitions, values).length) return null;
  return (
    <section className="custom-field-section" data-testid="custom-field-section">
      <h2>{customFieldCopy.section}</h2>
      <ValuesList definitions={definitions} values={values} />
    </section>
  );
}

/** 明细行展开区：只列该行有意义的字段（停用字段只在有历史值时出现）。 */
export function CustomFieldReadonlyList({
  objectType,
  values,
  definitions: provided,
}: {
  objectType: CustomFieldObjectType;
  values: CustomFieldsValue | null | undefined;
  definitions?: readonly CustomFieldItem[];
}) {
  const query = useCustomFieldDefinitions(objectType, false);
  const definitions = provided ?? query.data?.items ?? [];
  if (!definitions.length) return null;
  return <ValuesList definitions={definitions} values={values} />;
}

/** 抽屉编辑态的停用字段历史值：只读、不提交；没有历史值时整块不出现。 */export function CustomFieldHistory({
  objectType,
  values,
}: {
  objectType: CustomFieldObjectType;
  values: CustomFieldsValue | null | undefined;
}) {
  const query = useCustomFieldDefinitions(objectType, false);
  if (!query.data) return null;
  const definitions = sortCustomFieldDefinitions(query.data.items);
  const entries = readonlyCustomFieldEntries(definitions, values).filter((entry) => entry.inactive);
  if (!entries.length) return null;
  return (
    <div className="custom-field-history">
      <Typography.Title level={5}>{customFieldCopy.history}</Typography.Title>
      <Typography.Text type="secondary">{customFieldCopy.historyHint}</Typography.Text>
      <ValuesList definitions={definitions} values={values} historyOnly />
    </div>
  );
}

export interface CustomFieldLineEntry {
  key: string;
  label: string;
  values: CustomFieldsValue | null | undefined;
}

/**
 * 明细行的「自定义字段」小节：只列有值的行（含停用字段的历史值），
 * 不塞进明细表格，避免改表格列结构；行内按 sort_order 展示。
 */
export function CustomFieldLineValues({
  objectType,
  lines,
}: {
  objectType: CustomFieldObjectType;
  lines: readonly CustomFieldLineEntry[];
}) {
  const query = useCustomFieldDefinitions(objectType, false);
  if (!query.data) return null;
  const definitions = sortCustomFieldDefinitions(query.data.items);
  if (!definitions.length) return null;
  const matched = lines.filter((line) => hasCustomFieldValue(definitions, line.values));
  if (!matched.length) return null;
  return (
    <div className="custom-field-line-values">
      <h3>{customFieldCopy.lineSection}</h3>
      {matched.map((line) => (
        <div key={line.key} className="custom-field-line-value">
          <h4>{line.label}</h4>
          <ValuesList definitions={definitions} values={line.values} />
        </div>
      ))}
    </div>
  );
}
