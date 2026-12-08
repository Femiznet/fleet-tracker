import { invalidActionInput } from '@/actions/action-result';
import { listCustomersByGeofenceTypeAction } from '@/actions/customers';
import { listReturnOriginGeofencesAction } from '@/actions/movements';
import { listDispatchSkidsAction } from '@/actions/skids';
import { listDispatchTrucksAction } from '@/actions/trucks';
import { actionResponse } from '@/lib/api/action-response';
import { z } from 'zod';

const movementTypeSchema = z.enum(['dispatch', 'pickup']);
type DispatchTruck = Extract<
  Awaited<ReturnType<typeof listDispatchTrucksAction>>,
  { success: true }
>['data'][number];

function mapTruckOptions(trucks: DispatchTruck[]) {
  return trucks.map(
    ({ id, truckNum, currentLoc, isAtPlant, geofenceType }) => ({
      id,
      truckNum,
      currentLoc,
      isAtPlant,
      geofenceType,
    }),
  );
}

export async function GET(request: Request) {
  const parsedType = movementTypeSchema.safeParse(
    new URL(request.url).searchParams.get('type'),
  );
  if (!parsedType.success) {
    return actionResponse(
      invalidActionInput(parsedType.error, 'Invalid movement options request'),
    );
  }

  if (parsedType.data === 'pickup') {
    const [trucksResult, geofencesResult] = await Promise.all([
      listDispatchTrucksAction(),
      listReturnOriginGeofencesAction(),
    ]);

    if (!trucksResult.success) return actionResponse(trucksResult);

    return actionResponse({
      success: true,
      data: {
        trucks: mapTruckOptions(trucksResult.data),
        customers: [],
        skids: [],
        returnOriginGeofences: geofencesResult.success
          ? geofencesResult.data
          : [],
        returnOriginGeofencesError: geofencesResult.success
          ? null
          : geofencesResult.error.error,
      },
    });
  }

  const [trucksResult, customersResult, skidsResult] = await Promise.all([
    listDispatchTrucksAction(),
    listCustomersByGeofenceTypeAction('customer'),
    listDispatchSkidsAction(),
  ]);
  if (!trucksResult.success) return actionResponse(trucksResult);
  if (!customersResult.success) return actionResponse(customersResult);
  if (!skidsResult.success) return actionResponse(skidsResult);

  return actionResponse({
    success: true,
    data: {
      trucks: mapTruckOptions(trucksResult.data),
      customers: customersResult.data.map(({ id, name }) => ({ id, name })),
      skids: skidsResult.data,
      returnOriginGeofences: [],
      returnOriginGeofencesError: null,
    },
  });
}
