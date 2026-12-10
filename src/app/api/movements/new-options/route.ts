import { invalidActionInput } from '@/actions/action-result';
import { listCustomersByGeofenceTypeAction } from '@/actions/customers';
import { listReturnOriginGeofencesAction } from '@/actions/movements';
import { listDispatchSkidsAction } from '@/actions/skids';
import { listDispatchTrucksAction } from '@/actions/trucks';
import { actionResponse } from '@/lib/api/action-response';
import { z } from 'zod';

const movementTypeSchema = z.enum(['dispatch', 'pickup']);
const movementResourceSchema = z.enum([
  'trucks',
  'customers',
  'skids',
  'geofences',
]);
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
  const searchParams = new URL(request.url).searchParams;
  const parsedType = movementTypeSchema.safeParse(searchParams.get('type'));
  const parsedResource = movementResourceSchema.safeParse(
    searchParams.get('resource'),
  );
  if (!parsedType.success) {
    return actionResponse(
      invalidActionInput(parsedType.error, 'Invalid movement options request'),
    );
  }

  if (!parsedResource.success) {
    return actionResponse({
      success: false,
      error: {
        error: 'Invalid movement options resource.',
        status: 400,
        code: 'INVALID_MOVEMENT_OPTIONS_RESOURCE',
      },
    });
  }

  if (parsedResource.data === 'trucks') {
    const result = await listDispatchTrucksAction();
    if (!result.success) return actionResponse(result);
    return actionResponse({
      success: true,
      data: { trucks: mapTruckOptions(result.data) },
    });
  }

  if (parsedResource.data === 'customers') {
    if (parsedType.data !== 'dispatch') {
      return actionResponse({ success: true, data: { customers: [] } });
    }
    const result = await listCustomersByGeofenceTypeAction('customer');
    if (!result.success) return actionResponse(result);
    return actionResponse({
      success: true,
      data: {
        customers: result.data.map(({ id, name }) => ({ id, name })),
      },
    });
  }

  if (parsedResource.data === 'skids') {
    if (parsedType.data !== 'dispatch') {
      return actionResponse({ success: true, data: { skids: [] } });
    }
    const result = await listDispatchSkidsAction();
    if (!result.success) return actionResponse(result);
    return actionResponse({ success: true, data: { skids: result.data } });
  }

  if (parsedResource.data === 'geofences') {
    if (parsedType.data !== 'pickup') {
      return actionResponse({
        success: true,
        data: { returnOriginGeofences: [], returnOriginGeofencesError: null },
      });
    }
    const result = await listReturnOriginGeofencesAction();
    return actionResponse({
      success: true,
      data: {
        returnOriginGeofences: result.success ? result.data : [],
        returnOriginGeofencesError: result.success ? null : result.error.error,
      },
    });
  }

  return actionResponse({
    success: false,
    error: {
      error: 'Unsupported movement options resource.',
      status: 400,
    },
  });
}
