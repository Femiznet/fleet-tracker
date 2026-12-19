import { Truck } from '../schema';

export type TruckAction =
  | 'DISPATCH'
  | 'SEND_TO_MAINTENANCE'
  | 'FINISH_MAINTENANCE'
  | 'ENTER_PLANT'
  | 'LEAVE_PLANT'
  | 'ARRIVE_DESTINATION';

export interface NextTruckState {
  zone: Truck['zone'];
    status: Truck['status'];
    previousStatus?: Truck['previousStatus']
}

export function getNextTruckState(
  truck: Pick<Truck, 'zone' | 'status' | 'previousStatus'>,
  action: TruckAction,
): NextTruckState {
  switch (action) {
    case 'DISPATCH': {
      if (truck.zone !== 'in_plant') {
        throw new Error('Cannot dispatch: Truck is not in the plant.');
      }
      if (truck.status !== 'available' && truck.status !== 'standby') {
        throw new Error(`Cannot dispatch: Truck is currently ${truck.status}.`);
      }
      return { zone: truck.zone, status: 'dispatched' };
    }

    case 'SEND_TO_MAINTENANCE': {
        if (truck.status === 'dispatched') {
          throw new Error('Cannot send to maintenance while truck is dispatched.');
        }
        if (truck.status === 'maintenance') {
          throw new Error('Truck is already in maintenance.');
        }
  
        return {
          zone: truck.zone,
          status: 'maintenance',
          previousStatus: truck.status, // 1. Save current status before overwriting
        };
      }
  
      case 'FINISH_MAINTENANCE': {
        if (truck.status !== 'maintenance') {
          throw new Error('Truck is not in maintenance.');
        }
  
        // 2. Fallback to 'standby' if previousStatus was empty for any reason
        const restoredStatus = truck.previousStatus ?? 'standby';
  
        // 3. Only restore it if in plant; otherwise force 'standby'
        const nextStatus =
          truck.zone === 'in_plant' ? restoredStatus : 'standby';
  
        return {
          zone: truck.zone,
          status: nextStatus,
          previousStatus: null, // 4. Always wipe memory clean once restored!
        };
      }
  
    case 'ENTER_PLANT': {
      // Automatically become available unless in maintenance or standby
      const shouldBeAvailable =
        truck.status !== 'maintenance' && truck.status !== 'standby';
      return {
        zone: 'in_plant',
        status: shouldBeAvailable ? 'available' : truck.status,
      };
    }

    case 'LEAVE_PLANT': {
      return {
        zone: 'in_transit',
        status: truck.status,
      };
    }

    case 'ARRIVE_DESTINATION': {
      return {
        zone: 'at_destination',
        status: truck.status,
      };
    }
  }
}
