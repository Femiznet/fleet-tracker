import type { ActionResult } from '@/actions/action-result';
import type {
  MovementListItem,
  MovementListPage,
} from '@/generated/movements-feature';
import { z } from 'zod';

const movementTypes = ['dispatch', 'service', 'others', 'pickup'] as const;
const movementStatuses = ['in_progress', 'completed', 'cancelled'] as const;
const trackingModes = ['live', 'manual'] as const;
const truckStatuses = [
  'available',
  'in_transit',
  'standby',
  'at_customer',
  'maintenance',
] as const;
const skidStates = ['empty', 'loading', 'loaded', 'on_hold'] as const;
const tripDirections = ['outbound', 'inbound'] as const;
const tripStatuses = ['in_transit', 'arrived', 'cancelled'] as const;

const movementListItemResponseSchema: z.ZodType<MovementListItem> = z.object({
  id: z.string(),
  type: z.enum(movementTypes),
  status: z.enum(movementStatuses),
  trackingMode: z.enum(trackingModes),
  startedAt: z.coerce.date(),
  closedAt: z.coerce.date().nullable(),
  note: z.string().nullable(),
  completionNote: z.string().nullable(),
  cancellationReason: z.string().nullable(),
  truck: z.object({
    id: z.string(),
    truckNum: z.string(),
    status: z.enum(truckStatuses),
    currentLoc: z.string(),
  }),
  customer: z.object({ id: z.string(), name: z.string() }).nullable(),
  skidOut: z.object({ id: z.string(), skidNum: z.string() }).nullable(),
  skidIn: z.object({ id: z.string(), skidNum: z.string() }).nullable(),
  skidInState: z.enum(skidStates).nullable(),
  trips: z.array(
    z.object({
      id: z.string(),
      direction: z.enum(tripDirections),
      status: z.enum(tripStatuses),
      origin: z.string(),
      destination: z.string(),
      arrived: z.boolean(),
      arrivedAt: z.coerce.date().nullable(),
    }),
  ),
});

export const movementListPageResponseSchema: z.ZodType<MovementListPage> =
  z.object({
    items: z.array(movementListItemResponseSchema),
    nextOffset: z.number().int().nullable(),
  });

export const movementListActionResponseSchema: z.ZodType<
  ActionResult<MovementListPage>
> = z.discriminatedUnion('success', [
  z.object({
    success: z.literal(true),
    data: movementListPageResponseSchema,
  }),
  z.object({
    success: z.literal(false),
    error: z.object({
      error: z.string(),
      status: z.number(),
      code: z.string().optional(),
      field: z.string().optional(),
      details: z.unknown().optional(),
      requiresOverride: z.boolean().optional(),
    }),
  }),
]);
