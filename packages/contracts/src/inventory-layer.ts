/** 库存层（P3-3b）：聚合层 aggregate、件重桶层 bucket；界面只显示中文层名。 */
export const inventoryLayerCopy = {
  aggregate: '按包数和吨数登记',
  bucket: '按件重登记',
  total: '全部库存',
} as const;

export function inventoryLayerLabel(layer: string | null | undefined): string {
  return layer === 'bucket' ? inventoryLayerCopy.bucket : inventoryLayerCopy.aggregate;
}
