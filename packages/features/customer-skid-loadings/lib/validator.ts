import { z } from 'zod';
import { customerSkidLoadingStateEnum } from '@fleet/database/schema';

export const customerSkidLoadingIdSchema = z.string().uuid();

export const customerSkidLoadingStateSchema = z.enum(
  customerSkidLoadingStateEnum.enumValues,
);

export const customerSkidNumberSchema = z
  .string()
  .trim()
  .min(1)
  .max(100)
  .regex(/^\d+$/, 'Skid number must contain digits only');

export const createCustomerSkidLoadingSchema = z
  .object({
    customerName: z.string().trim().min(1).max(255),
    skidNum: customerSkidNumberSchema,
    state: customerSkidLoadingStateSchema.default('empty'),
  })
  .strict();

export const updateCustomerSkidLoadingSchema = z
  .object({
    state: customerSkidLoadingStateSchema.optional(),
  })
  .strict()
  .refine((input) => input.state !== undefined, 'Provide a state to update');

export const customerSkidLoadingListQuerySchema = z
  .object({
    includeHistory: z
      .enum(['true', 'false'])
      .optional()
      .transform((value) => value === 'true'),
  })
  .strict();

export type CustomerSkidLoadingState = z.infer<
  typeof customerSkidLoadingStateSchema
>;
export type CreateCustomerSkidLoadingInput = z.input<
  typeof createCustomerSkidLoadingSchema
>;
export type UpdateCustomerSkidLoadingInput = z.infer<
  typeof updateCustomerSkidLoadingSchema
>;
