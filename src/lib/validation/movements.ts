import { z } from 'zod';

const uuidSchema = z.string().uuid();
const noteSchema = z.string().nullable().optional();
const movementListFiltersSchema = z
  .object({
    limit: z.number().int().min(1).max(100).default(25),
    offset: z.number().int().min(0).max(100_000).default(0),
    search: z.string().trim().max(100).optional(),
    type: z.enum(['dispatch', 'service', 'others', 'pickup']).optional(),
  })
  .strict();
const dateOnlySchema = z.string().refine((value) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return (
    !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
  );
}, 'Expected a valid date in YYYY-MM-DD format');

export const movementIdSchema = uuidSchema;
export const tripIdSchema = uuidSchema;

export const createDispatchRequestSchema = z
  .object({
    truckId: uuidSchema,
    customerId: uuidSchema,
    skidIdOut: uuidSchema,
    note: noteSchema,
    trackingMode: z.enum(['live', 'manual']).default('live'),
  })
  .strict();

export const createServiceOrOthersRequestSchema = z
  .object({
    type: z.enum(['service', 'others']),
    truckId: uuidSchema,
    customerId: uuidSchema,
    skidIdOut: uuidSchema.nullable().optional(),
    note: z.string().trim().min(1, 'Note is required'),
    trackingMode: z.enum(['live', 'manual']).default('live'),
  })
  .strict();

export const createPickupRequestSchema = z
  .object({
    truckId: uuidSchema,
    customerId: uuidSchema.nullable().optional(),
    skidIdIn: uuidSchema.nullable().optional(),
    note: noteSchema,
    forceOverride: z.boolean().default(false),
    returningFromGeofenceId: uuidSchema.nullable().optional(),
  })
  .strict();

export const completeMovementRequestSchema = z
  .object({
    skidIdIn: uuidSchema.nullable().optional(),
    note: noteSchema,
    skidInState: z.enum(['empty', 'loaded']),
  })
  .strict();

export const cancelMovementRequestSchema = z
  .object({
    reason: z.string().trim().min(1).max(500),
  })
  .strict();

export const closeAllActiveMovementsRequestSchema = z
  .object({
    message: z.string().trim().min(1).max(500),
    expectedMovementIds: z.array(uuidSchema).max(1000),
    manualPlantConfirmationIds: z.array(uuidSchema).max(1000),
    returnedSkidStates: z
      .array(
        z
          .object({
            movementId: uuidSchema,
            state: z.enum(['empty', 'loaded']),
          })
          .strict(),
      )
      .max(1000),
  })
  .strict();

export const changeDispatchDestinationRequestSchema = z
  .object({
    customerId: uuidSchema,
  })
  .strict();

export const manualDispatchActionRequestSchema = z
  .object({
    action: z.enum(['arrived_customer', 'returning']),
  })
  .strict();

export const trackingModeRequestSchema = z
  .object({
    trackingMode: z.enum(['live', 'manual']),
  })
  .strict();

export const activeMovementsQuerySchema = movementListFiltersSchema
  .extend({
    movementId: uuidSchema.optional(),
    trackingMode: z.enum(['live', 'manual']).optional(),
    progressStatus: z
      .enum(['in_transit', 'at_destination', 'at_plant', 'other'])
      .optional(),
  })
  .strict();

export const movementHistoryQuerySchema = movementListFiltersSchema
  .extend({
    truckId: uuidSchema.optional(),
    status: z.enum(['completed', 'cancelled']).optional(),
    fromDate: dateOnlySchema.optional(),
    toDate: dateOnlySchema.optional(),
  })
  .strict()
  .refine(
    ({ fromDate, toDate }) => !fromDate || !toDate || fromDate <= toDate,
    {
      message: 'Start date must be on or before end date',
      path: ['fromDate'],
    },
  );
