import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { isFeatureAvailable } from './feature-registry';

const root = process.cwd();
const outputPath = resolve(root, 'src', 'generated', 'movements-feature.ts');

const sharedExports = `export const movementsFeatureUnavailableResponse = {
  error: 'MOVEMENTS_FEATURE_UNAVAILABLE',
  message: 'The movements feature is not installed',
};

`;

const movementTypes = `export type DispatchTrackingMode = 'live' | 'manual';

export interface CreateDispatchInput {
  truckId: string;
  customerId: string;
  skidIdOut: string;
  note?: string | null;
  trackingMode?: DispatchTrackingMode;
}

export interface CreateServiceOrOthersInput {
  type: 'service' | 'others';
  truckId: string;
  customerId: string;
  skidIdOut?: string | null;
  note: string;
  trackingMode?: DispatchTrackingMode;
}

export type ManualDispatchAction = 'arrived_customer' | 'returning';

export interface CreatePickupInput {
  truckId: string;
  customerId: string;
  skidIdIn?: string | null;
  note?: string | null;
  forceOverride?: boolean;
}

export type skidInState = 'empty' | 'loaded';

export interface CompleteMovementInput {
  movementId: string;
  skidIdIn?: string | null;
  note?: string | null;
  skidInState: skidInState;
}

export interface CancelTripInput {
  tripId: string;
}

export interface CancelMovementInput {
  movementId: string;
  reason: string;
}

export interface RestartTripInput {
  tripId: string;
}

export interface MovementListFilters {
  limit: number;
  offset: number;
  search?: string;
  type?: 'dispatch' | 'service' | 'others' | 'pickup';
}

export interface ActiveMovementListFilters extends MovementListFilters {
  trackingMode?: DispatchTrackingMode;
  progressStatus?: 'in_transit' | 'at_destination' | 'at_plant' | 'other';
}

export interface MovementHistoryListFilters extends MovementListFilters {
  truckId?: string;
  status?: 'completed' | 'cancelled';
  from?: Date;
  toExclusive?: Date;
}

export interface MovementTripSummary {
  id: string;
  direction: 'outbound' | 'inbound';
  status: 'in_transit' | 'arrived' | 'cancelled';
  origin: string;
  destination: string;
  arrived: boolean;
  arrivedAt: Date | null;
}

export interface MovementListItem {
  id: string;
  type: 'dispatch' | 'service' | 'others' | 'pickup';
  status: 'in_progress' | 'completed' | 'cancelled';
  trackingMode: DispatchTrackingMode;
  startedAt: Date;
  closedAt: Date | null;
  note: string | null;
  completionNote: string | null;
  cancellationReason: string | null;
  truck: {
    id: string;
    truckNum: string;
    status: 'available' | 'in_transit' | 'standby' | 'at_customer' | 'maintenance';
    currentLoc: string;
  };
  customer: { id: string; name: string } | null;
  skidOut: { id: string; skidNum: string } | null;
  skidIn: { id: string; skidNum: string } | null;
  trips: MovementTripSummary[];
}

export interface MovementListPage {
  items: MovementListItem[];
  nextOffset: number | null;
}

export interface CloseAllMovementsPreviewItem {
  movementId: string;
  truckNum: string;
  type: 'dispatch' | 'service' | 'others' | 'pickup';
  trackingMode: DispatchTrackingMode;
  currentLocation: string;
  gpsCurrentLocation: string | null;
  gpsLocationUpdatedAt: string | null;
  incomingSkidId: string | null;
  incomingSkidNum: string | null;
  suggestedAction: 'complete' | 'cancel';
}

export interface CloseAllMovementsPreview {
  items: CloseAllMovementsPreviewItem[];
  generatedAt: string;
}

export interface CloseAllActiveMovementsInput {
  message: string;
  expectedMovementIds: string[];
  manualPlantConfirmationIds: string[];
  returnedSkidStates: { movementId: string; state: skidInState }[];
}

export interface CloseAllMovementsOutcome {
  movementId: string;
  truckNum: string;
  status: 'completed' | 'cancelled' | 'failed';
  detail: string | null;
}

export interface CloseAllMovementsResult {
  outcomes: CloseAllMovementsOutcome[];
  gpsLocationRefreshPendingCount: number;
}

`;

const featureAvailable = isFeatureAvailable('movements');

const featureExports = featureAvailable
  ? `export {
    closeAllActiveMovements,
    changeDispatchDestination,
  cancelMovement,
  cancelTrip,
  completeMovement,
  createDispatch,
  createServiceOrOthers,
  createPickup,
  getCloseAllMovementsPreview,
  listActiveMovements,
  listMovementHistory,
  manualDispatchAction,
  restartTrip,
  switchDispatchTrackingMode,
} from '../../packages/features/movements/index';
export type {
  ActiveMovementListFilters,
  CancelMovementInput,
  CancelTripInput,
  RestartTripInput,
  CloseAllActiveMovementsInput,
  CloseAllMovementsOutcome,
  CloseAllMovementsPreview,
  CloseAllMovementsPreviewItem,
  CloseAllMovementsResult,
  CompleteMovementInput,
  CreateDispatchInput,
  CreateServiceOrOthersInput,
  CreatePickupInput,
  DispatchTrackingMode,
  MovementHistoryListFilters,
  MovementListItem,
  MovementListPage,
  MovementListFilters,
  MovementTripSummary,
  ManualDispatchAction,
  skidInState,
} from '../../packages/features/movements/index';

export const movementsFeatureAvailable: boolean = true;
`
  : `export const movementsFeatureAvailable: boolean = false;

${movementTypes}function unavailable(): never {
  throw new Error(movementsFeatureUnavailableResponse.message);
}

export async function createDispatch(
  _input: CreateDispatchInput
): Promise<string> {
  return unavailable();
}

export async function createServiceOrOthers(
  _input: CreateServiceOrOthersInput
): Promise<string> {
  return unavailable();
}

export async function manualDispatchAction(_input: {
  movementId: string;
  action: ManualDispatchAction;
}): Promise<string | null> {
  unavailable();
}

export async function switchDispatchTrackingMode(_input: {
  movementId: string;
  trackingMode: DispatchTrackingMode;
}): Promise<void> {
  unavailable();
}

export async function createPickup(
  _input: CreatePickupInput
): Promise<string> {
  return unavailable();
}

export async function completeMovement(
  _input: CompleteMovementInput
): Promise<void> {
  unavailable();
}

export async function getCloseAllMovementsPreview(): Promise<CloseAllMovementsPreview> {
  return unavailable();
}

export async function closeAllActiveMovements(
  _input: CloseAllActiveMovementsInput
): Promise<CloseAllMovementsResult> {
  return unavailable();
}

export async function cancelTrip(
  _input: CancelTripInput
): Promise<void> {
  unavailable();
}

export async function cancelMovement(
  _input: CancelMovementInput
): Promise<void> {
  unavailable();
}

export async function restartTrip(
  _input: RestartTripInput
): Promise<string> {
  return unavailable();
}

export async function listActiveMovements(
  _input: ActiveMovementListFilters
): Promise<MovementListPage> {
  return unavailable();
}

export async function listMovementHistory(
  _input: MovementHistoryListFilters
): Promise<MovementListPage> {
  return unavailable();
}
`;

mkdirSync(dirname(outputPath), { recursive: true });
writeFileSync(outputPath, `${sharedExports}${featureExports}`);
