import { BillingTemplateError } from './errors.mjs';

const DECIMAL_PATTERNS = new Map();
const UNSIGNED_PATTERNS = new Map();

function patternFor(scale, signed) {
  const cache = signed ? DECIMAL_PATTERNS : UNSIGNED_PATTERNS;
  if (!cache.has(scale)) {
    const base = scale === 0 ? '(?:0|[1-9]\\d*)' : `(?:0|[1-9]\\d*)\\.\\d{${scale}}`;
    cache.set(scale, new RegExp(`^${signed ? '-?' : ''}${base}$`));
  }
  return cache.get(scale);
}

export function isFixedString(value, scale, signed = false) {
  return typeof value === 'string' && patternFor(scale, signed).test(value);
}

export function parseFixed(value, scale, label = '定点数', signed = false) {
  if (!isFixedString(value, scale, signed)) {
    throw new BillingTemplateError('DECIMAL_FORMAT', `${label} 必须是${signed ? '可带负号' : '非负'}的 ${scale} 位定点字符串`);
  }
  const negative = value.startsWith('-');
  const [whole, fraction = ''] = (negative ? value.slice(1) : value).split('.');
  const units = BigInt(whole + fraction);
  return negative ? -units : units;
}

export function formatFixed(units, scale, signed = false) {
  const negative = units < 0n;
  const magnitude = negative ? -units : units;
  const digits = magnitude.toString().padStart(scale + 1, '0');
  const whole = scale === 0 ? digits : digits.slice(0, -scale);
  const fraction = scale === 0 ? '' : '.' + digits.slice(-scale);
  return `${negative ? '-' : ''}${whole}${fraction}`;
}

export function roundScale(units, fromScale, toScale) {
  if (toScale >= fromScale) return units * 10n ** BigInt(toScale - fromScale);
  const factor = 10n ** BigInt(fromScale - toScale);
  const negative = units < 0n;
  const magnitude = negative ? -units : units;
  let rounded = magnitude / factor;
  if ((magnitude % factor) * 2n >= factor) rounded += 1n;
  return negative ? -rounded : rounded;
}

export function multiplyRounded(a, scaleA, b, scaleB, toScale) {
  return roundScale(a * b, scaleA + scaleB, toScale);
}

export function toExcelNumber(canonical, scale, label = '缓存值') {
  if (!isFixedString(canonical, scale, true)) {
    throw new BillingTemplateError('CACHE_FORMAT', `${label} 不是规范定点字符串`);
  }
  const number = Number(canonical);
  if (!Number.isFinite(number) || Math.abs(number) > 9_000_000_000_000) {
    throw new BillingTemplateError('FLOAT_RANGE', `${label} 超出安全核对范围`);
  }
  const roundTrip = formatFixed(parseFixed(number.toFixed(scale), scale, label, true), scale, true);
  if (roundTrip !== canonical) {
    throw new BillingTemplateError('FLOAT_ROUNDTRIP', `${label} 转 Excel 双精度缓存会丢失精度`);
  }
  return number;
}
