function toFiniteNumber(value) {
  if (value === null || value === undefined || value === '') return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function formatTonnes(grams) {
  const number = toFiniteNumber(grams);
  if (number === null) return '待确认';
  return (number / 1_000_000).toFixed(4);
}

function formatTonnesText(grams) {
  const tonnes = formatTonnes(grams);
  return tonnes === '待确认' ? tonnes : `${tonnes} 吨`;
}

function formatKg(grams) {
  const number = toFiniteNumber(grams);
  if (number === null) return '待确认';
  // 只统一展示：一位小数“千克”；数量与重量计算仍使用整数克。
  return `${(number / 1000).toFixed(1)} 千克`;
}

function formatInteger(value, suffix) {
  const number = toFiniteNumber(value);
  if (number === null) return '待确认';
  const rounded = Math.round(number);
  return suffix ? `${rounded} ${suffix}` : String(rounded);
}

function pad(value) {
  return String(value).padStart(2, '0');
}

function formatDateTime(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function formatDate(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

module.exports = {
  toFiniteNumber,
  formatTonnes,
  formatTonnesText,
  formatKg,
  formatInteger,
  formatDateTime,
  formatDate,
};
