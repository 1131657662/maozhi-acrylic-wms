/** P11 基础资料固定 6 个业务页签；`suppliers` 仅为历史别名，不再出现在界面。 */
export type MasterTabKey = 'products' | 'categories' | 'warehouses' | 'customers' | 'owners';

export const masterCatalogs: { key: MasterTabKey; label: string }[] = [
  { key: 'products', label: '商品' },
  { key: 'categories', label: '分类' },
  { key: 'warehouses', label: '仓库' },
  { key: 'customers', label: '客户' },
  { key: 'owners', label: '货主' },
];
