function eventValue(event) {
  const detail = event && event.detail;
  if (detail && typeof detail === 'object' && 'value' in detail) return detail.value;
  return detail;
}

module.exports = { eventValue };
