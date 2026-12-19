/**
 * 货主候选只保存供页面使用的 { name, code }；code 仅在请求参数中使用，绝不渲染到界面。
 * 候选来自真实返回的库存/出库数据，不使用模拟名单。
 *
 * 发货/库存筛选仍从 GET /outbound 与 GET /stock/buckets 的真实分页结果归并（显式加载更多）；
 * 独立条码查码页改用 catalogOwnerOptions：只读取 /miniapp/catalog-owners（已发布目录货主）。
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

/**
 * 已发布目录货主候选（R3 §9.6）：只取 /miniapp/catalog-owners 的真实返回，不扫描库存/出库；
 * 仅保留有名称与内部引用（仅用于查询参数）的条目，界面只显示货主名；total 以服务端为准。
 */
function catalogOwnerOptions(result) {
  const items = result && Array.isArray(result.items) ? result.items : [];
  const seen = new Set();
  const options = [];
  items.forEach((item) => {
    if (!item) return;
    const code = typeof item.ownerCode === 'string' ? item.ownerCode.trim() : '';
    const name = typeof item.ownerName === 'string' ? item.ownerName.trim() : '';
    if (!code || !name || seen.has(code)) return;
    seen.add(code);
    options.push({ code, name });
  });
  const total = result && typeof result.total === 'number' && Number.isFinite(result.total) ? result.total : options.length;
  return { options, total };
}

function mergeCatalogOwnerOptions(existing, result) {
  const parsed = catalogOwnerOptions(result);
  const merged = [];
  const seen = new Set();
  (existing || []).concat(parsed.options).forEach((owner) => {
    if (!owner || !owner.code || !owner.name || seen.has(owner.code)) return;
    seen.add(owner.code);
    merged.push({ code: owner.code, name: owner.name });
  });
  return { options: merged, total: parsed.total };
}

module.exports = { mergeOwnerOptions, ownerNames, catalogOwnerOptions, mergeCatalogOwnerOptions };
