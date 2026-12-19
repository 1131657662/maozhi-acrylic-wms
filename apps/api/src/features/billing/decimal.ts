export interface Dec {
  n: bigint;
  s: number;
}

const pow10 = (n: number): bigint => 10n ** BigInt(n);
const DEC_RE = /^(-)?(\d+)(?:\.(\d+))?$/;

export function parseDec(value: string): Dec {
  const match = DEC_RE.exec(String(value).trim());
  if (!match) throw new Error('非法十进制数');
  const fraction = match[3] ?? '';
  const n = BigInt((match[1] ?? '') + match[2] + fraction);
  return { n, s: fraction.length };
}
export function tryParseDec(value: unknown): Dec | null {
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  try {
    return parseDec(String(value));
  } catch {
    return null;
  }
}
function align(a: Dec, b: Dec): [bigint, bigint, number] {
  const s = Math.max(a.s, b.s);
  return [a.n * pow10(s - a.s), b.n * pow10(s - b.s), s];
}
export function addD(a: Dec, b: Dec): Dec {
  const [x, y, s] = align(a, b);
  return { n: x + y, s };
}
export function subD(a: Dec, b: Dec): Dec {
  const [x, y, s] = align(a, b);
  return { n: x - y, s };
}
export function mulD(a: Dec, b: Dec): Dec {
  return { n: a.n * b.n, s: a.s + b.s };
}
export function negD(a: Dec): Dec {
  return { n: -a.n, s: a.s };
}
export function absD(a: Dec): Dec {
  return a.n < 0n ? { n: -a.n, s: a.s } : a;
}
/** 对称 ROUND_HALF_UP：先按绝对值四舍五入，再恢复符号。 */
export function roundD(a: Dec, digits: number): Dec {
  if (a.s === digits) return { n: a.n, s: digits };
  if (a.s < digits) return { n: a.n * pow10(digits - a.s), s: digits };
  const divisor = pow10(a.s - digits);
  const negative = a.n < 0n;
  const abs = negative ? -a.n : a.n;
  let q = abs / divisor;
  if ((abs % divisor) * 2n >= divisor) q += 1n;
  return { n: negative ? -q : q, s: digits };
}
export function formatD(a: Dec, digits?: number): string {
  const value = digits == null ? a : roundD(a, digits);
  const scale = value.s;
  const negative = value.n < 0n;
  const abs = negative ? -value.n : value.n;
  const base = pow10(scale);
  const whole = abs / base;
  const frac = abs % base;
  const body = scale === 0 ? String(whole) : `${whole}.${frac.toString().padStart(scale, '0')}`;
  return negative ? `-${body}` : body;
}
/** API 展示：固定小数位，避免 parseInt 浮点。 */
export function moneyText(value: Dec | string | number | null | undefined, digits = 2): string | null {
  if (value == null) return null;
  const d = typeof value === 'object' ? value : parseDec(String(value));
  return formatD(roundD(d, digits), digits);
}
/** 写入 DECIMAL 的规范字符串：去除无意义末尾零，零不带负号。 */
export function canonicalD(a: Dec, maxScale = 12): string {
  const trimmed = trimZeros(roundD(a, Math.min(a.s, maxScale)));
  return formatD(trimmed);
}
export function trimZeros(a: Dec): Dec {
  let { n, s } = a;
  while (s > 0 && n % 10n === 0n) {
    n /= 10n;
    s -= 1;
  }
  return { n, s };
}
export function toDb(value: Dec, scale: number): string {
  return formatD(roundD(value, scale), scale);
}
export function cmpD(a: Dec, b: Dec): number {
  const [x, y] = align(a, b);
  return x === y ? 0 : x < y ? -1 : 1;
}
export function isZeroD(a: Dec): boolean {
  return a.n === 0n;
}
export function decOf(value: unknown): Dec {
  if (typeof value !== 'string' && typeof value !== 'number' && typeof value !== 'bigint') throw new Error('无法解析十进制值');
  return parseDec(String(value));
}
export function zeroD(): Dec {
  return { n: 0n, s: 0 };
}
