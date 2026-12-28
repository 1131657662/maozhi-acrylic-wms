/**
 * P13-WX 单据页旧子视图（筛选弹层 / 出库详情 / 入库详情）只读显示投影。
 *
 * 纯字符串切片：只把 docs-view / present 已生成的展示串拆成
 * 「数字原文 + 单位原文」或「第一组 + 第二组」，供详情模板分列右对齐。
 * - 不读取原始包数/克数等数值字段，不换算、不补零、不去尾零、不四舍五入、不跨行合计；
 * - 只保留原串字符与顺序，解析失败时 ok:false 并原样回退 fallbackText；
 * - 不修改入参对象/数组/嵌套内容，返回新对象与新数组；既有字段浅拷贝原样保留；
 * - 不依赖 wx、api、存储、网络、时间或随机数。
 */

function splitValueUnit(text) {
  const raw = String(text === null || text === undefined ? '' : text);
  const fallback = { ok: false, numberText: '', unitText: '', fallbackText: raw };
  if (!raw) return fallback;
  const at = raw.lastIndexOf(' ');
  if (at <= 0 || at >= raw.length - 1) return fallback;
  const numberText = raw.slice(0, at);
  const unitText = raw.slice(at).slice(1);
  if (!numberText.trim() || !unitText.trim()) return fallback;
  return { ok: true, numberText, unitText, fallbackText: raw };
}

function splitValuePair(text) {
  const raw = String(text === null || text === undefined ? '' : text);
  const fallback = { ok: false, first: null, second: null, fallbackText: raw };
  if (!raw) return fallback;
  const parts = raw.split(' / ');
  if (parts.length !== 2) return fallback;
  const first = splitValueUnit(parts[0]);
  const second = splitValueUnit(parts[1]);
  if (!first.ok || !second.ok) return fallback;
  return {
    ok: true,
    first: { numberText: first.numberText, unitText: first.unitText },
    second: { numberText: second.numberText, unitText: second.unitText },
    fallbackText: raw,
  };
}

function lineText(line, group) {
  return line && line.metrics && line.metrics[group] ? line.metrics[group].displayText : '';
}

function presentOutboundDetailView(detail) {
  if (!detail || typeof detail !== 'object' || Array.isArray(detail)) return detail;
  const metrics = detail.metrics || {};
  const plan = metrics.plan || {};
  const lines = Array.isArray(detail.lines) ? detail.lines : [];
  return Object.assign({}, detail, {
    qtyView: {
      planPackages: splitValueUnit(plan.packagesText),
      planWeight: splitValueUnit(plan.weightText),
    },
    lines: lines.map((line) =>
      Object.assign({}, line, {
        qtyView: {
          plan: splitValuePair(lineText(line, 'plan')),
          registered: splitValuePair(lineText(line, 'registered')),
          actual: splitValuePair(lineText(line, 'actual')),
        },
      }),
    ),
  });
}

function presentInboundDetailView(receipt) {
  if (!receipt || typeof receipt !== 'object' || Array.isArray(receipt)) return receipt;
  const lines = Array.isArray(receipt.lines) ? receipt.lines : [];
  return Object.assign({}, receipt, {
    qtyView: {
      packages: splitValueUnit(receipt.packagesText),
      weight: splitValueUnit(receipt.weightText),
    },
    lines: lines.map((line) =>
      Object.assign({}, line, {
        qtyView: splitValuePair(line ? line.displayText : ''),
      }),
    ),
  });
}

module.exports = {
  splitValueUnit,
  splitValuePair,
  presentOutboundDetailView,
  presentInboundDetailView,
};
