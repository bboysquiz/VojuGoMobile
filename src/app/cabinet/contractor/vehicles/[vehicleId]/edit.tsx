import { useLocalSearchParams } from 'expo-router';
import { VehicleEditorScreen } from '../../../../../features/cabinet/contractor/components/VehicleEditorScreen';

export default function ContractorEditVehiclePage() {
  const { vehicleId } = useLocalSearchParams<{ vehicleId: string }>();
  return <VehicleEditorScreen key={vehicleId} vehicleId={vehicleId} />;
}
