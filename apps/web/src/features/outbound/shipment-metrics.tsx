import type { ShipmentList } from '@wms/contracts';
import { OverflowText } from '../../components/OverflowText';
import { objectCopy as t } from './object-copy';
import type { OutboundDocument } from './object-header';
import { shipmentCopy as text } from './shipment-copy';

export function ShipmentMetrics({ data, order }: { data?: ShipmentList; order: OutboundDocument }) {
  const rows = [
    [t.customer, order.customerName],
    [t.warehouse, order.warehouseName],
    [t.date, order.effectiveBusinessDate],
    [t.plate, order.vehicleNo],
  ];
  const quantities = data
    ? ([
        [text.planned, data.plannedPackages, data.plannedWeightGrams],
        [text.shipped, data.effectivePackages, data.effectiveWeightGrams],
        [text.pending, data.remainingPackages, data.remainingWeightGrams],
      ] as const)
    : [];
  return (
    <section className="object-facts" aria-label={t.facts}>
      <dl>
        {rows.map(
          ([label, value]) =>
            value && (
              <div key={label}>
                <dt>{label}</dt>
                <dd>
                  <OverflowText text={value} />
                </dd>
              </div>
            ),
        )}
      </dl>
      <dl data-testid="shipment-metrics">
        {quantities.map(([label, packs, grams]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{text.quantity(packs, grams)}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
