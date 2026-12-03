import type { PlantFleetSnapshot, Skid } from '@fleet/database/schema';

export type PlantSkidSnapshotAsset = Pick<
  Skid,
  | 'customerId'
  | 'skidNum'
  | 'status'
  | 'state'
  | 'isForWashing'
  | 'isNew'
  | 'maintenanceNote'
  | 'plantStatusPriority'
> & { customerName: string | null };

function customerSkidLabel(skidNum: string, customerName: string | null) {
  const name = customerName?.trim() ?? '';
  return name ? `${name}(${skidNum})` : skidNum;
}

export function addSkidToPlantSnapshot(
  snapshot: PlantFleetSnapshot,
  skid: PlantSkidSnapshotAsset,
) {
  const isInMaintenance = skid.status === 'maintenance';

  if (
    skid.isForWashing &&
    (!isInMaintenance || skid.plantStatusPriority === 'washing')
  ) {
    snapshot.skidsForWashing.push({
      skidNum: skid.skidNum,
      state: skid.state,
      isInMaintenance,
      maintenanceNote: skid.maintenanceNote,
    });
    return;
  }

  if (isInMaintenance) {
    snapshot.maintenance.skids.push({
      skidNum: skid.skidNum,
      state: skid.state,
      isForWashing: skid.isForWashing,
      isNew: skid.isNew,
      maintenanceNote: skid.maintenanceNote,
    });
    return;
  }

  if (skid.state === 'on_hold') {
    snapshot.skidsOnHold.push(skid.skidNum);
    return;
  }

  const isCustomerOwned = skid.customerId !== null;
  const label = isCustomerOwned
    ? customerSkidLabel(skid.skidNum, skid.customerName)
    : skid.skidNum;

  if (isCustomerOwned) {
    if (skid.state === 'loading') {
      snapshot.skidsLoading.customer.push(label);
    } else if (skid.state === 'loaded') {
      snapshot.skidsLoaded.customer.push(label);
    } else {
      snapshot.skidsEmpty.customer.push(label);
    }
    return;
  }

  if (skid.isNew && skid.state === 'loaded') {
    snapshot.newLoadedSkids.push(skid.skidNum);
  } else if (skid.state === 'loading') {
    snapshot.skidsLoading.gastech.push(skid.skidNum);
  } else if (skid.state === 'loaded') {
    snapshot.skidsLoaded.gastech.push(skid.skidNum);
  } else {
    snapshot.skidsEmpty.gastech.push(skid.skidNum);
  }
}
