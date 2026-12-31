import { getPlantStatus } from './actions';
import { PlantStatusBoard } from './plant-status-board';

export const dynamic = 'force-dynamic';

export default async function PlantStatusPage() {
  const data = await getPlantStatus();
  return <PlantStatusBoard initialData={data} />;
}
