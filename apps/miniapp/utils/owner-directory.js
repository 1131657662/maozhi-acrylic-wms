/**
 * 货主候选只保存供页面使用的 { name, code }；code 仅在请求参数中使用，绝不渲染到界面。
 * 候选来自真实返回的库存/出库数据，不使用模拟名单。
 *
 * F-10 残余边界：后端目前没有面向 miniapp 的货主名录/候选项接口；候选只能从
 * GET /stock/buckets（pageSize≤200）与 GET /outbound（pageSize≤50）的真实分页结果归并。
 * 页面已提供“加载更多货主候选”显式翻页，避免一次拉全量；但从未出现在这两类记录中的货主
 * （例如既无当前库存又无出库单的货主）仍无法自动发现，需后续后端最小只读名录接口补齐。
 */
function mergeOwnerOptions(existing, rows) {
  const byCode = new Map();
  (existing || []).forEach((item) => {
    if (item && item.code && item.name) byCode.set(item.code, { code: item.code, name: item.name });
  });
  (rows || []).forEach((row) => {
    if (row && row.ownerCode && row.ownerName) {
      byCode.set(row.ownerCode, { code: row.ownerCode, name: row.ownerName });
    }
  });
  return Array.from(byCode.values()).sort((left, right) => left.name.localeCompare(right.name, 'zh-Hans-CN'));
}

function ownerNames(options) {
  return (options || []).map((item) => item.name);
}

module.exports = { mergeOwnerOptions, ownerNames };
