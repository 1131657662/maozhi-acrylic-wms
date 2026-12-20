import { Alert, App, Button, Flex, Skeleton, Tag, Typography } from 'antd';
import { useState } from 'react';
import { API_ERROR_CODES, type Trip } from '@wms/contracts';
import { ApiError } from '../../../api/client';
import { useSubmitLock } from '../../../components/form-protection/use-submit-lock';
import { RequestError } from '../../../components/RequestError';
import { useWorkList } from '../../work-list/use-work-list';
import { useIsAdmin } from '../../auth/role-gate';
import type { OutboundDocument } from '../object-header';
import { CurrentTripCard, EmptyTripCard } from './trip-current';
import { TripHistory } from './trip-history';
import { VehicleHistory } from './vehicle-history';
import { LineBalanceTable } from './line-balance-table';
import { PlanChangeDrawer } from './plan-change-drawer';
import { EndPendingDialog } from './end-pending-dialog';
import { PendingItemDialog } from './pending-item-dialog';
import { PendingItemsPanel } from './pending-items-panel';
import { AssignPendingDialog } from './assign-pending-dialog';
import { LineSourceDrawer } from './source-drawer';
import { ChangeVehicleDialog, CancelTripDialog } from './trip-dialogs';
import { TripDateCorrectionDrawer } from './trip-date-correction';
import { p51Copy as text } from './copy';
import { lineLoads, pendingByProduct } from './loads';
import { usePendingItems } from './use-pending-items';
import { useStartTrip, useTripDetail, useTripVehicleChanges, useTrips } from './use-trips';
import './p5-1.css';

type OrderLine = OutboundDocument['lines'][number];

interface Props {
  order: OutboundDocument;
  editable: boolean;
}

