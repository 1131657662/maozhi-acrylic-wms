/**
 * P23-09：基础资料缓存失效统一入口。
 * 各 key 前缀与 query-key-factory 的 scope 对齐：
 * masterDataKeys='masterData'、vehicleKeys='vehicles'、contactKeys='contacts'、
 * batchKeys='productBatches'、ownerCapabilityKeys='ownerCapability'；
 * 汇总/跨资料搜索/字典选项为字面 key（见 insights.ts / dictionaries/queries.ts）。
 */
export const masterInvalidationKeys = {
  masterData: ['masterData'] as const,
  vehicles: ['vehicles'] as const,
  contacts: ['contacts'] as const,
  batches: ['productBatches'] as const,
  ownerCapability: ['ownerCapability'] as const,
  customFieldDefs: ['customFieldDefs'] as const,
  customFieldDefinitions: ['customFieldValues', 'definitions'] as const,
  customFieldIndexStatus: ['customFieldValues', 'indexStatus'] as const,
  stockDisplayPlan: ['stock-display-plan'] as const,
  summary: ['master-summary'] as const,
  search: ['master-global-search'] as const,
  options: ['master-options'] as const,
};

export type MasterMutationKind =
  | 'masterItem'
  | 'vehicle'
  | 'contact'
  | 'batch'
  | 'import'
  | 'capability'
  | 'customField';

/**
 * 每类写操作必须失效的 key 前缀（P23-09 / P23-ACCEPTANCE MC-09）：
 * - 联系人增改/设默认 → 联系人 + 资料列表 + 汇总 + 跨资料搜索
 * - 车辆增改 → 车辆 + 汇总 + 跨资料搜索
 * - 档案增改 → 对应资料列表 + 汇总 + 字典选项 + 跨资料搜索
 * - 批次增改 → 批次列表 + 汇总 + 跨资料搜索
 * - 导入确认 → 资料列表 + 汇总 + 批次 + 车辆 + 跨资料搜索 + 字典选项（usage 计数会变化）
 * - 作业设置保存 → 作业设置有效配置（product 表单 / 选择器重新取数）
 * - 字段定义增改/启停（W1-A）→ 管理列表 + 跨对象 definitions + index-status + owner effective + 商品/搜索相关查询
 *   + 库存显示方案（字段目录/标签缓存 `['stock-display-plan', ownerCode]`，F-04）
 * - 回填重试 → index-status（见 features/custom-fields/queries.ts）
 */
export function masterMutationInvalidation(kind: MasterMutationKind): readonly (readonly string[])[] {
  const k = masterInvalidationKeys;
  switch (kind) {
    case 'masterItem':
      return [k.masterData, k.summary, k.options, k.search];
    case 'vehicle':
      return [k.vehicles, k.summary, k.search];
    case 'contact':
      return [k.contacts, k.masterData, k.summary, k.search];
    case 'batch':
      return [k.batches, k.summary, k.search];
    case 'import':
      return [k.masterData, k.summary, k.batches, k.vehicles, k.search, k.options];
    case 'capability':
      return [k.ownerCapability];
    case 'customField':
      return [
        k.customFieldDefs,
        k.customFieldDefinitions,
        k.customFieldIndexStatus,
        k.ownerCapability,
        k.stockDisplayPlan,
        k.masterData,
        k.options,
        k.search,
      ];
  }
}
