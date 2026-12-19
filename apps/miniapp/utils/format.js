function toFiniteNumber(value) {
  if (value === null || value === undefined || value === '') return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function trimZeros(text) {
  if (!text.includes('.')) return text;
  return text.replace(/0+$/, '').replace(/\.$/, '');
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
  return `${trimZeros((number / 1000).toFixed(3))} kg`;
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
