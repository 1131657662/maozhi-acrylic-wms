import dayjs from 'dayjs';

export function draftKey(identity: string, kind: string, id = 'new') {
  return ['wms-form-draft', identity, kind, id].map(encodeURIComponent).join(':');
}
export function serializeValues(value: unknown): string {
  return JSON.stringify(normalize(value));
}
function normalize(value: unknown): unknown {
  if (dayjs.isDayjs(value)) return { dateValue: value.format('YYYY-MM-DD'), draftType: 'day' };
  if (Array.isArray(value)) return value.map(normalize);
  if (value && typeof value === 'object')
    return Object.fromEntries(
      Object.entries(value)
        .filter(([key, v]) => !['__proto__', 'constructor', 'prototype'].includes(key) && v !== undefined)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([k, v]) => [k, normalize(v)]),
    );
  return value === '' ? undefined : value;
}
export function parseValues(text: string): Record<string, unknown> {
  return JSON.parse(text, (key, value: unknown) => {
    if (['__proto__', 'constructor', 'prototype'].includes(key)) return undefined;
    if (value && typeof value === 'object' && 'draftType' in value && value.draftType === 'day' && 'dateValue' in value)
      return dayjs(String(value.dateValue));
    return value;
  }) as Record<string, unknown>;
}

/** R02：编辑草稿保存时绑定的单据基线（版本、摘要、行身份顺序与基线表单值）。 */
export interface FormDraftBase {
  revision: number;
  digest: string;
  lineIds: string[];
  /** 保存草稿时（离开该版本时）的规范化表单基线值，用于三方比较；不是当前编辑值。 */
  values: string;
}
/** R02：页面传入的当前单据基线（values 字段名统一为 baseValues）。 */
export interface FormDraftBaseInput {
  revision: number;
  digest: string;
  lineIds: string[];
  baseValues: string;
}
/** 草稿记录 v2：旧记录没有 base（unbound），仍可读取但不得自动恢复。 */
export interface FormDraftRecord {
  values: string;
  time: string;
  base?: FormDraftBase;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function readBase(value: unknown): FormDraftBase | undefined {
  if (!isPlainObject(value)) return undefined;
  const { revision, digest, lineIds, values } = value;
  if (typeof revision !== 'number' || !Number.isSafeInteger(revision) || revision < 0) return undefined;
  if (typeof digest !== 'string' || !digest) return undefined;
  if (!Array.isArray(lineIds) || !lineIds.every((id) => typeof id === 'string')) return undefined;
  if (typeof values !== 'string') return undefined;
  try {
    const parsed: unknown = parseValues(values);
    if (!isPlainObject(parsed)) return undefined;
  } catch {
    return undefined;
  }
  return { revision, digest, lineIds: [...lineIds], values };
}

export function readDraft(key: string): FormDraftRecord | null {
  try {
    const data: unknown = JSON.parse(localStorage.getItem(key) ?? 'null');
    if (
      !data ||
      typeof data !== 'object' ||
      !('values' in data) ||
      typeof data.values !== 'string' ||
      !('time' in data) ||
      typeof data.time !== 'string'
    )
      return null;
    const values: unknown = parseValues(data.values);
    if (!values || typeof values !== 'object' || Array.isArray(values)) return null;
    const base = 'base' in data ? readBase(data.base) : undefined;
    return base ? { values: data.values, time: data.time, base } : { values: data.values, time: data.time };
  } catch {
    return null;
  }
}
