export {
  createCustomerSkidLoading,
  CustomerSkidLoadingError,
  deleteCustomerSkidLoading,
  dispatchCustomerSkidLoading,
  getLastDispatchedCustomerName,
  getCustomerSkidLoadings,
  updateCustomerSkidLoading,
} from './lib/service';
export {
  createCustomerSkidLoadingSchema,
  customerSkidLoadingIdSchema,
  customerSkidLoadingListQuerySchema,
  customerSkidNumberSchema,
  customerSkidLoadingStateSchema,
  updateCustomerSkidLoadingSchema,
} from './lib/validator';
export type {
  CreateCustomerSkidLoadingInput,
  CustomerSkidLoadingState,
  UpdateCustomerSkidLoadingInput,
} from './lib/validator';
