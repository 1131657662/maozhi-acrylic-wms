/** P24 重量：十进制定点解析，正整数克且精确 100 克；不舍入、不用浮点。 */
export type CatalogWeightUnit = 'kg' | 'g' | 't';

export type WeightParseResult =
  | { ok: true; grams: number }
  | { ok: false; code: 'CATALOG_WEIGHT_PRECISION' | 'CATALOG_IMPORT_INVALID'; reason: string };
type WeightErrorCode = 'CATALOG_WEIGHT_PRECISION' | 'CATALOG_IMPORT_INVALID';

const MAX_GRAMS = 1_000_000_000;

function fail(reason: string, code: WeightErrorCode = 'CATALOG_WEIGHT_PRECISION'): WeightParseResult {
  return { ok: false, code, reason };
}

/** 去除小数部分末尾 0 后返回 [整数字符串, 小数有效部分]。 */
function splitDecimal(text: string): { whole: string; fraction: string } | null {
  const value = text.trim();
  if (!/^\d+(?:\.\d+)?$/.test(value)) return null;
  const [whole, fraction = ''] = value.split('.');
  return { whole: whole!, fraction: fraction.replace(/0+$/, '') };
}

export function parseWeightToGrams(raw: string, unit: CatalogWeightUnit): WeightParseResult {
  const text = typeof raw === 'string' ? raw.trim() : '';
  if (!text || text.length > 64) return fail('重量必须填写且不超过 64 个字符', 'CATALOG_IMPORT_INVALID');
  if (unit === 'g') {
    if (!/^\d+$/.test(text)) return fail('克重量必须为正整数');
    const grams = Number(BigInt(text));
    if (!Number.isSafeInteger(grams) || grams <= 0) return fail('重量必须为正数且在支持范围内', 'CATALOG_IMPORT_INVALID');
    if (grams > MAX_GRAMS) return fail('重量超出支持范围', 'CATALOG_IMPORT_INVALID');
    if (grams % 100 !== 0) return fail('重量精度必须为 100 克整数倍，禁止舍入');
    return { ok: true, grams };
  }
  const parts = splitDecimal(text);
  if (!parts) return fail(`重量必须为正十进制 ${unit === 'kg' ? '千克' : '吨'}`, 'CATALOG_IMPORT_INVALID');
  const { whole, fraction } = parts;
  if (unit === 'kg') {
    if (fraction.length > 1) return fail('重量精度必须精确到 0.1 千克（100 克），禁止舍入');
    const gramsBig = BigInt(whole) * 1000n + BigInt(fraction[0] ?? '0') * 100n;
    const grams = Number(gramsBig);
    if (grams <= 0) return fail('重量必须为正数', 'CATALOG_IMPORT_INVALID');
    if (grams > MAX_GRAMS) return fail('重量超出支持范围', 'CATALOG_IMPORT_INVALID');
    return { ok: true, grams };
  }
  // unit === 't'：100g 精度 = 0.0001 吨
  if (fraction.length > 4) return fail('重量精度必须精确到 0.0001 吨（100 克），禁止舍入');
  const gramsBig = BigInt(whole) * 1_000_000n + BigInt(fraction.padEnd(4, '0').slice(0, 4)) * 100n;
  const grams = Number(gramsBig);
  if (grams <= 0) return fail('重量必须为正数', 'CATALOG_IMPORT_INVALID');
  if (grams > MAX_GRAMS) return fail('重量超出支持范围', 'CATALOG_IMPORT_INVALID');
  return { ok: true, grams };
}

/**
 * 单位未确认时的原始重量校验：仍拒绝空/非正十进制/零/负值/科学计数法/超长文本；
 * 不做任何单位换算，也不判定 100 克精度（精度仅在单位确认后判定）。
 */
export function validateRawWeightValue(raw: string): { ok: true; value: string } | { ok: false; reason: string } {
  const text = typeof raw === 'string' ? raw.trim() : '';
  if (!text || text.length > 64) return { ok: false, reason: '重量必须填写且不超过 64 个字符' };
  if (!/^\d+(?:\.\d+)?$/.test(text)) return { ok: false, reason: '重量必须为正十进制数值（不接受负号、科学计数法或千分位）' };
  if (/^0+(?:\.0+)?$/.test(text)) return { ok: false, reason: '重量必须大于 0' };
  return { ok: true, value: text };
}

/** Excel 数值单元格转十进制字符串（避免科学计数法/浮点尾差）；仅用于读取原始重量/条码文本。 */
export function numberToDecimalString(value: number): string {
  if (!Number.isFinite(value)) return String(value);
  if (Number.isInteger(value)) return BigInt(value).toString();
  const text = String(value);
  if (!/e/i.test(text)) return text;
  // 极小/极大数值：按十进制展开（限制长度，交给精度规则判断）。
  const [mantissa, exponentText] = text.toLowerCase().split('e');
  const exponent = Number(exponentText);
  const [whole, fraction = ''] = (mantissa ?? '').split('.');
  const digits = `${whole}${fraction}`;
  const point = whole!.length + exponent;
  if (point <= 0) return `0.${'0'.repeat(-point)}${digits}`.replace(/0+$/, '').replace(/\.$/, '');
  if (point >= digits.length) return `${digits}${'0'.repeat(point - digits.length)}`;
  return `${digits.slice(0, point)}.${digits.slice(point)}`;
}
