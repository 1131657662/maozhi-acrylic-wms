const { productLabel } = require('./product-code');
const labels = { open: '待扫码', frozen: '待出库确认', confirmed: '已出库' };
const colors = { open: '#909399', frozen: '#E6A23C', confirmed: '#67C23A' };
function present(order) {
  return {
    ...order,
    statusLabel: labels[order.status],
    statusColor: colors[order.status],
    plannedTonnes: (order.plannedWeightGrams / 1000000).toFixed(4),
    actualTonnes: (order.actualWeightGrams / 1000000).toFixed(4),
    // P2-1：商品明细显示「品名 · 历史编码」，内部 UUID 编码既不上屏也不留在页面数据里。
    lines: Array.isArray(order.lines)
      ? order.lines.map(({ productCode, ...line }) => ({
          ...line,
          productLabel: productLabel(line.productName, productCode),
        }))
      : order.lines,
  };
}
module.exports = { present };
