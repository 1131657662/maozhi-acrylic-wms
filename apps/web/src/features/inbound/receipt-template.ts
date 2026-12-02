import type { InboundReceipt } from '@wms/contracts';

export const templatePath = (id: string) => '/inbound/new?from=' + encodeURIComponent(id);

export function templateValues(receipt: InboundReceipt) {
  return {
    billType: receipt.billType ?? 'purchase', ownerCode: receipt.ownerCode,
    contactId: receipt.contactId ?? null, warehouseCode: receipt.warehouseCode,
    vehicleNo: receipt.vehicleNo ?? undefined, containerNo: receipt.containerNo ?? undefined,
    deliveryNo: receipt.deliveryNo ?? undefined, memo: receipt.memo ?? undefined,
    // 模板复制只带启用字段能提交的部分：停用字段的历史值由服务端保留，不再提交。
    customFields: receipt.customFields,
    lines: receipt.lines.map(line => ({ productCode: line.productCode, packages: line.packages,
      weightTonnes: line.weightGrams / 1_000_000, memo: line.memo, customFields: line.customFields,
      // P3-3a：批次/等级/计量模式随模板带入；复制后新单仍由服务端重新校验批次归属与启用状态。
      measureMode: line.measureMode, batchId: line.batchId, grade: line.grade,
      pieceWeightsGrams: line.measureMode === 'piece_weight' ? line.pieceWeightsGrams : undefined })),
  };
}
