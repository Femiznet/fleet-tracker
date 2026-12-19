import { and, eq } from 'drizzle-orm';
import { trucks } from '../schema';
import { getNextTruckState, TruckAction } from '../lib/rules';
import { DbOrTx } from '../types';

export async function applyTruckAction(truckId: string, action: TruckAction, {db}:DbOrTx) {
  // 1. Fetch current state
  const [truck] = await db
    .select()
    .from(trucks)
    .where(eq(trucks.id, truckId));

  if (!truck) {
    throw new Error('Truck not found.');
  }

  // 2. Ask the rulebook what the new state should be (throws if invalid)
  const nextState = getNextTruckState(truck, action);

  // 3. Save with version lock so two updates never clash
  const [updatedTruck] = await db
    .update(trucks)
    .set({
      zone: nextState.zone,
        status: nextState.status,
      version: truck.version + 1,
    })
    .where(and(eq(trucks.id, truck.id), eq(trucks.version, truck.version)))
    .returning();

    if (!updatedTruck) {
        throw new Error('Update failed: Truck state changed or no longer exists. Please refresh and try again.');
      }
      

  return updatedTruck;
}