export function TripsSection({ order, editable }: Props) {
  const { message } = App.useApp();
  const admin = useIsAdmin();
  const trips = useTrips(order.id);
  const current = trips.data?.current ?? null;
  const detail = useTripDetail(order.id, current?.id);
  const workList = useWorkList(order.id);
  const pending = usePendingItems(order.id, current?.id);
  const vehicleChanges = useTripVehicleChanges(order.id);
  const start = useStartTrip(order.id);
  const lock = useSubmitLock();
  const [vehicleOpen, setVehicleOpen] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [planOpen, setPlanOpen] = useState(false);
  const [pendingAddOpen, setPendingAddOpen] = useState(false);
  const [endLine, setEndLine] = useState<OrderLine | null>(null);
  const [assignLine, setAssignLine] = useState<OrderLine | null>(null);
  const [sourceLine, setSourceLine] = useState<OrderLine | null>(null);
  const [correctingTrip, setCorrectingTrip] = useState<Trip | null>(null);

  const loads = lineLoads(detail.data ?? null, workList.data ?? null);
  const pendingProduct = pendingByProduct(pending.data ?? null, 'pending');
  const version = trips.data ? { revision: trips.data.revision, digest: trips.data.digest } : null;
  const totalRemaining = order.lines.reduce(
    (sum, line) => ({
      packages: sum.packages + line.remainingPackages,
      weightGrams: sum.weightGrams + line.remainingWeightGrams,
    }),
    { packages: 0, weightGrams: 0 },
  );

  async function startTrip() {
    if (!version) return;
    try {
      await lock.run(async () => {
        const result = await start.mutateAsync(version);
        const tripNo = result.current?.tripNo;
        if (tripNo) message.success(text.tripCreated(tripNo));
      });
    } catch {
      /* 错误由 RequestError 呈现。 */
    }
  }

  if (trips.isLoading && !trips.data) return <Skeleton active />;
  if (trips.error) {
    // R1/F25·F26：旧库未升级以稳定码 SCHEMA_NOT_MIGRATED 返回，不再按原文中的迁移号猜测。
    const legacy = trips.error instanceof ApiError && trips.error.code === API_ERROR_CODES.SCHEMA_NOT_MIGRATED;
    return legacy ? (
      <Alert type="info" showIcon title={text.oldSchema} data-testid="p51-legacy" />
    ) : (
      <RequestError error={trips.error} title={text.loadError} retry={() => void trips.refetch()} />
    );
  }
  if (!trips.data) return null;
  if (order.historyReadOnly && trips.data.items.length === 0) return null;

  return (
    <section className="p51-section" aria-label={text.title} data-testid="trip-section">
      <Flex align="center" gap="small" wrap className="p51-heading">
        <Typography.Title level={2}>{text.title}</Typography.Title>
        <Tag>{text.tripCount(trips.data.items.length)}</Tag>
        <Flex gap="small" className="p51-heading-actions">
          {editable && !current && (
            <Button loading={lock.busy} onClick={() => void startTrip()}>
              {trips.data.items.length ? text.startNext : text.startTrip(trips.data.nextTripNo)}
            </Button>
          )}
          {editable && (
            <Button onClick={() => setPlanOpen(true)} data-testid="plan-change-trigger">
              {text.planTitle}
            </Button>
          )}
        </Flex>
      </Flex>
      {start.error && <RequestError error={start.error} retry={() => void startTrip()} />}

      {current ? (
        <CurrentTripCard
          trip={current}
          order={order}
          editable={editable}
          onChangeVehicle={() => setVehicleOpen(true)}
          onCancel={() => setCancelOpen(true)}
        />
      ) : (
        <EmptyTripCard nextTripNo={trips.data.nextTripNo} editable={editable} />
      )}

      <TripHistory
        trips={trips.data.items.filter((trip) => trip.id !== current?.id)}
        order={order}
        onCorrectDate={admin ? setCorrectingTrip : undefined}
      />
      <VehicleHistory items={vehicleChanges.data?.items ?? []} />

      <section className="p51-balance" aria-label={text.lineTitle}>
        <Typography.Title level={4}>{text.lineTitle}</Typography.Title>
        <LineBalanceTable
          order={order}
          trip={current}
          loads={loads}
          pendingByProduct={pendingProduct}
          editable={editable}
          onEnd={setEndLine}
          onAssign={setAssignLine}
          onSource={setSourceLine}
        />
      </section>

      {current && pending.data && (
        <PendingItemsPanel
          order={order}
          tripId={current.id}
          data={pending.data}
          editable={editable}
          onAdd={() => setPendingAddOpen(true)}
        />
      )}
      {current && pending.error && (
        <RequestError error={pending.error} title={text.loadError} retry={() => void pending.refetch()} />
      )}

      {current && version && (
        <>
          <CurrentTripDialogs
            orderId={order.id}
            trip={current}
            version={version}
            vehicleOpen={vehicleOpen}
            cancelOpen={cancelOpen}
            closeVehicle={() => setVehicleOpen(false)}
            closeCancel={() => setCancelOpen(false)}
          />
          <PendingItemDialog
            open={pendingAddOpen}
            order={order}
            tripId={current.id}
            close={() => setPendingAddOpen(false)}
          />
          {assignLine && (
            <AssignPendingDialog
              open
              order={order}
              tripId={current.id}
              line={assignLine}
              items={pending.data?.items ?? []}
              close={() => setAssignLine(null)}
            />
          )}
        </>
      )}

      {endLine && (
        <EndPendingDialog
          open
          order={order}
          line={endLine}
          load={loads.get(endLine.id) ?? { packages: 0, weightGrams: 0 }}
          isLast={
            endLine.remainingPackages === totalRemaining.packages &&
            endLine.remainingWeightGrams === totalRemaining.weightGrams
          }
          close={() => setEndLine(null)}
        />
      )}
      {planOpen && <PlanChangeDrawer open order={order} loads={loads} close={() => setPlanOpen(false)} />}
      {correctingTrip ? (
        <TripDateCorrectionDrawer
          orderId={order.id}
          trip={correctingTrip}
          onClose={() => setCorrectingTrip(null)}
        />
      ) : null}
      <LineSourceDrawer
        open={Boolean(sourceLine)}
        line={sourceLine}
        trip={detail.data ?? null}
        workList={workList.data ?? null}
        pending={pending.data ?? null}
        close={() => setSourceLine(null)}
      />
    </section>
  );
}

function CurrentTripDialogs({
  orderId,
  trip,
  version,
  vehicleOpen,
  cancelOpen,
  closeVehicle,
  closeCancel,
}: {
  orderId: string;
  trip: Trip;
  version: { revision: number; digest: string };
  vehicleOpen: boolean;
  cancelOpen: boolean;
  closeVehicle: () => void;
  closeCancel: () => void;
}) {
  return (
    <>
      <ChangeVehicleDialog open={vehicleOpen} orderId={orderId} trip={trip} version={version} close={closeVehicle} />
      <CancelTripDialog open={cancelOpen} orderId={orderId} trip={trip} version={version} close={closeCancel} />
    </>
  );
}
