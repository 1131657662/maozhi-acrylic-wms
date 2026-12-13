import { useQuery } from '@tanstack/react-query';
import type { ShipmentList, ShipmentQuantity } from '@wms/contracts';
import { outboundKeys } from './keys';
import { SHIPMENT_UI } from './shipment-copy';

/**
 * P15-A：出库「计划 / 有效已发 / 待发」的唯一前端来源。
 * 只读 `GET /outbound/:id/shipments` 的 `lines[]`（服务端已套用更正差额、结束待发与终态门禁），
 * 调用方按 lineId 取用，不得再用 `plannedPackages - actualPackages` 自行相减。
 */
export function useShipments(id: string) {
  return useQuery({ ...outboundKeys.shipments(id), enabled: Boolean(id), refetchInterval: SHIPMENT_UI.pollMs });
}

/** 读不到 shipments 时返回 undefined：界面必须显示「暂不可核验」，不得回退成 0 或计划量。 */
export function shipmentLines(data?: ShipmentList): Map<string, ShipmentQuantity> | undefined {
  return data ? new Map(data.lines.map((line) => [line.lineId, line])) : undefined;
}

/** 单据级三量；缺数据同样返回 undefined，避免把「未知」画成「已发 0」。 */
export function shipmentTotals(data?: ShipmentList) {
  if (!data) return undefined;
  return {
    plannedPackages: data.plannedPackages,
    plannedWeightGrams: data.plannedWeightGrams,
    effectivePackages: data.effectivePackages,
    effectiveWeightGrams: data.effectiveWeightGrams,
    remainingPackages: data.remainingPackages,
    remainingWeightGrams: data.remainingWeightGrams,
  };
}
