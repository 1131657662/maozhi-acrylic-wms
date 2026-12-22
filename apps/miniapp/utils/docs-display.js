/**
 * P13-WX 单据页默认清单（按日归档 · 单据凭证）只读显示投影。
 *
 * 纯字符串切片：只把 docs-view 已生成的 quantityText / actualText 展示串拆成
 * 「口径标签 + 数字原文 + 单位原文」，供卡片模板分列右对齐。
 * - 不读取原始包数/克数等数值字段，不换算、不补零、不去尾零、不四舍五入、不跨行合计；
 * - 只保留原串字符与顺序，解析失败时 ok:false 并原样回退 fallbackText；
 * - 不修改入参数组/卡片，返回新数组与新对象；不依赖 wx、api、存储或网络。
 */

function splitLedgerColumn(text) {
  const raw = String(text === null || text === undefined ? '' : text);
  const at = raw.lastIndexOf(' ');
  if (at <= 0 || at === raw.length - 1) return null;
  const numberText = raw.slice(0, at);
  const unitText = raw.slice(at + 1);
  if (!numberText.trim() || !unitText.trim()) return null;
  return { numberText, unitText };
}

function parseDocQuantity(text) {
  const raw = String(text === null || text === undefined ? '' : text);
  const fallback = { ok: false, label: '', first: null, second: null, fallbackText: raw };
  if (!raw) return fallback;
  const firstSpace = raw.indexOf(' ');
  if (firstSpace <= 0) return fallback;
  const label = raw.slice(0, firstSpace);
  const rest = raw.slice(firstSpace + 1);
  const parts = rest.split(' / ');
  if (parts.length !== 2) return fallback;
  const first = splitLedgerColumn(parts[0]);
  const second = splitLedgerColumn(parts[1]);
  if (!first || !second) return fallback;
  return { ok: true, label, first, second, fallbackText: raw };
}

function applyCardViews(cards) {
  const list = Array.isArray(cards) ? cards : [];
  return list.map((card) => {
    if (!card) return card;
    return Object.assign({}, card, {
      quantityView: parseDocQuantity(card.quantityText),
      actualView: card.actualText ? parseDocQuantity(card.actualText) : null,
    });
  });
}

module.exports = { parseDocQuantity, applyCardViews };
