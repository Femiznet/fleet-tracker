import { pgEnum } from 'drizzle-orm/pg-core';

export const customerType = pgEnum('customer_type', [
  'waybill',
  'meter',
  'self-pick',
]);

export const whatsappDispatchModeEnum = pgEnum('whatsapp_dispatch_mode', [
  'manual',
  'automatic',
]);

export const messageTypeEnum = pgEnum('message_type', ['update', 'dispatch']);

export const geofenceZoneType = pgEnum('geofence_zone_type', [
  'plant',
  'customer',
  'service',
  'other',
]);
export const processingStatus = pgEnum('processing_status', [
  'needs review',
  'pending',
  'failed',
  'processed',
]);
export const tripDirectionEnum = pgEnum('direction', ['outbound', 'inbound']);
export const movementTypeEnum = pgEnum('movement_type', [
  'dispatch',
  'service',
  'others',
  'pickup',
]);
export const trackingModeEnum = pgEnum('tracking_mode', ['live', 'manual']);
export const truckLocationSourceEnum = pgEnum('truck_location_source', [
  'gps',
  'manual',
]);

export const truckLocationResolutionMethodEnum = pgEnum(
  'truck_location_resolution_method',
  ['geofence', 'address', 'manual', 'previous', 'unknown'],
);

export const truckOperationalStateEnum = pgEnum('truck_operational_state', [
  'available',
  'standby',
  'maintenance',
]);
export const movementStatusEnum = pgEnum('movement_status', [
  'in_progress',
  'completed',
  'cancelled',
]);
export const tripStatusEnum = pgEnum('trip_status', [
  'in_transit',
  'arrived',
  'cancelled',
]);

export const skidStatusEnum = pgEnum('skid_status', [
  'available',
  'in_transit',
  'at_customer',
  'maintenance',
]);

export const skidLocationVerificationEnum = pgEnum(
  'skid_location_verification_status',
  ['pending', 'in_plant'],
);

export const skidStateEnum = pgEnum('skid_state', [
  'empty',
  'loading',
  'loaded',
  'on_hold',
]);

export const customerSkidLoadingStateEnum = pgEnum(
  'customer_skid_loading_state',
  ['empty', 'loading', 'loaded', 'on_hold'],
);

export const plantStatusPriorityEnum = pgEnum('plant_status_priority', [
  'washing',
  'maintenance',
]);

export const truckStatusEnum = pgEnum('truck_status', [
  'available',
  'in_transit',
  'standby',
  'at_customer',
  'maintenance',
]);

export const waybillStatusEnum = pgEnum('waybill_status', [
  'operations',
  'logistics',
  'erp',
  'delivery',
]);

export const waybillAssignmentEndReasonEnum = pgEnum(
  'waybill_assignment_end_reason',
  ['trip_completed', 'reassigned', 'legacy_import'],
);

export const waybillStageLogTypeEnum = pgEnum('waybill_stage_log_type', [
  'SKID_LOADING_TIME',
  'OPERATION_TO_LOG',
  'LOGISTICS_TO_ERP',
  'ERP_TO_LOGISTICS',
  'GATE_OUT_TIME',
]);
