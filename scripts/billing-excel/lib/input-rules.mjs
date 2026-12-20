import { fail } from './errors.mjs';
import { isFixedString } from './fixed.mjs';
import { SCHEMA_VERSION, TEMPLATE_KEY, TEMPLATE_VERSION } from './constants.mjs';

const SAFE_INVOICE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
const SAFE_VERSION = /^[A-Za-z0-9][A-Za-z0-9._-]{0,15}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const CONTROL = /[\u0000-\u001f\u007f]/;

export function assertObject(value, path) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail('SHAPE', `${path} 必须是对象`);
}

export function assertKeys(value, allowed, path) {
  assertObject(value, path);
  for (const key of Object.keys(value)) {
    if (!allowed.includes(key)) fail('UNKNOWN_FIELD', `${path} 含未允许字段 ${key}（内部字段不得进入公开输出）`);
  }
}

export function text(value, path, options = {}) {
  const { optional = false, max = 160, pattern = null } = options;
  if (optional && (value === undefined || value === null)) return;
  if (typeof value !== 'string' || value.length === 0 || value.length > max || value !== value.trim()) {
    fail('TEXT', `${path} 必须是长度 1..${max} 的已裁剪字符串`);
  }
  if (CONTROL.test(value) || /^[=+@]/.test(value)) fail('TEXT_UNSAFE', `${path} 含控制字符或以公式/敏感前导符开头`);
  if (pattern && !pattern.test(value)) fail('TEXT_FORMAT', `${path} 格式不符合模板版本约定`);
}

export function optionalNote(value, path) {
  if (value === undefined) return;
  if (typeof value !== 'string' || value.length > 300 || CONTROL.test(value) || /^[=+@]/.test(value)) {
    fail('NOTE', `${path} 必须是单行、无公式前导符且不超过 300 字的字符串`);
  }
}

export function invoiceNo(value, path) {
  text(value, path, { max: 64, pattern: SAFE_INVOICE });
}

export function versionLabel(value, path) {
  text(value, path, { max: 16, pattern: SAFE_VERSION });
}

export function monthString(value, path) {
  text(value, path, { max: 7, pattern: MONTH });
}

function validDay(value) {
  if (!DATE.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const probe = new Date(Date.UTC(year, month - 1, day));
  return probe.getUTCFullYear() === year && probe.getUTCMonth() === month - 1 && probe.getUTCDate() === day;
}

export function dateString(value, path, monthPrefix = null) {
  text(value, path, { max: 10, pattern: DATE });
  if (!validDay(value)) fail('DATE', `${path} 不是有效公历日期`);
  if (monthPrefix && !value.startsWith(`${monthPrefix}-`)) fail('DATE_PERIOD', `${path} 不在分组账期 ${monthPrefix} 内`);
}

export function fixedValue(value, scale, path, signed = false) {
  if (!isFixedString(value, scale, signed)) {
    fail('DECIMAL_FORMAT', `${path} 必须是${signed ? '可带负号' : '非负'}的 ${scale} 位定点字符串`);
  }
}

export function integerNumber(value, path, min = 0, max = 1000000) {
  if (!Number.isInteger(value) || value < min || value > max) fail('INTEGER', `${path} 必须是 ${min}..${max} 的整数`);
}

export function enumValue(value, allowed, path) {
  if (!allowed.includes(value)) fail('ENUM', `${path} 不在允许取值内`);
}

export function checkMeta(meta) {
  const keys = ['invoiceNo', 'versionLabel', 'versionKind', 'originalInvoiceNo', 'correctionReason', 'ownerName',
    'currency', 'periodFrom', 'periodTo', 'issuedDate', 'roundingDigits', 'storageAlgorithm', 'templateKey', 'templateVersion'];
  assertKeys(meta, keys, 'meta');
  invoiceNo(meta.invoiceNo, 'meta.invoiceNo');
  versionLabel(meta.versionLabel, 'meta.versionLabel');
  enumValue(meta.versionKind, ['original', 'correction'], 'meta.versionKind');
  monthString(meta.periodFrom, 'meta.periodFrom');
  monthString(meta.periodTo, 'meta.periodTo');
  if (meta.periodFrom > meta.periodTo) fail('PERIOD', 'meta.periodFrom 不得晚于 periodTo');
  if (meta.versionKind === 'original') {
    if (meta.originalInvoiceNo !== null || meta.correctionReason !== null) fail('ORIGINAL_FIELDS', '原版的原单号与更正说明必须为 null');
  } else {
    invoiceNo(meta.originalInvoiceNo, 'meta.originalInvoiceNo');
    text(meta.correctionReason, 'meta.correctionReason', { max: 300 });
  }
  text(meta.ownerName, 'meta.ownerName', { max: 120 });
  text(meta.currency, 'meta.currency', { max: 8, pattern: /^CNY$/ });
  dateString(meta.issuedDate, 'meta.issuedDate');
  integerNumber(meta.roundingDigits, 'meta.roundingDigits', 0, 2);
  enumValue(meta.storageAlgorithm, ['tonne_day', 'model_day'], 'meta.storageAlgorithm');
  if (meta.templateKey !== TEMPLATE_KEY || meta.templateVersion !== TEMPLATE_VERSION) {
    fail('TEMPLATE_BINDING', `冻结输入未绑定受控模板 ${TEMPLATE_KEY}@${TEMPLATE_VERSION}`);
  }
}

export function checkTop(frozen) {
  assertObject(frozen, 'frozenInvoice');
  assertKeys(frozen, ['schemaVersion', 'meta', 'groups', 'invoiceTotals', 'snapshotSha256'], 'frozenInvoice');
  if (frozen.schemaVersion !== SCHEMA_VERSION) fail('SCHEMA_VERSION', `schemaVersion 必须为 ${SCHEMA_VERSION}`);
  if (!Array.isArray(frozen.groups) || frozen.groups.length < 1 || frozen.groups.length > 120) {
    fail('GROUPS', 'groups 必须包含 1..120 个分月分仓组');
  }
  checkMeta(frozen.meta);
}
