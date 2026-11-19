import type { InboundReceipt } from '@wms/contracts';

export const templatePath = (id: string) => '/inbound/new?from=' + encodeURIComponent(id);

export function templateValues(receipt: InboundReceipt) {
  return {
    billType: receipt.billType ?? 'purchase', supplierCode: receipt.supplierCode,
    contactId: receipt.contactId ?? null, warehouseCode: receipt.warehouseCode,
    vehicleNo: receipt.vehicleNo ?? undefined, containerNo: receipt.containerNo ?? undefined,
    deliveryNo: receipt.deliveryNo ?? undefined, memo: receipt.memo ?? undefined,
    lines: receipt.lines.map(line => ({ productCode: line.productCode, packages: line.packages,
      weightTonnes: line.weightGrams / 1_000_000, memo: line.memo })),
  };
}
